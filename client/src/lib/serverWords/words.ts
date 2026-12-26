/**
 * THE WORDS THE SERVER'S REFUSALS SAY, in the reader's language (phase 2a of the no-hard-coded-English effort).
 *
 * A refusal the server sends carries `{ error, code, values? }` (server/lib/refuse.ts). `error` is the English,
 * and it never moves, so an older reader or an outside client reads what it always read. `code` names one of the
 * messages below, and the page draws that message through `i18n._` (client/src/lib/serverWords/install.ts), so
 * these are ordinary Lingui messages: Spanish has them, and Edit words finds them like any other words. A code
 * this table does not know shows `error`, so a server ahead of its client never shows a blank.
 *
 * THE ENGLISH IS WRITTEN ON BOTH SIDES ON PURPOSE, because the server's copy is the fallback. The test beside
 * this file (serverWords.test.ts) fails when a `refuse(` call in server/ names a code that is not here, when a
 * code here has no call, or when the two English texts differ, so drift is a red test and not a silent gap.
 * `{name}` is a value the server sends in `values`.
 *
 * This file loads on the first refusal that has a code, and never with a page: it is imported lazily
 * (install.ts), so it adds nothing to a first view.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/config/navWords.ts says the same).
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";
import { civilDayWords } from "@shared/civilDay";

/**
 * The messages live in families/<family>.ts, one file per family of the server's refusals (auth, quest, ballot...), so
 * two lanes writing different families never edit the same file; scripts/i18n-refuse-codemod.mjs appends to them. The
 * code's first segment is the family. They are imported eagerly into THIS file, so they ride in this file's lazy chunk
 * and in no other (vite.config.ts keeps words.ts and families/ out of every group).
 */
// `import: "words"` hands over each family's table itself, so no module-namespace wrapper is built per family (about 110 bytes each in the chunk).
const FAMILY_FILES = import.meta.glob<Readonly<Record<string, MessageDescriptor>>>("./families/*.ts", { eager: true, import: "words" });

/** Each family's messages by the family's name, for the gate test (serverWords.test.ts). */
export const SERVER_FAMILIES: Readonly<Record<string, Readonly<Record<string, MessageDescriptor>>>> = Object.fromEntries(
  Object.entries(FAMILY_FILES).map(([file, words]) => [file.replace(/^.*\/|\.ts$/g, ""), words]),
);

export const SERVER_WORDS: Readonly<Record<string, MessageDescriptor>> = Object.assign({}, ...Object.values(SERVER_FAMILIES));

/**
 * The refusal `code` in the reader's language, or null for a code this table does not know (the caller then
 * shows the server's own English). `runtime` is the app's i18n; a test passes its own.
 */
export function serverWord(code: string, values?: Record<string, string | number>, runtime: I18n = appI18n): string | null {
  if (!Object.prototype.hasOwnProperty.call(SERVER_WORDS, code)) return null;
  if (runtime === appI18n) remember(code, values);
  return runtime._({ ...SERVER_WORDS[code], values });
}

/** The values a message may name: strings and numbers, whatever else the server sent is dropped. A day ("2030-01-03") is said in words. */
export function plainValues(values: unknown): Record<string, string | number> | undefined {
  if (!values || typeof values !== "object") return undefined;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "string" || typeof v === "number") out[k] = typeof v === "string" ? civilDayWords(v, appI18n.locale) : v;
  return out;
}

/**
 * The same response with `error` replaced by the message for the body's `code`, in the reader's language, and
 * everything else as it was; the response itself when the code is unknown or the words are the server's own.
 */
export function wordedResponse(res: Response, body: { error: string; code: string; values?: unknown }): Response {
  const said = serverWord(body.code, plainValues(body.values));
  if (said === null || said === body.error) return res;
  const headers = new Headers(res.headers);
  // The body is a new, plain one: a length or an encoding that described the old bytes would lie about it.
  headers.delete("content-length");
  headers.delete("content-encoding");
  const next = new Response(JSON.stringify({ ...body, error: said }), { status: res.status, statusText: res.statusText, headers });
  for (const key of ["url", "redirected"] as const) Object.defineProperty(next, key, { value: res[key] });
  return next;
}

/**
 * EDIT WORDS CAN FIND A REFUSAL, WHENEVER IT WAS DRAWN.
 *
 * The words index (client/src/i18n/wordsIndex.ts) learns a message when it passes through the app's one i18n
 * instance, and `serverWord` above goes through that instance, so a refusal drawn while edit mode is on is already
 * recorded. But the refusal is drawn once, at fetch time, and then lives on the page as plain text: a refusal shown
 * before edit mode was switched on, or one the index forgot at a page change, would never be drawn again. So the last
 * few are kept here and drawn again whenever the instance announces a change, which is what switching edit mode on
 * and a page change both do (runtime.tsx `setWordsTap`, wordsIndex.ts `onPageChange`). With no tap that redraw
 * records nothing and costs a handful of messages. The listener is put on the first time a refusal is drawn, so a
 * page that is never refused carries none.
 */
const KEPT = 12;
const drawn = new Map<string, { code: string; values?: Record<string, string | number> }>();
let listening = false;

function remember(code: string, values?: Record<string, string | number>): void {
  const key = JSON.stringify([code, values ?? null]);
  drawn.delete(key);
  drawn.set(key, { code, values });
  if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value as string);
  if (!listening) {
    listening = true;
    appI18n.on("change", () => {
      drawn.forEach((d) => appI18n._({ ...SERVER_WORDS[d.code], values: d.values }));
    });
  }
}
