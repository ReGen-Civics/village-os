/**
 * APPLY FOR SEATS, ON TERMS.
 *
 * One entry of WIZARD_TYPE_CONFIGS, kept in its own file because wizardConfig.ts
 * sits near the monolith ratchet's threshold (the same reason roleSeatType.ts
 * lives apart). wizardConfig.ts lists it first, where it always stood.
 *
 * ONE APPLICATION, ONE TO THREE ROLES (seat settings PR4; D3). A member who would
 * hold three seats applies once, so their pay, allowance and bonus are recorded
 * once. The subject step picks the seats (`seatPicks`), the terms step is one
 * `seatSettings` field judged by `parseSeatSettings`, the parser the route uses,
 * and an optional first day lets an application for next season wait for it.
 *
 * IT PUBLISHES FOR REAL. `role_application` is in the server's
 * CONDUCTABLE_TYPES, and `POST /api/governance/role-applications` either puts
 * the application in front of a live holder of the power that seats people or
 * opens the village's vote on it (server/routes/seatApplications.ts). So the
 * review step leaves out the sensing sentences (`opensVote`).
 *
 * DRAFTS KEEP LOADING. The id stays `role_application`. A draft saved when the
 * subject was one seat (`seatId`) publishes as an application for that seat;
 * the old terms fields ride along in the stored payload unread.
 *
 * `?seat=<id>` opens the wizard on this type with that seat picked and its
 * terms on offer in the terms step (`roleApplicationStart`), which is where a
 * seat card's raised hand sends a member who reads terms.
 */
import { beyondOf, hasBeyond } from "@shared/beyondTheRole";
import { aboutYouBody, aboutYouOf } from "@/components/openProposal/AboutYou";
import { aboutYouAlwaysChecked, aboutYouStepProblem } from "./AboutYouField";
import { UserPlus } from "lucide-react";
import { carriedTerms } from "@shared/carriedTerms";
import { parseSeatSettings } from "@shared/seatSettings";
import { MAX_SEATS } from "@shared/seatApplications";
import { seatsFromSearch } from "@shared/seatApplyLinks";
import { ALIGN_WORDS } from "@shared/alignments";
import type { WizardTypeConfig } from "./wizardConfig";
import { atLeast } from "./wizardValidators";
import { pickedSeats } from "./SeatPicksField";
import { fetchApplication } from "./seatApplicationsApi";
import { fetchSeasonCached } from "@/lib/gameApi";
import { OPEN_AIM_MAX } from "@shared/openProposals";
import { isDoor } from "./wizardDoor";
import { TERM_KEYS, commitmentWords, isCommitment, judgeTermsStep, notesAsText, overallChoice, type TermAnswers, type TermKey } from "@shared/termsWords";
import { goalsAsText, parseGoals, type ProposalGoal } from "@shared/proposalGoals";
import { isTextDraft, withoutDraftFlag, type DraftableGoal } from "@shared/seraDrafts";
import { atMostRoles, draftBlocked, moreToFix, pickRole, pickVillageGoal, sayAim, termsUnanswered } from "./applicationChecks";
import { marksOf } from "./seraDraftAnswers";
import { goalsRefusal, termsRefusal } from "./parsedChecks";
import { settingsProblemText } from "./settingsChecks";

/** The goals the member listed, as the list holds them (GoalsField), or none. */
export function goalsOfAnswers(a: Record<string, unknown>): ProposalGoal[] {
  return Array.isArray(a.goals) ? (a.goals as ProposalGoal[]) : [];
}

/** The goals step's verdict, in the shared rules' own words: at least one, each with a title and a done when. */
export const goalsProblem = (v: unknown): string | null => {
  // A goal Sera drafted is the member's only once they edit or keep it.
  if (Array.isArray(v) && v.some((g) => (g as DraftableGoal)?.seraDraft === true)) return draftBlocked(["goals"]);
  const judged = parseGoals(v ?? [], {});
  return judged.ok ? null : goalsRefusal(judged);
};

/**
 * The door's terms answer (joining lane PR 3): an answer to each setting the roles have written, the
 * candidate's commitment, and the terms on offer it showed (TermsOnOfferField). `choice` and `note` are
 * the whole answer in the older words: "talk" when any setting is, with each note on a line.
 */
