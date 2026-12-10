/**
 * EVERY AREA'S NOTICE KEYS AND MESSAGES, in one place. Written by scripts/i18n-notice-codemod.mjs, one line per area, sorted.
 * An area is the first word of a notice's type ("library", "badge", "stays"); its file holds that area's keys (what
 * shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of their words (noticeKeyMessages.ts). The bell's copy of
 * the same words is client/src/lib/noticeAreas/<area>.ts. The gate (client/src/lib/noticeKeys.gate.test.ts) holds the three to
 * one English.
 */
import { APPLICANT_NOTICE_KEYS, APPLICANT_NOTICE_MESSAGES } from "./applicant";
import { APPLICATION_NOTICE_KEYS, APPLICATION_NOTICE_MESSAGES } from "./application";
import { BADGE_NOTICE_KEYS, BADGE_NOTICE_MESSAGES } from "./badge";
import { COMMS_NOTICE_KEYS, COMMS_NOTICE_MESSAGES } from "./comms";
import { CONSENT_NOTICE_KEYS, CONSENT_NOTICE_MESSAGES } from "./consent";
import { HIDDEN_NOTICE_KEYS, HIDDEN_NOTICE_MESSAGES } from "./hidden";
import { INTRODUCTION_NOTICE_KEYS, INTRODUCTION_NOTICE_MESSAGES } from "./introduction";
import { LIBRARY_NOTICE_KEYS, LIBRARY_NOTICE_MESSAGES } from "./library";
import { MODERATION_NOTICE_KEYS, MODERATION_NOTICE_MESSAGES } from "./moderation";
import { QUEST_NOTICE_KEYS, QUEST_NOTICE_MESSAGES } from "./quest";
import { RITE_NOTICE_KEYS, RITE_NOTICE_MESSAGES } from "./rite";
import { ROLE_NOTICE_KEYS, ROLE_NOTICE_MESSAGES } from "./role";
import { STAYS_NOTICE_KEYS, STAYS_NOTICE_MESSAGES } from "./stays";
import { TERM_NOTICE_KEYS, TERM_NOTICE_MESSAGES } from "./term";

export const AREA_NOTICE_KEYS = {
  ...APPLICANT_NOTICE_KEYS,
  ...APPLICATION_NOTICE_KEYS,
  ...BADGE_NOTICE_KEYS,
  ...COMMS_NOTICE_KEYS,
  ...CONSENT_NOTICE_KEYS,
  ...HIDDEN_NOTICE_KEYS,
  ...INTRODUCTION_NOTICE_KEYS,
  ...LIBRARY_NOTICE_KEYS,
  ...MODERATION_NOTICE_KEYS,
  ...QUEST_NOTICE_KEYS,
  ...RITE_NOTICE_KEYS,
  ...ROLE_NOTICE_KEYS,
  ...STAYS_NOTICE_KEYS,
  ...TERM_NOTICE_KEYS,
} as const;

export const AREA_NOTICE_MESSAGES = {
  ...APPLICANT_NOTICE_MESSAGES,
  ...APPLICATION_NOTICE_MESSAGES,
  ...BADGE_NOTICE_MESSAGES,
  ...COMMS_NOTICE_MESSAGES,
  ...CONSENT_NOTICE_MESSAGES,
  ...HIDDEN_NOTICE_MESSAGES,
  ...INTRODUCTION_NOTICE_MESSAGES,
  ...LIBRARY_NOTICE_MESSAGES,
  ...MODERATION_NOTICE_MESSAGES,
  ...QUEST_NOTICE_MESSAGES,
  ...RITE_NOTICE_MESSAGES,
  ...ROLE_NOTICE_MESSAGES,
  ...STAYS_NOTICE_MESSAGES,
  ...TERM_NOTICE_MESSAGES,
} as const;
