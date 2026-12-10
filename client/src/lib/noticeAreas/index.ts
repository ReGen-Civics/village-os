/**
 * EVERY AREA'S NOTICE WORDS FOR THE BELL, in one place. Written by scripts/i18n-notice-codemod.mjs, one line per area, sorted.
 * Each area file holds the `msg` of every title and body its keys have, word for word what its producers write.
 */
import { APPLICANT_NOTICE_WORDS } from "./applicant";
import { APPLICATION_NOTICE_WORDS } from "./application";
import { BADGE_NOTICE_WORDS } from "./badge";
import { COMMS_NOTICE_WORDS } from "./comms";
import { CONSENT_NOTICE_WORDS } from "./consent";
import { HIDDEN_NOTICE_WORDS } from "./hidden";
import { INTRODUCTION_NOTICE_WORDS } from "./introduction";
import { LIBRARY_NOTICE_WORDS } from "./library";
import { MODERATION_NOTICE_WORDS } from "./moderation";
import { QUEST_NOTICE_WORDS } from "./quest";
import { RITE_NOTICE_WORDS } from "./rite";
import { ROLE_NOTICE_WORDS } from "./role";
import { STAYS_NOTICE_WORDS } from "./stays";
import { TERM_NOTICE_WORDS } from "./term";

export const AREA_NOTICE_WORDS = {
  ...APPLICANT_NOTICE_WORDS,
  ...APPLICATION_NOTICE_WORDS,
  ...BADGE_NOTICE_WORDS,
  ...COMMS_NOTICE_WORDS,
  ...CONSENT_NOTICE_WORDS,
  ...HIDDEN_NOTICE_WORDS,
  ...INTRODUCTION_NOTICE_WORDS,
  ...LIBRARY_NOTICE_WORDS,
  ...MODERATION_NOTICE_WORDS,
  ...QUEST_NOTICE_WORDS,
  ...RITE_NOTICE_WORDS,
  ...ROLE_NOTICE_WORDS,
  ...STAYS_NOTICE_WORDS,
  ...TERM_NOTICE_WORDS,
} as const;
