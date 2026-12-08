import { refusalWords } from "./refuse";
/**
 * COMPARING THE SPEECH SERVICES ON A TEST VILLAGE (the coordinator, 30 Nov 2026: "It runs the same five takes through
 * each provider whose key is set, and prints stop-to-words per take"). The pure half of
 * scripts/voice-providers-compare.ts: its arguments, its refusal of a village with real members, its choice of takes
 * and its table. The script does the reading and the calls.
 *
 * KEYS. Only from the village's own Integrations settings (server/lib/secrets.ts, sealed at rest). Never from the
 * repository, the environment or the command line: the arguments accept no value that could be one, and the table
 * names a service and its numbers, never a key, the audio or any words.
 *
 * A TEST VILLAGE ONLY. The run needs `--test-village` said out loud, and it still refuses a village whose accounts
 * look like real people: every account other than an agent's must use an address reserved for tests (RFC 2606 and
 * RFC 6761: example.com, .org, .net, and the .test, .example, .invalid and .localhost names), except at most one,
 * the founder's own account that set the test village up.
 */

/** How many takes a run compares, the same ones through every service. */
export const COMPARE_TAKES = 5;
/** The founder's own account, which a test village may carry beside its test accounts. */
export const COMPARE_REAL_ACCOUNTS_ALLOWED = 1;
/** The last piece a take in pieces leaves to write down at the stop (client/src/components/form/dictationPieces.ts). */
export const COMPARE_LAST_PIECE_SECONDS = 30;

export interface CompareArgs {
  testVillage: boolean;
  takes: string | null;
  /** A recording of the JFK inaugural line, checked word for word against JFK_LINE; optional. */
  jfk: string | null;
}

/** The arguments, or the sentence that refuses them. Anything not named here is refused, so no key can be passed in. */
export function parseCompareArgs(argv: readonly string[]): { ok: true; args: CompareArgs } | { ok: false; error: string } {
  const args: CompareArgs = { testVillage: false, takes: null, jfk: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--test-village") args.testVillage = true;
    else if (a === "--takes") {
      const v = argv[i + 1];
      if (!v || v.startsWith("--")) return { ok: false, ...refusalWords("voice.takesNeedsFolderHoldsFive", "--takes needs the folder that holds the five recordings.") };
      args.takes = v;
      i += 1;
    } else if (a === "--jfk") {
      const v = argv[i + 1];
      if (!v || v.startsWith("--")) return { ok: false, ...refusalWords("voice.jfkNeedsRecordingJfkLine", "--jfk needs the recording of the JFK line (WebM, Ogg or MP4 audio).") };
      args.jfk = v;
      i += 1;
    } else return { ok: false, ...refusalWords("voice.toolTakesOnlyTestVillage", "This tool takes only --test-village, --takes <folder> and --jfk <file>. Keys are read from the test village's own Integrations settings, never from the command line.") };
  }
  if (!args.testVillage) return { ok: false, ...refusalWords("voice.sayTestVillageToolSends", "Say --test-village: this tool sends recordings to each service a village has a key for, and runs only on a test village.") };
  if (!args.takes) return { ok: false, ...refusalWords("voice.nameFolderRecordingsTakesFolder", "Name the folder of recordings with --takes <folder>.") };
  return { ok: true, args };
}

const RESERVED_DOMAINS = ["example.com", "example.org", "example.net"];
const RESERVED_ENDINGS = [".test", ".example", ".invalid", ".localhost"];

