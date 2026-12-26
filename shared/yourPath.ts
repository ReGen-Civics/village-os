/**
 * YOUR PATH: the one conductor for "what is my next step" (the Root, game feel
 * wave 2; the spec is docs/journey/STATE_MAP.md, section 6).
 *
 * One pure function answers, for one person at one moment, the ONE next step
 * and the dated "what comes after". The root strip under the header, the
 * profile's "Your path" card, the whole-path page and the status page all read
 * it, so no two surfaces can disagree. Nothing else computes a next step.
 *
 * PURE. No database, no clock (the caller passes `now` and `timeZone`), no
 * locale (words are keys). The server gathers the facts in
 * server/lib/pathFacts.ts; the status page builds them from what it was served.
 *
 * THE ORDER IS THE POLICY, first match wins. What a person must do for their
 * role to start comes before anything about the village at large, which is the
 * defect this file exists to end: a holder with agreements waiting used to be
 * told to finish the community training (STATE_MAP C1). The test holds the
 * order with a control that puts training back on top.
 *
 * `walked` is the person's own walk, one circle of the Seed of Life per
 * milestone. It is never totalled, compared, shown to anybody else or turned
 * into a bar.
 *
 * Spanish uses "usted" (the lead, 26 Nov 2026: usted everywhere). NEEDS A NATIVE EAR: written carefully, not yet read by a
 * native Costa Rican speaker.
 */
import type { StartStep } from "./roleStartWords";
import type { CompanionStep } from "./companionLine";

/**
 * How many days the first stretch of a role is. The same number as
 * `FIRST_DAYS` in shared/roleStartWords.ts, restated here so this file imports
 * types only: it rides the lazy chunk of the strip on every page, and a value
 * import would pull the seat-application words in behind it. The test holds
 * the two numbers equal.
 */
export const PATH_FIRST_DAYS = 14;
const FIRST_DAYS = PATH_FIRST_DAYS;

// ── Facts ────────────────────────────────────────────────────────────────────

/** A member's standing with the letter (server/lib/nextAction.ts `Joining`). */
export type PathJoining = "unsigned" | "waiting" | null;

/** The member-game facts the old rule already read (server/lib/nextAction.ts `NextActionFacts`). */
export interface MemberFacts {
  trained: boolean;
  joining: PathJoining;
  claims: ReadonlyArray<{ status?: unknown }>;
  budget: { remaining: number; total: number };
  geneKeysMissing?: boolean;
}

export type RecapStatus = "draft" | "waiting" | "returned" | "approved";

/** Opt-in memory on this device only: the address and the sent time, nothing else. */
export interface DeviceProposal {
  email: string;
  sentAt: string;
}

export interface ProposalFacts {
  ref: string;
  /** `/application-status/:ref`, with the token when it is a token read. */
  statusHref: string;
  status: "confirmed" | "adopted" | "declined" | "withdrawn" | "expired";
  /** The step the proposal stands on while confirmed. */
  step: "first_reply" | "interview" | "consent" | null;
  /** A civil day, YYYY-MM-DD. */
  by: string | null;
  /** The role holding the open conversation. */
  withRole: string | null;
  termsToAnswer: boolean;
  /** Adopted with no account: the invitation. */
  invite: { until: string; used: boolean } | null;
  ownAccountAtAdoption: boolean;
  nextSeason: { name: string; opensOn: string } | null;
}

export interface ApplicationFacts {
  id: string;
  roles: string[];
  status: "adopted" | "held-full";
  /** The agreements still waiting, in START_STEPS order. */
  steps: Array<{ step: StartStep; href: string }>;
  /** The civil day the role starts; null means as soon as nothing waits. */
  firstDay: string | null;
}

export interface SeatingFacts {
  roleId: string;
  role: string;
  /** The civil day they first took this role up, and a renewal does not begin it again. "First days" are counted from it. */
  startedOn: string | null;
  /** The civil day they first held any role here. A village's moon asks them for a recap by this day, not by a change of role. */
  heldFrom?: string | null;
  termEndsOn: string | null;
  /** The term-ending warning window is open. */
  warningOpen: boolean;
  lapsed: boolean;
  /** An adopted application already carries this role on. */
  renewing: boolean;
  /** For a kept agent's seating: the agent's name. */
  agent?: string;
}

/** One step of a new holder's first days. */
export interface FirstDaysStep {
  title: string;
  /** The civil day it is due. */
  dueOn: string;
  /** Which day of the first days that is: 1 is the day they opened. */
  day: number;
  /** On a step of ours and on no other: who it is with ("Welcome Steward (Wren)"), or "" while nobody is named. */
  with?: string;
}

export interface PathFacts {
  now: Date;
  /** The season document's zone. */
  timeZone: string;
  person:
    | {
        kind: "visitor";
        deviceProposal: DeviceProposal | null;
        /**
         * A visitor whose address is proved: their confirmed applications, read from their visitor profile
         * (`/api/visitor/me`), so the strip moves on once one is confirmed (the lead's Q3, 7 Dec 2026). Absent for a
         * visitor with no proved address.
         */
        proposals?: ProposalFacts[];
      }
    | { kind: "token"; proposal: ProposalFacts }
    | { kind: "account"; role: string; founderPowerStands: boolean; proposals: ProposalFacts[] };
  applications: ApplicationFacts[];
  seatings: SeatingFacts[];
  agentsKept: SeatingFacts[];
  /**
   * `next` is the step the days stand on, whoever walks it (`standingStep`, shared/onboardingPath.ts), and `then` the
   * holder's own next one, under a step of ours.
   */
  onboarding: { title: string; dueOn: string; next: FirstDaysStep | null; then?: FirstDaysStep | null } | null;
  /** Role terms that wait for this person to align with them, each with the roles it is for. Read in their first days only. */
  termsWaiting?: ReadonlyArray<{ href: string; roleIds: readonly string[] }>;
  /** `paid`: it holds paid days of somebody who came once its walkthrough had come. Its invoice alone can count them, so it asks them too. */
  moon: { today: string; walkthroughDay: string; sendBy: string; recap: "none" | RecapStatus; returnedNote: boolean; paid?: boolean } | null;
  /** A room OPEN now, never the next meeting. */
  sessionLive: { href: string; circle: string } | null;
  /** Tasks due within two days. */
  tasksDue: { count: number; nextDue: string } | null;
  /** `begun`: the season being planned is running already, so the step says "this season". */
  proposeWindow: { href: string; closesOn: string | null; begun?: boolean } | null;
  exit: { status: "open" | "settling" } | null;
  member: MemberFacts;
  /** The village's word for what members sign. */
  commitment?: string | null;
  /** True once any moon recap of this person's was sent. */
  recapEverSent?: boolean;
}

