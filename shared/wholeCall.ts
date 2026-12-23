/**
 * A WHOLE CONVERSATION IN ONE NOTE OR ONE COMMENT (the lead, 23 Dec 2026).
 *
 * One rule for the two boxes a team writes in about an applicant: a conversation's notes (shared/conversationNotes.ts)
 * and the comments on a Gate card (shared/gateCards.ts). The page, the doors, the connector and the guide all read it.
 *
 *   - IT HOLDS A WHOLE CALL. 200,000 characters, about three hours of talk. As JSON it stays well inside the server's
 *     1 MB limit on a request, whatever the language (wholeCall.test.ts measures it).
 *   - NOTHING IS CUT IN SILENCE. A browser cuts a paste at `maxLength` and says nothing, so neither box carries one.
 *     Past the limit the box keeps every word, says how far over it is and holds the save; the server refuses in words.
 *   - READ BACK, a long one is served as its opening and its length. The rest waits behind a door that asks who the
 *     reader is again, so a page with three whole calls on it stays small.
 *
 * PURE: no clock, no pool, no browser. It imports nothing.
 */

/** The longest note or comment, in characters. */
export const WHOLE_CALL_MAX = 200_000;

/**
 * From this many characters a text is long: two screens of a phone. While somebody writes, its length is said in words
 * and minutes; read back, it is folded to its opening. A shorter one is drawn whole, with no count.
 */
export const FOLDED_FROM = 3_000;

/** A long text's opening, as it is first drawn: enough to know which call it is, a third of a phone's screen at most. */
export const OPENING_CHARS = 320;
export const OPENING_LINES = 4;

/** About how many characters a minute of talk writes, names included: the application's own measure (shared/applyLimits.ts). */
export const TALK_CHARS_PER_MINUTE = 1_050;

export type ReadText = { ok: true; body: string } | { ok: false; error: "empty" } | { ok: false; error: "too_long"; over: number };

/** A text as a form sent it: its ends trimmed, one kind of line break, and never shortened. */
export function readWholeCall(raw: unknown): ReadText {
  const body = typeof raw === "string" ? raw.replace(/\r\n?/g, "\n").trim() : "";
  if (!body) return { ok: false, error: "empty" };
  const over = body.length - WHOLE_CALL_MAX;
  return over > 0 ? { ok: false, error: "too_long", over } : { ok: true, body };
}

/** How far over the limit a text is, for the server's own words: "12,400 characters". */
export const charactersOver = (over: number): string => (over === 1 ? "1 character" : `${over.toLocaleString("en")} characters`);

/** Where the rest of a long text is read, and how long the whole is. */
export interface RestOfText {
  /** A door that asks who the reader is again on every read. */
  href: string;
  chars: number;
}

/**
 * A text as a page is first served it: whole when it is short, else its opening and where the rest is. `text` may be the
 * first FOLDED_FROM characters alone, as the database hands them over, with `chars` the length of the whole.
 */
export function servedText(text: string, chars: number, href: string): { body: string; rest?: RestOfText } {
  return chars > FOLDED_FROM ? { body: openingOf(text), rest: { href, chars } } : { body: text };
}

/** The first lines of a long text, whole words only, ending in an ellipsis so nobody takes them for all of it. */
export function openingOf(text: string): string {
  let taken = 0;
  const kept: string[] = [];
  for (const line of text.slice(0, OPENING_CHARS + 1).split("\n")) {
    if (line.trim() && ++taken > OPENING_LINES) break;
    kept.push(line);
  }
  const lines = kept.join("\n");
  let end = lines.length;
  if (end > OPENING_CHARS) {
    // Back to the end of the last whole word; one unbroken run of letters has none, and is cut where it stands.
    end = OPENING_CHARS;
    while (end > 0 && /\S/.test(lines[end]!)) end--;
    if (end === 0) end = OPENING_CHARS;
  }
  // Never through a letter made of two halves (an emoji).
  if (/[\uD800-\uDBFF]/.test(lines[end - 1] ?? "")) end--;
  return `${lines.slice(0, end).trimEnd()}…`;
}

/** About how much talk so many characters hold, as a person says it: minutes, to the five from ten on, then half hours. */
export function talkLength(chars: number): { minutes?: number; hours?: number } {
  const minutes = chars / TALK_CHARS_PER_MINUTE;
  if (minutes > 97) return { hours: Math.round(minutes / 30) / 2 };
  return { minutes: minutes < 10 ? Math.round(minutes) : Math.round(minutes / 5) * 5 };
}

/** About how many words a long text holds, to the hundred. */
export const aboutWords = (text: string): number => Math.round(text.trim().split(/\s+/).length / 100) * 100;

/**
 * WHO IS TALKING. A pasted call names its speakers at the start of a line ("Speaker 1:", "Them:", "[00:12] Ana:"). The
 * text comes back in `parts`, three to a speaker: what was said before, the line's indent and time, the name. Joined, they
 * are the text, character for character. `names` are the ones the page draws stronger: a name counts only when it speaks
 * twice or more, so a heading said once stays plain.
 */
export function speakersIn(text: string): { parts: string[]; names: Set<string> } {
  const parts = text.split(/^([ \t]*(?:[[(]?\d{1,2}(?::\d{2}){1,2}[\])]?[ \t]+)?)([^\s:][^:\n]{0,39}:)(?=\s|$)/m);
  const once = new Set<string>();
  const names = new Set<string>();
  for (let i = 2; i < parts.length; i += 3) (once.has(parts[i]!) ? names : once).add(parts[i]!);
  return { parts, names };
}