export interface TermsChoice {
  choice: "accept" | "talk";
  note: string;
  settings: unknown;
  answers: TermAnswers;
  /** Null until chosen: there is no default. */
  commitmentPct: number | null;
  /** The settings the picked roles have written: each needs an answer. */
  written: TermKey[];
}

export function termsChoiceOf(v: unknown): TermsChoice | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const judged = judgeTermsStep({ answers: o.answers, commitmentPct: 0 }, []);
  const answers = judged.ok ? judged.value.answers : {};
  const written = Array.isArray(o.written) ? TERM_KEYS.filter((k) => (o.written as unknown[]).includes(k)) : [];
  return {
    choice: overallChoice(answers),
    note: notesAsText(answers),
    settings: o.settings ?? null,
    answers,
    commitmentPct: isCommitment(o.commitmentPct) ? o.commitmentPct : null,
    written,
  };
}

/** The door's terms verdict: each written setting answered, the commitment chosen, and terms the route will read. */
export const termsChoiceProblem = (v: unknown, a: Record<string, unknown>): string | null => {
  if (!isDoor(a)) return null;
  const t = termsChoiceOf(v);
  if (!t) return termsUnanswered();
  const judged = judgeTermsStep({ answers: t.answers, commitmentPct: t.commitmentPct }, t.written);
  if (!judged.ok) return termsRefusal(judged);
  return settingsProblem(t.settings);
};

/** The member door's answers as the route stores them (shared/seatApplications.ts parseApplicationAnswers). */
export function doorAnswers(a: Record<string, unknown>): Record<string, unknown> {
  const goal = String(a.servesGoal ?? "").trim();
  const t = termsChoiceOf(a.termsChoice);
  return {
    aim: String(a.aim ?? "").trim() || null,
    servesGoal: goal && goal !== NO_SEASON_GOALS ? goal : null,
    terms: t ? { choice: t.choice, note: t.note.trim(), answers: t.answers, commitmentPct: t.commitmentPct } : null,
    goals: goalsForRoute(a),
    // About you (PR 2): judged again by the route, which knows which roles are always checked.
    ...aboutYouBody(aboutYouOf(a.aboutYou), aboutYouAlwaysChecked(a)),
    // Beyond the role: sent only when something was written, kept exactly as written (shared/beyondTheRole.ts).
    ...(hasBeyond(beyondOf(a.beyond)) ? { beyond: beyondOf(a.beyond) } : {}),
  };
}

/** The goals as the route reads them: blank rows left out, each tied to a role (the only one, when there is one). */
export function goalsForRoute(a: Record<string, unknown>): ProposalGoal[] {
  const seats = pickedSeats(a.seatIds ?? a.seatId);
  return withoutDraftFlag(goalsOfAnswers(a))
    .filter((g) => g.title?.trim() || g.doneWhen?.trim() || g.moves || g.serves || g.date)
    .map((g) => ({ ...g, roleId: g.roleId || seats[0] || "", serves: g.serves === NO_SEASON_GOALS ? "" : g.serves }));
}

/** No goals for the season yet: the goal field answers this for the member (SeasonGoalField). */
export const NO_SEASON_GOALS = "none";

/**
 * THE DOOR'S DELIVERABLES: the aim, the goal served and the terms choice
 * lead, then the member's own list, the way the open form's card reads to a
 * decider (deliverablesOf, server/lib/openProposalDecide.ts). Any other start
 * publishes its deliverables as written.
 */
