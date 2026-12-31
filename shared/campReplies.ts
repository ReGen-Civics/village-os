/**
 * ANSWERS GUESTS GAVE BY EMAIL, as one list, for the agent of whoever holds full access (the lead, 31 Dec 2026: the
 * answers in the hosts' inbox reach the camp's list). Each says a name, coming or can't come, and the days.
 *
 * NOTHING ELSE FITS IN IT, on purpose: an email may say what somebody eats, how they are or what they can pay, and here
 * none of that has anywhere to go. The approval card reads the same list (client/src/components/governance/work), so
 * what it draws is all there is.
 *
 * IT ONLY FILLS WHAT IS EMPTY. Whose answer it is, and who already has one, the route decides with the list held
 * (`PUT /api/camp/desk/replies`, server/routes/camp.ts).
 */
import { LIMITS, isDay, line, type Day } from "./camp";

/** How many answers one list may hold. */
export const REPLIES_AT_ONCE = 40;

export interface EmailReply {
  name: string;
  /** Coming, on the days it names, or not coming, with none. */
  reply: "coming" | "cant";
  days: Day[];
}

function isReply(v: unknown): v is EmailReply {
  if (!v || typeof v !== "object" || Object.keys(v).sort().join() !== "days,name,reply") return false;
  const { name, reply, days } = v as Record<string, unknown>;
  const long = line(name, Infinity).length;
  return long > 0 && long <= LIMITS.name && Array.isArray(days) && days.every(isDay) && new Set(days).size === days.length && reply === (days.length ? "coming" : "cant");
}

/** What was sent, when it is such a list and nothing beside it, or null. */
export function emailReplies(sent: unknown): EmailReply[] | null {
  const all = sent && typeof sent === "object" && Object.keys(sent).join() === "replies" ? (sent as { replies: unknown }).replies : null;
  return Array.isArray(all) && all.length > 0 && all.length <= REPLIES_AT_ONCE && all.every(isReply) ? all : null;
}

/** A name as the camp compares two: cleaned, and with no regard to capitals. */
export const nameKey = (name: string): string => line(name, LIMITS.name).toLowerCase();

/** What stands in the way, and in which answer, counted from 1. */
export type RepliesRefusal = { code: "shape" | "day" | "twice"; n: number };

/** The list against the camp's days: all of it, or the first thing wrong with it. Pure. */
export function readReplies(sent: unknown, days: readonly Day[]): { ok: true; replies: EmailReply[] } | { ok: false; refusal: RepliesRefusal } {
  const no = (code: RepliesRefusal["code"], at = -1) => ({ ok: false as const, refusal: { code, n: at + 1 } });
  const replies = emailReplies(sent);
  if (!replies) return no("shape");
  const day = replies.findIndex((r) => !r.days.every((d) => days.includes(d)));
  if (day >= 0) return no("day", day);
  const names = replies.map((r) => nameKey(r.name));
  const twice = names.findIndex((x, i) => names.indexOf(x) !== i);
  return twice >= 0 ? no("twice", twice) : { ok: true, replies };
}
