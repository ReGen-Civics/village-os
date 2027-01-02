/**
 * GOVERNANCE NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/governance.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const GOVERNANCE_NOTICE_KEYS = {
  "governance.launchContributionsDone": { type: "governance", values: { done: "text", not: "text" } },
  "governance.contributionLineFell": { type: "governance", values: {} },
  "governance.contributionLineFellNamed": { type: "governance", values: { name: "text" } },
  "governance.launchContributionHeld": { type: "governance", values: { name: "text" } },
  "governance.acceptedSuggestedChange": { type: "governance", values: { accepter: "text", label: "text", suggester: "text" } },
  "governance.applicationAdopted": { type: "governance", values: { roles: "list" } },
  "governance.applicationAdoptedNoRole": { type: "governance", values: {} },
  "governance.applicationHeldFull": { type: "governance", values: { roles: "list" } },
  "governance.applicationHeldFullNoRole": { type: "governance", values: {} },
  "governance.applicationNotAdopted": { type: "governance", values: { roles: "list" } },
  "governance.applicationNotAdoptedNoRole": { type: "governance", values: {} },
  "governance.applicationWaiting": { type: "governance", values: { roles: "list" } },
  "governance.applicationWaitingNoRole": { type: "governance", values: {} },
  "governance.askedCoSignKey": { type: "governance", values: { name: "text", what: "text" } },
  "governance.askedCoSignNew": { type: "governance", values: { asker: "text" } },
  "governance.badgeVoteNotCarried": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.badgeVoteTooFew": { type: "governance", values: { title: "text" } },
  "governance.declinedNewVillageSigning": { type: "governance", values: { name: "text" } },
  "governance.delegateLeft": { type: "governance", values: {} },
  "governance.exportAuthorised": { type: "governance", values: {} },
  "governance.exportCarried": { type: "governance", values: { title: "text" } },
  "governance.exportNotAuthorised": { type: "governance", values: { title: "text" } },
  "governance.grantCarried": { type: "governance", values: { title: "text" } },
  "governance.grantNotCarried": { type: "governance", values: { title: "text" } },
  "governance.grantTooFew": { type: "governance", values: { title: "text" } },
  "governance.keyLandsHoursUnless": { type: "governance", values: { coolingHours: "count", what: "text", name: "text" } },
  "governance.launchVoteCarried": { type: "governance", values: {} },
  "governance.launchVoteCarriedNamed": { type: "governance", values: { title: "text" } },
  "governance.orgDraftCarried": { type: "governance", values: { title: "text" } },
  "governance.orgDraftNotCarried": { type: "governance", values: { title: "text" } },
  "governance.orgDraftTooFew": { type: "governance", values: { title: "text" } },
  "governance.proposalWentVillageVote": { type: "governance", values: { title: "text" } },
  "governance.proposedTurning": { type: "governance", values: { proposerFirstName: "text", what: "text" } },
  "governance.roleCarriesIntoNext": { type: "governance", values: {} },
  "governance.sponsoredProposal": { type: "governance", values: { name: "text" } },
  "governance.suggestedChange": { type: "governance", values: { suggester: "text", label: "text" } },
  "governance.suggestionCarried": { type: "governance", values: { title: "text" } },
  "governance.suggestionNotCarried": { type: "governance", values: { title: "text" } },
  "governance.suggestionTooFew": { type: "governance", values: { title: "text" } },
  "governance.tooFewRollSaid": { type: "governance", values: {} },
  "governance.tooFewRollSaidWindowEnded": { type: "governance", values: {} },
  "governance.tooFewVillageVoted": { type: "governance", values: { title: "text" } },
  "governance.tooFewVillageVotedChange": { type: "governance", values: { title: "text" } },
  "governance.tooFewVillageVotedHowVotes": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.tooFewVillageVotedNothingAdopted": { type: "governance", values: { title: "text" } },
  "governance.tooFewVillageVotedNothingChanged": { type: "governance", values: { title: "text" } },
  "governance.tooFewVillageVotedReturn": { type: "governance", values: { title: "text" } },
  "governance.villageAdoptedAgreement": { type: "governance", values: { title: "text", reviewAt: "day" } },
  "governance.villageAdoptedAgreementNoReview": { type: "governance", values: { title: "text" } },
  "governance.villageCarried": { type: "governance", values: { title: "text", who: "text", what: "text" } },
  "governance.villageCarriedConflictAgreement": { type: "governance", values: { title: "text" } },
  "governance.villageCarriedExitPolicy": { type: "governance", values: { title: "text" } },
  "governance.villageCarriedGoverningPurpose": { type: "governance", values: { title: "text" } },
  "governance.villageCarriedNoLongerSits": { type: "governance", values: { title: "text", name: "text", who: "text" } },
  "governance.villageCarriedOneVillage": { type: "governance", values: { title: "text", name: "text" } },
  "governance.villageCarriedSitsToday": { type: "governance", values: { title: "text", name: "text", who: "text", endsOn: "day" } },
  "governance.villageCarriedThatMemberNoLongerSits": { type: "governance", values: { title: "text", who: "text" } },
  "governance.villageDidNotAdopt": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotCarry": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotCarryConflictAgreement": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotCarryDeclare": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotCarryGrant": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotCarryReturn": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotCarrySeat": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotCarryStatementStands": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotCarryUnseat": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotStart": { type: "governance", values: { outcomeNote: "text" } },
  "governance.villageDidNotTake": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageDidNotTakeTransfer": { type: "governance", values: { title: "text", outcomeNote: "text" } },
  "governance.villageHandedBack": { type: "governance", values: { title: "text", what: "text" } },
  "governance.villageHolds": { type: "governance", values: { title: "text", who: "text", what: "text" } },
  "governance.villageStartedItsGame": { type: "governance", values: { title: "text" } },
  "governance.villageStartedItsGameTokenIssuance": { type: "governance", values: { title: "text" } },
  "governance.villageVoteDidNot": { type: "governance", values: { title: "text" } },
  "governance.backFromHypha": { type: "governance", values: { title: "text" } },
  "governance.voiceBack": { type: "governance", values: {} },
  "governance.voteDidNotPass": { type: "governance", values: { title: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const GOVERNANCE_NOTICE_MESSAGES = {
  "governance.launchContributionsDone": {
    title: { message: "The list of what people gave before is done", context: "notice governance, title" },
    body: { message: "Lines sent: {done}. Lines that could not be sent: {not}.", context: "notice governance, body" },
  },
  "governance.contributionLineFell": {
    title: { message: "A contribution line fell away with an erased account", context: "notice governance, title" },
    body: { message: "Open the list on the road to see what it holds now.", context: "notice governance, body" },
  },
  "governance.contributionLineFellNamed": {
    title: { message: "{name} left, and their contribution line fell away", context: "notice governance, title" },
    body: { message: "Open the list on the road to see what it holds now.", context: "notice governance, body" },
  },
  "governance.launchContributionHeld": {
    title: { message: "A contribution could not be sent to {name}", context: "notice governance, title" },
    body: { message: "The list says which line and why. A steward or the Treasury role can send it with a mint request.", context: "notice governance, body" },
  },
  "governance.acceptedSuggestedChange": {
    title: { message: "{accepter} accepted your suggested change to {label}", context: "notice governance, title" },
    body: { message: "Suggested by {suggester}, accepted by {accepter}.", context: "notice governance, body" },
  },
  "governance.applicationAdopted": {
    title: { message: "Accepted: your proposal for {roles}", context: "notice governance, title" },
  },
  "governance.applicationAdoptedNoRole": {
    title: { message: "Accepted: your proposal for a role", context: "notice governance, title" },
  },
  "governance.applicationHeldFull": {
    title: { message: "Held, a role is full: your application for {roles}", context: "notice governance, title" },
  },
  "governance.applicationHeldFullNoRole": {
    title: { message: "Held, a role is full: your application for a role", context: "notice governance, title" },
  },
  "governance.applicationNotAdopted": {
    title: { message: "Not accepted: your proposal for {roles}", context: "notice governance, title" },
  },
  "governance.applicationNotAdoptedNoRole": {
    title: { message: "Not accepted: your proposal for a role", context: "notice governance, title" },
  },
  "governance.applicationWaiting": {
    title: { message: "An application waits for a role holder: {roles}", context: "notice governance, title" },
    body: { message: "Open it to align for the village or put it to the village. It waits under Tasks on your profile too.", context: "notice governance, body" },
  },
  "governance.applicationWaitingNoRole": {
    title: { message: "An application waits for a role holder: a role", context: "notice governance, title" },
    body: { message: "Open it to align for the village or put it to the village. It waits under Tasks on your profile too.", context: "notice governance, body" },
  },
  "governance.askedCoSignKey": {
    title: { message: "{name} asked you to co-sign a key: {what}", context: "notice governance, title" },
    body: { message: "The village has launched, so a key that touches money, email or the hosting needs a second admin. Open the setup game to co-sign or decline it.", context: "notice governance, body" },
  },
  "governance.askedCoSignNew": {
    title: { message: "{asker} asked you to co-sign a new village signing key", context: "notice governance, title" },
    body: { message: "The village has launched, so replacing the key other villages know this one by needs a second admin. Open Admin, Integrations to co-sign or decline it. If you did not expect this, decline it: an admin account may be in the wrong hands.", context: "notice governance, body" },
  },
  "governance.badgeVoteNotCarried": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nNothing has changed, and the village can ask again.", context: "notice governance, body" },
  },
  "governance.badgeVoteTooFew": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Nothing has changed. The ask can go to the village again whenever it is more gathered.", context: "notice governance, body" },
  },
  "governance.declinedNewVillageSigning": {
    title: { message: "{name} declined the new village signing key", context: "notice governance, title" },
    body: { message: "The village keeps its current key. Ask again from Admin, Integrations if it still needs replacing.", context: "notice governance, body" },
  },
  "governance.delegateLeft": {
    title: { message: "The member you handed your voice to has left the village", context: "notice governance, title" },
    body: { message: "Your delegation has ended, so you decide your own votes again. A vote they had cast for you on an open ballot is no longer cast, and you can cast your own before it closes.", context: "notice governance, body" },
  },
  "governance.exportAuthorised": {
    title: { message: "The village has authorised one copy of its database, for you to download", context: "notice governance, title" },
    body: { message: "Download it from the decision page, once, while you hold the steward role. Every member is told when it goes.", context: "notice governance, body" },
  },
  "governance.exportCarried": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "The steward it names may now download one copy.", context: "notice governance, body" },
  },
  "governance.exportNotAuthorised": {
    title: { message: "The village did not authorise this export: {title}", context: "notice governance, title" },
    body: { message: "Nothing leaves.", context: "notice governance, body" },
  },
  "governance.grantCarried": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "The grant is minted.", context: "notice governance, body" },
  },
  "governance.grantNotCarried": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "Nothing was minted. The grant is declined.", context: "notice governance, body" },
  },
  "governance.grantTooFew": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Nothing was minted and the grant is still waiting.", context: "notice governance, body" },
  },
  "governance.keyLandsHoursUnless": {
    title: { message: "A key lands in {coolingHours} hours unless somebody declines it: {what}", context: "notice governance, title" },
    body: { message: "{name} saved it, and nobody else can co-sign. Open the setup game to decline it before it lands.", context: "notice governance, body" },
  },
  "governance.launchVoteCarried": {
    title: { message: "The launch vote carried, and the Game has not started", context: "notice governance, title" },
  },
  "governance.launchVoteCarriedNamed": {
    title: { message: "The launch vote carried, and the Game has not started: {title}", context: "notice governance, title" },
  },
  "governance.orgDraftCarried": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "The change is on the chart now.", context: "notice governance, body" },
  },
  "governance.orgDraftNotCarried": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "Nothing on the chart changed. The draft is still open, and it can go to the village again.", context: "notice governance, body" },
  },
  "governance.orgDraftTooFew": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Nothing on the chart changed. The draft is still open, and it can go to the village again.", context: "notice governance, body" },
  },
  "governance.proposalWentVillageVote": {
    title: { message: "Your proposal went to the village vote: {title}", context: "notice governance, title" },
  },
  "governance.proposedTurning": {
    title: { message: "{proposerFirstName} proposed turning on {what}", context: "notice governance, title" },
    body: { message: "The village votes on it. You hold the module switch, so you can also turn it on yourself from its page.", context: "notice governance, body" },
  },
  "governance.roleCarriesIntoNext": {
    title: { message: "Your role carries on into the next moon", context: "notice governance, title" },
  },
  "governance.sponsoredProposal": {
    title: { message: "{name} sponsored your proposal, it is now open", context: "notice governance, title" },
  },
  "governance.suggestedChange": {
    title: { message: "{suggester} suggested a change to {label}", context: "notice governance, title" },
    body: { message: "It changes nothing until a holder accepts it. Accept, decline with a reason, or send it to a vote.", context: "notice governance, body" },
  },
  "governance.suggestionCarried": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "Your suggestion is applied.", context: "notice governance, body" },
  },
  "governance.suggestionNotCarried": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "Nothing changed.", context: "notice governance, body" },
  },
  "governance.suggestionTooFew": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Nothing changed, and your suggestion is waiting again.", context: "notice governance, body" },
  },
  "governance.tooFewRollSaid": {
    title: { message: "Too few on the roll said yes, so the Game has not started yet", context: "notice governance, title" },
  },
  "governance.tooFewRollSaidWindowEnded": {
    title: { message: "Too few on the roll said yes, so the Game has not started yet", context: "notice governance, title" },
    body: { message: "The window ended before enough of the roll had said yes. Nothing has changed and nothing is lost, and it can be asked again whenever they are more gathered.", context: "notice governance, body" },
  },
  "governance.tooFewVillageVoted": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Your proposal is back with the others, holding its supporters and every word you wrote. It can go to a vote again whenever the village is more gathered.", context: "notice governance, body" },
  },
  "governance.tooFewVillageVotedChange": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Nothing has changed. The change can go to the village again whenever it is more gathered.", context: "notice governance, body" },
  },
  "governance.tooFewVillageVotedHowVotes": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\n  How votes are weighed is exactly as it was.", context: "notice governance, body" },
  },
  "governance.tooFewVillageVotedNothingAdopted": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Nothing was adopted. The agreement can go to the village again whenever it is more gathered.", context: "notice governance, body" },
  },
  "governance.tooFewVillageVotedNothingChanged": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Nothing has changed and nothing is lost. The ask can go to the village again whenever it is more gathered.", context: "notice governance, body" },
  },
  "governance.tooFewVillageVotedReturn": {
    title: { message: "Too few of the village voted: {title}", context: "notice governance, title" },
    body: { message: "Nothing has changed. The ask can go to the village again whenever it is more gathered.", context: "notice governance, body" },
  },
  "governance.villageAdoptedAgreement": {
    title: { message: "The village adopted this agreement: {title}", context: "notice governance, title" },
    body: { message: "It binds from today, exactly as written. Its words name {reviewAt} as the day the village looks at it again, and on that day the village reminds every present member.", context: "notice governance, body" },
  },
  "governance.villageAdoptedAgreementNoReview": {
    title: { message: "The village adopted this agreement: {title}", context: "notice governance, title" },
    body: { message: "It binds from today, exactly as written. No review date is set.", context: "notice governance, body" },
  },
  "governance.villageCarried": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "{who} can {what} from today.", context: "notice governance, body" },
  },
  "governance.villageCarriedConflictAgreement": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "The conflict agreement reads the new way from today, and so does the restorative path on the exit policy.", context: "notice governance, body" },
  },
  "governance.villageCarriedExitPolicy": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "The exit policy says the new words about closing from today.", context: "notice governance, body" },
  },
  "governance.villageCarriedGoverningPurpose": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "The governing purpose statement reads the new way from today, and every proposal opened after this answers to it.", context: "notice governance, body" },
  },
  "governance.villageCarriedNoLongerSits": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "{name} no longer sits in {who}.", context: "notice governance, body" },
  },
  "governance.villageCarriedOneVillage": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "{name} is one of this village's roles from today. It carries no powers yet, and the village decides each one it gets.", context: "notice governance, body" },
  },
  "governance.villageCarriedSitsToday": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "{name} sits in {who} from today until {endsOn}.", context: "notice governance, body" },
  },
  "governance.villageCarriedThatMemberNoLongerSits": {
    title: { message: "The village carried this: {title}", context: "notice governance, title" },
    body: { message: "That member no longer sits in {who}.", context: "notice governance, body" },
  },
  "governance.villageDidNotAdopt": {
    title: { message: "The village did not adopt this agreement: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nNothing was adopted.", context: "notice governance, body" },
  },
  "governance.villageDidNotCarry": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nWhat closing this village means stands as it was.", context: "notice governance, body" },
  },
  "governance.villageDidNotCarryConflictAgreement": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nThe conflict agreement stands as it was.", context: "notice governance, body" },
  },
  "governance.villageDidNotCarryDeclare": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nThe village has the roles it had before, and this can be asked again.", context: "notice governance, body" },
  },
  "governance.villageDidNotCarryGrant": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nThe role carries what it carried before, and the village can ask again.", context: "notice governance, body" },
  },
  "governance.villageDidNotCarryReturn": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nThe village keeps this one for now.", context: "notice governance, body" },
  },
  "governance.villageDidNotCarrySeat": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nThe role is held by whoever held it before, and the village can ask again.", context: "notice governance, body" },
  },
  "governance.villageDidNotCarryStatementStands": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nThe statement stands as it was.", context: "notice governance, body" },
  },
  "governance.villageDidNotCarryUnseat": {
    title: { message: "The village did not carry this one: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nThe role is held exactly as it was, and the village can ask again.", context: "notice governance, body" },
  },
  "governance.villageDidNotStart": {
    title: { message: "The village did not start its Game", context: "notice governance, title" },
    body: { message: "A no was still standing when the window ended. {outcomeNote}\n\nEverything stays as it was, and the village can be asked again.", context: "notice governance, body" },
  },
  "governance.villageDidNotTake": {
    title: { message: "The village did not take this one on: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\n  How votes are weighed is exactly as it was.", context: "notice governance, body" },
  },
  "governance.villageDidNotTakeTransfer": {
    title: { message: "The village did not take this one on: {title}", context: "notice governance, title" },
    body: { message: "{outcomeNote}\n\nThe power stays where it is, and the village can ask again.", context: "notice governance, body" },
  },
  "governance.villageHandedBack": {
    title: { message: "The village handed this back: {title}", context: "notice governance, title" },
    body: { message: "The admin panel carries it again from today: {what}.", context: "notice governance, body" },
  },
  "governance.villageHolds": {
    title: { message: "The village holds this now: {title}", context: "notice governance, title" },
    body: { message: "{who} looks after it from today. What that means: {what}.", context: "notice governance, body" },
  },
  "governance.villageStartedItsGame": {
    title: { message: "The village started its Game: {title}", context: "notice governance, title" },
  },
  "governance.villageStartedItsGameTokenIssuance": {
    title: { message: "The village started its Game: {title}", context: "notice governance, title" },
    body: { message: "Token issuance is open from today. Enough of the roll said yes, and nobody on it said no.", context: "notice governance, body" },
  },
  "governance.villageVoteDidNot": {
    title: { message: "The village vote did not pass: {title}", context: "notice governance, title" },
  },
  "governance.backFromHypha": {
    title: { message: "This no longer waits for Hypha, and it is yours again: {title}", context: "notice governance, title" },
  },
  "governance.voiceBack": {
    title: { message: "Your vote is yours again", context: "notice governance, title" },
    body: { message: "A new password or a session revoke on your account ended the delegation that handed your vote to another member, so nobody decides your votes for you now. A vote it had copied onto an open ballot is no longer cast. A vote cast from your account stays as it was cast, and you can change it before its ballot closes. If you hand your vote on again, it carries once they accept.", context: "notice governance, body" },
  },
  "governance.voteDidNotPass": {
    title: { message: "The vote did not pass: {title}", context: "notice governance, title" },
  },
} as const satisfies Readonly<Record<keyof typeof GOVERNANCE_NOTICE_KEYS, NoticeKeyMessages>>;