export function doorDeliverables(a: Record<string, unknown>): unknown {
  if (!isDoor(a)) return goalsForRoute(a).length ? goalsAsText(goalsForRoute(a)) : a.deliverables;
  const lines: string[] = [];
  const aim = String(a.aim ?? "").trim();
  if (aim) lines.push(`Aim: ${aim}`); // i18n-ok: stored in the proposal record in English, which every decider reads; not drawn to the member
  const goal = String(a.servesGoal ?? "").trim();
  if (goal && goal !== NO_SEASON_GOALS) lines.push(`Serves the village goal: ${goal}`); // i18n-ok: stored in the proposal record in English, which every decider reads; not drawn to the member
  const t = termsChoiceOf(a.termsChoice);
  if (t?.choice === "accept") lines.push("Accepts the terms on offer."); // i18n-ok: stored in the proposal record in English, which every decider reads; not drawn to the member
  if (t?.choice === "talk") lines.push(`Wants to talk about the terms: ${t.note.trim()}`); // i18n-ok: stored in the proposal record in English, which every decider reads; not drawn to the member
  if (t && t.commitmentPct !== null) lines.push(commitmentWords(t.commitmentPct));
  const own = goalsForRoute(a).length ? goalsAsText(goalsForRoute(a)) : String(a.deliverables ?? "").trim();
  return [lines.join("\n"), own].filter(Boolean).join("\n\n");
}

/** The whole preset the terms step starts from when nothing is written yet. */
export const ROLE_APPLICATION_PREFILL = "platform:whole-volunteer-seat";

/** The terms field's verdict: the parser's first refusal, in the reader's language. */
export const settingsProblem = (v: unknown): string | null => {
  const parsed = parseSeatSettings(v);
  if (parsed.ok) return null;
  const first = parsed.problems[0];
  const more = parsed.problems.length - 1;
  return moreToFix(settingsProblemText(first), more);
};

/** The seats field's verdict: one to five. */
export const seatsProblem = (v: unknown): string | null => {
  const n = pickedSeats(v).length;
  if (n === 0) return pickRole();
  if (n > MAX_SEATS) return atMostRoles(MAX_SEATS);
  return null;
};

