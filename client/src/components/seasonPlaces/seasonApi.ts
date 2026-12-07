/**
 * The season places screens' reads and writes (module `season-places`), and
 * their words. Platform words only: "circle", "gathering", "team". A village's
 * own words reach these screens through its data (each circle's name, each
 * gathering's title, the picking role's title), never through this file.
 *
 * Routes: server/routes/seasonCrew.ts, seasonPlaces.ts, seasonPlaceGatherings.ts
 * and rolePrerequisites.ts.
 */
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n as appI18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { authToken } from "@/lib/gameApi";
import { live } from "./liveWords";
import { formatMoneyMinor } from "@/i18n/format";

export async function ask(path: string, method: "GET" | "POST" | "PUT" = "GET", body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const t = authToken();
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export interface CrewCircle {
  circleId: string;
  name: string;
  pickedBy: { role: string; roleId: string | null; names: string[] } | null;
  berths: number | null;
  picked: number;
  berthsLeft: number | null;
  wanted: number;
}

export interface CrewPayload {
  season: { id: string; name: string | null } | null;
  seasons: Array<{ id: string; name: string | null }>;
  goals: Array<{ text: string; done: boolean }>;
  applied?: number;
  circles: CrewCircle[];
  mine: { id: string; status: "applied" | "picked" | "withdrawn"; wantsCircleId: string | null; pickedCircleId: string | null; pickedCircleName: string | null; words: string | null } | null;
  picksFor: string[];
  pickerRoles?: Array<{ id: string; name: string; circleId: string }>;
  pool: Array<{ id: string; name: string | null; wantsCircleId: string | null; words: string | null; status: string; pickedCircleId: string | null }> | null;
}

export interface PlacesPayload {
  dials: { who: string; freeAfter: number | null; cap: number | null };
  taken?: number;
  waiting?: number;
  places: Array<{ id: string; subjectId: string; name: string; status: string; mine: boolean }>;
  mine: Array<{ subjectId: string; name: string; place: { id: string; status: string } | null }>;
}

export interface GatheringRow {
  eventId: string;
  title: string;
  startsAt: string;
  circleCap: number | null;
  going: number;
  waiting: number;
  mine: Array<{ circleId: string; name: string; status: "going" | "waiting"; position: number | null }>;
}

/** "Role (Ada, Bo)": the role first, holders' first names in parentheses, at most three then "+N" (III.2). */
export function roleWithHolders(role: string, names: readonly string[]): string {
  if (names.length === 0) return role;
  const shown = names.slice(0, 3).join(", ");
  return `${role} (${shown}${names.length > 3 ? ` +${names.length - 3}` : ""})`;
}

export const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
};

