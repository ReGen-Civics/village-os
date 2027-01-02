/**
 * GOVERNANCE NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/governance.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as governanceNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { GOVERNANCE_NOTICE_KEYS } from "@shared/noticeAreas/governance";

export const GOVERNANCE_NOTICE_WORDS = {
  "governance.launchContributionsDone": {
    title: msg({ message: "The list of what people gave before is done", context: "notice governance, title" }),
    body: msg({ message: "Lines sent: {done}. Lines that could not be sent: {not}.", context: "notice governance, body" }),
  },
  "governance.contributionLineFell": {
    title: msg({ message: "A contribution line fell away with an erased account", context: "notice governance, title" }),
    body: msg({ message: "Open the list on the road to see what it holds now.", context: "notice governance, body" }),
  },
  "governance.contributionLineFellNamed": {
    title: msg({ message: "{name} left, and their contribution line fell away", context: "notice governance, title" }),
    body: msg({ message: "Open the list on the road to see what it holds now.", context: "notice governance, body" }),
  },
  "governance.launchContributionHeld": {
    title: msg({ message: "A contribution could not be sent to {name}", context: "notice governance, title" }),
    body: msg({ message: "The list says which line and why. A steward or the Treasury role can send it with a mint request.", context: "notice governance, body" }),
  },
  "governance.acceptedSuggestedChange": {
    title: msg({ message: "{accepter} accepted your suggested change to {label}", context: "notice governance, title" }),
    body: msg({ message: "Suggested by {suggester}, accepted by {accepter}.", context: "notice governance, body" }),
  },
  "governance.applicationAdopted": {
    title: msg({ message: "Accepted: your proposal for {roles}", context: "notice governance, title" }),
  },
  "governance.applicationAdoptedNoRole": {
    title: msg({ message: "Accepted: your proposal for a role", context: "notice governance, title" }),
  },
  "governance.applicationHeldFull": {
    title: msg({ message: "Held, a role is full: your application for {roles}", context: "notice governance, title" }),
  },
  "governance.applicationHeldFullNoRole": {
    title: msg({ message: "Held, a role is full: your application for a role", context: "notice governance, title" }),
  },
  "governance.applicationNotAdopted": {
    title: msg({ message: "Not accepted: your proposal for {roles}", context: "notice governance, title" }),
  },
  "governance.applicationNotAdoptedNoRole": {
    title: msg({ message: "Not accepted: your proposal for a role", context: "notice governance, title" }),
  },
  "governance.applicationWaiting": {
    title: msg({ message: "An application waits for a role holder: {roles}", context: "notice governance, title" }),
    body: msg({ message: "Open it to align for the village or put it to the village. It waits under Tasks on your profile too.", context: "notice governance, body" }),
  },
  "governance.applicationWaitingNoRole": {
    title: msg({ message: "An application waits for a role holder: a role", context: "notice governance, title" }),
    body: msg({ message: "Open it to align for the village or put it to the village. It waits under Tasks on your profile too.", context: "notice governance, body" }),
  },
  "governance.askedCoSignKey": {
    title: msg({ message: "{name} asked you to co-sign a key: {what}", context: "notice governance, title" }),
    body: msg({ message: "The village has launched, so a key that touches money, email or the hosting needs a second admin. Open the setup game to co-sign or decline it.", context: "notice governance, body" }),
  },
  "governance.askedCoSignNew": {
    title: msg({ message: "{asker} asked you to co-sign a new village signing key", context: "notice governance, title" }),
    body: msg({ message: "The village has launched, so replacing the key other villages know this one by needs a second admin. Open Admin, Integrations to co-sign or decline it. If you did not expect this, decline it: an admin account may be in the wrong hands.", context: "notice governance, body" }),
  },
  "governance.badgeVoteNotCarried": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nNothing has changed, and the village can ask again.", context: "notice governance, body" }),
  },
  "governance.badgeVoteTooFew": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing has changed. The ask can go to the village again whenever it is more gathered.", context: "notice governance, body" }),
  },
  "governance.declinedNewVillageSigning": {
    title: msg({ message: "{name} declined the new village signing key", context: "notice governance, title" }),
    body: msg({ message: "The village keeps its current key. Ask again from Admin, Integrations if it still needs replacing.", context: "notice governance, body" }),
  },
  "governance.delegateLeft": {
    title: msg({ message: "The member you handed your voice to has left the village", context: "notice governance, title" }),
    body: msg({ message: "Your delegation has ended, so you decide your own votes again. A vote they had cast for you on an open ballot is no longer cast, and you can cast your own before it closes.", context: "notice governance, body" }),
  },
  "governance.exportAuthorised": {
    title: msg({ message: "The village has authorised one copy of its database, for you to download", context: "notice governance, title" }),
    body: msg({ message: "Download it from the decision page, once, while you hold the steward role. Every member is told when it goes.", context: "notice governance, body" }),
  },
  "governance.exportCarried": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "The steward it names may now download one copy.", context: "notice governance, body" }),
  },
  "governance.exportNotAuthorised": {
    title: msg({ message: "The village did not authorise this export: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing leaves.", context: "notice governance, body" }),
  },
  "governance.grantCarried": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "The grant is minted.", context: "notice governance, body" }),
  },
  "governance.grantNotCarried": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing was minted. The grant is declined.", context: "notice governance, body" }),
  },
  "governance.grantTooFew": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing was minted and the grant is still waiting.", context: "notice governance, body" }),
  },
  "governance.keyLandsHoursUnless": {
    title: msg({ message: "A key lands in {coolingHours} hours unless somebody declines it: {what}", context: "notice governance, title" }),
    body: msg({ message: "{name} saved it, and nobody else can co-sign. Open the setup game to decline it before it lands.", context: "notice governance, body" }),
  },
  "governance.launchVoteCarried": {
    title: msg({ message: "The launch vote carried, and the Game has not started", context: "notice governance, title" }),
  },
  "governance.launchVoteCarriedNamed": {
    title: msg({ message: "The launch vote carried, and the Game has not started: {title}", context: "notice governance, title" }),
  },
  "governance.orgDraftCarried": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "The change is on the chart now.", context: "notice governance, body" }),
  },
  "governance.orgDraftNotCarried": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing on the chart changed. The draft is still open, and it can go to the village again.", context: "notice governance, body" }),
  },
  "governance.orgDraftTooFew": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing on the chart changed. The draft is still open, and it can go to the village again.", context: "notice governance, body" }),
  },
  "governance.proposalWentVillageVote": {
    title: msg({ message: "Your proposal went to the village vote: {title}", context: "notice governance, title" }),
  },
  "governance.proposedTurning": {
    title: msg({ message: "{proposerFirstName} proposed turning on {what}", context: "notice governance, title" }),
    body: msg({ message: "The village votes on it. You hold the module switch, so you can also turn it on yourself from its page.", context: "notice governance, body" }),
  },
  "governance.roleCarriesIntoNext": {
    title: msg({ message: "Your role carries on into the next moon", context: "notice governance, title" }),
  },
  "governance.sponsoredProposal": {
    title: msg({ message: "{name} sponsored your proposal, it is now open", context: "notice governance, title" }),
  },
  "governance.suggestedChange": {
    title: msg({ message: "{suggester} suggested a change to {label}", context: "notice governance, title" }),
    body: msg({ message: "It changes nothing until a holder accepts it. Accept, decline with a reason, or send it to a vote.", context: "notice governance, body" }),
  },
  "governance.suggestionCarried": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "Your suggestion is applied.", context: "notice governance, body" }),
  },
  "governance.suggestionNotCarried": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing changed.", context: "notice governance, body" }),
  },
  "governance.suggestionTooFew": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing changed, and your suggestion is waiting again.", context: "notice governance, body" }),
  },
  "governance.tooFewRollSaid": {
    title: msg({ message: "Too few on the roll said yes, so the Game has not started yet", context: "notice governance, title" }),
  },
  "governance.tooFewRollSaidWindowEnded": {
    title: msg({ message: "Too few on the roll said yes, so the Game has not started yet", context: "notice governance, title" }),
    body: msg({ message: "The window ended before enough of the roll had said yes. Nothing has changed and nothing is lost, and it can be asked again whenever they are more gathered.", context: "notice governance, body" }),
  },
  "governance.tooFewVillageVoted": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Your proposal is back with the others, holding its supporters and every word you wrote. It can go to a vote again whenever the village is more gathered.", context: "notice governance, body" }),
  },
  "governance.tooFewVillageVotedChange": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing has changed. The change can go to the village again whenever it is more gathered.", context: "notice governance, body" }),
  },
  "governance.tooFewVillageVotedHowVotes": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\n  How votes are weighed is exactly as it was.", context: "notice governance, body" }),
  },
  "governance.tooFewVillageVotedNothingAdopted": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing was adopted. The agreement can go to the village again whenever it is more gathered.", context: "notice governance, body" }),
  },
  "governance.tooFewVillageVotedNothingChanged": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing has changed and nothing is lost. The ask can go to the village again whenever it is more gathered.", context: "notice governance, body" }),
  },
  "governance.tooFewVillageVotedReturn": {
    title: msg({ message: "Too few of the village voted: {title}", context: "notice governance, title" }),
    body: msg({ message: "Nothing has changed. The ask can go to the village again whenever it is more gathered.", context: "notice governance, body" }),
  },
  "governance.villageAdoptedAgreement": {
    title: msg({ message: "The village adopted this agreement: {title}", context: "notice governance, title" }),
    body: msg({ message: "It binds from today, exactly as written. Its words name {reviewAt} as the day the village looks at it again, and on that day the village reminds every present member.", context: "notice governance, body" }),
  },
  "governance.villageAdoptedAgreementNoReview": {
    title: msg({ message: "The village adopted this agreement: {title}", context: "notice governance, title" }),
    body: msg({ message: "It binds from today, exactly as written. No review date is set.", context: "notice governance, body" }),
  },
  "governance.villageCarried": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "{who} can {what} from today.", context: "notice governance, body" }),
  },
  "governance.villageCarriedConflictAgreement": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "The conflict agreement reads the new way from today, and so does the restorative path on the exit policy.", context: "notice governance, body" }),
  },
  "governance.villageCarriedExitPolicy": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "The exit policy says the new words about closing from today.", context: "notice governance, body" }),
  },
  "governance.villageCarriedGoverningPurpose": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "The governing purpose statement reads the new way from today, and every proposal opened after this answers to it.", context: "notice governance, body" }),
  },
  "governance.villageCarriedNoLongerSits": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "{name} no longer sits in {who}.", context: "notice governance, body" }),
  },
  "governance.villageCarriedOneVillage": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "{name} is one of this village's roles from today. It carries no powers yet, and the village decides each one it gets.", context: "notice governance, body" }),
  },
  "governance.villageCarriedSitsToday": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "{name} sits in {who} from today until {endsOn}.", context: "notice governance, body" }),
  },
  "governance.villageCarriedThatMemberNoLongerSits": {
    title: msg({ message: "The village carried this: {title}", context: "notice governance, title" }),
    body: msg({ message: "That member no longer sits in {who}.", context: "notice governance, body" }),
  },
  "governance.villageDidNotAdopt": {
    title: msg({ message: "The village did not adopt this agreement: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nNothing was adopted.", context: "notice governance, body" }),
  },
  "governance.villageDidNotCarry": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nWhat closing this village means stands as it was.", context: "notice governance, body" }),
  },
  "governance.villageDidNotCarryConflictAgreement": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nThe conflict agreement stands as it was.", context: "notice governance, body" }),
  },
  "governance.villageDidNotCarryDeclare": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nThe village has the roles it had before, and this can be asked again.", context: "notice governance, body" }),
  },
  "governance.villageDidNotCarryGrant": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nThe role carries what it carried before, and the village can ask again.", context: "notice governance, body" }),
  },
  "governance.villageDidNotCarryReturn": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nThe village keeps this one for now.", context: "notice governance, body" }),
  },
  "governance.villageDidNotCarrySeat": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nThe role is held by whoever held it before, and the village can ask again.", context: "notice governance, body" }),
  },
  "governance.villageDidNotCarryStatementStands": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nThe statement stands as it was.", context: "notice governance, body" }),
  },
  "governance.villageDidNotCarryUnseat": {
    title: msg({ message: "The village did not carry this one: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nThe role is held exactly as it was, and the village can ask again.", context: "notice governance, body" }),
  },
  "governance.villageDidNotStart": {
    title: msg({ message: "The village did not start its Game", context: "notice governance, title" }),
    body: msg({ message: "A no was still standing when the window ended. {outcomeNote}\n\nEverything stays as it was, and the village can be asked again.", context: "notice governance, body" }),
  },
  "governance.villageDidNotTake": {
    title: msg({ message: "The village did not take this one on: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\n  How votes are weighed is exactly as it was.", context: "notice governance, body" }),
  },
  "governance.villageDidNotTakeTransfer": {
    title: msg({ message: "The village did not take this one on: {title}", context: "notice governance, title" }),
    body: msg({ message: "{outcomeNote}\n\nThe power stays where it is, and the village can ask again.", context: "notice governance, body" }),
  },
  "governance.villageHandedBack": {
    title: msg({ message: "The village handed this back: {title}", context: "notice governance, title" }),
    body: msg({ message: "The admin panel carries it again from today: {what}.", context: "notice governance, body" }),
  },
  "governance.villageHolds": {
    title: msg({ message: "The village holds this now: {title}", context: "notice governance, title" }),
    body: msg({ message: "{who} looks after it from today. What that means: {what}.", context: "notice governance, body" }),
  },
  "governance.villageStartedItsGame": {
    title: msg({ message: "The village started its Game: {title}", context: "notice governance, title" }),
  },
  "governance.villageStartedItsGameTokenIssuance": {
    title: msg({ message: "The village started its Game: {title}", context: "notice governance, title" }),
    body: msg({ message: "Token issuance is open from today. Enough of the roll said yes, and nobody on it said no.", context: "notice governance, body" }),
  },
  "governance.villageVoteDidNot": {
    title: msg({ message: "The village vote did not pass: {title}", context: "notice governance, title" }),
  },
  "governance.backFromHypha": {
    title: msg({ message: "This no longer waits for Hypha, and it is yours again: {title}", context: "notice governance, title" }),
  },
  "governance.voiceBack": {
    title: msg({ message: "Your vote is yours again", context: "notice governance, title" }),
    body: msg({ message: "A new password or a session revoke on your account ended the delegation that handed your vote to another member, so nobody decides your votes for you now. A vote it had copied onto an open ballot is no longer cast. A vote cast from your account stays as it was cast, and you can change it before its ballot closes. If you hand your vote on again, it carries once they accept.", context: "notice governance, body" }),
  },
  "governance.voteDidNotPass": {
    title: msg({ message: "The vote did not pass: {title}", context: "notice governance, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof GOVERNANCE_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
