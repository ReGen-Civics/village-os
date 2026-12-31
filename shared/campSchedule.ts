/**
 * THE CAMP'S WEEK AS ONE LIST, for the agent of whoever holds full access (the lead, 31 Dec 2026, going through the camp's
 * page: every time in the week changes). It reads the times as they stand, and sends them back beside the whole new
 * week: `was` and `now`. The approval card shows the new week and what goes away, and nothing is written unless `was` is
 * what stands there at that moment.
 *
 * WHAT IS HERE is what guests read of a time. WHAT IS NEVER HERE: its place (it may hold an address or a door code; a mark
 * stands for it, which says nothing of it and changes when it does), and anything of a guest's. A session placed in a time keeps its own title on the board, so a
 * time's title is always the hosts' words, and here it is only said that something is placed there.
 *
 * A TIME IS KNOWN BY ITS DAY, ITS START AND ITS TITLE. One in the new week that shares all three with one that stands is
 * that one: it keeps its place, its offer and what was written about it. Every other is new, and what is left over goes,
 * its place with it: the card says so before the Yes, and a place written since the list was read is a week that moved.
 * One that guests have put something in never goes and never moves here: a person does that.
 *
 * A time on a day the camp no longer has is on no page, so it is neither listed nor touched.
 */
import { BLOCK_KINDS, LIMITS, blockRefusal, byTime, clock, line, minutesOf, oneOf, prose, type BlockKind, type CampBlock, type Day } from "./camp";
import { saysNothing } from "./campTexts";

const FIELDS = ["day", "start", "end", "kind", "title", "titleEs", "text", "textEs"] as const;
/** How many times one week may hold here. */
export const TIMES_AT_ONCE = 80;

/** A time as the list says it, its hours as `HH:MM`. A write sends these fields, every one of them, and no other. */
export interface CampTime {
  day: Day;
  start: string;
  end: string;
  kind: BlockKind;
  title: string;
  titleEs: string;
  text: string;
  textEs: string;
}
type Time = Pick<CampBlock, (typeof FIELDS)[number]>;
/** A time that stands, as the list says it and as `was` sends it back. `placeMark` is empty when no place is written. */
export interface StandingTime extends CampTime {
  /** A guest's session is placed there. */
  hasOffer: boolean;
  placeMark: string;
}

/** Words as the schedule keeps them, never cut: one that is too long is said, and nothing is trimmed away unseen. */
const whole = (clean: typeof line, v: string): string => {
  const s = clean(v, Infinity);
  return saysNothing(s) ? "" : s;
};
const words = (t: Pick<Time, "title" | "titleEs" | "text" | "textEs">) => ({ title: whole(line, t.title), titleEs: whole(line, t.titleEs), text: whole(prose, t.text), textEs: whole(prose, t.textEs) });
const hour = (min: number): string => clock(min).padStart(5, "0");

/** A time with the two things it is compared by: all it says, and the day, the start and the title it is known by. */
interface Known {
  time: Time;
  all: string;
  name: string;
}
const known = (time: Time): Known => ({ time, all: JSON.stringify(FIELDS.map((k) => time[k])), name: JSON.stringify([time.day, time.start, time.title]) });
const alike = (a: readonly Known[], b: readonly Known[]): boolean => a.length === b.length && a.map((x) => x.all).sort().join() === b.map((x) => x.all).sort().join();

const seal = (all: string, hasOffer: boolean, placeMark: string): string => JSON.stringify([all, hasOffer, placeMark]);

const standing = (blocks: readonly CampBlock[], days: readonly Day[]) => blocks.filter((b) => days.includes(b.day)).sort(byTime).map((block) => ({ block, ...known({ day: block.day, start: block.start, end: block.end, kind: block.kind, ...words(block) }) }));

/** The week as it stands. `markOf` gives a place's mark (server/lib/camp.ts), and is not asked when there is none. */
export function campSchedule(blocks: readonly CampBlock[], days: readonly Day[], markOf: (b: CampBlock) => string): StandingTime[] {
  return standing(blocks, days).map(({ block, time }) => ({ ...time, start: hour(time.start), end: hour(time.end), hasOffer: block.offerId !== null, placeMark: block.place ? markOf(block) : "" }));
}

/** What stands in the way, and where: the day and the hour, or for a field the list and the place in it. */
export type ScheduleRefusal = { code: "shape" | "many" | "field" | "moved" | "day" | "time" | "title" | "long" | "twice" | "held"; when: string };
export interface SchedulePlan {
  /** Every time to write: over the one that stands, or new when there is none. */
  save: { before: CampBlock | null; time: Time }[];
  drop: CampBlock[];
  /** How many stay exactly as they are. */
  kept: number;
}

