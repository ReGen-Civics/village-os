/**
 * THE CAMP: an invited gathering of several days that its guests shape together.
 *
 * Two places read this contract. `/camp` is the guests' page: what the camp is for, the days, the
 * schedule as it grows, offers and asks, words to the hosts, and what each session leaves behind.
 * `/camp/admin` is the desk its team plans on: who to invite, the votes and the decision, who reaches
 * out, what was sent, and the days people can come.
 *
 * WHO A GUEST IS. A row on the desk's list with a yes. They come in by their own private link, by a
 * code sent to the address on the list, or by being signed in with that same address, proved. Nobody
 * needs an account. Typing an address never opens the page by itself.
 *
 * THE OPEN LINK. While a host keeps one open, whoever has it can put themselves on the list: a first name, an
 * address, and the code sent there (server/routes/camp.ts). It is off until a host opens it.
 *
 * WHAT A GUEST NEVER SEES. The votes, the decisions, who else was considered, the role anybody is
 * being asked about, anybody's address, and anything a guest told only the hosts. `server/lib/camp.ts`
 * builds the guest's view from an allow-list, and server/routes/camp.test.ts reads every key of it.
 *
 * THE SCHEDULE is made of blocks. A `held` block is fixed by the hosts, a `meal` is a meal, and an
 * `open` block waits for its guests: they offer something for that time, others say they would come,
 * and a host places it. Interest is shown as a number beside an offer and orders nothing.
 *
 * Pure and isomorphic: no clock is read here and nothing is fetched.
 */

import type { CampReach } from "./campContact";
import type { CampPicture } from "./campPictures";
import type { EntranceBackdrop } from "./entrance";

export const CAMP_MODULE = "camp";
export const CAMP_PATH = "/camp";
export const CAMP_DESK_PATH = "/camp/admin";

/** What a guest's private link carries, after the `#`: a browser never sends that part, so no server's log can hold a key. */
export const CAMP_KEY_PARAM = "k";
/** What the camp's one open link carries, after the `#` for the same reason. */
export const CAMP_JOIN_PARAM = "join";
/** Who a person was invited by when they came by the open link. It stands where a member's id would, so the desk can say so. */
export const OPEN_LINK = "open-link";
/** How many people on a list may have come by its open link. */
export const JOIN_MOST = 60;
export const CAMP_COOKIE = "vos_camp";
export const CAMP_ASK_COOKIE = "vos_camp_ask";
/** How long a device stays let in, and how long a private link works. */
export const CAMP_PASS_DAYS = 90;
export const CAMP_LINK_DAYS = 120;
export const CAMP_CODE_MINUTES = 20;
export const CAMP_CODE_TRIES = 5;
/** Practical answers (food, rides, who comes along, a phone number) are cleared this long after the last day. */
export const CAMP_FORGET_DAYS = 30;
/** The guest list itself, with its votes, decisions and notes, and words written to the hosts only, go this long after the last day. */
export const CAMP_CLEAR_DAYS = 90;
/** How far ahead a camp may be set. A mistyped year would otherwise put off the day its guest list is cleared. */
export const CAMP_AHEAD_DAYS = 730;
/** The longest camp the page draws. */
export const CAMP_MAX_DAYS = 14;
/** The page asks whether anything changed this often while it is open. */
export const CAMP_POLL_MS = 8000;

export const LIMITS = {
  name: 120,
  role: 160,
  note: 600,
  title: 140,
  text: 1200,
  long: 6000,
  place: 120,
  short: 240,
  people: 400,
  offersEach: 12,
  feedbackEach: 40,
  harvestEach: 20,
} as const;

// ── Vocabularies ────────────────────────────────────────────────────────────

export const GROUPS = ["core", "first", "next", "suggested", "neighbours"] as const;
export type CampGroup = (typeof GROUPS)[number];

export const DECISIONS = ["", "invite", "wait", "no"] as const;
export type CampDecision = (typeof DECISIONS)[number];