// ── Answer ───────────────────────────────────────────────────────────────────

export const PATH_STATES = [
  "founder-setup",
  "leaving",
  "session-live",
  "terms-to-answer",
  "agreements",
  "held-for-seat",
  "start-day",
  "invitation",
  "invitation-ran-out",
  "adopted-sign-in",
  "recap-returned",
  "recap-due",
  "term-ending",
  "lapsed",
  "agent-term-ending",
  "first-days",
  "task-due",
  "in-review",
  "declined",
  "closed",
  "propose-window",
  "training",
  "membership-waiting",
  "membership",
  "holder-moon",
  "first-quest",
  "finish-quest",
  "thank",
  "lines",
  "unconfirmed",
  "visitor",
  "explore",
] as const;
export type PathState = (typeof PATH_STATES)[number];

export const PATH_MILESTONES = ["proposed", "confirmed", "first_reply", "conversations", "adopted", "account", "agreements", "seated", "first_days", "first_recap"] as const;
export type PathMilestone = (typeof PATH_MILESTONES)[number];

export const PATH_KEYS = [
  "path.founderSetup.step",
  "path.leaving.step",
  "path.leaving.after",
  "path.sessionLive.step",
  "path.sessionLive.after",
  "path.termsToAnswer.step",
  "path.termsToAnswer.after",
  "path.agreements.confidentiality",
  "path.agreements.membership",
  "path.agreements.terms",
  "path.agreements.afterDay",
  "path.agreements.afterNow",
  "path.agreements.afterStarted",
  "path.heldForSeat.step",
  "path.heldForSeat.after",
  "path.startDay.step",
  "path.startDay.after",
  "path.invitation.step",
  "path.invitation.after",
  "path.invitationRanOut.step",
  "path.invitationRanOut.after",
  "path.adoptedSignIn.step",
  "path.recapReturned.step",
  "path.recapDue.step",
  "path.recapDue.after",
  "path.termEnding.step",
  "path.termEnding.after",
  "path.lapsed.step",
  "path.lapsed.after",
  "path.agentTermEnding.step",
  "path.firstDays.step",
  "path.firstDays.after",
  "path.firstDays.with",
  "path.firstDays.open",
  "path.firstDays.then",
  "path.taskDue.step",
  "path.inReview.step",
  "path.inReview.visitorStep",
  "path.inReview.firstReply",
  "path.inReview.interview",
  "path.inReview.consent",
  "path.inReview.consentNoDay",
  "path.declined.step",
  "path.declined.after",
  "path.closed.step",
  "path.proposeWindow.step",
  "path.proposeWindow.stepNow",
  "path.proposeWindow.after",
  "path.training.step",
  "path.membershipWaiting.step",
  "path.membership.step",
  "path.holderMoon.step",
  "path.holderMoon.after",
  "path.firstQuest.step",
  "path.finishQuest.step",
  "path.thank.step",
  "path.lines.step",
  "path.unconfirmed.step",
  "path.unconfirmed.after",
  "path.visitor.step",
  "path.visitor.after",
  "path.explore.step",
] as const;
export type PathKey = (typeof PATH_KEYS)[number];

export interface PathLine {
  key: PathKey;
  vars: Record<string, string>;
  /** A second sentence, said right after this one. */
  more?: PathLine;
}

export interface PathAnswer {
  /** Which rule matched. */
  state: PathState;
  whose: "yours" | "ours" | "nobody";
  step: PathLine & { href: string | null };
  /** A day is always in `vars.day`, a civil YYYY-MM-DD. */
  after: PathLine | null;
  /** The Seed of Life: one circle per milestone walked, in order. */
  walked: PathMilestone[];
  /** Paths where the strip stays quiet: the step's own page. */
  quietOn: string[];
  /**
   * The person is new to this part of the village: a visitor, an applicant, or
   * a holder in the first stretch after their role's start day. It warms the
   * companion's line and keeps stage and rank out of sight. It is never shown
   * to anybody else and nobody is labelled by it.
   */
  fresh: boolean;
}

// ── Days ─────────────────────────────────────────────────────────────────────

const CIVIL = /^(\d{4})-(\d{2})-(\d{2})/;

