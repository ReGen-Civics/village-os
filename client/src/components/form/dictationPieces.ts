/**
 * ONE TAKE IN PIECES, WRITTEN DOWN WHILE IT IS RECORDED (the lead, 30 Nov 2026: "send long recordings to the server in
 * about 30-second pieces while recording, so a 5-minute take is written in seconds").
 *
 * Beside the take's own recording, a second recorder on the same microphone records about PIECE_SECONDS at a time and
 * each piece goes to the door as soon as it ends, so by the time the person stops, all but the last piece are written
 * down. A piece is cut at a quiet moment when one comes (no word is split), and the next recorder starts before the
 * last one stops, so no sound falls between them.
 *
 * THE SERVER COUNTS ONE TAKE (server/routes/openProposalVoiceTranscribe.ts). Piece 0 is counted like any take and its
 * answer carries a take id; every later piece names it and is not counted again. So the pieces go one after another,
 * each waiting for the one before. A piece the service failed is sent once more with the same id; a refusal (a cap,
 * the door closed, signed out) ends the pieces and is the answer.
 *
 * NOTHING NEW IS KEPT. The pieces live in memory only until they are sent; the whole take's own recording is the one
 * the page keeps or drops, as before.
 */
import { pickType, fileEndingOf, VOICE_BITS_PER_SECOND } from "./dictation";
import { closeAudioContext } from "@/lib/closeAudio";

/** About how long one piece runs before it looks for a quiet moment to end. */
export const PIECE_SECONDS = 30;
/** The longest a piece runs when no quiet moment comes. */
export const PIECE_MAX_SECONDS = 40;
/** How long the sound must stay under QUIET_LEVEL for a cut there. */
export const QUIET_MS = 250;
/** A peak level a pause between words stays under, on a real microphone with a room's noise. */
export const QUIET_LEVEL = 0.02;

export interface PieceDoor {
  path: string;
  link?: string;
  /** The sign-in token, sent only to the person's door. */
  token?: string | null;
  /** Which count the server keeps it under: a take or a clip. */
  kind: "take" | "clip";
  lang: string;
  /** True for the signed-in person's door, which takes the token. */
  person?: boolean;
}

/**
 * What the pieces came to: the take's words; the server's sentence for a take with no words; a failure, with `refused`
 * true for a refusal sending again will not change and false for a service that failed; or null when cancelled.
 */
export type PiecesResult = { text: string } | { error: string; refused?: boolean } | null;

export interface Pieces {
  /** Ends the last piece, sends it, and resolves once every piece is answered. */
  finish: () => Promise<PiecesResult>;
  /** Drops everything: the recorder stops, and no piece is sent or answered. */
  cancel: () => void;
}

type Answer = { ok: true; text: string; note?: string; take?: string } | { ok: false; error: string; refused: boolean; take?: string } | null;

/** One piece to the door. `refused`: a refusal that sending again will not change. */
export async function sendPiece(blob: Blob, seconds: number, index: number, take: string | null, door: PieceDoor, signal: AbortSignal): Promise<Answer> {
  try {
    const fd = new FormData();
    fd.append("seconds", String(seconds));
    fd.append("kind", door.kind);
    fd.append("lang", door.lang);
    if (door.link) fd.append("link", door.link);
    fd.append("piece", String(index));
    if (take) fd.append("take", take);
    fd.append("voice", blob, `piece.${fileEndingOf(blob.type)}`);
    const headers: Record<string, string> = door.person && door.token ? { Authorization: `Bearer ${door.token}` } : {};
    const res = await fetch(door.path, { method: "POST", body: fd, headers, signal });
    const data = await res.json().catch(() => ({}));
    if (signal.aborted) return null;
    const id = typeof data?.take === "string" ? data.take : undefined;
    if (!res.ok) return { ok: false, error: typeof data?.error === "string" ? data.error : "", refused: res.status !== 503 && res.status < 500, take: id };
    return { ok: true, text: typeof data?.text === "string" ? data.text.trim() : "", note: typeof data?.note === "string" ? data.note : undefined, take: id };
  } catch {
    return signal.aborted ? null : { ok: false, error: "", refused: false };
  }
}

/** A level meter on the stream, for cutting at a pause; null where the browser gives none (the cut is then on time). */
function levelOf(stream: MediaStream): { peak: () => number | null; close: () => void } | null {
  const AC = typeof window !== "undefined" ? ((window as any).AudioContext ?? (window as any).webkitAudioContext) : undefined;
  if (!AC) return null;
  try {
    const ctx = new AC();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    return {
      peak: () => {
        if (ctx.state !== "running") return null;
        analyser.getFloatTimeDomainData(buf);
        let p = 0;
        for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
        return p;
      },
      close: () => {
        try {
          src.disconnect();
        } catch {
          /* already disconnected */
        }
        closeAudioContext(ctx);
      },
    };
  } catch {
    return null;
  }
}

