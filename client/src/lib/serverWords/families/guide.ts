/**
 * The words of the "guide" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "guide.chooseVillageGuideOutsideAgent": msg({ message: "Choose the village guide or the outside agent.", context: "server message: guide choice" }),
  "guide.doNotOpenApplicantProcess": msg({ message: "You do not open the applicant process, so there are no applications to tell you about.", context: "server message: guide applications" }),
  "guide.guideDraftNewFaqModules": msg({ message: "The guide can draft a new FAQ or a module's switch for review. That one is made by hand, on its own page.", context: "server message: guide filing" }),
  "guide.longerThanGuideDraftReview": msg({ message: "That is longer than the guide can draft for review. Shorten it, or write it on its own page.", context: "server message: guide filing" }),
  "guide.moduleOffPreviewMembersPublic": msg({ message: "A module is off, preview, members or public.", context: "server message: guide filing" }),
  "guide.newFaqNeedsItsQuestion": msg({ message: "A new FAQ needs its question.", context: "server message: guide filing" }),
  "guide.rolesTermsPayStayOwn": msg({ message: "A role's terms and pay stay in your own hands, so the guide does not draft them.", context: "server message: guide filing" }),
  "guide.sLotSwitchingTryAgain": msg({ message: "That's a lot of switching. Try again in a little while.", context: "server message: guide choice" }),
  "guide.thereNoModuleNameHere": msg({ message: "There is no module by that name here. Open the Module Library to see what the village can run.", context: "server message: guide filing" }),
};