export const VOTES = ["up", "down", "out"] as const;
export type CampVote = (typeof VOTES)[number];

export const REPLIES = ["", "coming", "cant"] as const;
export type CampReply = (typeof REPLIES)[number];

export const PROPOSALS = ["", "promised", "received", "agreed", "na"] as const;
export type CampProposal = (typeof PROPOSALS)[number];

export const SLEEPING = ["", "own_tent", "our_tent", "own_place"] as const;
export type CampSleeping = (typeof SLEEPING)[number];

export const RIDES = ["", "none", "need", "offer"] as const;
export type CampRide = (typeof RIDES)[number];

export const PHOTOS = ["", "yes", "ask", "no"] as const;
export type CampPhotos = (typeof PHOTOS)[number];

export const BLOCK_KINDS = ["held", "open", "meal"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export const OFFER_KINDS = ["offer", "ask"] as const;
export type OfferKind = (typeof OFFER_KINDS)[number];

export const OFFER_STATES = ["open", "placed", "merged"] as const;
export type OfferState = (typeof OFFER_STATES)[number];

export const oneOf = <T extends string>(all: readonly T[], v: unknown): v is T => typeof v === "string" && (all as readonly string[]).includes(v);

// ── Days ────────────────────────────────────────────────────────────────────

/** A civil date, `2027-01-25`. Never an instant: a camp day is the same day wherever it is read. */
export type Day = string;

export function isDay(v: unknown): v is Day {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

export function addDays(day: Day, n: number): Day {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Every day from the first to the last, or none when the dates make no camp. */
export function daysOf(startsOn: Day, endsOn: Day): Day[] {
  if (!isDay(startsOn) || !isDay(endsOn) || endsOn < startsOn) return [];
  const out: Day[] = [];
  for (let d = startsOn; d <= endsOn && out.length < CAMP_MAX_DAYS; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The days a person named that this camp really has, in order, each once. */
export function cleanDays(v: unknown, all: readonly Day[]): Day[] {
  if (!Array.isArray(v)) return [];
  const asked = new Set(v.filter((x): x is string => typeof x === "string"));
  return all.filter((d) => asked.has(d));
}

// ── The core days ───────────────────────────────────────────────────────────

/** How many days running the core of a camp is. A shorter camp is all core. */
export const CORE_DAYS = 3;

export interface Coming {
  days: readonly Day[];
  seats: number;
}

export interface Run {
  /** The first day, which names the run. */
  from: Day;
  days: Day[];
  /** How many people can be there for every one of its days. */
  count: number;
}

export function runsOf(all: readonly Day[], coming: readonly Coming[]): Run[] {
  const size = Math.min(CORE_DAYS, all.length);
  if (size === 0) return [];
  const out: Run[] = [];
  for (let i = 0; i + size <= all.length; i++) {
    const days = all.slice(i, i + size);
    let count = 0;
    for (const p of coming) if (days.every((d) => p.days.includes(d))) count += p.seats;
    out.push({ from: days[0], days, count });
  }
  return out;
}

/** The runs most people can make. Empty while nobody has answered, or while every run stands level. */
export function bestRuns(runs: readonly Run[]): Run[] {
  const top = Math.max(0, ...runs.map((r) => r.count));
  if (top === 0) return [];
  const best = runs.filter((r) => r.count === top);
  return best.length === runs.length && runs.length > 1 ? [] : best;
}

export function perDay(all: readonly Day[], coming: readonly Coming[]): Record<Day, number> {
  const out: Record<Day, number> = {};
  for (const d of all) out[d] = coming.reduce((n, p) => n + (p.days.includes(d) ? p.seats : 0), 0);
  return out;
}

// ── A person on the desk ────────────────────────────────────────────────────

export interface CampPerson {
  id: string;
  name: string;
  /** What an invitation calls them, when it is something other than their first name. */
  greet: string;
  role: string;
  note: string;
  group: CampGroup;
  sort: number;
  seats: number;
  decision: CampDecision;
  decidedBy: string | null;
  decidedAt: string | null;
  proposal: CampProposal;
  lead: string;
  invited: boolean;
  invitedBy: string | null;
  invitedAt: string | null;
  emailed: boolean;
  emailedBy: string | null;
  emailedAt: string | null;
  /** An email was started for them and never confirmed, so nobody can say whether it went. */
  emailUnsure: boolean;
  kind: boolean;
  kindBy: string | null;
  kindAt: string | null;
  reply: CampReply;
  days: Day[];
  /** The days this person is asked for. Empty is every day. */
  invitedDays: Day[];
  /** Whether an address is on file. The address itself is a host's to read. */
  hasEmail: boolean;
  /** When the guest added the address through their private link, so a host can see it and undo it. Somebody who came by the open link proved theirs on the way in, and `invitedBy` says so. */
  emailAddedAt: string | null;
  openedAt: string | null;
}

/** What only a host reads about a guest. */
export interface CampPrivate {
  id: string;
  email: string;
  whatsapp: string;
  food: string;
  sleeping: CampSleeping;
  ride: CampRide;
  rideSeats: number;
  rideFrom: string;
  withCount: number;
  withNote: string;
  photos: CampPhotos;
  forHosts: string;
}

type Standing = Pick<CampPerson, "group" | "decision" | "reply">;

/** The core team holds a place without a vote. Everybody else needs the yes. */
export const isCore = (p: Pick<CampPerson, "group">): boolean => p.group === "core";
export const hasYes = (p: Pick<CampPerson, "group" | "decision">): boolean => (isCore(p) ? p.decision !== "no" && p.decision !== "wait" : p.decision === "invite");
export const isAside = (p: Standing): boolean => p.reply === "cant" || p.decision === "no" || p.decision === "wait";
export const isComing = (p: Pick<CampPerson, "reply">): boolean => p.reply === "coming";

/** Whether somebody put themselves on the list by the camp's open link. */
export const cameByLink = (p: Pick<CampPerson, "invitedBy">): boolean => p.invitedBy === OPEN_LINK;
/** Everything that asks a person to come has gone out. Whoever came by the open link needs no invitation. */
const isAsked = (p: Pick<CampPerson, "invited" | "invitedBy" | "emailed">): boolean => p.invited && (p.emailed || cameByLink(p));

/** Whether the guests' page opens for this person. */
export const mayEnter = (p: Pick<CampPerson, "group" | "decision">): boolean => hasYes(p);

export type NextStep = "coming_days" | "coming_open" | "cant" | "later_owed" | "later_done" | "no_owed" | "no_done" | "undecided_sent" | "waiting" | "email_next" | "personal_next" | "invite" | "decide";

/** Not being invited this time, and they know of the camp: somebody wrote to them or may have, they opened its page, or they answered. Only they are owed a kind reply: nobody is told no to something they never heard of (the lead, 31 Dec 2026). */
export const owedKindly = (p: Pick<CampPerson, "group" | "decision" | "reply" | "invited" | "emailed" | "emailUnsure" | "openedAt">): boolean => !isCore(p) && (p.decision === "no" || p.decision === "wait") && (p.invited || p.emailed || p.emailUnsure || !!p.openedAt || !!p.reply);

/** The one thing that is next for a person. */
export function nextStep(p: Pick<CampPerson, "group" | "decision" | "reply" | "days" | "kind" | "invited" | "invitedBy" | "emailed" | "emailUnsure" | "openedAt">): NextStep {
  if (p.reply === "cant") return "cant";
  if (isComing(p)) return p.days.length ? "coming_days" : "coming_open";
  const owed = owedKindly(p) && !p.kind;
  if (p.decision === "no") return owed ? "no_owed" : "no_done";
  if (p.decision === "wait") return owed ? "later_owed" : "later_done";
  if (p.invited || p.emailed) {
    if (!hasYes(p)) return "undecided_sent";
    if (isAsked(p)) return "waiting";
    return p.invited ? "email_next" : "personal_next";
  }
  return hasYes(p) ? "invite" : "decide";
}

export const DESK_STEPS = ["all", "vote", "decide", "invite", "reply", "kind"] as const;
export type DeskStep = (typeof DESK_STEPS)[number];

export function inStep(step: DeskStep, p: CampPerson, myVote: CampVote | ""): boolean {
  switch (step) {
    case "all":
      return true;
    case "vote":
      return !isCore(p) && !p.decision && !myVote;
    case "decide":
      return !isCore(p) && !p.decision;
    case "invite":
      return hasYes(p) && !p.reply && !isAsked(p);
    case "reply":
      return p.reply ? isComing(p) && p.days.length === 0 : p.invited || p.emailed;
    case "kind":
      return owedKindly(p) && !p.kind;
  }
}

export interface Totals {
  total: number;
  coming: number;
  waiting: number;
  toInvite: number;
  /** Coming, with no days named yet. */
  daysOpen: number;
}

export function totalsOf(people: readonly Pick<CampPerson, "group" | "decision" | "reply" | "days" | "seats" | "invited" | "emailed">[]): Totals {
  const t: Totals = { total: 0, coming: 0, waiting: 0, toInvite: 0, daysOpen: 0 };
  for (const p of people) {
    if (isAside(p)) continue;
    if (isComing(p)) {
      t.coming += p.seats;
      if (p.days.length === 0) t.daysOpen += p.seats;
    } else if (p.invited || p.emailed) t.waiting += p.seats;
    else if (hasYes(p)) t.toInvite += p.seats;
  }
  t.total = t.coming + t.waiting + t.toInvite;
  return t;
}

/** How many people have to be coming before the guests' page says who is, so it never shows an empty room (the lead, 31 Dec 2026). */
export const WHO_FROM = 7;

export const comingOf = (people: readonly Pick<CampPerson, "group" | "decision" | "reply" | "days" | "seats">[]): Coming[] =>
  people.filter((p) => isComing(p) && !isAside(p)).map((p) => ({ days: p.days, seats: p.seats }));

// ── The words of a camp ─────────────────────────────────────────────────────

/** Everything a village writes about its camp. The Spanish of a field sits beside it and falls back to it. */
export interface CampWords {
  /** Said to somebody who is not let in yet: it names no date, no place and no guest. */
  doorLine: string;
  purpose: string;
  purposeEs: string;
  /** What each day is for, what is held and what is open, in the hosts' words. */
  about: string;
  aboutEs: string;
  /** What this is and is not yet: pay, roles, travel. */
  expect: string;
  expectEs: string;
  /** Who holds the camp, in one line. */
  host: string;
  hostEs: string;
  contact: string;
  /** The number the WhatsApp button writes to, and the addresses the email button does. Empty is no button (shared/campContact.ts). */
  whatsapp: string;
  email: string;
  place: string;
  /** A picture on each line, with its day (shared/campPictures.ts). */
  pictures: string;
}

export interface CampDeskWords {
  /** A line across the top of the desk. */
  notice: string;
  stepVote: string;
  stepDecide: string;
  stepInvite: string;
  stepReply: string;
  leads: string[];
  subject: string;
  message: string;
  shortText: string;
  /** Where a guest's reply to the invitation lands. Empty is the village's own sending address. */
  replyTo: string;
}

export const EMPTY_WORDS: CampWords = { doorLine: "", purpose: "", purposeEs: "", about: "", aboutEs: "", expect: "", expectEs: "", host: "", hostEs: "", contact: "", whatsapp: "", email: "", place: "", pictures: "" };
export const EMPTY_DESK_WORDS: CampDeskWords = { notice: "", stepVote: "", stepDecide: "", stepInvite: "", stepReply: "", leads: [], subject: "", message: "", shortText: "", replyTo: "" };

const LONG_WORDS: ReadonlySet<string> = new Set(["purpose", "purposeEs", "about", "aboutEs", "expect", "expectEs", "pictures", "message"]);

/** One line of text, trimmed and cut to a length. */
export const line = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Text with its own line breaks, trimmed and cut to a length. */
export const prose = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "");

/** How one of the camp's words is kept: with its line breaks or on one line, and how long it may be. */
export const wordRule = (k: string): { long: boolean; max: number } =>
  LONG_WORDS.has(k) ? { long: true, max: LIMITS.long } : k === "shortText" || k === "notice" ? { long: true, max: LIMITS.text } : { long: false, max: LIMITS.short };

/** The fields of `patch` that belong to `base`, cleaned; anything else a caller sends is dropped. */
export function mergeWords<T extends CampWords | CampDeskWords>(base: T, patch: unknown): T {
  const out = { ...base } as Record<string, unknown>;
  const p = patch && typeof patch === "object" ? (patch as Record<string, unknown>) : {};
  for (const k of Object.keys(base)) {
    if (!(k in p)) continue;
    if (k === "leads") {
      out[k] = Array.isArray(p[k]) ? Array.from(new Set((p[k] as unknown[]).map((x) => line(x, 40)).filter(Boolean))).slice(0, 12) : out[k];
      continue;
    }
    if (k === "replyTo") {
      out[k] = cleanAddress(p[k]);
      continue;
    }
    const { long, max } = wordRule(k);
    out[k] = (long ? prose : line)(p[k], max);
  }
  return out as unknown as T;
}

/** The reader's language of a field that has two. */
export const inLocale = (en: string, es: string, locale: string): string => (locale.toLowerCase().startsWith("es") && es ? es : en);

/** An invitation filled in for one person. A line that asks for a role is left out when none is being explored. */
export function fillMessage(template: string, p: Pick<CampPerson, "name" | "greet" | "role" | "proposal" | "lead">, link: string, from: string): string {
  const bare = !p.role || p.proposal === "na";
  return template
    .split("\n")
    .filter((l) => !(bare && l.includes("{role}")))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    // One pass, so a name or a role that itself holds "{link}" is written as it stands and never filled in.
    .replace(/\{(name|role|from|link)\}/g, (_, k: string) => (k === "name" ? p.greet || p.name.split(" ")[0] || p.name : k === "role" ? p.role : k === "from" ? p.lead || from : link));
}

// ── The schedule ────────────────────────────────────────────────────────────

export interface CampBlock {
  id: string;
  day: Day;
  /** Minutes after midnight, village time. */
  start: number;
  end: number;
  title: string;
  titleEs: string;
  text: string;
  textEs: string;
  place: string;
  kind: BlockKind;
  offerId: string | null;
}

export const isMinute = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 24 * 60;

/** `9:30` from minutes after midnight, on a 24-hour clock. */
export const clock = (min: number): string => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;

/** Minutes from a time field's `HH:MM`, or null. */
export function minutesOf(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const min = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && min <= 24 * 60 ? min : null;
}

export type BlockRefusal = "day" | "time" | "title";

export function blockRefusal(b: { day: unknown; start: unknown; end: unknown; title: unknown }, all: readonly Day[]): BlockRefusal | null {
  if (typeof b.day !== "string" || !all.includes(b.day)) return "day";
  if (!isMinute(b.start) || !isMinute(b.end) || b.end <= b.start) return "time";
  if (!line(b.title, LIMITS.title)) return "title";
  return null;
}

export const byTime = (a: Pick<CampBlock, "day" | "start" | "end" | "id">, b: Pick<CampBlock, "day" | "start" | "end" | "id">): number =>
  a.day.localeCompare(b.day) || a.start - b.start || a.end - b.end || a.id.localeCompare(b.id);

/** Blocks at the same time in the same named place, so a host sees the clash before the guests do. */
export function clashes(blocks: readonly CampBlock[]): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < blocks.length; i++)
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i];
      const b = blocks[j];
      if (a.day === b.day && a.place && a.place.toLowerCase() === b.place.toLowerCase() && a.start < b.end && b.start < a.end) out.push([a.id, b.id]);
    }
  return out;
}

