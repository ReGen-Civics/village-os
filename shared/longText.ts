/**
 * A WHOLE CONVERSATION IN ONE NOTE OR ONE COMMENT (the lead, 23 Dec 2026).
 *
 * One rule for the two boxes a team writes in about an applicant: a conversation's notes (shared/conversationNotes.ts)
 * and the comments on a Gate card (shared/gateCards.ts). The page, the doors, the connector and the guide all read it.
 *
 *   - IT HOLDS A WHOLE CALL. 200,000 characters, about three hours of talk. As JSON it stays well inside the server's
 *     1 MB limit on a request, whatever the language (longText.test.ts measures it).
 *   - NOTHING IS CUT IN SILENCE. A browser cuts a paste at `maxLength` and says nothing, so neither box carries one.
 *     Past the limit the box keeps every word, says how far over it is and holds the save; the server refuses in words.
 *   - READ BACK, a long one is served as its opening and its length. The rest waits behind a door that asks who the
 *     reader is again, so a page with three whole calls on it stays small.
 *
 * PURE: no clock, no pool, no browser. It imports nothing.
 */

/** The longest note or comment, in characters. */
export const LONG_TEXT_MAX = 200_000;

/**
 * From this many characters a text is long: two screens of a phone. While somebody writes, its length is said in words
 * and minutes; read back, it is folded to its opening. A shorter one is drawn whole, with no count.
 */
export const LONG_TEXT_FROM = 3_000;

/** A long text's opening, as it is first drawn: enough to know which call it is, a third of a phone's screen at most. */
export const OPENING_CHARS = 320;
export const OPENING_LINES = 4;

/** About how many characters a minute of talk writes, names included: the application's own measure (shared/applyLimits.ts). */
export const TALK_CHARS_PER_MINUTE = 1_050;

export type ReadText = { ok: true; body: string } | { ok: false; error: "empty" } | { ok: false; error: "too_long"; over: number };

/** A text as a form sent it: its ends trimmed, one kind of line break, and never shortened. */
export function readLongText(raw: unknown): ReadText {
  const body = typeof raw === "string" ? raw.replace(/\r\n?/g, "\n").trim() : "";
  if (!body) return { ok: false, error: "empty" };
  const over = body.length - LONG_TEXT_MAX;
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
 * first LONG_TEXT_FROM characters alone, as the database hands them over, with `chars` the length of the whole.
 */
export function servedText(text: string, chars: number, href: string): { body: string; rest?: RestOfText } {
  return chars > LONG_TEXT_FROM ? { body: openingOf(text), rest: { href, chars } } : { body: text };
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

/** About how much talk so many characters hold, as a person says it: minutes, then half hours from about 100 minutes. */
export function talkLength(chars: number): { unit: "minutes" | "hours"; n: number } {
  const minutes = Math.max(1, chars / TALK_CHARS_PER_MINUTE);
  if (minutes < 10) return { unit: "minutes", n: Math.round(minutes) };
  if (minutes < 97.5) return { unit: "minutes", n: Math.round(minutes / 5) * 5 };
  return { unit: "hours", n: Math.round(minutes / 30) / 2 };
}

/** About how many words a text holds: to the hundred, or to the fifty under a thousand. */
export function aboutWords(text: string): number {
  let words = 0;
  const run = /\S+/g;
  while (run.test(text)) words++;
  return words < 1_000 ? Math.round(words / 50) * 50 : Math.round(words / 100) * 100;
}

/**
 * WHO IS TALKING. A pasted call names its speakers at the start of a line ("Speaker 1:", "Them:", "[00:12] Ana:"). The
 * text comes back in pieces, the names marked so the page can draw them stronger. A name counts only when it speaks twice
 * or more, so a heading said once stays plain. Joined, the pieces are the text, character for character.
 */
export function speakersIn(text: string): Array<{ text: string; name?: true }> {
  const at = /^([ \t]*(?:[[(]?\d{1,2}(?::\d{2}){1,2}[\])]?[ \t]+)?)([^\s:][^:\n]{0,39}:)(?=\s|$)/gm;
  const found = Array.from(text.matchAll(at), (m) => ({ from: m.index + m[1]!.length, name: m[2]! }));
  const times = new Map<string, number>();
  for (const f of found) times.set(f.name, (times.get(f.name) ?? 0) + 1);
  const out: Array<{ text: string; name?: true }> = [];
  let done = 0;
  for (const f of found) {
    if (times.get(f.name)! < 2) continue;
    if (f.from > done) out.push({ text: text.slice(done, f.from) });
    out.push({ text: f.name, name: true });
    done = f.from + f.name.length;
  }
  if (done < text.length) out.push({ text: text.slice(done) });
  return out;
}