/** Whether an address is one reserved for tests, which no real person receives mail at. */
export function isTestAddress(email: unknown): boolean {
  if (typeof email !== "string") return false;
  const at = email.trim().toLowerCase().lastIndexOf("@");
  if (at < 1) return false;
  const domain = email.trim().toLowerCase().slice(at + 1);
  if (!domain) return false;
  return RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`)) || RESERVED_ENDINGS.some((e) => domain.endsWith(e) || domain === e.slice(1));
}

/** The refusal for a village that looks real, or null for a test village. Counts only; it never names an account. */
export function realVillageRefusal(accounts: ReadonlyArray<{ email: unknown; isAgent: unknown }>): string | null {
  const real = accounts.filter((a) => !(a.isAgent === 1 || a.isAgent === true) && !isTestAddress(a.email)).length;
  if (real <= COMPARE_REAL_ACCOUNTS_ALLOWED) return null;
  return `This village has ${real} accounts with real addresses, so it is not a test village. Run this only on a village whose accounts use test addresses (such as name@example.com), with at most ${COMPARE_REAL_ACCOUNTS_ALLOWED} for the founder who set it up.`;
}

const TAKE_ENDINGS = [".webm", ".ogg", ".oga", ".opus", ".m4a", ".mp4"];

/** The five takes: the first five recordings in the folder, by name, so every run and every service gets the same ones. */
export function chooseTakes(names: readonly string[]): { ok: true; takes: string[] } | { ok: false; error: string } {
  const takes = names.filter((n) => TAKE_ENDINGS.some((e) => n.toLowerCase().endsWith(e))).sort();
  if (takes.length < COMPARE_TAKES) return { ok: false, ...refusalWords("voice.folderNeedsRecordingsWebmOgg", "The folder needs {COMPARE_TAKES} recordings (WebM, Ogg or MP4 audio); it has {length}.", { COMPARE_TAKES, length: takes.length }) };
  return { ok: true, takes: takes.slice(0, COMPARE_TAKES) };
}

/** One service's answer for one take: how long from the stop to words, and how many words, or why none. */
export interface CompareCell {
  ms: number;
  words: number | null;
  failed?: string;
  /** The last piece alone, as a take in pieces leaves it at the stop; absent for a take no longer than one piece. */
  lastPieceMs?: number;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The table, in plain text. Names, lengths and numbers only. */
export function compareTable(takes: ReadonlyArray<{ name: string; seconds: number | null }>, services: readonly string[], cells: ReadonlyArray<ReadonlyArray<CompareCell>>): string {
  const rows: string[][] = [["take", "length", ...services.map((s) => `${s}: whole`), ...services.map((s) => `${s}: in pieces`)]];
  takes.forEach((t, i) => {
    const row = cells[i] ?? [];
    rows.push([
      t.name,
      t.seconds === null ? "?" : `${Math.round(t.seconds)} s`,
      ...services.map((_, j) => {
        const c = row[j];
        if (!c) return "-";
        return c.failed ? `failed (${c.failed})` : `${secs(c.ms)}, ${c.words} words`;
      }),
      ...services.map((_, j) => {
        const c = row[j];
        if (!c || c.failed) return "-";
        return c.lastPieceMs === undefined ? secs(c.ms) : secs(c.lastPieceMs);
      }),
    ]);
  });
  const widths = rows[0].map((_, k) => Math.max(...rows.map((r) => r[k].length)));
  return rows.map((r) => r.map((c, k) => c.padEnd(widths[k])).join("  ").trimEnd()).join("\n");
}

/** The line on the JFK sample every Whisper project tests with (whisper.cpp's samples/jfk.wav), as he said it. */
export const JFK_LINE = "And so, my fellow Americans, ask not what your country can do for you, ask what you can do for your country.";

/** Words as compared: lower case, letters, digits and apostrophes only. */
export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Word for word against the line: how many of its words were heard, in order (the longest common run of words), how
 * many words were heard in all, and whether the two are the same words exactly.
 */
export function wordForWord(line: string, heard: string): { matched: number; of: number; heard: number; exact: boolean } {
  const a = wordsOf(line);
  const b = wordsOf(heard);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  const matched = dp[a.length][b.length];
  return { matched, of: a.length, heard: b.length, exact: matched === a.length && b.length === a.length };
}
