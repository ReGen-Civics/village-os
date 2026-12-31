/**
 * THE CAMP'S WORDS, ONE BY ONE, for the agent of whoever holds full access (the lead, 31 Dec 2026: "You need to be able
 * to update the text in the camp"). Each text has a place with a plain name. A change says the place, what stands there
 * (`was`) and what it should say (`now`), so the approval card shows both, and nothing is written over words that moved.
 *
 * WHAT IS HERE is what guests read, and the invitation's own words. WHAT IS NEVER HERE: dates and times, who to call,
 * where replies go, the hosts' notice and steps, who reaches out, a place (it may hold an address or a door code), an
 * answer guests don't see, and anything about a person. The list is closed: `campTexts.test.ts` names every field left out.
 */
import { clock, mergeWords, line, prose, LIMITS, type CampAnswer, type CampBlock, type CampDayPlan, type CampDeskWords, type CampWords, type Day } from "./camp";

const PAGE = ["doorLine", "purpose", "purposeEs", "about", "aboutEs", "expect", "expectEs", "host", "hostEs"] as const satisfies readonly (keyof CampWords)[];
const INVITE = ["subject", "message", "shortText"] as const satisfies readonly (keyof CampDeskWords)[];
const TIME = ["title", "titleEs", "text", "textEs"] as const satisfies readonly (keyof CampBlock)[];
const ANSWER = ["textEs", "answer", "answerEs"] as const satisfies readonly (keyof CampAnswer)[];

export interface CampOfWords {
  title: string;
  words: CampWords;
  desk: CampDeskWords;
  days: readonly Day[];
  plan: readonly CampDayPlan[];
  blocks: readonly CampBlock[];
  answers: readonly CampAnswer[];
}

export type TextHome =
  | { in: "title" }
  | { in: "words"; key: (typeof PAGE)[number] }
  | { in: "desk"; key: (typeof INVITE)[number] }
  | { in: "day"; day: Day; key: "text" | "textEs" }
  | { in: "time"; id: string; key: (typeof TIME)[number] }
  | { in: "answer"; id: string; key: (typeof ANSWER)[number] };

export interface CampText {
  where: string;
  value: string;
  home: TextHome;
  /** The text as this place keeps it: its line breaks, its trimming and its length. */
  clean(v: unknown): string;
}

/** Every text an agent may read and change, each under one name. Two times or two questions that share a name have none, so a change never lands on the wrong one. */
export function campTexts(c: CampOfWords): CampText[] {
  const all: CampText[] = [{ where: "title", value: c.title, home: { in: "title" }, clean: (v) => line(v, 160) }];
  const word = (k: keyof CampWords) => (v: unknown) => String(mergeWords(c.words, { [k]: v })[k]);
  const invite = (k: (typeof INVITE)[number]) => (v: unknown) => String(mergeWords(c.desk, { [k]: v })[k]);
  for (const key of PAGE) all.push({ where: `page.${key}`, value: c.words[key], home: { in: "words", key }, clean: word(key) });
  for (const key of INVITE) all.push({ where: `invitation.${key}`, value: c.desk[key], home: { in: "desk", key }, clean: invite(key) });
  for (const day of c.days) for (const key of ["text", "textEs"] as const) all.push({ where: `day ${day}.${key}`, value: c.plan.find((p) => p.day === day)?.[key] ?? "", home: { in: "day", day, key }, clean: (v) => prose(v, LIMITS.text) });
  for (const b of c.blocks) for (const key of TIME) all.push({ where: `time ${b.day} ${clock(b.start)}.${key}`, value: b[key], home: { in: "time", id: b.id, key }, clean: (v) => (key === "text" || key === "textEs" ? prose(v, LIMITS.text) : line(v, LIMITS.title)) });
  for (const a of c.answers.filter((x) => x.shown)) for (const key of ANSWER) all.push({ where: `answer ${a.text}.${key}`, value: a[key], home: { in: "answer", id: a.id, key }, clean: (v) => (key === "textEs" ? line(v, LIMITS.short) : prose(v, LIMITS.text)) });
  const named = new Map<string, number>();
  for (const x of all) named.set(x.where, (named.get(x.where) ?? 0) + 1);
  return all.filter((x) => named.get(x.where) === 1);
}

export interface TextChange {
  where: string;
  home: TextHome;
  now: string;
}
export type TextRefusal = { code: "none" | "unknown" | "moved" | "empty" | "long"; where: string };
/** How many texts one change may hold. */
export const TEXTS_AT_ONCE = 40;

/**
 * The other language's text beside each changed one, where it holds words and the list leaves it alone: the page would
 * now say two things. The answer names them, so nobody publishes half (docs/modules/camp.md).
 */
export function otherLanguageLeft(changes: readonly { where: string }[], texts: readonly CampText[]): string[] {
  const changed = new Set(changes.map((c) => c.where));
  const left = changes.map((c) => (c.where.endsWith("Es") ? c.where.slice(0, -2) : `${c.where}Es`)).filter((w) => !changed.has(w) && texts.some((x) => x.where === w && x.value));
  return left.filter((w, i) => left.indexOf(w) === i);
}

/** A caller's list against the texts as they stand: every change, or the first thing wrong with it. Nothing is taken in part. Pure. */
export function readTextChanges(sent: unknown, texts: readonly CampText[]): { ok: true; changes: TextChange[] } | { ok: false; refusal: TextRefusal } {
  const no = (code: TextRefusal["code"], where = "") => ({ ok: false as const, refusal: { code, where: where.slice(0, 200) } });
  if (!Array.isArray(sent) || sent.length === 0 || sent.length > TEXTS_AT_ONCE) return no("none");
  const changes: TextChange[] = [];
  const seen = new Set<string>();
  for (const one of sent) {
    const c = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    const where = typeof c.where === "string" ? c.where : "";
    const text = texts.find((x) => x.where === where);
    if (!text || seen.has(where) || Object.keys(c).some((k) => !["where", "was", "now"].includes(k))) return no("unknown", where);
    seen.add(where);
    if (typeof c.was !== "string" || text.clean(c.was) !== text.value) return no("moved", where);
    const now = text.clean(c.now);
    if (!now) return no("empty", where);
    // Cut to fit, it would not say what the approval showed.
    if (text.clean(`${String(c.now).trim()}x`) === now) return no("long", where);
    changes.push({ where, home: text.home, now });
  }
  return { ok: true, changes };
}