const SEASON_MSGS = {
  loading: msg({ message: "Reading the season", context: "season places, join the season screens: loading" }),
  membersOnly: msg({ message: "Members see who takes part each season.", context: "season places, join the season screens: members only" }),
  noSeason: msg({ message: "There is no season open yet. The village's seasons are dated in Admin, Season.", context: "season places, join the season screens: no season" }),
  circlesTakingPart: msg({ message: "Circles taking part", context: "season places, join the season screens: circles taking part" }),
  of: (n: number, cap: number | null) => (cap === null ? `${n}` : msg({ message: `${n} of ${cap}`, context: "season places, join the season screens: how many circles are taking part, of the cap" })),
  picked: msg({ message: "Picked", context: "season places, join the season screens: picked" }),
  pickedStamp: msg({ message: "In this season", context: "season places, join the season screens: picked stamp" }),
  youreIn: msg({ message: "You're in this season!", context: "season places, join the season screens: youre in" }),
  pickedLine: (who: string, circle: string) => msg({ message: `${who} picked you for ${circle}.`, context: "season places, join the season screens: picked line" }),
  /** Picked into a circle whose own place this season is not settled yet: say so, or the count beside it reads as a contradiction. */
  placeUnsettled: (circle: string, status: string | null) =>
    status === "voting"
      ? msg({ message: `${circle}'s place in this season is being voted on. It counts among the circles taking part once the vote passes.`, context: "season places, join the season screens: a circle picked into the season whose place is being voted on" })
      : status === "proposed"
        ? msg({ message: `${circle}'s place in this season is waiting for a decision. It counts among the circles taking part once it is placed.`, context: "season places, join the season screens: a circle picked into the season whose place awaits a decision" })
        : status === "waitlisted"
          ? msg({ message: `${circle} is on the season's waitlist. It counts among the circles taking part when a place opens.`, context: "season places, join the season screens: a circle picked into the season that is on the waitlist" })
          : msg({ message: `${circle} has not proposed to take part in this season yet, so it is not counted among the circles taking part.`, context: "season places, join the season screens: a circle picked into the season that has not proposed" }),
  yourApplication: msg({ message: "Your proposal", context: "season places, join the season screens: your application" }),
  anyCircle: msg({ message: "Any circle", context: "season places, join the season screens: any circle" }),
  anyCircleLine: msg({ message: "Whoever picks for any circle can pick you.", context: "season places, join the season screens: any circle line" }),
  circleLine: (c: CrewCircle) => {
    const holders = c.pickedBy ? roleWithHolders(c.pickedBy.role, c.pickedBy.names) : "";
    const spots = c.berths;
    const wanted = c.wanted;
    const parts = [
      c.pickedBy ? msg({ message: `${holders} picks`, context: "season places, join the season screens: who picks for a circle, a role and its holders" }) : msg({ message: "Its role holders pick", context: "season places, join the season screens: who picks for a circle, when the role is not named" }),
      spots === null ? null : msg({ message: `${spots} spots`, context: "season places, join the season screens: how many places a circle has" }),
      msg({ message: `${wanted} applied`, context: "season places, join the season screens: how many have applied" }),
    ];
    return parts.filter((d): d is MessageDescriptor => d !== null).map(d => appI18n._(d)).join(" · ");
  },
  wordsLabel: msg({ message: "What you bring this season (optional)", context: "season places, join the season screens: words label" }),
  apply: msg({ message: "Make a proposal for this season", context: "season places, join the season screens: apply" }),
  update: msg({ message: "Update my proposal", context: "season places, join the season screens: update" }),
  withdraw: msg({ message: "Withdraw", context: "season places, join the season screens: withdraw" }),
  stepApplied: msg({ message: "Applied", context: "season places, join the season screens: step applied" }),
  stepAppliedLine: msg({ message: "sent", context: "season places, the three steps: the first, after \"Applied\"" }),
  stepPicks: msg({ message: "The picker picks", context: "season places, join the season screens: step picks" }),
  stepPicksLine: msg({ message: "from everyone who applied", context: "season places, the three steps: the second, after \"The picker picks\"" }),
  stepIn: msg({ message: "You're in", context: "season places, join the season screens: step in" }),
  stepInLine: msg({ message: "this season", context: "season places, the three steps: the last, after \"You're in\"" }),
  fresh: msg({ message: "Every season starts fresh. Next season, make a proposal again and that season's pickers choose again.", context: "season places, join the season screens: fresh" }),
  youPick: (circle: string) => msg({ message: `You pick for ${circle}`, context: "season places, join the season screens: you pick" }),
  spots: msg({ message: "Spots this season (blank for no limit)", context: "season places, join the season screens: spots" }),
  saveSpots: msg({ message: "Save", context: "season places, join the season screens: save spots" }),
  pick: msg({ message: "Pick", context: "season places, join the season screens: pick" }),
  release: msg({ message: "Release", context: "season places, join the season screens: release" }),
  pickedElsewhere: msg({ message: "Picked", context: "season places, join the season screens: picked elsewhere" }),
  noApplicants: msg({ message: "Nobody has applied yet.", context: "season places, join the season screens: no applicants" }),
  gatherings: msg({ message: "Gatherings", context: "season places, join the season screens: gatherings" }),
  rigsAt: (going: number, cap: number | null) =>
    cap === null
      ? msg({ message: `${going} circles`, context: "season places, join the season screens: a gathering's circles going, no cap" })
      : going >= cap
        ? msg({ message: `Full · ${going} of ${cap} circles`, context: "season places, join the season screens: a gathering's circles going, the cap reached" })
        : msg({ message: `${going} of ${cap} circles`, context: "season places, join the season screens: a gathering's circles going, of the cap" }),
  isGoing: (circle: string) => msg({ message: `${circle} is going`, context: "season places, join the season screens: is going" }),
  waitlistLine: (circle: string) => msg({ message: `on the waitlist for ${circle}. When a place opens, the waitlist is asked in order.`, context: "season places, join the season screens: waitlist line" }),
  signUp: (circle: string) => msg({ message: `Sign ${circle} up`, context: "season places, join the season screens: sign up" }),
  takeOut: (circle: string) => msg({ message: `Take ${circle} out`, context: "season places, join the season screens: take out" }),
  capsNote: (cap: number | null) =>
    cap === null
      ? msg({ message: "Each gathering sets how many circles it can hold.", context: "season places, join the season screens: a note under the gatherings, no cap" })
      : msg({ message: `Each gathering sets how many circles it can hold. When ${cap} circles take part, new circles join the season's waitlist.`, context: "season places, join the season screens: a note under the gatherings, with the cap" }),
  seeCircles: msg({ message: "See every circle this season", context: "season places, join the season screens: see circles" }),
  thisSeason: msg({ message: "This season", context: "season places, join the season screens: this season" }),
  goalsEmpty: msg({ message: "The season's goals are set in Admin, Season.", context: "season places, join the season screens: goals empty" }),
  done: msg({ message: "done", context: "season places, join the season screens: done" }),
  underway: msg({ message: "underway", context: "season places, join the season screens: underway" }),
  takingPart: msg({ message: "taking part", context: "season places, join the season screens: taking part" }),
  teamOf: (n: number) => msg({ message: `team of ${n}`, context: "season places, join the season screens: team of" }),
  bringYours: msg({ message: "Bring your own circle", context: "season places, join the season screens: bring yours" }),
  bringYoursLine: msg({ message: "A circle proposes to take part, one season at a time.", context: "season places, join the season screens: bring yours line" }),
  propose: (circle: string) => msg({ message: `Propose ${circle}`, context: "season places, join the season screens: propose" }),
  nextSeason: msg({ message: "Next season's teams", context: "season places, join the season screens: next season" }),
  nextSeasonLine: msg({ message: "Every season starts fresh. Apply, and each circle's picker chooses that season's team from everyone who applied.", context: "season places, join the season screens: next season line" }),
  applyCta: msg({ message: "Make a proposal for the season", context: "season places, join the season screens: apply cta" }),
  pathTitle: (role: string) => msg({ message: `${role}'s path`, context: "season places, join the season screens: path title" }),
  pathLine: msg({ message: "What it asks first.", context: "season places, join the season screens: path line" }),
  failed: msg({ message: "That did not go through. Try again.", context: "season places, join the season screens: failed" }),
} as const;

