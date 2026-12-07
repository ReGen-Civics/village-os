/**
 * BEYOND THE ROLE'S WORDS IN THE READER'S LANGUAGE (shared/beyondTheRole.ts; the lead, 1 Dec 2026).
 *
 * `BEYOND_EN` is the English source: the section's own words, and the four platform prompts taken straight from
 * `BEYOND_PROMPTS`, so the client can never drift from the server's English. The components draw the mirror
 * through `useBeyondWords()`. beyondWords.test.ts holds the mirror equal to the English, entry by entry.
 */
// A value import of the runtime, so the build compiles these messages (proposalWordsMirror.ts says why).
import { i18n as appI18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { BEYOND_PROMPTS, type BeyondKey } from "@shared/beyondTheRole";
import { drawWords, useWords, type Drawn, type WordMirror } from "@/i18n/wordTable";

export const BEYOND_EN = {
  title: "Beyond the role", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  lede: "Your proposal already says how your work serves the role. This part is for the rest of you: how you'd like to grow, how you'd show up for the team and the land, and what else you'd love to bring. Answer any you like, in writing or by voice.", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  optional: "All of this is optional. Your proposal sends the same with or without it.", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  kept: "Kept exactly as you wrote them", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  placeholder: "Optional", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  /** The reviewers' read, folded, before the circle's consent (circle consent lane, 1 Dec 2026). */
  readerHeading: "In their own words, beyond the role", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  /** The person's own read-only copy on their proposal's page. */
  ownHeading: "Your words, beyond the role", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  ownLine: "Only the people who decide your proposal, and the people asked about it, read these.", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  /** Offered back at the season's end, on the member's own season summary (the lead, 1 Dec 2026). */
  seasonHeading: "What you hoped, beyond the role", // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  seasonFor: (roles: string) => `From your proposal for ${roles}. Only you read this, and it is never in the picture you share.`, // i18n-ok: the English source; BEYOND_MIRROR below carries the messages and beyondWords.test.ts holds them equal
  promptGrow: BEYOND_PROMPTS.grow,
  promptTeam: BEYOND_PROMPTS.team,
  promptLand: BEYOND_PROMPTS.land,
  promptGift: BEYOND_PROMPTS.gift,
};

export const BEYOND_MIRROR: WordMirror<typeof BEYOND_EN> = {
  title: msg({ message: "Beyond the role", context: "beyond the role: the section's title" }),
  lede: msg({ message: "Your proposal already says how your work serves the role. This part is for the rest of you: how you'd like to grow, how you'd show up for the team and the land, and what else you'd love to bring. Answer any you like, in writing or by voice.", context: "beyond the role: the section's lede" }),
  optional: msg({ message: "All of this is optional. Your proposal sends the same with or without it.", context: "beyond the role: it is optional" }),
  kept: msg({ message: "Kept exactly as you wrote them", context: "beyond the role: answers are kept as written" }),
  placeholder: msg({ message: "Optional", context: "beyond the role: the hint inside each answer box" }),
  readerHeading: msg({ message: "In their own words, beyond the role", context: "beyond the role: the reviewers' folded read" }),
  ownHeading: msg({ message: "Your words, beyond the role", context: "beyond the role: the person's own read-only copy" }),
  ownLine: msg({ message: "Only the people who decide your proposal, and the people asked about it, read these.", context: "beyond the role: who reads the person's own answers" }),
  seasonHeading: msg({ message: "What you hoped, beyond the role", context: "beyond the role: offered back on the member's season summary" }),
  seasonFor: (roles) => msg({ message: `From your proposal for ${roles}. Only you read this, and it is never in the picture you share.`, context: "beyond the role: offered back on the season summary, the roles it was for" }),
  promptGrow: msg({ message: "What do you want to grow in yourself through this work?", context: "beyond the role: the platform's prompt, grow" }),
  promptTeam: msg({ message: "How would you like to show up for the people beside you, and for how we grow together?", context: "beyond the role: the platform's prompt, team" }),
  promptLand: msg({ message: "What do you hope your work makes possible for the land and the community around us?", context: "beyond the role: the platform's prompt, land" }),
  promptGift: msg({ message: "Is there a gift, craft or idea you'd love to bring beyond this role? A side project, a practice, something you'd start.", context: "beyond the role: the platform's prompt, gift" }),
};

export type BeyondWords = Drawn<typeof BEYOND_EN>;

export function useBeyondWords(): BeyondWords {
  return useWords(BEYOND_MIRROR);
}

/** Outside a component (a test, a helper). */
export function beyondWords(): BeyondWords {
  return drawWords(BEYOND_MIRROR, appI18n);
}

/** The platform's prompt for a key, in the reader's language. */
export function platformPrompt(w: BeyondWords, key: BeyondKey): string {
  return key === "grow" ? w.promptGrow : key === "team" ? w.promptTeam : key === "land" ? w.promptLand : w.promptGift;
}