/** One sent time, its words cleaned and its hours read, or null when a field is missing, unknown or of another kind. */
function read(v: unknown): Time | null {
  const t = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (Object.keys(t).length !== FIELDS.length || !FIELDS.every((k) => typeof t[k] === "string") || !oneOf(BLOCK_KINDS, t.kind)) return null;
  const s = t as unknown as CampTime;
  // An hour nobody can read is no minute, so the schedule's own rule refuses it.
  return { day: s.day, start: minutesOf(s.start) ?? -1, end: minutesOf(s.end) ?? -1, kind: s.kind, ...words(s) };
}

/**
 * What a caller sent against the week as it stands: what to write and what to drop, or the first thing wrong with it.
 * Nothing is taken in part. `hung` holds the ids of the times guests have written about. Pure.
 */
export function readSchedule(sent: unknown, blocks: readonly CampBlock[], days: readonly Day[], hung: ReadonlySet<string>, markOf: (b: CampBlock) => string): { ok: true; plan: SchedulePlan } | { ok: false; refusal: ScheduleRefusal } {
  const no = (code: ScheduleRefusal["code"], when = "") => ({ ok: false as const, refusal: { code, when: when.slice(0, 60) } });
  const at = (t: Pick<Time, "day" | "start">) => `${t.day} ${t.start < 0 ? "" : clock(t.start)}`.trim();
  const b = (sent && typeof sent === "object" ? sent : {}) as Record<string, unknown>;
  // An empty week is a person's to make, as an empty text is.
  if (Object.keys(b).sort().join() !== "now,was" || !Array.isArray(b.was) || !Array.isArray(b.now) || b.now.length === 0) return no("shape");
  if (b.now.length > TIMES_AT_ONCE) return no("many");
  const was: string[] = [];
  for (const one of b.was as unknown[]) {
    const { hasOffer, placeMark, ...rest } = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    const t = read(rest);
    if (!t || typeof hasOffer !== "boolean" || typeof placeMark !== "string") return no("field", `was ${was.length + 1}`);
    was.push(seal(known(t).all, hasOffer, placeMark));
  }
  const now: Known[] = [];
  for (const one of b.now as unknown[]) {
    const t = read(one);
    if (!t) return no("field", `now ${now.length + 1}`);
    now.push(known(t));
  }
  const stands = standing(blocks, days);
  const is = stands.map((x) => seal(x.all, x.block.offerId !== null, x.block.place ? markOf(x.block) : ""));
  if (was.sort().join() !== is.sort().join()) return no("moved");
  for (const { time: t } of now) {
    const bad = blockRefusal(t, days);
    if (bad) return no(bad, at(t));
    if ([t.title, t.titleEs].some((x) => x.length > LIMITS.title) || [t.text, t.textEs].some((x) => x.length > LIMITS.text)) return no("long", at(t));
  }
  const save: SchedulePlan["save"] = [];
  const stay = new Set<CampBlock>();
  let kept = 0;
  for (const t of now) {
    const [mine, theirs] = [now.filter((x) => x.name === t.name), stands.filter((x) => x.name === t.name)];
    // Two that share a day, a start and a title can't be told apart: two open times side by side, say, in two places.
    // Both stay as they are beside a change to the rest of the week, or both go. Anything else a person does.
    if (Math.max(mine.length, theirs.length) > 1 && !alike(mine, theirs)) return no("twice", at(t.time));
    const before = theirs.find((x) => x.all === t.all) ?? theirs[0];
    for (const x of theirs) stay.add(x.block);
    if (before?.all === t.all) kept++;
    else save.push({ before: before?.block ?? null, time: t.time });
  }
  const drop = stands.map((x) => x.block).filter((x) => !stay.has(x));
  // A session is placed in an open time only, so a time that holds one stays open.
  const taken = drop.find((x) => x.offerId || hung.has(x.id)) ?? save.find((x) => x.before?.offerId && x.time.kind !== x.before.kind)?.before;
  if (taken) return no("held", at(taken));
  return { ok: true, plan: { save, drop, kept } };
}

/** A time by the name a person knows it by. */
export const timeName = (b: Pick<CampBlock, "day" | "start" | "title">): string => `${b.day} ${clock(b.start)} ${b.title}`;
