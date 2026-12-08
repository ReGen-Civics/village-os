/**
 * The words of the "conflict" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
 * One message per code; the server's `refuse(...)` call names the code and carries the same English, and
 * serverWords.test.ts fails when the two differ. Appended by scripts/i18n-refuse-codemod.mjs; the English is edited
 * together with the server call, never alone.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it, and skips one that
// only has the type (words.ts says the same). "compiledBy" is what keeps the import a value; nothing reads it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const compiledBy = i18n;

export const words: Readonly<Record<string, MessageDescriptor>> = {
  "conflict.agreementAdoptedChangingAdoptingNew": msg({ message: "This agreement is adopted. Changing it is adopting a new version: check its review date and adopt it.", context: "server message: conflict agreement" }),
  "conflict.askedThreeTimesTodayMost": msg({ message: "You have asked three times today, the most for one day. Each ask is recorded, and every contact you asked shows how to reach them on this page.", context: "server message: conflict agreement" }),
  "conflict.chooseOneOutsideContactsAgreement": msg({ message: "Choose one of the outside contacts the agreement names.", context: "server message: conflict agreement" }),
  "conflict.doorCarriesNoWordsRecords": msg({ message: "This door carries no words. It records that you asked and shows you how to reach them; what you want to say, you say to them yourself.", context: "server message: conflict agreement" }),
  "conflict.villageSAgreementNamesNobody": msg({ message: "This village's agreement names nobody outside the village yet.", context: "server message: conflict agreement" }),
  "conflict.whatAgreementAlreadySays": msg({ message: "That is what the agreement already says.", context: "server message: conflict agreement" }),
};
