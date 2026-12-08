/**
 * The words of the "sera" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "sera.accountAgentSeraSAgent": msg({ message: "That account is an agent. Sera's agent acts only for people.", context: "server message: sera agent" }),
  "sera.actionAlreadyUndone": msg({ message: "That action was already undone.", context: "server message: sera agent" }),
  "sera.actionWroteNothingThereNothing": msg({ message: "That action wrote nothing, so there is nothing to put back.", context: "server message: sera agent" }),
  "sera.anotherLinkLandedFirstNothing": msg({ message: "Another link landed first. Nothing was written.", context: "server message: sera agent" }),
  "sera.doesNotLookLikeSera": msg({ message: "That does not look like a Sera owner id.", context: "server message: sera agent" }),
  "sera.giveDraftTitle": msg({ message: "Give the draft a title.", context: "server message: sera agent" }),
  "sera.keepCharacters": msg({ message: "Keep the {k} to {max} characters.", context: "server message: sera agent" }),
  "sera.memberAlreadyLinkedSeraOwner": msg({ message: "That member is already linked to a Sera owner. A steward decides that one.", context: "server message: sera agent" }),
  "sera.memberNoRecapMoonYet": msg({ message: "That member has no recap for that moon yet.", context: "server message: sera agent" }),
  "sera.memberSTaskBoardOff": msg({ message: "That member's task board is off.", context: "server message: sera agent" }),
  "sera.nameMemberUserid": msg({ message: "Name the member: userId.", context: "server message: sera agent" }),
  "sera.nameSeraOwnerSeraownerid": msg({ message: "Name the Sera owner: seraOwnerId.", context: "server message: sera agent" }),
  "sera.noChangeSeraSInbox": msg({ message: "No change to Sera's inbox is waiting.", context: "server message: sera inbox change" }),
  "sera.onlyHolderCashPaySteward": msg({ message: "Only a holder of cash.pay or of the steward veto can confirm this.", context: "server message: sera inbox change" }),
  "sera.onlyHolderCashPayStewardVetoCancel": msg({ message: "Only a holder of cash.pay or of the steward veto can cancel this.", context: "server message: sera inbox change" }),
  "sera.partVillageNotOpenMembers": msg({ message: "That part of the village is not open to members here, so Sera's agent writes nothing there.", context: "server message: sera agent" }),
  "sera.personSwitchedBoardPersonSwitches": msg({ message: "A person switched that board. A person switches it again.", context: "server message: sera agent" }),
  "sera.recapAlreadyHoldsItem": msg({ message: "That recap already holds this item.", context: "server message: sera agent" }),
  "sera.recapLeftDraftNothingMore": msg({ message: "That recap has left Draft, so nothing more is suggested on it.", context: "server message: sera agent" }),
  "sera.sayTrueFalse": msg({ message: "Say on: true or on: false.", context: "server message: sera agent" }),
  "sera.sayWhatItemText": msg({ message: "Say what the item is: text.", context: "server message: sera agent" }),
  "sera.secondHolderConfirmsChangeCannot": msg({ message: "A second holder confirms the change. It cannot be the person who proposed it.", context: "server message: sera inbox change" }),
  "sera.seraSActionsUndoneDays": msg({ message: "Sera's actions can be undone for {UNDO_DAYS} days, and this one is older.", context: "server message: sera agent" }),
  "sera.seraSAgentDidSame": msg({ message: "Sera's agent did the same thing to this member again later. Undo that later action first.", context: "server message: sera agent" }),
  "sera.seraSAgentNeverActs": msg({ message: "Sera's agent never acts on its own account.", context: "server message: sera agent" }),
  "sera.thereNoCircleId": msg({ message: "There is no circle with that id.", context: "server message: sera agent" }),
  "sera.thereNoMemberId": msg({ message: "There is no member with that id.", context: "server message: sera agent" }),
  "sera.thereNoSuchSeraAction": msg({ message: "There is no such Sera action.", context: "server message: sera agent" }),
  "sera.thereNoSuchSeraTool": msg({ message: "There is no such Sera tool.", context: "server message: sera agent" }),
};