export interface CampOffer {
  id: string;
  kind: OfferKind;
  title: string;
  text: string;
  /** How long it takes, in minutes. 0 is not said. */
  minutes: number;
  needs: string;
  /** The open block it was offered for, when it was. */
  forBlock: string | null;
  state: OfferState;
  mergedInto: string | null;
  /** Who offered it: a first name when they share theirs, else empty. */
  by: string;
  mine: boolean;
  /** How many would come, and whether the reader is one of them. */
  interest: number;
  interested: boolean;
  createdAt: string;
}

export interface CampFeedback {
  id: string;
  text: string;
  /** What it is about: the camp, or one block. */
  about: string;
  /** True when every guest may read it, false when it is for the hosts. */
  open: boolean;
  by: string;
  mine: boolean;
  answer: string;
  createdAt: string;
}

export interface CampHarvest {
  id: string;
  blockId: string;
  learned: string;
  needed: string;
  carried: string;
  by: string;
  mine: boolean;
  createdAt: string;
}

/** A question guests ask, and the one answer everybody gives. */
export interface CampAnswer {
  id: string;
  text: string;
  textEs: string;
  answer: string;
  answerEs: string;
  /** True when guests read it. The desk keeps the rest to itself. */
  shown: boolean;
  sort: number;
}

export interface CampDayPlan {
  day: Day;
  text: string;
  textEs: string;
}

