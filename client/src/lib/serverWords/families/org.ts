/**
 * The words of the "org" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "org.accountWrittenCouldNotRead": msg({ message: "The account was written and could not be read back.", context: "server message: org accounts" }),
  "org.alreadyAskedRoleStewardFront": msg({ message: "You have already asked for this role, and a steward has it in front of them", context: "server message: org" }),
  "org.askAlreadyBeenAnswered": msg({ message: "That ask has already been answered", context: "server message: org" }),
  "org.bringMeNotMineHold": msg({ message: "Bring me, Not mine to hold and the runbook change by consent: propose them through an org chart draft.", context: "server message: org" }),
  "org.changesCannotAppliedFirst": msg({ message: "{blocked} change(s) cannot be applied. First: {blocked2}", context: "server message: org drafts" }),
  "org.charactersArriveListVillageS": msg({ message: "Characters arrive as a list of the village's character keys.", context: "server message: org chart" }),
  "org.chooseGatheringVentureRuns": msg({ message: "Choose the gathering this venture runs.", context: "server message: org accounts" }),
  "org.circleSIdMostCharacters": msg({ message: "A circle's id is at most 64 characters", context: "server message: org" }),
  "org.decisionWrittenCouldNotRead": msg({ message: "The decision was written and could not be read back", context: "server message: org redemptions" }),
  "org.declaringHowCircleDecidesBelongs": msg({ message: "Declaring how this circle decides belongs to its delegate, org.declare holders and admins", context: "server message: org" }),
  "org.declaringVillageSShapeBelongs": msg({ message: "Declaring the village's shape belongs to org.declare holders and admins", context: "server message: org" }),
  "org.draftChangedSinceOpenedRead": msg({ message: "This draft changed since you opened it. Read it again before publishing.", context: "server message: org drafts" }),
  "org.draftNoChanges": msg({ message: "This draft has no changes in it", context: "server message: org drafts" }),
  "org.draftPublishedSomeoneElseWhile": msg({ message: "This draft was published by someone else while this was being applied", context: "server message: org drafts" }),
  "org.draftRevertedSomeoneElseWhile": msg({ message: "This draft was reverted by someone else while this was being undone", context: "server message: org drafts" }),
  "org.giveAccountName": msg({ message: "Give the account a name.", context: "server message: org accounts" }),
  "org.howManyPeopleRoleHolds": msg({ message: "How many people a role holds is a whole number, 1 or more.", context: "server message: org chart" }),
  "org.keepNoteCharacters": msg({ message: "Keep the note to 280 characters.", context: "server message: org draft revise" }),
  "org.kindMustOrgRoleCircle": msg({ message: "kind must be org_role or circle", context: "server message: org" }),
  "org.linkAlreadyExists": msg({ message: "That link already exists", context: "server message: org relations" }),
  "org.mostCharacters": msg({ message: "{key} is at most {max} characters", context: "server message: org seatings" }),
  "org.mustText": msg({ message: "{key} must be text", context: "server message: org seatings" }),
  "org.nameLeastOneRoleList": msg({ message: "Name at least one role to list. Listing none would empty every list.", context: "server message: org" }),
  "org.nameMemberRoleBeingConfirmed": msg({ message: "Name the member this role is being confirmed for", context: "server message: org" }),
  "org.newRoleArrivesSetFields": msg({ message: "A new role arrives as a set of fields, such as its name and aim.", context: "server message: org chart" }),
  "org.noDocumentedSeatingId": msg({ message: "No documented seating with that id", context: "server message: org seatings" }),
  "org.noLiveSeatingId": msg({ message: "No live seating with that id", context: "server message: org seatings" }),
  "org.noSuchLink": msg({ message: "No such link", context: "server message: org" }),
  "org.noSuchRedemption": msg({ message: "No such redemption", context: "server message: org redemptions" }),
  "org.notOneVillageSCharacters": msg({ message: "\"{slice}\" is not one of this village's characters.", context: "server message: org chart" }),
  "org.onlyPeopleWhoRunVenture": msg({ message: "Only the people who run this venture can cancel its redemption", context: "server message: org redemptions" }),
  "org.onlyPublishedDraftReverted": msg({ message: "Only a published draft can be reverted", context: "server message: org drafts" }),
  "org.opMustOne": msg({ message: "op must be one of: {ops}", context: "server message: org" }),
  "org.parentcircleidMustCircleIdNull": msg({ message: "parentCircleId must be a circle id or null", context: "server message: org" }),
  "org.payingVentureSAccountNot": msg({ message: "Paying a venture's account is not open in this village yet.", context: "server message: org accounts" }),
  "org.pickUpRootsRoleOne": msg({ message: "Pick up to {MAX_ROOTS_ON_WORK} roots for a role. This one names {length}.", context: "server message: org chart" }),
  "org.redemptionWrittenCouldNotRead": msg({ message: "The redemption was written and could not be read back", context: "server message: org redemptions" }),
  "org.retiredBringRoleBackBefore": msg({ message: "{name} is retired. Bring the role back before it holds credits.", context: "server message: org accounts" }),
  "org.roleNeedsName": msg({ message: "A role needs a name.", context: "server message: org chart" }),
  "org.roleNotRecordedUnderName": msg({ message: "That role is not recorded under your name", context: "server message: org" }),
  "org.roleSAccountabilitiesArriveList": msg({ message: "A role's accountabilities arrive as a list.", context: "server message: org chart" }),
  "org.roleSCircleNamedCircle": msg({ message: "A role's circle is named by the circle's id, as text.", context: "server message: org chart" }),
  "org.roleSCriticalityNormalHigh": msg({ message: "A role's criticality is normal or high.", context: "server message: org chart" }),
  "org.roleSIdTextSuch": msg({ message: "A role's id is text, such as kitchen-steward.", context: "server message: org chart" }),
  "org.roleSNameText": msg({ message: "A role's name is text.", context: "server message: org chart" }),
  "org.roleSOrderWholeNumber": msg({ message: "A role's order is a whole number.", context: "server message: org chart" }),
  "org.roleSWordsArriveSet": msg({ message: "A role's words arrive as a set of fields.", context: "server message: org draft revise" }),
  "org.roleStandingExampleOpenAccount": msg({ message: "That role is a standing example. Open an account for a real venture role.", context: "server message: org accounts" }),
  "org.runOwnCreditsCannotGo": msg({ message: "You run {label}, so your own credits cannot go into its account. Members pay a venture, and the venture redeems.", context: "server message: org accounts" }),
  "org.seatingAlreadyBeenClaimedEnded": msg({ message: "That seating has already been claimed or ended", context: "server message: org" }),
  "org.sendFocusNoteBoth": msg({ message: "Send a focus, a note, or both", context: "server message: org seatings" }),
  "org.thereAlreadyProposedReorganisationsWaiti": msg({ message: "There are already {openCap} proposed reorganisations waiting. Decide on some before more arrive.", context: "server message: org drafts" }),
  "org.thereNoEarlierListingPut": msg({ message: "There is no earlier listing to put back.", context: "server message: org" }),
  "org.thereNoGatheringIdCalendar": msg({ message: "There is no gathering with that id on the calendar.", context: "server message: org accounts" }),
  "org.thereNoRoleIdOrg": msg({ message: "There is no role with that id in the org chart.", context: "server message: org accounts" }),
  "org.theseRoleWordsChangeConsent": msg({ message: "These role words change by consent: this role exists while, what it can decide on its own, what it does regularly, holding it well, and its time. Propose them through an org chart draft.", context: "server message: org" }),
  "org.unknownKindService": msg({ message: "Unknown kind of service.", context: "server message: org accounts" }),
  "org.ventureDoesNotRunGathering": msg({ message: "That venture does not run that gathering.", context: "server message: org accounts" }),
  "org.ventureNoAccount": msg({ message: "That venture has no account.", context: "server message: org accounts" }),
  "org.ventureNoAccountHere": msg({ message: "That venture has no account here.", context: "server message: org accounts" }),
  "org.ventureNoAccountYetOpen": msg({ message: "That venture has no account yet. Open one first.", context: "server message: org accounts" }),
  "org.ventureRunGatheringOneKind": msg({ message: "A venture can run a gathering. That is the one kind of service there is.", context: "server message: org accounts" }),
  "org.villageVotingDraftCannotChanged": msg({ message: "The village is voting on this draft, so it cannot be changed until the vote closes. Withdraw the draft to stop the vote.", context: "server message: org drafts" }),
  "org.villageVotingDraftCannotChangedPublished": msg({ message: "The village is voting on this draft, so it cannot be changed or published until the vote closes. Withdraw the draft to stop the vote.", context: "server message: org" }),
};