/**
 * Starts recording pieces of the take on `stream`. Null where the browser cannot record a second time; the caller then
 * sends the whole take at the stop, as before.
 */
export function startPieces(stream: MediaStream, door: PieceDoor): Pieces | null {
  const MR = typeof window !== "undefined" ? (window as any).MediaRecorder : undefined;
  if (!MR) return null;
  const type = pickType();
  const make = (): any => {
    try {
      return type ? new MR(stream, { mimeType: type, audioBitsPerSecond: VOICE_BITS_PER_SECOND }) : new MR(stream);
    } catch {
      try {
        return new MR(stream);
      } catch {
        return null;
      }
    }
  };
  const stop = new AbortController();
  const texts: string[] = [];
  const notes: string[] = [];
  let take: string | null = null;
  let failed: { error: string; refused?: boolean } | null = null;
  let index = 0;
  // The pieces go one after another: piece 0's answer carries the take id every later piece names.
  let chain: Promise<void> = Promise.resolve();
  let ended = false;
  let current: { recorder: any; began: number; gone: () => void } | null = null;
  const meter = levelOf(stream);
  let quietSince: number | null = null;

  /** Each piece takes its place in the queue when it starts, so the words come back in the order they were said. */
  const queue = (piece: Promise<{ blob: Blob; seconds: number } | null>) => {
    const n = index++;
    chain = chain.then(async () => {
      const got0 = await piece;
      if (!got0 || got0.blob.size === 0 || failed || stop.signal.aborted) return;
      const { blob, seconds } = got0;
      let got = await sendPiece(blob, seconds, n, take, door, stop.signal);
      if (got && !got.ok && !got.refused) {
        // The service failed this one: once more, under the take id the answer kept, so it is not counted again.
        if (got.take) take = got.take;
        got = await sendPiece(blob, seconds, n, take, door, stop.signal);
      }
      if (!got) return;
      if (got.take) take = got.take;
      if (!got.ok) {
        failed = { error: got.error, refused: got.refused };
        return;
      }
      if (got.text) texts.push(got.text);
      else if (got.note) notes.push(got.note);
    });
  };

  const begin = (): boolean => {
    const recorder = make();
    if (!recorder) return false;
    const chunks: Blob[] = [];
    const began = Date.now();
    let done: (v: { blob: Blob; seconds: number } | null) => void = () => undefined;
    const piece = new Promise<{ blob: Blob; seconds: number } | null>((resolve) => (done = resolve));
    recorder.ondataavailable = (e: any) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => done({ blob: new Blob(chunks, { type: recorder.mimeType || type || "audio/webm" }), seconds: Math.max(1, Math.round((Date.now() - began) / 1000)) });
    try {
      recorder.start(1000);
    } catch {
      return false;
    }
    current = { recorder, began, gone: () => done(null) };
    queue(piece);
    return true;
  };

  const end = (piece: { recorder: any; gone: () => void }) => {
    try {
      if (piece.recorder.state !== "inactive") piece.recorder.stop();
      else piece.gone();
    } catch {
      piece.gone();
    }
    // A recorder that never says it stopped still lets the take finish: its piece is dropped.
    window.setTimeout(piece.gone, 5000);
  };

  const cut = () => {
    const old = current;
    if (!old || ended) return;
    // The next piece starts before this one stops, so nothing said falls between them.
    if (!begin()) return;
    end(old);
  };

  if (!begin()) return null;
  const tick = window.setInterval(() => {
    if (!current || ended) return;
    const ran = (Date.now() - current.began) / 1000;
    if (ran < PIECE_SECONDS) return;
    if (ran >= PIECE_MAX_SECONDS) return cut();
    const peak = meter?.peak() ?? null;
    if (peak === null) return cut();
    if (peak < QUIET_LEVEL) {
      if (quietSince === null) quietSince = Date.now();
      if (Date.now() - quietSince >= QUIET_MS) {
        quietSince = null;
        cut();
      }
    } else quietSince = null;
  }, 100);

  const close = () => {
    if (ended) return;
    ended = true;
    window.clearInterval(tick);
    meter?.close();
  };

  return {
    finish: async () => {
      if (ended) return stop.signal.aborted ? null : outcome();
      close();
      const last = current;
      current = null;
      if (last) end(last);
      await chain;
      return stop.signal.aborted ? null : outcome();
    },
    cancel: () => {
      close();
      stop.abort();
      const last = current;
      current = null;
      if (last) end(last);
    },
  };

  function outcome(): PiecesResult {
    if (failed) return failed;
    if (texts.length) return { text: texts.join(" ") };
    // No words in any piece: the server's own sentence, "no sound" only when every piece said so.
    return { error: notes.length && notes.every((n) => n === notes[0]) ? notes[0] : (notes.find((n) => n) ?? "") };
  }
}