/** What a guest says about themselves. */
export interface CampRsvp {
  reply: CampReply;
  days: Day[];
  shareName: boolean;
  sleeping: CampSleeping;
  ride: CampRide;
  rideSeats: number;
  rideFrom: string;
  withCount: number;
  withNote: string;
  food: string;
  photos: CampPhotos;
  whatsapp: string;
  forHosts: string;
}

export const EMPTY_RSVP: CampRsvp = { reply: "", days: [], shareName: false, sleeping: "", ride: "", rideSeats: 0, rideFrom: "", withCount: 0, withNote: "", food: "", photos: "", whatsapp: "", forHosts: "" };

const count = (v: unknown, max: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0);

/**
 * A guest's answer, cleaned against the days they are asked for. Naming a day is a yes; a no names none.
 *
 * `moreForHosts` adds a line under the words a guest already left the hosts, as they stand here, and changes no other
 * answer: somebody who can only come for a few hours says which, and nobody counts them as coming.
 */
export function cleanRsvp(v: unknown, allowed: readonly Day[], before: CampRsvp = EMPTY_RSVP): CampRsvp {
  const b = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const has = (k: string) => k in b;
  let reply = has("reply") ? (oneOf(REPLIES, b.reply) ? b.reply : before.reply) : before.reply;
  let days = has("days") ? cleanDays(b.days, allowed) : cleanDays(before.days, allowed);
  if (reply === "cant") days = [];
  else if (days.length > 0) reply = "coming";
  const forHosts = has("forHosts") ? prose(b.forHosts, LIMITS.text) : before.forHosts;
  const more = line(b.moreForHosts, LIMITS.short);
  return {
    reply,
    days,
    shareName: has("shareName") ? b.shareName === true : before.shareName,
    sleeping: has("sleeping") ? (oneOf(SLEEPING, b.sleeping) ? b.sleeping : "") : before.sleeping,
    ride: has("ride") ? (oneOf(RIDES, b.ride) ? b.ride : "") : before.ride,
    rideSeats: has("rideSeats") ? count(b.rideSeats, 20) : before.rideSeats,
    rideFrom: has("rideFrom") ? line(b.rideFrom, LIMITS.short) : before.rideFrom,
    withCount: has("withCount") ? count(b.withCount, 10) : before.withCount,
    withNote: has("withNote") ? line(b.withNote, LIMITS.short) : before.withNote,
    food: has("food") ? prose(b.food, LIMITS.note) : before.food,
    photos: has("photos") ? (oneOf(PHOTOS, b.photos) ? b.photos : "") : before.photos,
    whatsapp: has("whatsapp") ? line(b.whatsapp, 40) : before.whatsapp,
    forHosts: more ? prose(`${forHosts}\n${more}`, LIMITS.text) : forHosts,
  };
}

