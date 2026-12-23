/**
 * WHAT WAS SAVED, WHAT COMES NEXT, AND WHAT IS STILL MISSING, in the reader's language: the mirrors of `STEP_DONE`
 * (shared/stepDone.ts) and of the reasons a proposal cannot be submitted yet (`SUBMIT_REFUSALS`,
 * shared/roleProposals.ts). Both English tables ship with the page already, so these are declared with `mirrorOf`
 * and the build drops their second copy of the English (client/src/i18n/wordTable.ts).
 */
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { drawWords, mirrorOf, useWords } from "@/i18n/wordTable";
import { MAX_PROPOSAL_ROLES, PROPOSAL_WORDS, type SubmitRefusalKey } from "@shared/roleProposals";
import { STEP_DONE } from "@shared/stepDone";
import type { StepKey } from "./proposalWords";

const max = MAX_PROPOSAL_ROLES;

export const STEP_DONE_MIRROR = mirrorOf(() => STEP_DONE, {
  welcome: {
    saved: msg({ message: "You started.", context: "role proposal, after a screen: saved" }),
    next: msg({ message: "Three questions, in your own words.", context: "role proposal, after a screen: next" }),
  },
  yours: {
    saved: msg({ message: "Your words, kept as you wrote them.", context: "role proposal, after a screen: saved" }),
    next: msg({ message: "Pick the roles, or propose a new one.", context: "role proposal, after a screen: next" }),
  },
  roles: {
    saved: msg({ message: "The roles you picked are saved.", context: "role proposal, after a screen: saved" }),
    next: msg({ message: "Beyond the role comes next, and it is optional.", context: "role proposal, after a screen: next" }),
  },
  beyond: {
    saved: msg({ message: "Your words beyond the role are kept as you wrote them.", context: "role proposal, after a screen: saved" }),
    next: msg({ message: "Each role's words come next.", context: "role proposal, after a screen: next" }),
  },
  words: {
    saved: msg({ message: "The words on your roles are saved.", context: "role proposal, after a screen: saved" }),
    next: msg({ message: "Your aim for the season comes next.", context: "role proposal, after a screen: next" }),
  },
  season: {
    saved: msg({ message: "What you wrote for the season is saved.", context: "role proposal, after a screen: saved" }),
    next: msg({ message: "Terms and review dates come next.", context: "role proposal, after a screen: next" }),
  },
  terms: {
    saved: msg({ message: "Your terms are saved.", context: "role proposal, after a screen: saved" }),
    next: msg({ message: "A preview of your card comes next.", context: "role proposal, after a screen: next" }),
  },
  preview: {
    saved: msg({ message: "You looked over your card.", context: "role proposal, after a screen: saved" }),
    next: msg({ message: "Share it first if you like, then submit it.", context: "role proposal, after a screen: next" }),
  },
});

const refusals = (): Pick<typeof PROPOSAL_WORDS, SubmitRefusalKey> => PROPOSAL_WORDS;

/** Why it cannot be submitted yet. Keyed by the server's union, so a reason added there and not here fails the compiler. */
export const BLOCKED_MIRROR = mirrorOf(refusals, {
  noTargetSubmit: msg({ message: "Next season's dates aren't set yet. Submit once they are.", context: "role proposal, why it cannot be submitted yet" }),
  targetEnded: msg({ message: "The season this draft is for has already ended. Start a new draft for the next one.", context: "role proposal, why it cannot be submitted yet" }),
  noRoles: msg({ message: "Pick at least one role, one the village has or a new one.", context: "role proposal, why it cannot be submitted yet" }),
  tooManyRoles: msg({ message: `One proposal holds at most ${max} roles. Propose the rest in a second one.`, context: "role proposal, why it cannot be submitted yet" }),
  noSeason: msg({ message: "Write your aim and at least one goal for the season, then submit.", context: "role proposal, why it cannot be submitted yet" }),
  noAim: msg({ message: "Write your aim for the season, then submit.", context: "role proposal, why it cannot be submitted yet" }),
  noSeasonalGoal: msg({ message: "Write at least one seasonal goal, then submit.", context: "role proposal, why it cannot be submitted yet" }),
});

/** Both in the reader's language, for a component. */
export function useStepWords() {
  return { done: useWords(STEP_DONE_MIRROR), blocked: useWords(BLOCKED_MIRROR) };
}

/** The reasons in `i18n`'s language, for an answer built outside a render. */
export const blockedWords = (i18n: I18n = appI18n) => drawWords(BLOCKED_MIRROR, i18n);

/** The part of the season step a reason leads to. */
export type SeasonPart = "aim" | "goal";

/** The step where a reason is put right, or null where waiting is all there is to do. */
export const BLOCKED_AT: Record<SubmitRefusalKey, { step: StepKey; part?: SeasonPart } | null> = {
  noTargetSubmit: null,
  targetEnded: null,
  noRoles: { step: "roles" },
  tooManyRoles: { step: "roles" },
  noSeason: { step: "season", part: "aim" },
  noAim: { step: "season", part: "aim" },
  noSeasonalGoal: { step: "season", part: "goal" },
};
