/**
 * THE CAMP'S WORDS, ONE BY ONE, for the agent of whoever holds full access (the lead, 31 Dec 2026: "You need to be able
 * to update the text in the camp"). Each text has a place with a plain name. A change says the place, what stands there
 * (`was`) and what it should say (`now`), so the approval card shows both, and nothing is written over words that moved.
 *
 * WHAT IS HERE is what guests read, and the invitation's own words. WHAT IS NEVER HERE: dates and times, who to call,
 * where replies go, the hosts' notice and steps, who reaches out, a place (it may hold an address or a door code), an
 * answer guests don't see, and anything about a person. The list is closed: `campTexts.test.ts` names every field left out.
 */
import { clock, line, prose, wordRule, LIMITS, type CampAnswer, type CampBlock, type CampDayPlan, type CampDeskWords, type CampWords, type Day } from "./camp";

const PAGE = ["doorLine", "purpose", "purposeEs", "about", "aboutEs", "expect", "expectEs", "host", "hostEs", "pictures"] as const satisfies readonly (keyof CampWords)[];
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
  /** Keeps its line breaks, or stands on one line. */
  long: boolean;
  max: number;
}

function everyText(c: CampOfWords): CampText[] {
  const all: CampText[] = [{ where: "title", value: c.title, home: { in: "title" }, long: false, max: 160 }];
  for (const key of PAGE) all.push({ where: `page.${key}`, value: c.words[key], home: { in: "words", key }, ...wordRule(key) });
  for (const key of INVITE) all.push({ where: `invitation.${key}`, value: c.desk[key], home: { in: "desk", key }, ...wordRule(key) });
  const body = { long: true, max: LIMITS.text };
  for (const day of c.days) for (const key of ["text", "textEs"] as const) all.push({ where: `day ${day}.${key}`, value: c.plan.find((p) => p.day === day)?.[key] ?? "", home: { in: "day", day, key }, ...body });
  // A time carries its title in its name: two times that change places while an approval waits then answer to neither name.
  for (const b of c.blocks.filter((x) => c.days.includes(x.day))) for (const key of TIME) all.push({ where: `time ${b.day} ${clock(b.start)} ${b.title}.${key}`, value: b[key], home: { in: "time", id: b.id, key }, ...(key === "text" || key === "textEs" ? body : { long: false, max: LIMITS.title }) });
  for (const a of c.answers.filter((x) => x.shown)) for (const key of ANSWER) all.push({ where: `answer ${a.text}.${key}`, value: a[key], home: { in: "answer", id: a.id, key }, ...(key === "textEs" ? { long: false, max: LIMITS.short } : body) });
  return all;
}

/** Every text an agent may read and change, each under one name, and the names two texts share: those a person changes, so a change never lands on the wrong one. */
export function campTexts(c: CampOfWords): { texts: CampText[]; shared: string[] } {
  const all = everyText(c);
  const named = new Map<string, number>();
  for (const x of all) named.set(x.where, (named.get(x.where) ?? 0) + 1);
  return { texts: all.filter((x) => named.get(x.where) === 1), shared: Array.from(named.keys()).filter((k) => named.get(k)! > 1) };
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

/** A text cleaned as its place keeps it, and never cut: what differs or runs too long is said, and nothing is trimmed away unseen. */
const whole = (x: CampText, v: unknown): string => (x.long ? prose : line)(v, Infinity);
/** Characters that draw nothing: a text made of them alone is an empty text. */
export const UNSEEN = /[\s\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0]/g;
export const saysNothing = (s: string): boolean => !s.replace(UNSEEN, "");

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
    if (typeof c.was !== "string" || whole(text, c.was) !== whole(text, text.value)) return no("moved", where);
    const now = whole(text, c.now);
    if (saysNothing(now)) return no("empty", where);
    if (now.length > text.max) return no("long", where);
    changes.push({ where, home: text.home, now });
  }
  return { ok: true, changes };
}
