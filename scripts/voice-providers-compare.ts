/**
 * THE SPEECH SERVICES SIDE BY SIDE, ON A TEST VILLAGE (the coordinator, 30 Nov 2026).
 *
 *   npx tsx scripts/voice-providers-compare.ts --test-village --takes <folder> [--jfk <file>]
 *
 * Runs the same five recordings (the first five in the folder, by name) through each service the village is ready to
 * use: the village's own speech server when its address is set (docs/SELF_HOSTED_SPEECH.md), Groq and OpenAI when
 * their key is set under Admin, Integrations, and this machine's own Whisper when it is installed. For each take and service it prints how long from the stop to the words, and how many words, both for
 * the whole take and for the last 30-second piece alone, which is what a take written down in pieces leaves at the
 * stop (client/src/components/form/dictationPieces.ts).
 *
 * WORD FOR WORD. With `--jfk <file>`, a recording of the JFK inaugural line (whisper.cpp's samples/jfk.wav, made WebM,
 * Ogg or MP4: `ffmpeg -i jfk.wav -c:a libopus jfk.webm`), each service's words are checked against the line itself
 * (JFK_LINE in server/lib/voiceCompare.ts) and printed: the one recording whose words this prints, because they are a
 * public line and not anybody's own.
 *
 * WHERE IT READS. DATABASE_URL names the test village's database, and VILLAGE_SECRETS_KEY is that village's own key,
 * which opens its sealed settings. The service keys come only from those settings: never from the repository, the
 * environment or the command line, and they are never printed. Everything it reads from the database runs inside
 * `runReadOnly` (server/db/readOnlyRequest.ts), so it cannot write there.
 *
 * WHEN IT REFUSES (server/lib/voiceCompare.ts): without `--test-village`; with any other argument; and on a village
 * whose accounts look like real people's. It sends recordings to outside services, so run it on test recordings
 * only. Nothing is kept: the cut pieces go to a temporary folder that is removed at the end.
 */
import "dotenv/config";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chooseTakes, compareTable, COMPARE_LAST_PIECE_SECONDS, JFK_LINE, parseCompareArgs, realVillageRefusal, wordForWord, type CompareCell } from "../server/lib/voiceCompare";

