/**
 * The words of the "vouch" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "vouch.admittingSomebodyOutrightStewardS": msg({ message: "Admitting somebody outright is a steward's. It is how a village with vouching off admits people, and how a village that lost one of its three keeps growing.", context: "server message: vouches" }),
  "vouch.alreadyVouchedThemVouchGiven": msg({ message: "You have already vouched for them. A vouch is given once.", context: "server message: vouches" }),
  "vouch.cannotVouchYourself": msg({ message: "You cannot vouch for yourself.", context: "server message: vouches" }),
  "vouch.namingSomebodyContributorStewardS": msg({ message: "Naming somebody a contributor is a steward's, and it exists for a village with no tokens to pay anybody in.", context: "server message: vouches" }),
  "vouch.thereNobodyHereName": msg({ message: "There is nobody here by that name.", context: "server message: vouches" }),
  "vouch.theyAlreadyMemberVillage": msg({ message: "They are already a member of this village.", context: "server message: vouches" }),
  "vouch.theyNotMemberVillageYet": msg({ message: "They are not a member of this village yet. Vouch them in first, and then you can name them a contributor.", context: "server message: vouches" }),
  "vouch.vouchNeedsSomebodyGivingSomebody": msg({ message: "A vouch needs somebody giving it and somebody receiving it.", context: "server message: vouches" }),
  "vouch.vouchingSomebodyOpensContributorOnce": msg({ message: "Vouching for somebody opens at Contributor: once you are a member and the village has paid you for something you brought it. Then you can speak for the next person who arrives.", context: "server message: vouches" }),
};
