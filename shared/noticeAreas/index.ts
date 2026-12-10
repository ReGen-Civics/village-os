/**
 * EVERY AREA'S NOTICE KEYS AND MESSAGES, in one place. Written by scripts/i18n-notice-codemod.mjs, one line per area, sorted.
 * An area is the first word of a notice's type ("library", "badge", "stays"); its file holds that area's keys (what
 * shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of their words (noticeKeyMessages.ts). The bell's copy of
 * the same words is client/src/lib/noticeAreas/<area>.ts. The gate (client/src/lib/noticeKeys.gate.test.ts) holds the three to
 * one English.
 */
import { AGENT_NOTICE_KEYS, AGENT_NOTICE_MESSAGES } from "./agent";
import { BADGE_NOTICE_KEYS, BADGE_NOTICE_MESSAGES } from "./badge";
import { CASH_NOTICE_KEYS, CASH_NOTICE_MESSAGES } from "./cash";
import { COMMS_NOTICE_KEYS, COMMS_NOTICE_MESSAGES } from "./comms";
import { CONTACT_NOTICE_KEYS, CONTACT_NOTICE_MESSAGES } from "./contact";
import { EXCHANGE_NOTICE_KEYS, EXCHANGE_NOTICE_MESSAGES } from "./exchange";
import { EXIT_NOTICE_KEYS, EXIT_NOTICE_MESSAGES } from "./exit";
import { FORUM_NOTICE_KEYS, FORUM_NOTICE_MESSAGES } from "./forum";
import { HIDDEN_NOTICE_KEYS, HIDDEN_NOTICE_MESSAGES } from "./hidden";
import { INTRODUCTION_NOTICE_KEYS, INTRODUCTION_NOTICE_MESSAGES } from "./introduction";
import { LIBRARY_NOTICE_KEYS, LIBRARY_NOTICE_MESSAGES } from "./library";
import { MODERATION_NOTICE_KEYS, MODERATION_NOTICE_MESSAGES } from "./moderation";
import { PAYMENT_NOTICE_KEYS, PAYMENT_NOTICE_MESSAGES } from "./payment";
import { QUEST_NOTICE_KEYS, QUEST_NOTICE_MESSAGES } from "./quest";
import { REDEMPTION_NOTICE_KEYS, REDEMPTION_NOTICE_MESSAGES } from "./redemption";
import { RITE_NOTICE_KEYS, RITE_NOTICE_MESSAGES } from "./rite";
import { SEASON_NOTICE_KEYS, SEASON_NOTICE_MESSAGES } from "./season";
import { STAYS_NOTICE_KEYS, STAYS_NOTICE_MESSAGES } from "./stays";
import { THANKS_NOTICE_KEYS, THANKS_NOTICE_MESSAGES } from "./thanks";
import { WALLET_NOTICE_KEYS, WALLET_NOTICE_MESSAGES } from "./wallet";

export const AREA_NOTICE_KEYS = {
  ...AGENT_NOTICE_KEYS,
  ...BADGE_NOTICE_KEYS,
  ...CASH_NOTICE_KEYS,
  ...COMMS_NOTICE_KEYS,
  ...CONTACT_NOTICE_KEYS,
  ...EXCHANGE_NOTICE_KEYS,
  ...EXIT_NOTICE_KEYS,
  ...FORUM_NOTICE_KEYS,
  ...HIDDEN_NOTICE_KEYS,
  ...INTRODUCTION_NOTICE_KEYS,
  ...LIBRARY_NOTICE_KEYS,
  ...MODERATION_NOTICE_KEYS,
  ...PAYMENT_NOTICE_KEYS,
  ...QUEST_NOTICE_KEYS,
  ...REDEMPTION_NOTICE_KEYS,
  ...RITE_NOTICE_KEYS,
  ...SEASON_NOTICE_KEYS,
  ...STAYS_NOTICE_KEYS,
  ...THANKS_NOTICE_KEYS,
  ...WALLET_NOTICE_KEYS,
} as const;

export const AREA_NOTICE_MESSAGES = {
  ...AGENT_NOTICE_MESSAGES,
  ...BADGE_NOTICE_MESSAGES,
  ...CASH_NOTICE_MESSAGES,
  ...COMMS_NOTICE_MESSAGES,
  ...CONTACT_NOTICE_MESSAGES,
  ...EXCHANGE_NOTICE_MESSAGES,
  ...EXIT_NOTICE_MESSAGES,
  ...FORUM_NOTICE_MESSAGES,
  ...HIDDEN_NOTICE_MESSAGES,
  ...INTRODUCTION_NOTICE_MESSAGES,
  ...LIBRARY_NOTICE_MESSAGES,
  ...MODERATION_NOTICE_MESSAGES,
  ...PAYMENT_NOTICE_MESSAGES,
  ...QUEST_NOTICE_MESSAGES,
  ...REDEMPTION_NOTICE_MESSAGES,
  ...RITE_NOTICE_MESSAGES,
  ...SEASON_NOTICE_MESSAGES,
  ...STAYS_NOTICE_MESSAGES,
  ...THANKS_NOTICE_MESSAGES,
  ...WALLET_NOTICE_MESSAGES,
} as const;