async function main(): Promise<number> {
  const parsed = parseCompareArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(parsed.error);
    return 2;
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Point it at the test village's database.");
    return 2;
  }
  const folder = parsed.args.takes!;
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch {
    console.error("The --takes folder cannot be read.");
    return 2;
  }
  const chosen = chooseTakes(names);
  if (!chosen.ok) {
    console.error(chosen.error);
    return 2;
  }

  const { getPool } = await import("../server/db/pool");
  const { runReadOnly } = await import("../server/db/readOnlyRequest");
  const { readSecretsOnly } = await import("../server/lib/secrets");
  const { providerOrder, localWhisperReady, readTranscriptionDoc, transcribeTake, triedField } = await import("../server/lib/voiceTranscription");
  const { voiceNoteKind } = await import("../shared/voiceNotes");

  const pool = getPool();
  try {
    const { accounts, selfHosted } = await runReadOnly("voice providers compare", async () => {
      const [rows] = await pool.query<any[]>("SELECT email, is_agent AS isAgent FROM users");
      await readSecretsOnly(pool);
      return { accounts: rows, selfHosted: (await readTranscriptionDoc(pool)).selfHosted };
    });
    const refusal = realVillageRefusal(accounts);
    if (refusal) {
      console.error(refusal);
      return 3;
    }

    // Only what opens the village's own settings and finds this machine's Whisper: no service key can come from here.
    const scoped: NodeJS.ProcessEnv = {};
    for (const name of ["VILLAGE_SECRETS_KEY", "WHISPER_CPP_PATH", "WHISPER_MODEL_PATH", "WHISPER_THREADS"]) if (process.env[name]) scoped[name] = process.env[name];
    const services = providerOrder("auto", { env: scoped, selfHosted, localReady: await localWhisperReady(scoped) });
    if (!services.length) {
      console.error("No service is ready: set a Groq or OpenAI key under Admin, Integrations on the test village, or install Whisper on this machine.");
      return 4;
    }
    console.log(`Comparing ${services.map((s) => s.id).join(", ")} on ${chosen.takes.length} takes.`);

    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "voice-compare-"));
    try {
      const takes: Array<{ name: string; seconds: number | null }> = [];
      const cells: CompareCell[][] = [];
      for (const name of chosen.takes) {
        const file = path.join(folder, name);
        const bytes = fs.readFileSync(file);
        const kind = voiceNoteKind(new Uint8Array(bytes.subarray(0, 16)));
        const seconds = lengthOf(file);
        takes.push({ name, seconds });
        if (!kind) {
          cells.push(services.map(() => ({ ms: 0, words: null, failed: "not WebM, Ogg or MP4 audio" })));
          continue;
        }
        const last = seconds !== null && seconds > COMPARE_LAST_PIECE_SECONDS + 1 ? lastPiece(file, name, scratch) : null;
        const row: CompareCell[] = [];
        for (const service of services) {
          const whole = await timed(() => transcribeTake({ bytes, kind }, { providers: [service] }));
          if (!whole.got.ok) {
            row.push({ ms: whole.ms, words: null, failed: `${whole.got.reason} ${triedField(whole.got.tried)}` });
            continue;
          }
          const cell: CompareCell = { ms: whole.ms, words: wordsIn(whole.got.text) };
          if (last) {
            const piece = await timed(() => transcribeTake({ bytes: last, kind }, { providers: [service] }));
            if (piece.got.ok) cell.lastPieceMs = piece.ms;
          }
          row.push(cell);
        }
        cells.push(row);
      }
      console.log("");
      console.log(compareTable(takes, services.map((s) => s.id), cells));
      console.log("");
      console.log("whole: the take sent at the stop. in pieces: the last piece alone, which is all a take written down in pieces leaves at the stop.");
      if (parsed.args.jfk) {
        let jfk: Buffer | null = null;
        try {
          jfk = fs.readFileSync(parsed.args.jfk);
        } catch {
          console.log("\nThe --jfk file cannot be read.");
        }
        const kind = jfk ? voiceNoteKind(new Uint8Array(jfk.subarray(0, 16))) : null;
        if (jfk && !kind) console.log("\nThe --jfk file is not WebM, Ogg or MP4 audio: make it one with ffmpeg -i jfk.wav -c:a libopus jfk.webm");
        if (jfk && kind) {
          console.log(`\nWord for word against: ${JFK_LINE}`);
          for (const service of services) {
            const got = await timed(() => transcribeTake({ bytes: jfk!, kind }, { providers: [service] }));
            if (!got.got.ok) {
              console.log(`  ${service.id}: failed (${got.got.reason} ${triedField(got.got.tried)})`);
              continue;
            }
            const w = wordForWord(JFK_LINE, got.got.text);
            console.log(`  ${service.id}: ${w.exact ? "exact" : `${w.matched} of ${w.of} words in order, ${w.heard} heard`}, ${(got.ms / 1000).toFixed(1)} s: ${got.got.text}`);
          }
        }
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
    return 0;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; got: T }> {
  const t = Date.now();
  const got = await fn();
  return { ms: Date.now() - t, got };
}

function wordsIn(text: unknown): number {
  return typeof text === "string" ? text.split(/\s+/).filter(Boolean).length : 0;
}

/** The take's length from ffprobe; null where ffprobe is missing or cannot read it. */
function lengthOf(file: string): number | null {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  const n = Number(String(r.stdout ?? "").trim());
  return r.status === 0 && Number.isFinite(n) && n > 0 ? n : null;
}

/** The take's last 30 seconds as their own recording, as the last piece would be; null where ffmpeg cannot cut it. */
function lastPiece(file: string, name: string, scratch: string): Buffer | null {
  const out = path.join(scratch, `last-${name}`);
  const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-sseof", `-${COMPARE_LAST_PIECE_SECONDS}`, "-i", file, "-c", "copy", out]);
  if (r.status !== 0) return null;
  try {
    return fs.readFileSync(out);
  } catch {
    return null;
  }
}

main().then(
  (code) => process.exit(code),
  (e) => {
    // The error's code only: a message could carry a provider's words or a connection string.
    console.error(`The comparison stopped: ${(e as { code?: string })?.code ?? (e as Error)?.name ?? "error"}.`);
    process.exit(1);
  },
);
