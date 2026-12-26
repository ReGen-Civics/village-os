/**
 * The words of the "power" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "power.alreadySitsThereNothingVillage": msg({ message: "{firstName} already sits in {roleName}. There is nothing for the village to decide here.", context: "server message: power hands" }),
  "power.giveGroupNamePeopleRecognise": msg({ message: "Give the group a name people will recognise it by.", context: "server message: power group create" }),
  "power.guideCantAnswerRightNow": msg({ message: "The guide can't answer right now. The powers page lists every power and how it opens.", context: "server message: power guide" }),
  "power.memberRoleBothNamedWithout": msg({ message: "A member and a role are both named without an @ in them.", context: "server message: power hands" }),
  "power.nameNoLettersNumbersThere": msg({ message: "That name has no letters or numbers in it, so there is nothing to call the group.", context: "server message: power group create" }),
  "power.onePlatformSExampleRoles": msg({ message: "That is one of the platform's example roles, not one of this village's. Declare a role of your own first.", context: "server message: power hands" }),
  "power.roleSNameTooLong": msg({ message: "That role's name is too long for the record to hold beside the member. Shorten the role id first.", context: "server message: power hands" }),
  "power.sLotAskingOneHour": msg({ message: "That's a lot of asking for one hour. The powers page lists every power and how it opens.", context: "server message: power guide" }),
  "power.saySentenceWhatGroupBecomes": msg({ message: "Say in a sentence what this group is for. It becomes the group's own description.", context: "server message: power group create" }),
  "power.sayWhyPersonRoleWhole": msg({ message: "Say why this person for this role. The whole roll reads this before voting.", context: "server message: power hands" }),
  "power.sendNewNameNewPurpose": msg({ message: "Send a new name, a new purpose, or both.", context: "server message: power group create" }),
  "power.sitsUntilNameLaterEnd": msg({ message: "{firstName} sits in {roleName} until {endsOn}. Name an end date later than that, and the village decides on the time after it.", context: "server message: power hands" }),
  "power.stewardNextSeasonNotSet": msg({ message: "A steward role lasts one season, and the season after this one is not set yet. Add it in Admin first, then open this vote.", context: "server message: power hands" }),
  "power.stewardVotedInAlready": msg({ message: "{firstName} is voted in until {endsOn} already. A steward role lasts one season at a time, so open this vote once that season has begun.", context: "server message: power hands" }),
  "power.thereNoMemberId": msg({ message: "There is no member by that id.", context: "server message: power hands" }),
  "power.villageAlreadyGroupNameChoose": msg({ message: "This village already has a group by that name. Choose another, or open that one.", context: "server message: power group create" }),
  "power.villageAlreadyGroupNameChooseAnother": msg({ message: "This village already has a group by that name. Choose another.", context: "server message: power group create" }),
};