export const ROLE_APPLICATION_TYPE: WizardTypeConfig = {
  id: "role_application",
  group: "Recurring", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
  icon: UserPlus,
  title: "Make a proposal for a role", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
  description:
    "Propose to join the team in one role or up to three, with what you'll have done by the end of the season and the terms you hold them on.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
  consequence:
    "Your proposal and its terms go to whoever welcomes people into roles, or to the whole village by vote. Every member can read the terms. A vote names the roles, never you or the money.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
  opensVote: true,
  // Its route asks terms.read, the member rung, never proposal.open, so the
  // card stays live for a member who may not open the other votes (TypeCards).
  opensVoteForMembers: true,
  // The candidate aligns as they propose, with the words Review shows: they never click twice.
  aligns: true,
  publishLabel: ALIGN_WORDS.proposeAndAlign,
  publish: {
    path: "/api/governance/role-applications",
    body: (a) => ({
      seatIds: pickedSeats(a.seatIds ?? a.seatId),
      // The door's own answers (aim, the goal served, the terms choice) lead the
      // deliverables, where every decider already reads them (doorDeliverables).
      deliverables: doorDeliverables(a),
      fitStatement: a.fitStatement,
      // B1 (0369): the door's answers, structured, so the proposal's card shows them.
      ...(isDoor(a) ? { answers: doorAnswers(a) } : goalsForRoute(a).length ? { answers: { goals: goalsForRoute(a) } } : {}),
      // The door sends the terms on offer it showed, unchanged; every other start sends the terms written.
      seatSettings: isDoor(a) ? (termsChoiceOf(a.termsChoice)?.settings ?? null) : (a.seatSettings ?? null),
      // Sent only when picked: no first day means "as soon as it is adopted".
      ...(String(a.startsNoEarlierThan ?? "").trim() ? { startsNoEarlierThan: String(a.startsNoEarlierThan).trim() } : {}),
      // From the member's season plan: a season still to come sets the first day to its own.
      ...(String(a.seasonId ?? "").trim() ? { seasonId: String(a.seasonId).trim() } : {}),
      // A renewal of terms the member holds (PR8): adopted, it supersedes them.
      ...(String(a.supersedesId ?? "").trim() ? { supersedesId: String(a.supersedesId).trim() } : {}),
    }),
  },
  steps: {
    subject: {
      label: "The roles", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      intro: "Which roles you propose to hold. Pick every role you would hold this season, up to three, and your terms cover them all.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      fields: [
        {
          key: "seatIds",
          kind: "seatPicks",
          label: "Roles", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          max: MAX_SEATS,
          required: true,
          problem: seatsProblem,
          tip: "Roles come from the village's org chart. One proposal for several roles records your terms once.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
        },
      ],
    },
    beyond: {
      label: "Beyond the role", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      intro: "Optional, and kept exactly as you write it: how you'd like to grow, show up for the team and the land, and what else you'd love to bring.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      fields: [
        {
          key: "beyond",
          kind: "beyondTheRole",
          label: "Beyond the role", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          // The member door only, as About you: a renewal or a season plan carries on a seat. Never required.
          showWhen: isDoor,
        },
      ],
    },
    details: {
      label: "Your season", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      intro: "Why you, your aim, and your goals for this moon with how you will know each is done.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      fields: [
        {
          key: "fitStatement",
          kind: "textarea",
          rows: 4,
          maxLength: 1500,
          label: "Why you", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          required: true,
          // The member reads the label "Why you", so the problem names it the same way (red team U11).
          problem: atLeast(30, '"Why you"'),
        },
        {
          // The open form asks it, so the member door does too (brief v2, 5.4).
          key: "aim",
          kind: "text",
          maxLength: OPEN_AIM_MAX,
          label: "Your aim for the season", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          placeholder: "Food grows here every season, and two more people know how.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          required: true,
          showWhen: isDoor,
          problem: (v, a) =>
            isDoor(a) && !String(v ?? "").trim() ? sayAim() : isTextDraft(String(v ?? ""), marksOf(a).aim) ? draftBlocked(["aim"]) : null,
        },
        {
          // Joining lane PR 1: a list of goals, each with a "done when", where a textarea of tasks stood.
          key: "goals",
          kind: "goalsList",
          label: "Your goals for your first moon", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          help: "Each with a \"done when\", so anyone can check it without asking you. Members read this; a vote never shows it.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          required: true,
          problem: goalsProblem,
        },
        {
          key: "servesGoal",
          kind: "seasonGoal",
          label: "Which of the village's goals for the season your work serves", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          required: true,
          showWhen: isDoor,
          problem: (v, a) => (isDoor(a) && !String(v ?? "").trim() ? pickVillageGoal() : null),
        },
      ],
    },
    about: {
      label: "About you", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      intro: "A few facts, up to six references, and how a background check works. Your time zone is on your profile and your earliest start is the first day on the next step, so we don't ask them again.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      fields: [
        {
          key: "aboutYou",
          kind: "aboutYou",
          label: "About you", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          help: "Only the people who decide your proposal see this. No AI reads it.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          // The member door only: a renewal or a season plan carries on a seat, so it asks no references.
          showWhen: isDoor,
          problem: (v, a) => aboutYouStepProblem(v, a) ?? (isTextDraft(aboutYouOf(v).story, marksOf(a).story) ? draftBlocked(["story"]) : null),
        },
      ],
    },
    terms: {
      doorLabel: "The terms", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      doorIntro: "Each role's suggestion for the eight settings. Accept each one, or mark it let's talk: the people deciding see your answers. You don't write terms here.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      label: "Your terms", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      intro: "The terms you would hold these roles on. Start from a preset, or from the role's own terms on offer, and change what does not fit.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
      fields: [
        {
          // The door reads the terms on offer and accepts them or asks to talk (Rye, form v2); it never writes terms.
          key: "termsChoice",
          kind: "termsOnOffer",
          label: "The terms on offer", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          required: true,
          showWhen: isDoor,
          problem: termsChoiceProblem,
        },
        {
          key: "seatSettings",
          kind: "seatSettings",
          label: "Settings", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          showWhen: (a) => !isDoor(a),
          prefillWhole: ROLE_APPLICATION_PREFILL,
          help: "Every member can read these terms. Money in them is recorded here and paid outside the platform.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          problem: settingsProblem,
        },
        {
          key: "startsNoEarlierThan",
          kind: "date",
          label: "First day", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
          help: "Leave it empty to start as soon as you join the team. Pick the first day of next season to propose for next season's roles now.", // i18n-ok: key, translated at draw time by ww() in wizardWords.ts
        },
      ],
    },
  },
};

