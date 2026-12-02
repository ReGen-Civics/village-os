/**
 * CLOSE AN AudioContext ONCE (crash fix, 2 Dec 2026).
 *
 * "Cannot close a closed AudioContext." reached the crash reporter from /propose-a-role in Edge and Chrome. The level
 * meters on a voice take (components/form/dictationPieces.ts and the starvation watch in components/form/dictation.ts)
 * each own an AudioContext, and their stop path could run twice: the shared recorder finishes a take's pieces and, when
 * the take turns out empty, cancels them as well, so the meter closed the same context a second time.
 *
 * A try/catch around `ctx.close()` does not help. `close()` answers with a PROMISE, and on a context that is already
 * closed (or closing) that promise REJECTS; the synchronous catch never sees it, so it lands as an unhandled
 * rejection, which is exactly what the reporter catches.
 *
 * So: a context is closed at most once (remembered per context, because `state` only reads "closed" after the first
 * close settles, so two calls in the same tick both see "running"), never when it already reads "closed", and the
 * promise's rejection is always handled.
 */

type Closable = { state?: string; close?: () => unknown };

const closed = new WeakSet<object>();

/** Close `ctx` if nobody has yet. Safe to call any number of times, with null, and on an engine whose close throws. */
export function closeAudioContext(ctx: Closable | null | undefined): void {
  if (!ctx || typeof ctx !== "object" || closed.has(ctx)) return;
  closed.add(ctx);
  if (ctx.state === "closed" || typeof ctx.close !== "function") return;
  try {
    const done = ctx.close();
    if (done && typeof (done as Promise<unknown>).catch === "function") (done as Promise<unknown>).catch(() => undefined);
  } catch {
    /* an older engine that throws instead of rejecting: already closed */
  }
}
