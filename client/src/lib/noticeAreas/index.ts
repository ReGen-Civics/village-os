/**
 * EVERY AREA'S NOTICE WORDS FOR THE BELL, in one place. Written by scripts/i18n-notice-codemod.mjs, one line per area, sorted.
 * Each area file holds the `msg` of every title and body its keys have, word for word what its producers write.
 */
import { BADGE_NOTICE_WORDS } from "./badge";
import { BALLOT_NOTICE_WORDS } from "./ballot";
import { COMMS_NOTICE_WORDS } from "./comms";
import { GOVERNANCE_NOTICE_WORDS } from "./governance";
import { HIDDEN_NOTICE_WORDS } from "./hidden";
import { INTRODUCTION_NOTICE_WORDS } from "./introduction";
import { LIBRARY_NOTICE_WORDS } from "./library";
import { MODERATION_NOTICE_WORDS } from "./moderation";
import { QUEST_NOTICE_WORDS } from "./quest";
import { RITE_NOTICE_WORDS } from "./rite";
import { STAYS_NOTICE_WORDS } from "./stays";

export const AREA_NOTICE_WORDS = {
  ...BADGE_NOTICE_WORDS,
  ...BALLOT_NOTICE_WORDS,
  ...COMMS_NOTICE_WORDS,
  ...GOVERNANCE_NOTICE_WORDS,
  ...HIDDEN_NOTICE_WORDS,
  ...INTRODUCTION_NOTICE_WORDS,
  ...LIBRARY_NOTICE_WORDS,
  ...MODERATION_NOTICE_WORDS,
  ...QUEST_NOTICE_WORDS,
  ...RITE_NOTICE_WORDS,
  ...STAYS_NOTICE_WORDS,
} as const;