/**
 * WHERE A WIZARD OPENED FROM A SEAT STARTS.
 *
 * `?type=role_application&seat=<id>` (the address `proposeTermsHref` builds)
 * opens this type with the seat picked. Anything else is no start at all, and
 * the wizard opens on its type step as it always has.
 *
 * Season plans (RC1) add two: `renew=<id>` picks a seat the member already
 * holds ("Carry on"), and `season=<id>` names the season they plan, which the
 * publish sends so a season still to come sets the first day.
 *
 * SEVERAL SEATS FROM ONE ADDRESS (the character page's "Propose these"):
 * `seat` repeated, or `seats=a,b,c`, read by `seatsFromSearch`. The list is
 * handed over as it came. The seats step judges it: more than five is refused
 * by `seatsProblem`, and a full seat is taken off by `SeatPicksField`, which
 * names it.
 */
export function roleApplicationStart(search: string): { type: "role_application"; answers: Record<string, unknown> } | null {
  const q = new URLSearchParams(search);
  if (q.get("type") !== "role_application") return null;
  // Several seats at once (`seat` repeated, or `seats=a,b`) from the character page's "Propose these".
  const listed = seatsFromSearch(q);
  const renew = String(q.get("renew") ?? "").trim();
  const seats = listed.length > 0 ? listed : renew ? [renew] : [];
  const season = String(q.get("season") ?? "").trim();
  const supersedes = String(q.get("supersedes") ?? "").trim();
  // A DOOR: roles picked on a role card, the roles board or "Roles that fit", to apply for them
  // (Rye, 10 Nov 2026). A renewal, a supersession or a season plan writes its own terms, so it is not one.
  const door = listed.length > 0 && !renew && !supersedes && !season && q.get("terms") !== "write";
  return {
    type: "role_application",
    answers: {
      ...(seats.length ? { seatIds: seats } : {}),
      ...(season ? { seasonId: season } : {}),
      ...(supersedes ? { supersedesId: supersedes } : {}),
      ...(door ? { door: true } : {}),
    },
  };
}

/**
 * A RENEWAL STARTS FROM THE TERMS IT RENEWS (seat settings PR8). The term
 * warning's "Carry on" names the application the member holds the seat
 * through; the wizard then starts from that application's seats and terms,
 * so renewing on the same terms is one pass through Review. The days in those
 * terms are the old term's and stay behind (shared/carriedTerms.ts): a copied
 * end day asked for a role that was over before the season it was for, which
 * the server refused after Review. Undefined when the application cannot be
 * read: the wizard then starts as it always has.
 */
export async function renewalPrefill(supersedesId: unknown, seasonId?: unknown): Promise<{ seatIds: string[]; settings: unknown } | undefined> {
  const id = String(supersedesId ?? "").trim();
  if (!/^sa-[0-9a-f]{16}$/.test(id)) return undefined;
  const a = await fetchApplication(id);
  if (!a.ok) return undefined;
  const app = a.data.application;
  const agreed = parseSeatSettings(app.settings);
  const season = (await fetchSeasonCached())?.seasons?.find((s) => s.id === seasonId);
  const settings = agreed.ok && agreed.settings ? carriedTerms(agreed.settings, { firstDay: season?.startsOn ?? app.term.endsOn, endsOn: season?.endsOn }) : app.settings;
  return { seatIds: app.seats.map((s) => s.id), settings };
}

/**
 * The terms on offer for the first picked seat, as the terms step's starting
 * point, or undefined when there are none to offer.
 *
 * Read from the org chart the wizard already holds: `termsOffer` is on a seat
 * only for a reader holding terms.read, so a reader without it gets the
 * platform preset, the same as a seat with nothing on offer.
 */
export function offerPrefill(seatIds: unknown, org: { roles?: any[] } | null): unknown {
  const first = pickedSeats(seatIds)[0];
  if (!first || !org || !Array.isArray(org.roles)) return undefined;
  const seat = org.roles.find((r) => String(r?.id ?? "") === first);
  const raw = seat?.termsOffer;
  if (raw === null || raw === undefined) return undefined;
  const parsed = parseSeatSettings(raw);
  return parsed.ok && parsed.settings ? parsed.settings : undefined;
}
