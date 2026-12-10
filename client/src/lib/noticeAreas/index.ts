/**
 * EVERY AREA'S NOTICE WORDS FOR THE BELL, in one place. Written by scripts/i18n-notice-codemod.mjs, one line per area, sorted.
 * Each area file holds the `msg` of every title and body its keys have, word for word what its producers write.
 */
import { AGENT_NOTICE_WORDS } from "./agent";
import { ASK_NOTICE_WORDS } from "./ask";
import { BADGE_NOTICE_WORDS } from "./badge";
import { CALENDAR_NOTICE_WORDS } from "./calendar";
import { CASH_NOTICE_WORDS } from "./cash";
import { COMMS_NOTICE_WORDS } from "./comms";
import { CONTACT_NOTICE_WORDS } from "./contact";
import { EXCHANGE_NOTICE_WORDS } from "./exchange";
import { EXIT_NOTICE_WORDS } from "./exit";
import { FORUM_NOTICE_WORDS } from "./forum";
import { HIDDEN_NOTICE_WORDS } from "./hidden";
import { INTRODUCTION_NOTICE_WORDS } from "./introduction";
import { LIBRARY_NOTICE_WORDS } from "./library";
import { MODERATION_NOTICE_WORDS } from "./moderation";
import { MOON_NOTICE_WORDS } from "./moon";
import { PAYMENT_NOTICE_WORDS } from "./payment";
import { QUEST_NOTICE_WORDS } from "./quest";
import { REDEMPTION_NOTICE_WORDS } from "./redemption";
import { RITE_NOTICE_WORDS } from "./rite";
import { SEASON_NOTICE_WORDS } from "./season";
import { SESSION_NOTICE_WORDS } from "./session";
import { STAYS_NOTICE_WORDS } from "./stays";
import { TASK_NOTICE_WORDS } from "./task";
import { THANKS_NOTICE_WORDS } from "./thanks";
import { WALLET_NOTICE_WORDS } from "./wallet";

export const AREA_NOTICE_WORDS = {
  ...AGENT_NOTICE_WORDS,
  ...ASK_NOTICE_WORDS,
  ...BADGE_NOTICE_WORDS,
  ...CALENDAR_NOTICE_WORDS,
  ...CASH_NOTICE_WORDS,
  ...COMMS_NOTICE_WORDS,
  ...CONTACT_NOTICE_WORDS,
  ...EXCHANGE_NOTICE_WORDS,
  ...EXIT_NOTICE_WORDS,
  ...FORUM_NOTICE_WORDS,
  ...HIDDEN_NOTICE_WORDS,
  ...INTRODUCTION_NOTICE_WORDS,
  ...LIBRARY_NOTICE_WORDS,
  ...MODERATION_NOTICE_WORDS,
  ...MOON_NOTICE_WORDS,
  ...PAYMENT_NOTICE_WORDS,
  ...QUEST_NOTICE_WORDS,
  ...REDEMPTION_NOTICE_WORDS,
  ...RITE_NOTICE_WORDS,
  ...SEASON_NOTICE_WORDS,
  ...SESSION_NOTICE_WORDS,
  ...STAYS_NOTICE_WORDS,
  ...TASK_NOTICE_WORDS,
  ...THANKS_NOTICE_WORDS,
  ...WALLET_NOTICE_WORDS,
} as const;
