/**
 * A REFUSAL WITH A CODE IS READ IN THE READER'S LANGUAGE (phase 2a of the no-hard-coded-English effort).
 *
 * The server answers a refusal as `{ error, code, values? }` (server/lib/refuse.ts). Hundreds of places read
 * `error` out of a response and show it, so the one place that reaches all of them is the response itself:
 * installed once at boot (main.tsx, after lib/signedReads.ts), this wraps `window.fetch` and, for a refused read
 * or write of the village's own /api/ whose body names a code the words table knows, hands the caller the same
 * response with `error` replaced by that message in the reader's language. A refusal with no code, or with a code
 * the table does not know (a server ahead of its client), comes back untouched, so `error` shows as before.
 *
 * It costs nothing on a page that is never refused. The table (words.ts) is imported on the first refusal that
 * carries a code, so it is never part of a first view. A response that is not an error, is not JSON, or is for
 * another origin is returned as it came, unread.
 */
type FetchInput = RequestInfo | URL;

/** True for a request to the village's own /api/. Another origin's refusal is none of this table's business. */
function isOwnApi(input: FetchInput, origin: string): boolean {
  try {
    const url = new URL(input instanceof Request ? input.url : String(input), origin);
    return url.origin === origin && url.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

type Said = { error: string; code?: unknown; values?: unknown };

/** The values a message may name: strings and numbers, whatever else the server sent is dropped. */
function plainValues(values: unknown): Record<string, string | number> | undefined {
  if (!values || typeof values !== "object") return undefined;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "string" || typeof v === "number") out[k] = v;
  return out;
}

/**
 * The same response with `error` in the reader's language, or the response itself when there is nothing to say
 * differently. Never throws: a body that cannot be read, a table that fails to load, a message that fails to draw
 * all leave the server's English in place.
 */
export async function worded(res: Response): Promise<Response> {
  try {
    if (res.ok || !/json/i.test(res.headers.get("content-type") ?? "")) return res;
    const body = (await res.clone().json()) as Said | null;
    if (!body || typeof body !== "object" || typeof body.code !== "string" || typeof body.error !== "string") return res;
    const { serverWord } = await import("./words");
    const said = serverWord(body.code, plainValues(body.values));
    if (said === null || said === body.error) return res;
    const headers = new Headers(res.headers);
    // The body is a new, plain one: a length or an encoding that described the old bytes would lie about it.
    headers.delete("content-length");
    headers.delete("content-encoding");
    const next = new Response(JSON.stringify({ ...body, error: said }), { status: res.status, statusText: res.statusText, headers });
    for (const key of ["url", "redirected"] as const) Object.defineProperty(next, key, { value: res[key] });
    return next;
  } catch {
    return res;
  }
}

/** Wrap window.fetch. Returns the undo, for tests. */
export function installServerWords(): () => void {
  const original = window.fetch;
  const wrapped = async (input: FetchInput, init?: RequestInit): Promise<Response> => {
    const res = await original(input, init);
    return res.ok || !isOwnApi(input, window.location.origin) ? res : worded(res);
  };
  window.fetch = wrapped as typeof window.fetch;
  return () => {
    if (window.fetch === (wrapped as typeof window.fetch)) window.fetch = original;
  };
}
