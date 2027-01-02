/**
 * THE NAMES OF THE TERMS WE OFFER, IN THE READER'S LANGUAGE. The server serves each setting, and each one still being talked about, by
 * its English name (`OFFER_LABELS`, shared/counterOffer.ts); a name not here, such as one role's price, is said as it came.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/components/roleCard/payBandWords.ts says the same).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { drawKeyed, englishKeyed } from "@/i18n/wordTable";

export const OFFER_NAMES = englishKeyed({
  Term: msg({ message: "Term", context: "role terms: a setting a check names" }),
  Clocks: msg({ message: "Clocks", context: "role terms: a setting a check names" }),
  Rhythm: msg({ message: "Rhythm", context: "role terms: a setting a check names" }),
  Allowance: msg({ message: "Allowance", context: "role terms: a setting a check names" }),
  Bonus: msg({ message: "Bonus", context: "role terms: a setting a check names" }),
  Goals: msg({ message: "Goals", context: "role terms: a setting a check names" }),
  Scoreboard: msg({ message: "Scoreboard", context: "role terms: a setting a check names" }),
  Ending: msg({ message: "Ending", context: "role terms: a setting a check names" }),
  Commitment: msg({ message: "Commitment", context: "reviewer's terms panel for a proposal" }),
});

/** One setting's name in the reader's language. */
export const offerName = (english: string, i18n: I18n = appI18n): string => drawKeyed(OFFER_NAMES, english, i18n);
