/**
 * A REFUSAL WITH A CODE IS READ IN THE READER'S LANGUAGE (phase 2a of the no-hard-coded-English effort).
 *
 * The server answers a refusal as `{ error, code, values? }` (server/lib/refuse.ts). Hundreds of places read
 * `error` out of a response and show it, so the one place that reaches all of them is the response itself:
 * installed once at boot (main.tsx, after lib/signedReads.ts), this wraps `window.fetch` and, for a refused read
 * or write of the village's own /api/ whose body names a code, asks words.ts for the same response with `error`
 * replaced by that message in the reader's language. A code the table does not know (a server ahead of its client),
 * or no code, comes back untouched, so `error` shows as before.
 *
 * This file is on the first page, so it is as small as it can be: everything that needs the table, the
 * rebuilding of the response included, lives in words.ts, which loads on the first refusal that carries a code
 * and never with a page.
 */
/** The response with `error` in the reader's words, or the response itself when there is nothing to say differently. Never throws. */
export async function worded(res: Response): Promise<Response> {
  try {
    if (res.ok || !/json/i.test(res.headers.get("content-type") ?? "")) return res;
    const body = await res.clone().json();
    if (typeof body?.code !== "string" || typeof body.error !== "string") return res;
    return (await import("./words")).wordedResponse(res, body);
  } catch {
    return res;
  }
}

/** Wrap window.fetch. Returns the undo, for tests. */
export function installServerWords(): () => void {
  const original = window.fetch;
  const wrapped = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const res = await original(input, init);
    // `res.url` is the address that answered: only the village's own /api/ is read.
    return res.ok || !res.url.startsWith(`${window.location.origin}/api/`) ? res : worded(res);
  };
  window.fetch = wrapped as typeof window.fetch;
  return () => {
    if (window.fetch === (wrapped as typeof window.fetch)) window.fetch = original;
  };
}