// ── What each reader is sent ────────────────────────────────────────────────

export interface CampDoor {
  title: string;
  line: string;
  inside: boolean;
  /** Whether this reader may open the desk. */
  desk: boolean;
  /** The village's own film of the land, the one behind its entrance, or null when it has set none. */
  film?: EntranceBackdrop | null;
}

export interface GuestView {
  rev: number;
  title: string;
  startsOn: Day;
  endsOn: Day;
  days: Day[];
  /** The days this guest is asked for. */
  mineDays: Day[];
  coreFrom: Day | null;
  timezone: string;
  words: CampWords;
  plan: CampDayPlan[];
  blocks: CampBlock[];
  offers: CampOffer[];
  feedback: CampFeedback[];
  harvest: CampHarvest[];
  answers: Pick<CampAnswer, "id" | "text" | "textEs" | "answer" | "answerEs">[];
  /** How many people are coming, once there are `WHO_FROM` of them. 0 until then, and the page says nothing of who comes. */
  confirmed: number;
  /** Guests who said their name may be shown: a first name and their days. Empty until `confirmed` says a number. */
  guests: { name: string; days: Day[] }[];
  pictures: CampPicture[];
  reach: CampReach;
  perDay: Record<Day, number>;
  runs: Run[];
  /** `hasEmail` is false for a guest the village has no address for: they came by their private link, and may add their own. */
  me: { name: string; seats: number; hasEmail: boolean; rsvp: CampRsvp; /** Where their own days open as a calendar file, once they are coming and while the camp is open to anybody: a link carries nobody's sign-in. */ calendar: string };
  /** False for a host who is looking in without being on the list: there is nothing of theirs to answer. */
  onList: boolean;
  /** True for a member who holds the camp: they place offers and shape the schedule. */
  host: boolean;
  desk: boolean;
}