/** Today as a civil day in the village's zone. */
export function civilDay(now: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timeZone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** An instant as a civil day in a zone; null for no instant. */
export function civilDayOf(at: Date | string | null | undefined, timeZone: string): string | null {
  if (at == null || at === "") return null;
  if (typeof at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  const d = at instanceof Date ? at : new Date(at);
  return Number.isNaN(d.getTime()) ? null : civilDay(d, timeZone);
}

const dayNumber = (day: string): number => {
  const m = CIVIL.exec(day);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : Number.NaN;
};

/** Whole days from `from` to `to`, both civil days. */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/** True while a seating that began on `startedOn` is inside its first stretch. Decided by the start day alone. */
export function inFirstDays(startedOn: string | null | undefined, today: string): boolean {
  if (!startedOn) return false;
  const n = daysBetween(startedOn, today);
  return Number.isFinite(n) && n >= 0 && n < FIRST_DAYS;
}

// ── The rules ────────────────────────────────────────────────────────────────

const byDayThenName = <T>(day: (x: T) => string | null, name: (x: T) => string) => (a: T, b: T): number => {
  const da = day(a) ?? "9999-12-31";
  const db = day(b) ?? "9999-12-31";
  return da === db ? name(a).localeCompare(name(b)) : da.localeCompare(db);
};

const first = <T>(list: readonly T[], sort: (a: T, b: T) => number): T | null => (list.length ? [...list].sort(sort)[0] : null);

const bare = (href: string): string => href.split(/[?#]/)[0] || "/";
/** A title said inside a sentence of ours, so its own full stop does not double. */
const unstopped = (title: string): string => title.replace(/[\s.]+$/, "");

interface Hit {
  state: PathState;
  whose: PathAnswer["whose"];
  step: PathLine & { href: string | null };
  after: PathLine | null;
}

const line = (key: PathKey, vars: Record<string, string> = {}): PathLine => ({ key, vars });
const stepOf = (key: PathKey, href: string | null, vars: Record<string, string> = {}): Hit["step"] => ({ key, href, vars });

const AGREEMENT_KEY: Record<StartStep, PathKey> = {
  confidentiality: "path.agreements.confidentiality",
  membership: "path.agreements.membership",
  terms: "path.agreements.terms",
};

/** Where the confidentiality agreement is aligned: inline, on the profile's own card. */
export const BEFORE_YOU_START_HREF = "/profile#before-you-start";
export const applicationPathHref = (id: string): string => `/role-applications/${encodeURIComponent(id)}`;
export const renewHref = (roleId: string): string => `/season?renew=${encodeURIComponent(roleId)}#plan`;

/** The terms of a role they hold already. A village may let a role start first and ask for them after. */
const termsLeft = (f: PathFacts): { href: string } | null => f.termsWaiting?.find((t) => liveSeatings(f).some((s) => t.roleIds.includes(s.roleId))) ?? null;

/**
 * The line under a step of the first days: who it is with, when, and which of the days that is. The strip of days says
 * the same line beside the same step (FirstFourteenDays.tsx), so a page never tells it two ways. A step of their own that
 * is still open after its day is said without a word about being late.
 */
export function firstDaysLine(s: FirstDaysStep, today: string): PathLine {
  if (s.dueOn < today) return line("path.firstDays.open");
  // Past the fourteenth day a step is told by its date alone.
  return line(s.with ? "path.firstDays.with" : "path.firstDays.after", { day: s.dueOn, today, who: s.with ?? "", n: s.day <= FIRST_DAYS ? String(s.day) : "" });
}

type Rule = (f: PathFacts, today: string) => Hit | null;
type PathRule = { state: PathState; rule: Rule };

const isAccount = (f: PathFacts): f is PathFacts & { person: { kind: "account" } } => f.person.kind === "account";
const proposalsOf = (f: PathFacts): ProposalFacts[] => (f.person.kind === "account" ? f.person.proposals : f.person.kind === "token" ? [f.person.proposal] : (f.person.proposals ?? []));
const liveSeatings = (f: Pick<PathFacts, "seatings">): SeatingFacts[] => f.seatings.filter((s) => !s.lapsed);
const roleOf = (a: ApplicationFacts): string => a.roles[0] ?? "";
/**
 * Whether a moon asks somebody for a recap, by the day they took up their role. The village tells its moon together on the
 * walkthrough day, so it asks whoever held a role before that day came. Somebody who starts on it or after it is asked by
 * the next moon: they would have read "Send your moon recap, by today" as the first step of their first day. Where that moon
 * holds paid days of theirs it asks them all the same (`asksFirst`, server/lib/moonRecap.ts), for no later one counts those.
 */
export const recapAsks = (startedOn: string | null, walkthroughDay: string): boolean => !startedOn || startedOn < walkthroughDay;
export const moonAsks = (f: Pick<PathFacts, "moon" | "seatings">): boolean =>
  !!f.moon && liveSeatings(f).some((s) => f.moon!.paid || recapAsks(s.heldFrom ?? s.startedOn, f.moon!.walkthroughDay));
const commitmentOf = (f: PathFacts): string => (f.commitment ?? "").trim();

/**
 * WHAT CAN MATCH SOMEBODY WHO IS NOT SIGNED IN: a visitor, or an applicant on the link in their email. A page works these
 * out by itself, and nothing else: a member's path comes from the server, which reads every rule below. They have names of
 * their own because this file rides under the header of every page, where a first visitor waits for it, and the other
 * rules could never match them.
 */
const TERMS_TO_ANSWER: PathRule = {
  state: "terms-to-answer",
  rule: (f) => {
    const p = proposalsOf(f).find((x) => x.status === "confirmed" && x.termsToAnswer);
    return p ? { state: "terms-to-answer", whose: "yours", step: stepOf("path.termsToAnswer.step", p.statusHref), after: line("path.termsToAnswer.after") } : null;
  },
};
const INVITATION: PathRule = {
  state: "invitation",
  rule: (f, today) => {
    if (f.person.kind !== "token") return null;
    const p = f.person.proposal;
    return p.status === "adopted" && !p.ownAccountAtAdoption && p.invite && !p.invite.used && p.invite.until >= today
      ? { state: "invitation", whose: "yours", step: stepOf("path.invitation.step", null), after: line("path.invitation.after", { day: p.invite.until }) }
      : null;
  },
};
const INVITATION_RAN_OUT: PathRule = {
  state: "invitation-ran-out",
  rule: (f, today) => {
    if (f.person.kind !== "token") return null;
    const p = f.person.proposal;
    // The ask door does not exist yet (STATE_MAP 6.7, item 1), so the step carries no href and the page says how to reach us.
    return p.status === "adopted" && !p.ownAccountAtAdoption && p.invite && !p.invite.used && p.invite.until < today
      ? { state: "invitation-ran-out", whose: "ours", step: stepOf("path.invitationRanOut.step", null), after: line("path.invitationRanOut.after") }
      : null;
  },
};
const ADOPTED_SIGN_IN: PathRule = {
  state: "adopted-sign-in",
  rule: (f) => {
    if (f.person.kind !== "token") return null;
    const p = f.person.proposal;
    // An adoption the page knows no invitation for is answered the same way: the letter says how to come in.
    return p.status === "adopted" ? { state: "adopted-sign-in", whose: "yours", step: stepOf("path.adoptedSignIn.step", "/login?next=/profile"), after: null } : null;
  },
};
const IN_REVIEW: PathRule = {
  state: "in-review",
  rule: (f) => {
    const p = first(
      proposalsOf(f).filter((x) => x.status === "confirmed"),
      byDayThenName<ProposalFacts>((x) => x.by, (x) => x.ref),
    );
    if (!p) return null;
    const after =
      p.step === "first_reply" && p.by
        ? line("path.inReview.firstReply", { day: p.by })
        : p.step === "interview" && p.withRole
          ? line("path.inReview.interview", { withRole: p.withRole })
          : p.step === "consent" && p.by
            ? line("path.inReview.consent", { day: p.by })
            : p.step === "consent"
              ? line("path.inReview.consentNoDay")
              : null;
    // A visitor holds no account, so no quest to take: the step is their own list of applications.
    const step = f.person.kind === "visitor" ? stepOf("path.inReview.visitorStep", VISITOR_APPLICATIONS_PATH) : stepOf("path.inReview.step", "/quests");
    return { state: "in-review", whose: "ours", step, after };
  },
};
const DECLINED: PathRule = {
  state: "declined",
  rule: (f) => {
    if (f.person.kind !== "token" || f.person.proposal.status !== "declined") return null;
    const next = f.person.proposal.nextSeason;
    return { state: "declined", whose: "nobody", step: stepOf("path.declined.step", "/quests"), after: next ? line("path.declined.after", { season: next.name, day: next.opensOn }) : null };
  },
};
const CLOSED: PathRule = {
  state: "closed",
  rule: (f) =>
    f.person.kind === "token" && (f.person.proposal.status === "withdrawn" || f.person.proposal.status === "expired")
      ? { state: "closed", whose: "nobody", step: stepOf("path.closed.step", "/roles"), after: null }
      : null,
};
const UNCONFIRMED: PathRule = {
  state: "unconfirmed",
  rule: (f) => {
    if (f.person.kind !== "visitor" || !f.person.deviceProposal) return null;
    const sent = new Date(f.person.deviceProposal.sentAt);
    if (Number.isNaN(sent.getTime())) return null;
    const until = new Date(sent.getTime() + UNCONFIRMED_DAYS * 86_400_000);
    if (until.getTime() < f.now.getTime()) return null;
    return {
      state: "unconfirmed",
      whose: "yours",
      step: stepOf("path.unconfirmed.step", null, { email: f.person.deviceProposal.email }),
      after: line("path.unconfirmed.after", { day: civilDay(until, f.timeZone) }),
    };
  },
};
const VISITOR: PathRule = {
  state: "visitor",
  rule: (f) => (f.person.kind === "visitor" ? { state: "visitor", whose: "yours", step: stepOf("path.visitor.step", "/roles"), after: line("path.visitor.after") } : null),
};
const EXPLORE: PathRule = {
  state: "explore",
  rule: () => ({ state: "explore", whose: "yours", step: stepOf("path.explore.step", "/quests"), after: null }),
};
const OUTSIDE_RULES: readonly PathRule[] = [TERMS_TO_ANSWER, INVITATION, INVITATION_RAN_OUT, ADOPTED_SIGN_IN, IN_REVIEW, DECLINED, CLOSED, UNCONFIRMED, VISITOR, EXPLORE];

/**
 * The ordered rules. Exported so the test can prove the order matters: a
 * control moves `training` to the top and watches the agreements case fail.
 */
export const PATH_RULES: readonly PathRule[] = [
  {
    state: "founder-setup",
    rule: (f) =>
      isAccount(f) && f.person.founderPowerStands && (f.person.role === "founder" || f.person.role === "admin")
        ? { state: "founder-setup", whose: "yours", step: stepOf("path.founderSetup.step", "/setup-game"), after: null }
        : null,
  },
  {
    state: "leaving",
    rule: (f) => (isAccount(f) && f.exit ? { state: "leaving", whose: "ours", step: stepOf("path.leaving.step", "/exit-policy"), after: line("path.leaving.after") } : null),
  },
  {
    state: "session-live",
    rule: (f) =>
      isAccount(f) && f.sessionLive
        ? { state: "session-live", whose: "yours", step: stepOf("path.sessionLive.step", f.sessionLive.href, { circle: f.sessionLive.circle }), after: line("path.sessionLive.after") }
        : null,
  },
  TERMS_TO_ANSWER,
  {
    state: "agreements",
    rule: (f, today) => {
      if (!isAccount(f)) return null;
      const a = first(
        f.applications.filter((x) => x.steps.length > 0),
        byDayThenName<ApplicationFacts>((x) => x.firstDay, roleOf),
      );
      // Terms left to align with come before any step of the first days: the card said "Your move" twice, and meant two things.
      const left = termsLeft(f);
      if (!a) return left ? { state: "agreements", whose: "yours", step: stepOf("path.agreements.terms", left.href), after: line("path.agreements.afterStarted") } : null;
      const s = a.steps[0];
      const later = a.firstDay !== null && a.firstDay > today;
      return {
        state: "agreements",
        whose: "yours",
        step: stepOf(AGREEMENT_KEY[s.step], s.step === "confidentiality" ? BEFORE_YOU_START_HREF : s.href),
        after: later ? line("path.agreements.afterDay", { role: roleOf(a), day: a.firstDay! }) : line("path.agreements.afterNow", { role: roleOf(a) }),
      };
    },
  },
  {
    state: "held-for-seat",
    rule: (f) => {
      if (!isAccount(f)) return null;
      const a = first(
        f.applications.filter((x) => x.status === "held-full"),
        byDayThenName<ApplicationFacts>((x) => x.firstDay, roleOf),
      );
      return a ? { state: "held-for-seat", whose: "ours", step: stepOf("path.heldForSeat.step", applicationPathHref(a.id), { role: roleOf(a) }), after: line("path.heldForSeat.after", { role: roleOf(a) }) } : null;
    },
  },
  {
    state: "start-day",
    rule: (f, today) => {
      if (!isAccount(f)) return null;
      const a = first(
        f.applications.filter((x) => x.status === "adopted" && x.steps.length === 0 && x.firstDay !== null && x.firstDay > today),
        byDayThenName<ApplicationFacts>((x) => x.firstDay, roleOf),
      );
      return a ? { state: "start-day", whose: "yours", step: stepOf("path.startDay.step", applicationPathHref(a.id), { role: roleOf(a) }), after: line("path.startDay.after", { day: a.firstDay! }) } : null;
    },
  },
  INVITATION,
  INVITATION_RAN_OUT,
  ADOPTED_SIGN_IN,
  {
    state: "recap-returned",
    rule: (f) => (isAccount(f) && f.moon?.recap === "returned" ? { state: "recap-returned", whose: "yours", step: stepOf("path.recapReturned.step", "/profile#my-moon"), after: null } : null),
  },
  {
    state: "recap-due",
    rule: (f) => {
      if (!isAccount(f) || !f.moon || liveSeatings(f).length === 0) return null;
      const m = f.moon;
      return m.today >= m.walkthroughDay && m.today <= m.sendBy && (m.recap === "none" || m.recap === "draft") && moonAsks(f)
        ? { state: "recap-due", whose: "yours", step: stepOf("path.recapDue.step", "/profile#my-moon"), after: line("path.recapDue.after", { day: m.sendBy }) }
        : null;
    },
  },
  {
    state: "term-ending",
    rule: (f) => {
      if (!isAccount(f)) return null;
      const s = first(
        f.seatings.filter((x) => x.warningOpen && !x.lapsed && !x.renewing),
        byDayThenName<SeatingFacts>((x) => x.termEndsOn, (x) => x.role),
      );
      return s
        ? { state: "term-ending", whose: "yours", step: stepOf("path.termEnding.step", renewHref(s.roleId), { role: s.role }), after: s.termEndsOn ? line("path.termEnding.after", { day: s.termEndsOn }) : null }
        : null;
    },
  },
  {
    state: "lapsed",
    rule: (f) => {
      if (!isAccount(f)) return null;
      const s = first(
        f.seatings.filter((x) => x.lapsed && !x.renewing),
        byDayThenName<SeatingFacts>((x) => x.termEndsOn, (x) => x.role),
      );
      return s ? { state: "lapsed", whose: "yours", step: stepOf("path.lapsed.step", renewHref(s.roleId), { role: s.role }), after: line("path.lapsed.after") } : null;
    },
  },
  {
    state: "agent-term-ending",
    rule: (f) => {
      if (!isAccount(f)) return null;
      const s = first(
        f.agentsKept.filter((x) => (x.warningOpen || x.lapsed) && !x.renewing),
        byDayThenName<SeatingFacts>((x) => x.termEndsOn, (x) => x.role),
      );
      return s
        ? {
            state: "agent-term-ending",
            whose: "yours",
            step: stepOf("path.agentTermEnding.step", renewHref(s.roleId), { agent: s.agent ?? "", role: s.role }),
            after: s.termEndsOn ? line("path.termEnding.after", { day: s.termEndsOn }) : null,
          }
        : null;
    },
  },
  {
    state: "first-days",
    rule: (f, today) => {
      const next = isAccount(f) ? f.onboarding?.next : null;
      if (!next) return null;
      const then = f.onboarding?.then;
      return {
        state: "first-days",
        whose: next.with === undefined ? "yours" : "ours",
        step: stepOf("path.firstDays.step", "/profile#onboarding", { item: next.title }),
        after: {
          ...firstDaysLine(next, today),
          ...(then ? { more: line("path.firstDays.then", { item: unstopped(then.title), day: then.dueOn, today }) } : {}),
        },
      };
    },
  },
  {
    state: "task-due",
    rule: (f, today) => (isAccount(f) && f.tasksDue ? { state: "task-due", whose: "yours", step: stepOf("path.taskDue.step", "/profile#my-tasks", { day: f.tasksDue.nextDue, today }), after: null } : null),
  },
  IN_REVIEW,
  DECLINED,
  CLOSED,
  {
    state: "propose-window",
    rule: (f) =>
      isAccount(f) && f.proposeWindow && !f.onboarding?.next
        ? {
            state: "propose-window",
            whose: "yours",
            step: stepOf(f.proposeWindow.begun ? "path.proposeWindow.stepNow" : "path.proposeWindow.step", f.proposeWindow.href),
            after: f.proposeWindow.closesOn ? line("path.proposeWindow.after", { day: f.proposeWindow.closesOn }) : null,
          }
        : null,
  },
  {
    state: "training",
    rule: (f) => (isAccount(f) && !f.member.trained && liveSeatings(f).length === 0 ? { state: "training", whose: "yours", step: stepOf("path.training.step", "/training"), after: null } : null),
  },
  {
    state: "membership-waiting",
    rule: (f) =>
      isAccount(f) && f.member.joining === "waiting" && liveSeatings(f).length === 0
        ? { state: "membership-waiting", whose: "ours", step: stepOf("path.membershipWaiting.step", "/quests", { commitment: commitmentOf(f) }), after: null }
        : null,
  },
  {
    state: "membership",
    rule: (f) =>
      // A seated holder is never sent to sign as a step: for them the letter is an agreement before the role starts, or it is done.
      isAccount(f) && f.member.joining === "unsigned" && liveSeatings(f).length === 0 ? { state: "membership", whose: "yours", step: stepOf("path.membership.step", "/love-letter", { commitment: commitmentOf(f) }), after: null } : null,
  },
  {
    state: "holder-moon",
    rule: (f) =>
      isAccount(f) && f.moon && liveSeatings(f).length > 0 && moonAsks(f)
        ? {
            state: "holder-moon",
            whose: "yours",
            step: stepOf("path.holderMoon.step", "/profile#my-moon"),
            // Between the walkthrough and the next new moon that day is behind us, and is not promised again.
            after: f.moon.today <= f.moon.walkthroughDay ? line("path.holderMoon.after", { day: f.moon.walkthroughDay }) : null,
          }
        : null,
  },
  {
    state: "first-quest",
    rule: (f) => (isAccount(f) && f.member.claims.length === 0 ? { state: "first-quest", whose: "yours", step: stepOf("path.firstQuest.step", "/quests"), after: null } : null),
  },
  {
    state: "finish-quest",
    rule: (f) =>
      isAccount(f) && f.member.claims.some((c) => c.status === "claimed" || c.status === "submitted")
        ? { state: "finish-quest", whose: "yours", step: stepOf("path.finishQuest.step", "/quests"), after: null }
        : null,
  },
  {
    state: "thank",
    rule: (f) =>
      isAccount(f) && f.member.budget.remaining > 0 && f.member.budget.total > 0 ? { state: "thank", whose: "yours", step: stepOf("path.thank.step", "/gratitude"), after: null } : null,
  },
  {
    state: "lines",
    rule: (f) => (isAccount(f) && f.member.geneKeysMissing === true ? { state: "lines", whose: "yours", step: stepOf("path.lines.step", "/profile/gene-keys"), after: null } : null),
  },
  UNCONFIRMED,
  VISITOR,
  EXPLORE,
];

/** Where a visitor follows their applications: the list on their visitor profile. */
export const VISITOR_APPLICATIONS_PATH = "/visitor#applications";

/** A sent proposal waits two days for its link to be opened (server/routes/openProposals.ts `tidyOpenProposals`). */
export const UNCONFIRMED_DAYS = 2;

/** The milestones this person has walked, in order. It only grows as a person moves forward. */
export function walkedOf(f: PathFacts): PathMilestone[] {
  const today = civilDay(f.now, f.timeZone);
  const has = new Set<PathMilestone>();
  const upTo = (m: PathMilestone) => {
    for (const x of PATH_MILESTONES) {
      has.add(x);
      if (x === m) return;
    }
  };
  for (const p of proposalsOf(f)) {
    if (p.status === "adopted") upTo("adopted");
    else {
      upTo("confirmed");
      if (p.step === "interview" || p.step === "consent") has.add("first_reply");
      if (p.step === "consent") has.add("conversations");
    }
  }
  if (f.person.kind === "visitor" && f.person.deviceProposal) has.add("proposed");
  if (isAccount(f)) {
    has.add("account");
    for (const a of f.applications) {
      upTo("account");
      if (a.status === "adopted" && a.steps.length === 0) has.add("agreements");
    }
    if (f.seatings.length > 0) {
      upTo("seated");
      // The walk claims only what was walked: a role can start with its terms still to align with.
      if (termsLeft(f)) has.delete("agreements");
      const started = f.seatings.map((s) => s.startedOn).filter((d): d is string => !!d).sort()[0] ?? null;
      const pathDone = f.onboarding ? f.onboarding.next === null : !inFirstDays(started, today);
      if (pathDone) has.add("first_days");
      if (f.recapEverSent || (f.moon && f.moon.recap !== "none" && f.moon.recap !== "draft")) has.add("first_recap");
    }
  }
  return PATH_MILESTONES.filter((m) => has.has(m));
}

/** Whether this person is new to this part of the village. Decided by the role's start day, never by whether a path exists. */
export function freshOf(f: PathFacts): boolean {
  if (!isAccount(f)) return true;
  // Adopted for their first role and waiting for it. Somebody who holds one already waits for a renewal, and is not new.
  if (f.applications.length > 0 && f.seatings.length === 0) return true;
  const today = civilDay(f.now, f.timeZone);
  return f.seatings.some((s) => !s.lapsed && inFirstDays(s.startedOn, today));
}

function answer(f: PathFacts, hit: Hit, walked: PathMilestone[], fresh: boolean): PathAnswer {
  const quietOn = hit.step.href ? [bare(hit.step.href)] : [];
  return { state: hit.state, whose: hit.whose, step: hit.step, after: hit.after, walked, quietOn, fresh };
}

function matches(f: PathFacts, rules: readonly PathRule[]): PathAnswer[] {
  const today = civilDay(f.now, f.timeZone);
  const walked = walkedOf(f);
  const fresh = freshOf(f);
  const out: PathAnswer[] = [];
  for (const r of rules) {
    const hit = r.rule(f, today);
    if (hit) out.push(answer(f, hit, walked, fresh));
  }
  return out;
}

/** Every rule that matches, in order: the whole-path view. The first is the one next step. */
export const yourPathAll = (f: PathFacts, rules: readonly PathRule[] = PATH_RULES): PathAnswer[] => matches(f, rules);

/** The ONE next step. The last rule always matches, so there is always an answer. */
export const yourPath = (f: PathFacts, rules: readonly PathRule[] = PATH_RULES): PathAnswer => matches(f, rules)[0];

/** The same whole path for somebody who is not signed in, worked out on the page itself (`visitorFacts`, `tokenFacts`). */
export const outsidePathAll = (f: PathFacts): PathAnswer[] => matches(f, OUTSIDE_RULES);

/** The facts of somebody with no account, for the strip a visitor sees. */
export function visitorFacts(now: Date, timeZone: string, deviceProposal: DeviceProposal | null = null, proposals: ProposalFacts[] = []): PathFacts {
  return {
    now,
    timeZone,
    person: { kind: "visitor", deviceProposal, ...(proposals.length ? { proposals } : {}) },
    applications: [],
    seatings: [],
    agentsKept: [],
    onboarding: null,
    moon: null,
    sessionLive: null,
    tasksDue: null,
    proposeWindow: null,
    exit: null,
    member: { trained: false, joining: null, claims: [], budget: { remaining: 0, total: 0 } },
  };
}

/** The facts of one proposal read by its emailed link: the status page. */
export function tokenFacts(now: Date, timeZone: string, proposal: ProposalFacts): PathFacts {
  return { ...visitorFacts(now, timeZone), person: { kind: "token", proposal } };
}

// ── The companion ────────────────────────────────────────────────────────────

/**
 * The companion's key for a path state (shared/companionLine.ts). A state the
 * companion has no line for stays quiet: a guide that improvises a step is
 * worse than a silent one.
 */
const COMPANION: Partial<Record<PathState, CompanionStep>> = {
  "founder-setup": "founder-setup",
  visitor: "find-role",
  unconfirmed: "check-email",
  "in-review": "proposal-waiting",
  training: "training",
  membership: "membership",
  "membership-waiting": "membership-waiting",
  "first-days": "first-days",
  "first-quest": "first-quest",
  "finish-quest": "finish-quest",
  thank: "send-gratitude",
  lines: "gene-keys",
  explore: "explore",
};

export const companionStepFor = (state: PathState): CompanionStep | null => COMPANION[state] ?? null;

// ── Words ────────────────────────────────────────────────────────────────────

export const PATH_LANGUAGES = ["en", "es"] as const;
export type PathLanguage = (typeof PATH_LANGUAGES)[number];

/** "es", "es-CR" read as Spanish; anything else reads as English. */
export function pathLanguage(locale: unknown): PathLanguage {
  const tag = typeof locale === "string" ? locale.trim().toLowerCase().split(/[-_]/)[0] : "";
  return tag === "es" ? "es" : "en";
}

/** Keyed by the union, so a key without Spanish fails the typecheck. */
type PathTable = Record<PathKey, string>;

const EN: PathTable = {
  "path.founderSetup.step": "Set up your village",
  "path.leaving.step": "Your leaving is with us. Read how it goes",
  "path.leaving.after": "We'll write to you when it is settled.",
  "path.sessionLive.step": "Join the {circle} session now",
  "path.sessionLive.after": "What you carry out of the room lands on your task board.",
  "path.termsToAnswer.step": "Read the terms we changed and answer",
  "path.termsToAnswer.after": "We'll read your answer, then adopt or talk again.",
  "path.agreements.confidentiality": "Align with the confidentiality agreement",
  "path.agreements.membership": "Align with the membership letter",
  "path.agreements.terms": "Align with your role's terms",
  "path.agreements.afterDay": "Your role as {role} starts on {day}.",
  "path.agreements.afterNow": "Your role as {role} starts once the last one is aligned.",
  "path.agreements.afterStarted": "They are the last thing to agree.",
  "path.heldForSeat.step": "Read the terms you agreed for {role}",
  "path.heldForSeat.after": "Every place in {role} is filled. Your role starts when one opens, and we tell you the day.",
  "path.startDay.step": "Get to know {role} before it starts",
  "path.startDay.after": "Your role starts on {day}.",
  "path.invitation.step": "Make your account with the invitation in your email",
  "path.invitation.after": "It works until {day}.",
  "path.invitationRanOut.step": "Ask us for a new invitation",
  "path.invitationRanOut.after": "We send a new one to the same address.",
  "path.adoptedSignIn.step": "Sign in to see your role",
  "path.recapReturned.step": "Your moon recap came back with a note",
  "path.recapDue.step": "Send your moon recap",
  "path.recapDue.after": "Send it by {weekday} {day}.",
  "path.termEnding.step": "Say whether you carry on as {role}",
  "path.termEnding.after": "Your term ends on {day}.",
  "path.lapsed.step": "Your term as {role} has ended. Say whether you carry on",
  "path.lapsed.after": "The role can be yours again for another term.",
  "path.agentTermEnding.step": "Say whether {agent} carries on as {role}",
  "path.firstDays.step": "{item}",
  "path.firstDays.after": "{When}{ofDays}.",
  "path.firstDays.with": "With {who} {when}{ofDays}.",
  "path.firstDays.open": "Take this step when you can.",
  "path.firstDays.then": "Then, {when}: {item}.",
  "path.taskDue.step": "A task of yours is due {dayWords}",
  "path.inReview.step": "While we read it, take a quest",
  "path.inReview.visitorStep": "Follow your proposal",
  "path.inReview.firstReply": "The role that welcomes people writes to you by {day}.",
  "path.inReview.interview": "Your conversation with {withRole} is next. We arrange a time with you.",
  "path.inReview.consent": "The circle answers by {day}.",
  "path.inReview.consentNoDay": "The circle answers next.",
  "path.declined.step": "Stay close: take a quest",
  "path.declined.after": "You can propose again for {season}, from {day}.",
  "path.closed.step": "Look at the roles open now",
  "path.proposeWindow.step": "Propose your roles for next season",
  "path.proposeWindow.stepNow": "Propose your roles for this season",
  "path.proposeWindow.after": "The window closes on {day}.",
  "path.training.step": "Finish your community training",
  "path.membershipWaiting.step": "Your {commitment} is with us. Take a quest while you wait",
  "path.membership.step": "Sign the {commitment}",
  "path.holderMoon.step": "Add this moon's work to your recap",
  "path.holderMoon.after": "We walk through it together on {weekday} {day}.",
  "path.firstQuest.step": "Take your first quest",
  "path.finishQuest.step": "Turn in your quest",
  "path.thank.step": "Thank someone this cycle",
  "path.lines.step": "Find your Gene Key lines",
  "path.unconfirmed.step": "Open the link we sent to {email}",
  "path.unconfirmed.after": "It works until {day}.",
  "path.visitor.step": "Find where you belong",
  "path.visitor.after": "Then tell us about you and the role, a few short questions.",
  "path.explore.step": "Find your next quest",
};

const ES: PathTable = {
  "path.founderSetup.step": "Prepare su aldea",
  "path.leaving.step": "Su salida está con nosotros. Lea cómo sigue",
  "path.leaving.after": "Le escribiremos cuando quede resuelta.", // needs-native-review: new words, 12 Nov 2026
  "path.sessionLive.step": "Únase ahora a la sesión de {circle}",
  "path.sessionLive.after": "Lo que se lleve de la sala queda en su tablero de tareas.",
  "path.termsToAnswer.step": "Lea los términos que cambiamos y responda",
  "path.termsToAnswer.after": "Leeremos su respuesta y luego adoptamos o volvemos a conversar.", // needs-native-review: new words, 12 Nov 2026
  "path.agreements.confidentiality": "Alinéese con el acuerdo de confidencialidad",
  "path.agreements.membership": "Alinéese con la carta de membresía",
  "path.agreements.terms": "Alinéese con los términos de su rol",
  "path.agreements.afterDay": "Su rol de {role} empieza el {day}.",
  "path.agreements.afterNow": "Su rol de {role} empieza cuando se alinee con el último.",
  "path.agreements.afterStarted": "Son lo último por acordar.", // needs-native-review: new words, 23 Dec 2026
  "path.heldForSeat.step": "Lea los términos que acordó para {role}",
  "path.heldForSeat.after": "Todos los lugares de {role} están ocupados. Su rol empieza cuando se abra uno, y le avisamos el día.",
  "path.startDay.step": "Conozca {role} antes de empezar",
  "path.startDay.after": "Su rol empieza el {day}.",
  "path.invitation.step": "Cree su cuenta con la invitación de su correo",
  "path.invitation.after": "Funciona hasta el {day}.",
  "path.invitationRanOut.step": "Pídanos una invitación nueva",
  "path.invitationRanOut.after": "Le enviamos una nueva a la misma dirección.",
  "path.adoptedSignIn.step": "Inicie sesión para ver su rol",
  "path.recapReturned.step": "Su resumen de la luna volvió con una nota",
  "path.recapDue.step": "Envíe su resumen de la luna",
  "path.recapDue.after": "Envíelo a más tardar el {weekday} {day}.",
  "path.termEnding.step": "Díganos si sigue como {role}",
  "path.termEnding.after": "Su periodo termina el {day}.",
  "path.lapsed.step": "Su periodo como {role} terminó. Díganos si sigue",
  "path.lapsed.after": "La aldea puede darle el rol otra vez por otro periodo.",
  "path.agentTermEnding.step": "Díganos si {agent} sigue como {role}",
  "path.firstDays.step": "{item}",
  "path.firstDays.after": "{When}{ofDays}.",
  "path.firstDays.with": "Con {who} {when}{ofDays}.", // needs-native-review: new words, 23 Dec 2026, here to "then"
  "path.firstDays.open": "Dé este paso cuando pueda.",
  "path.firstDays.then": "Después, {when}: {item}.",
  "path.taskDue.step": "Tiene una tarea para {dayWords}",
  "path.inReview.step": "Mientras la leemos, tome una misión",
  "path.inReview.visitorStep": "Siga su propuesta",
  "path.inReview.firstReply": "El rol que da la bienvenida le escribe a más tardar el {day}.",
  "path.inReview.interview": "Lo que sigue es su conversación con {withRole}. Acordamos con usted un momento.",
  "path.inReview.consent": "El círculo responde a más tardar el {day}.",
  "path.inReview.consentNoDay": "Lo que sigue es la respuesta del círculo.",
  "path.declined.step": "Quédese cerca: tome una misión",
  "path.declined.after": "Puede proponer de nuevo para {season}, desde el {day}.",
  "path.closed.step": "Mire los roles abiertos ahora",
  "path.proposeWindow.step": "Proponga sus roles para la próxima temporada",
  "path.proposeWindow.stepNow": "Proponga sus roles para esta temporada",
  "path.proposeWindow.after": "El plazo cierra el {day}.",
  "path.training.step": "Termine su formación comunitaria",
  "path.membershipWaiting.step": "Su {commitment} está con nosotros. Tome una misión mientras espera",
  "path.membership.step": "Firme la {commitment}",
  "path.holderMoon.step": "Agregue el trabajo de esta luna a su resumen",
  "path.holderMoon.after": "Lo repasamos juntos el {weekday} {day}.",
  "path.firstQuest.step": "Tome su primera misión",
  "path.finishQuest.step": "Entregue su misión",
  "path.thank.step": "Agradezca a alguien en este ciclo",
  "path.lines.step": "Encuentre sus líneas de Gene Keys", // needs-native-review: new words, 16 Nov 2026
  "path.unconfirmed.step": "Abra el enlace que enviamos a {email}",
  "path.unconfirmed.after": "Funciona hasta el {day}.",
  "path.visitor.step": "Encuentre su lugar",
  "path.visitor.after": "Después cuéntenos de usted y del rol, en unas pocas preguntas cortas.",
  "path.explore.step": "Encuentre su próxima misión",
};

export const PATH_WORDS: Readonly<Record<PathLanguage, PathTable>> = { en: EN, es: ES };

/** What each milestone is called on the whole-path page, and the chapter it sits in. */
export const PATH_CHAPTERS = ["arriving", "welcomed", "root", "moon"] as const;
export type PathChapter = (typeof PATH_CHAPTERS)[number];

export const MILESTONE_CHAPTER: Record<PathMilestone, PathChapter> = {
  proposed: "arriving",
  confirmed: "arriving",
  first_reply: "welcomed",
  conversations: "welcomed",
  adopted: "welcomed",
  account: "root",
  agreements: "root",
  seated: "root",
  first_days: "moon",
  first_recap: "moon",
};

interface WholePathWords {
  chapter: Record<PathChapter, string>;
  milestone: Record<PathMilestone, string>;
  whose: Record<PathAnswer["whose"], string>;
  today: string;
  tomorrow: string;
  on: (day: string) => string;
  /** A day still ahead, for something to be done by: "by Friday". */
  by: (day: string) => string;
  /** Which of the first days it is, after the day's own words. */
  ofDays: (n: string) => string;
  defaultCommitment: string;
}

export const WHOLE_PATH_WORDS: Readonly<Record<PathLanguage, WholePathWords>> = {
  en: {
    chapter: { arriving: "Arriving", welcomed: "Being welcomed", root: "Taking root", moon: "Your first moon" },
    milestone: {
      proposed: "You sent your proposal",
      confirmed: "You confirmed it was you",
      first_reply: "We wrote back",
      conversations: "We talked together",
      adopted: "The circle said yes",
      account: "You made your account",
      agreements: "You aligned with what we agreed",
      seated: "Your role took root",
      first_days: "Our first days together",
      first_recap: "Your first moon recap",
    },
    whose: { yours: "Your move", ours: "Our move", nobody: "Nobody's move" },
    today: "today",
    tomorrow: "tomorrow",
    on: (day) => `on ${day}`,
    by: (day) => `by ${day}`,
    ofDays: (n) => `, day ${n} of our first 14 days`,
    defaultCommitment: "letter",
  },
  es: {
    chapter: { arriving: "La llegada", welcomed: "La bienvenida", root: "Echar raíz", moon: "Su primera luna" },
    milestone: {
      proposed: "Envió su propuesta",
      confirmed: "Confirmó que era usted",
      first_reply: "Le respondimos",
      conversations: "Conversamos",
      adopted: "El círculo dijo que sí",
      account: "Creó su cuenta",
      agreements: "Se alineó con lo que acordamos",
      seated: "Su rol echó raíz",
      first_days: "Nuestros primeros días",
      first_recap: "Su primer resumen de la luna",
    },
    whose: { yours: "Le toca a usted", ours: "Nos toca a nosotros", nobody: "No le toca a nadie" },
    today: "hoy",
    tomorrow: "mañana",
    on: (day) => `el ${day}`,
    by: (day) => `para el ${day}`,
    ofDays: (n) => `, día ${n} de nuestros primeros 14 días`,
    defaultCommitment: "carta",
  },
};

const LOCALE: Record<PathLanguage, string> = { en: "en-GB", es: "es" };

/** A civil day in words: "16 November", "16 de noviembre". Never an instant, never ISO. */
export function dayInWords(day: string, lang: PathLanguage): string {
  const m = CIVIL.exec(String(day ?? "").trim());
  if (!m) return "";
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "long", timeZone: "UTC" });
}

/** The weekday of a civil day: "Monday", "lunes". */
export function weekdayInWords(day: string, lang: PathLanguage): string {
  const m = CIVIL.exec(String(day ?? "").trim());
  if (!m) return "";
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(LOCALE[lang], { weekday: "long", timeZone: "UTC" });
}

/** One line in words. A var the sentence does not use is ignored; a brace never reaches the page. */
export function sayPathLine(l: PathLine, locale: unknown): string {
  const lang = pathLanguage(locale);
  const w = WHOLE_PATH_WORDS[lang];
  const v: Record<string, string> = { ...l.vars };
  const day = v.day;
  if (day) {
    v.weekday = weekdayInWords(day, lang);
    const gap = v.today ? daysBetween(v.today, day) : Number.NaN;
    v.dayWords = gap <= 0 ? w.today : gap === 1 ? w.tomorrow : w.on(dayInWords(day, lang));
    // Within the week its weekday says it: "by Friday". Beyond it, its date.
    v.when = gap === 0 ? w.today : gap === 1 ? w.tomorrow : w.by(gap < 7 ? v.weekday : dayInWords(day, lang));
    v.When = v.when.charAt(0).toUpperCase() + v.when.slice(1);
    v.ofDays = v.n ? w.ofDays(v.n) : "";
    v.day = dayInWords(day, lang);
  }
  if (!v.commitment) v.commitment = w.defaultCommitment;
  const said = PATH_WORDS[lang][l.key].replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "").replace(/\s{2,}/g, " ").trim();
  return l.more ? `${said} ${sayPathLine(l.more, locale)}` : said;
}

export interface SaidPath {
  step: string;
  after: string | null;
  whose: string;
}

/** The answer in the reader's language: the step, what comes after, and whose move it is. */
export function sayPath(a: PathAnswer, locale: unknown): SaidPath {
  return { step: sayPathLine(a.step, locale), after: a.after ? sayPathLine(a.after, locale) : null, whose: WHOLE_PATH_WORDS[pathLanguage(locale)].whose[a.whose] };
}