/** The words, drawn in the reader's language at the moment a screen reads one (see liveWords.ts). */
export const SEASON_WORDS = live(SEASON_MSGS, appI18n);

const PATH_MSGS = {
  loading: msg({ message: "Reading the path", context: "season places, the path to a role page: loading" }),
  notFound: msg({ message: "There is no role by that id.", context: "season places, the path to a role page: not found" }),
  eyebrow: msg({ message: "The path to a role", context: "season places, the path to a role page: eyebrow" }),
  title: (role: string) => msg({ message: `The ${role}'s path`, context: "season places, the path to a role page: title" }),
  wayThere: msg({ message: "Your way there", context: "season places, the path to a role page: way there" }),
  apply: (role: string) => msg({ message: `Apply to hold ${role}`, context: "season places, the path to a role page: apply" }),
  applyLine: msg({ message: "after the rest", context: "season places, the path to a role page: apply line" }),
  done: msg({ message: "done", context: "season places, the path to a role page: done" }),
  holdsItNow: msg({ message: "Holds it now", context: "season places, the path to a role page: holds it now" }),
  nobodyHolds: msg({ message: "Nobody holds it right now.", context: "season places, the path to a role page: nobody holds" }),
  steps: msg({ message: "The steps", context: "season places, the path to a role page: steps" }),
  fee: (amount: string) => amount,
  pay: (name: string) => msg({ message: `Pay for ${name}`, context: "season places, the path to a role page: pay" }),
  paid: msg({ message: "Paid", context: "season places, the path to a role page: paid" }),
  nothingAsked: msg({ message: "This role asks for nothing first. Apply when you're ready.", context: "season places, the path to a role page: nothing asked" }),
  seeCircles: msg({ message: "See every circle this season", context: "season places, the path to a role page: see circles" }),
  applyNow: msg({ message: "Make a proposal now", context: "season places, the path to a role page: apply now" }),
} as const;

export const PATH_WORDS = live(PATH_MSGS, appI18n);

/** A price in the village's own currency (Admin, Make This Yours), written the reader's way; a bare figure while the village names none. */
export const priceWords = (minor: number, currency: string) => formatMoneyMinor(minor, currency).trim();