export interface DeskView {
  rev: number;
  id: string;
  title: string;
  startsOn: Day;
  endsOn: Day;
  days: Day[];
  coreFrom: Day | null;
  timezone: string;
  words: CampWords;
  desk: CampDeskWords;
  people: CampPerson[];
  /** The people, added up: who is coming, how many can make each day, and each three days in a row. */
  totals: Totals;
  perDay: Record<Day, number>;
  runs: Run[];
  /** Every vote, by person and then by the member who gave it. */
  votes: Record<string, Record<string, CampVote>>;
  names: Record<string, string>;
  me: string;
  host: boolean;
  plan: CampDayPlan[];
  answers: CampAnswer[];
  blocks: CampBlock[];
  offers: CampOffer[];
  feedback: CampFeedback[];
  harvest: CampHarvest[];
  mailReady: boolean;
  /** Whether guests without an account can reach the page: the module is public. */
  guestsCanOpen: boolean;
  /** The camp's open link, for a host alone, and empty while it is closed. A planner's desk does not carry it. */
  openLink?: string;
}

// ── Bringing a list in ──────────────────────────────────────────────────────

export interface ImportRow {
  name: string;
  email: string;
  greet: string;
  role: string;
  note: string;
  group: CampGroup;
  seats: number;
  decision: CampDecision;
  proposal: CampProposal;
  lead: string;
  invited: boolean;
  emailed: boolean;
  reply: CampReply;
  days: Day[];
}

