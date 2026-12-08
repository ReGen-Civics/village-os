/**
 * The words of the "user" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "user.accountNoAddressSend": msg({ message: "That account has no address to send to", context: "server message: user" }),
  "user.agentAccountCannotHoldFounder": msg({ message: "An agent account cannot hold the founder role.", context: "server message: user" }),
  "user.agentAccountDoesNotChange": msg({ message: "An agent account does not change anyone's role.", context: "server message: user" }),
  "user.founderRoleEndedWhenVillage": msg({ message: "The founder role ended when this village launched, so nobody new can be made one. An administrator is the most this can set here. From now on a village's powers are held through roles: a member asks for the steward role, and the village votes on it.", context: "server message: user" }),
  "user.lastAccountAdministerVillageCannot": msg({ message: "This is the last account that can administer this village, so it cannot be stood down. A deployment must never strand itself", context: "server message: user" }),
  "user.lastFounderCannotDemoted": msg({ message: "The last founder cannot be demoted", context: "server message: user" }),
  "user.onlyFounderChangeRoles": msg({ message: "Only a founder can change roles", context: "server message: user" }),
  "user.onlyFounderGiveFounderRole": msg({ message: "Only a founder can give the founder role", context: "server message: user" }),
  "user.onlyFounderSendFounderPassword": msg({ message: "Only a founder can send a founder a password link", context: "server message: user" }),
  "user.roleMustMemberAdminFounder": msg({ message: "role must be member, admin, or founder", context: "server message: user" }),
};
