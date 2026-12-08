/**
 * The words of the "steward" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "steward.beforeGameStartsFounderMakes": msg({ message: "Before the Game starts, a founder makes a new steward.", context: "server message: steward titles" }),
  "steward.chooseLeastOnePowerLeave": msg({ message: "Choose at least one power, or leave the list out to give every power.", context: "server message: steward title" }),
  "steward.confirmHandOverThenVillage": msg({ message: "Confirm the hand-over. From then on the village holds each power you named, and only a village vote hands one back.", context: "server message: steward handover" }),
  "steward.confirmThenPersonHoldsEvery": msg({ message: "Confirm it. From then on this person holds every power named here until they pass it on, or somebody takes the title away.", context: "server message: steward titles" }),
  "steward.everydayPowerPassesOnceGame": msg({ message: "An everyday power passes once the Game has started: the village then sets the stage that opens it, and every member keeps it.", context: "server message: steward handover" }),
  "steward.launchVoteOpenListWritten": msg({ message: "The launch vote is open, and this list is written into it. To change what the launch hands over, withdraw that vote and open a new one.", context: "server message: steward handover" }),
  "steward.lotHandOversOnceWait": msg({ message: "That is a lot of hand-overs at once. Wait a few minutes and try again.", context: "server message: steward handover" }),
  "steward.lotStewardsOnceWaitFew": msg({ message: "That is a lot of stewards at once. Wait a few minutes and try again.", context: "server message: steward titles" }),
  "steward.namePowersHandVillage": msg({ message: "Name the powers to hand to the village.", context: "server message: steward handover" }),
  "steward.onlyStewardHandsPowerVillage": msg({ message: "Only a steward hands a power to the village: somebody seated in a role that carries the steward's veto. Before the Game starts, a founder chooses what the launch hands over.", context: "server message: steward handover" }),
  "steward.powerNotWaitingCross": msg({ message: "That power is not waiting to cross.", context: "server message: steward handover" }),
  "steward.proposalDidNotNameSteward": msg({ message: "This proposal did not name you for the steward role, so there is nothing here for you to accept or decline.", context: "server message: steward slate" }),
  "steward.sayWhyStoppingVillageReads": msg({ message: "Say why you are stopping it. The village reads the reason beside the stop.", context: "server message: steward handover" }),
  "steward.sendPowersListEvenEmpty": msg({ message: "Send the powers as a list, even an empty one.", context: "server message: steward handover" }),
  "steward.sendPowersListKeysLeave": msg({ message: "Send the powers as a list of keys, or leave the list out to give every power.", context: "server message: steward title" }),
  "steward.signedAlreadyWaitsSecondSteward": msg({ message: "You signed this already. It waits for a second steward to sign the same list.", context: "server message: steward handover" }),
  "steward.sinceGameStartedNewSteward": msg({ message: "Since the Game started, a new steward is made by a village vote: open a role_seat ballot on the Steward role, and the steward holds every power from the moment it carries.", context: "server message: steward titles" }),
  "steward.standingExampleCannotMadeSteward": msg({ message: "A standing example cannot be made a steward.", context: "server message: steward titles" }),
  "steward.thereNobodyHereId": msg({ message: "There is nobody here with that id.", context: "server message: steward titles" }),
  "steward.vetoComesOnlyStewardRole": msg({ message: "The veto comes only with the Steward role, which the village fills by a vote.", context: "server message: steward title" }),
  "steward.voteClosedAnswersCarriesRecord": msg({ message: "This vote has closed, so the answers it carries are the record of what was decided and cannot change now.", context: "server message: steward slate" }),
  "steward.voteNoStewardRoleAccept": msg({ message: "This vote has no steward role to accept or decline.", context: "server message: steward slate" }),
};