/** A pasted list: a JSON list of people, or one person a line as `name, email`. Rows with no name are dropped. */
export function readImport(raw: string, all: readonly Day[]): ImportRow[] {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  let rows: Record<string, unknown>[] = [];
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const j = JSON.parse(text) as unknown;
      const list = Array.isArray(j) ? j : (j as { people?: unknown }).people;
      rows = Array.isArray(list) ? list.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : [];
    } catch {
      return [];
    }
  } else {
    rows = text.split("\n").map((l) => {
      const parts = l.split(/[,\t;]/).map((x) => x.trim());
      const at = parts.findIndex((x) => x.includes("@"));
      return { name: parts.find((x, i) => i !== at && x) ?? "", email: at >= 0 ? parts[at] : "" };
    });
  }
  return rows
    .map((r) => ({
      name: line(r.name, LIMITS.name),
      email: cleanAddress(r.email),
      greet: line(r.greet, 60),
      role: line(r.role, LIMITS.role),
      note: prose(r.note, LIMITS.note),
      group: oneOf(GROUPS, r.group) ? r.group : ("first" as CampGroup),
      seats: Math.max(1, count(r.seats, 60)),
      decision: oneOf(DECISIONS, r.decision) ? r.decision : ("" as CampDecision),
      proposal: oneOf(PROPOSALS, r.proposal) ? r.proposal : ("" as CampProposal),
      lead: line(r.lead, 40),
      invited: r.invited === true,
      emailed: r.emailed === true,
      reply: oneOf(REPLIES, r.reply) ? r.reply : ("" as CampReply),
      days: cleanDays(r.days, all),
    }))
    .filter((r) => r.name)
    .slice(0, LIMITS.people);
}

