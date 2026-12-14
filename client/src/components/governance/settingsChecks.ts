/**
 * A ROLE'S SETTINGS PROBLEMS, IN THE READER'S LANGUAGE (lane ES-A, 29 Nov 2026).
 *
 * parseSeatSettings (shared/seatSettings.ts) writes each problem and flag with its English `message`, which the server
 * sends as it is, and beside it a `code` and the `values` it was said with. The settings editor and the role
 * application's terms check draw the same sentence here, through the catalog, at render. A problem with no code (one
 * from an older server, or a code this build does not know) is said in its own English.
 *
 * Its own file, apart from parsedChecks.ts: the open form (pages/ProposeARole.tsx) imports that one for the terms
 * check, and its first view has a budget (scripts/route-first-view.json) that forty-seven sentences it never shows
 * would spend. The mirror is declared with `mirrorOf`, since the client already ships SETTINGS_WORDS (the parser runs
 * in the editor), so a production build drops each `message` and falls back to the shared entry.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/components/roleCard/payBandWords.ts says the same).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
// The app's one Lingui instance, activated in English at load: a check can run before any page mounts a provider.
import "@/i18n/i18n";
import { LIMITS, MEASURES_NEW, PAY_SHAPE_LIMITS, SETTINGS_WORDS, type SettingsCode } from "@shared/seatSettings";
import { drawWords, mirrorOf } from "@/i18n/wordTable";

const gatherings = LIMITS.gatherings;
const measures = LIMITS.scoreMeasures;
const shares = PAY_SHAPE_LIMITS.shares;
const fewest = MEASURES_NEW.min;
const most = MEASURES_NEW.max;

/** SETTINGS_WORDS in the reader's language: what a role's settings editor and the terms check say. */
export const SETTINGS_MIRROR = mirrorOf(() => SETTINGS_WORDS, {
  notAKey: (key: string) => msg({ message: `"${key}" is not one of this group's settings.`, context: "role terms: a settings check" }),
  voiceNever: msg({ message: "Voice is never a term of a role. Every member's say comes from the village's own rules.", context: "role terms: a settings check" }),
  commitmentUnderClocks: msg({ message: "Commitment is set under Clocks, as commitmentPct, in steps of 10.", context: "role terms: a settings check" }),
  deferredPay: msg({ message: "Deferred pay is written as a pay kind with a note.", context: "role terms: a settings check" }),
  tokensNotTerms: msg({ message: "Terms record money in a currency. Tokens are paid through the village's own rules.", context: "role terms: a settings check" }),
  needsWords: msg({ message: "This needs a few words.", context: "role terms: a settings check" }),
  notWords: msg({ message: "This needs to be words.", context: "role terms: a settings check" }),
  tooLong: (max: number) => msg({ message: `Keep this to ${max} characters.`, context: "role terms: a settings check" }),
  paymentDetails: msg({ message: "This looks like a bank or card number. Payment details are never stored in a role's terms.", context: "role terms: a settings check" }),
  ranksPeople: msg({ message: "A scoreboard measures the work. It never ranks people.", context: "role terms: a settings check" }),
  wholeOnly: msg({ message: "Whole numbers only.", context: "role terms: a settings check" }),
  outOfRange: (min: number, max: number) => msg({ message: `This runs from ${min} to ${max}.`, context: "role terms: a settings check" }),
  badDate: msg({ message: "A date reads year, month, day.", context: "role terms: a settings check" }),
  pickOne: msg({ message: "Pick one.", context: "role terms: a settings check" }),
  notOffered: msg({ message: "Pick one of the offered choices.", context: "role terms: a settings check" }),
  yesOrNo: msg({ message: "This is a yes or a no.", context: "role terms: a settings check" }),
  badCurrency: msg({ message: "A currency is a three letter code.", context: "role terms: a settings check" }),
  unknownCurrency: (code: string) => msg({ message: `${code} is not a currency code the platform knows. It is kept as written.`, context: "role terms: a settings check" }),
  notAGroup: msg({ message: "This group's settings did not arrive as a set of fields.", context: "role terms: a settings check" }),
  endAndLength: msg({ message: "An end date and a length in moons cannot both be set. Keep one.", context: "role terms: a settings check" }),
  commitmentSteps: msg({ message: "Commitment runs from 0 to 100 in steps of 10.", context: "role terms: a settings check" }),
  gatheringsList: msg({ message: "Gatherings arrive as a list.", context: "role terms: a settings check" }),
  tooManyGatherings: msg({ message: `Up to ${gatherings} standing gatherings.`, context: "role terms: a settings check" }),
  pickDay: msg({ message: "Pick a day.", context: "role terms: a settings check" }),
  badTime: msg({ message: "A time reads hours and minutes, 09:30.", context: "role terms: a settings check" }),
  quietDaysList: msg({ message: "Quiet days arrive as a list.", context: "role terms: a settings check" }),
  quietDayOnce: msg({ message: "Each quiet day once.", context: "role terms: a settings check" }),
  badTimeZone: msg({ message: "That is not a time zone name.", context: "role terms: a settings check" }),
  unpaidNoAmount: msg({ message: "An unpaid or honorary role records no amount.", context: "role terms: a settings check" }),
  tbdNoAmount: msg({ message: "Open for negotiation records no amount yet. Pick fixed or a range once it is agreed.", context: "role terms: a settings check" }),
  rangeNeedsBounds: msg({ message: "A range records its lowest and highest amounts.", context: "role terms: a settings check" }),
  boundsNeedRange: msg({ message: "Lowest and highest amounts belong to a range.", context: "role terms: a settings check" }),
  highestBelowLowest: msg({ message: "The highest amount is below the lowest.", context: "role terms: a settings check" }),
  badSplit: msg({ message: `A split is up to ${shares} shares, each a label and a whole percent, adding to no more than 100.`, context: "role terms: a settings check" }),
  mostBelowFewest: msg({ message: "The most tasks a moon is below the fewest.", context: "role terms: a settings check" }),
  doneWhenAlwaysOn: msg({ message: "Every task has a done when. That part is always on.", context: "role terms: a settings check" }),
  measuresList: msg({ message: "Measures arrive as a list.", context: "role terms: a settings check" }),
  tooManyMeasures: msg({ message: `Up to ${measures} measures.`, context: "role terms: a settings check" }),
  notASign: msg({ message: "That is not a sign the platform can count.", context: "role terms: a settings check" }),
  measuresNew: msg({ message: `Name ${fewest} to ${most} measures of how we'll know it's working.`, context: "role terms: a settings check" }),
  presetsList: msg({ message: "Preset provenance arrives as a list.", context: "role terms: a settings check" }),
  notAPresetId: msg({ message: "That is not a preset's id.", context: "role terms: a settings check" }),
  badPresetVersion: msg({ message: "A preset's version is a whole number.", context: "role terms: a settings check" }),
  onePresetEach: msg({ message: "Each group starts from one preset.", context: "role terms: a settings check" }),
  wordsShape: msg({ message: "The suggested wordings arrive as one line for each setting.", context: "role terms: a settings check" }),
  notASet: msg({ message: "A role's settings arrive as a set of groups.", context: "role terms: a settings check" }),
  otherVersion: msg({ message: "These settings were written for a different version of the platform.", context: "role terms: a settings check" }),
});

/** A settings problem as parseSeatSettings writes it; `code` and `values` may be missing from an older answer. */
export interface SettingsProblemLike {
  message: string;
  code?: SettingsCode | string;
  values?: readonly unknown[];
}

/** A parseSeatSettings problem or flag in the reader's language, or its own English when it carries no code this build knows. */
export function settingsProblemText(p: SettingsProblemLike, i18n: I18n = appI18n): string {
  if (!p.code || !Object.prototype.hasOwnProperty.call(SETTINGS_MIRROR, p.code)) return p.message;
  const said = drawWords(SETTINGS_MIRROR, i18n)[p.code as SettingsCode] as string | ((...a: unknown[]) => string);
  return typeof said === "function" ? said(...(p.values ?? [])) : said;
}