/** An address worth writing to, lower-cased, or empty. */
export function cleanAddress(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length <= 254 && /^[^\s@<>",;:()[\]\\]+@[^\s@<>",;:()[\]\\]+\.[^\s@<>",;:()[\]\\]+$/.test(s) ? s.toLowerCase() : "";
}

/** What a camp file carries beside its people: words, the shape of the week, answers and a first schedule. */
export interface CampFile {
  words: Partial<CampWords>;
  desk: Partial<CampDeskWords>;
  plan: CampDayPlan[];
  answers: Omit<CampAnswer, "id" | "sort">[];
  blocks: Omit<CampBlock, "id" | "offerId">[];
}

/**
 * A camp written down somewhere else, as one JSON object. Everything is cleaned the way the desk's own forms clean
 * it, and a time the schedule could not hold is left out. Null when the text is a plain list of people.
 */
export function readCampFile(raw: string, all: readonly Day[]): CampFile | null {
  if (!String(raw ?? "").trim().startsWith("{")) return null;
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, 200) : []);
  const said = <T extends CampWords | CampDeskWords>(empty: T, v: unknown): Partial<T> => Object.fromEntries(Object.entries(mergeWords(empty, v)).filter(([, x]) => (Array.isArray(x) ? x.length > 0 : !!x))) as Partial<T>;
  return {
    words: said(EMPTY_WORDS, j.words),
    desk: said(EMPTY_DESK_WORDS, j.desk),
    plan: list(j.plan)
      .map((d) => ({ day: String(d.day ?? ""), text: prose(d.text, LIMITS.text), textEs: prose(d.textEs, LIMITS.text) }))
      .filter((d) => all.includes(d.day) && (d.text || d.textEs)),
    answers: list(j.answers)
      .map((a) => ({ text: line(a.text, LIMITS.short), textEs: line(a.textEs, LIMITS.short), answer: prose(a.answer, LIMITS.text), answerEs: prose(a.answerEs, LIMITS.text), shown: a.shown === true }))
      .filter((a) => a.text),
    blocks: list(j.blocks)
      .map((b) => ({
        day: String(b.day ?? ""),
        start: (minutesOf(b.start) ?? b.start) as number,
        end: (minutesOf(b.end) ?? b.end) as number,
        title: line(b.title, LIMITS.title),
        titleEs: line(b.titleEs, LIMITS.title),
        text: prose(b.text, LIMITS.text),
        textEs: prose(b.textEs, LIMITS.text),
        place: line(b.place, LIMITS.place),
        kind: oneOf(BLOCK_KINDS, b.kind) ? b.kind : ("held" as const),
      }))
      .filter((b) => blockRefusal(b, all) === null),
  };
}
