/**
 * ALERT NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/alert.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as alertNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ALERT_NOTICE_KEYS } from "@shared/noticeAreas/alert";

export const ALERT_NOTICE_WORDS = {
  "alert.aMemberCancelledReservation": {
    title: msg({ message: "A member cancelled a reservation, the item is free again", context: "notice alert, title" }),
  },
  "alert.aMemberReservedItem": {
    title: msg({ message: "A member reserved {itemName}", context: "notice alert, title" }),
  },
  "alert.aMemberReturnedItem": {
    title: msg({ message: "A member returned an item, settle the loan", context: "notice alert, title" }),
  },
  "alert.agreementNotLanded": {
    title: msg({ message: "A carried agreement could not land: {title}", context: "notice alert, title" }),
  },
  "alert.applicationClosing": {
    title: msg({ message: "An application for {roles} closes in {days} days unless somebody decides it", context: "notice application, title" }),
  },
  "alert.askedToBeConfirmed": {
    title: msg({ message: "{name} asks to be confirmed as {seatName}", context: "notice alert, title" }),
  },
  "alert.badgeVoteNotLanded": {
    title: msg({ message: "A carried badge vote could not land: {title}", context: "notice alert, title" }),
  },
  "alert.calendarUnread": {
    title: msg({ message: "The calendar could not be read, and every term is measured against it", context: "notice alert, title" }),
  },
  "alert.closingPolicyNotLanded": {
    title: msg({ message: "A carried change to what closing means could not land: {title}", context: "notice alert, title" }),
  },
  "alert.conflictAgreementNotLanded": {
    title: msg({ message: "A carried change to the conflict agreement could not land: {title}", context: "notice alert, title" }),
  },
  "alert.emergencyPasswordMadeFounder": {
    title: msg({ message: "The server's emergency password made somebody a founder", context: "notice alert, title" }),
    body: msg({ message: "{name} is a founder now, and there is a link that sets the password of that account. If nobody who runs the server did this, that account must not stay a founder, and ADMIN_PASSWORD has to change where the village is hosted.", context: "notice alert, body" }),
  },
  "alert.emergencyPasswordNewFounder": {
    title: msg({ message: "The server's emergency password made somebody a founder", context: "notice alert, title" }),
    body: msg({ message: "There is a new founder account, and a link that sets its password. If nobody who runs the server did this, that account must not stay, and ADMIN_PASSWORD has to change where the village is hosted.", context: "notice alert, body" }),
  },
  "alert.emergencyPasswordUsed": {
    title: msg({ message: "The server's emergency password was used", context: "notice alert, title" }),
    body: msg({ message: "It made a link that sets the password of the founder account of {name}. If nobody who runs the server did this, that account needs a new password, and ADMIN_PASSWORD has to change where the village is hosted.", context: "notice alert, body" }),
  },
  "alert.exchangeOrderDisputedUndelivered": {
    title: msg({ message: "Exchange order {orderId} was disputed but never delivered any {tokenSlug}. Nothing was clawed back. The treasury was probably short when it settled.", context: "notice alert, title" }),
  },
  "alert.exchangeOrderRefundedUndelivered": {
    title: msg({ message: "Exchange order {orderId} was refunded but never delivered any {tokenSlug}. Nothing was clawed back. The treasury was probably short when it settled.", context: "notice alert, title" }),
  },
  "alert.exchangeOrdersStuck": {
    title: msg({ message: "{count} exchange order(s) hold ledger entries but are still marked pending. They were NOT released: {ids}", context: "notice alert, title" }),
  },
  "alert.forumPostFlagged": {
    title: msg({ message: "A forum post was flagged for review", context: "notice alert, title" }),
  },
  "alert.forumReportSerious": {
    title: msg({ message: "A serious report on a forum post is waiting for review", context: "notice alert, title" }),
  },
  "alert.hyphaSpaceChanged": {
    title: msg({ message: "Something about your space on Hypha needs a look. The Hypha module's page says what", context: "notice alert, title" }),
  },
  "alert.hyphaBooksChanged": {
    title: msg({ message: "The ledger no longer matches a sealed moon. Someone needs to look", context: "notice alert, title" }),
  },
  "alert.hyphaSignalsStopped": {
    title: msg({ message: "Signals are not reaching Hypha. Someone needs to look", context: "notice alert, title" }),
  },
  "alert.hyphaPassedBrakeOn": {
    title: msg({ message: "Hypha passed this, and applying is switched off here: {title}", context: "notice alert, title" }),
  },
  "alert.hyphaPassedLinkedOnly": {
    title: msg({ message: "Hypha passed a proposal whose number was linked to this, so a person looks whether it is the same one: {title}", context: "notice alert, title" }),
  },
  "alert.hyphaPassedUnchecked": {
    title: msg({ message: "Hypha passed this, and nobody could check whose space voted, so a person decides: {title}", context: "notice alert, title" }),
  },
  "alert.hyphaPassedVotedHere": {
    title: msg({ message: "Hypha passed this, and the village votes on it here: {title}", context: "notice alert, title" }),
  },
  "alert.hyphaRecordAgain": {
    title: msg({ message: "Hypha closed this with no answer, so it can be put there again: {title}", context: "notice alert, title" }),
  },
  "alert.hyphaRecordEnded": {
    title: msg({ message: "Hypha ended this without passing it: {title}", context: "notice alert, title" }),
  },
  "alert.hyphaRecordRead": {
    title: msg({ message: "Read this on Hypha and say whether the words match: {title}", context: "notice alert, title" }),
  },
  "alert.hyphaRecordReady": {
    title: msg({ message: "A carried change waits to be put on Hypha: {title}", context: "notice alert, title" }),
  },
  "alert.hyphaBooksOlder": {
    title: msg({ message: "Automatic delivery to Hypha switched itself off. The village's key has sent more on Base than is written here, so nothing is signed until someone has looked", context: "notice alert, title" }),
  },
  "alert.hyphaDeliveryGas": {
    title: msg({ message: "{name} is waiting to be made on Hypha. The village's key needs at least {need} ether on Base", context: "notice alert, title" }),
  },
  "alert.hyphaDeliveryStuck": {
    title: msg({ message: "{name} is waiting to be made on Hypha, and automatic delivery could not do it. Someone needs to look", context: "notice alert, title" }),
  },
  "alert.hyphaMadeAgain": {
    title: msg({ message: "Proposal {id} on Hypha would make {name} a second time. Withdraw it, or vote no", context: "notice alert, title" }),
  },
  "alert.hyphaArrivalAsked": {
    title: msg({ message: "A second steward has to agree whose {name} came home from Hypha", context: "notice alert, title" }),
  },
  "alert.hyphaArrivalGiven": {
    title: msg({ message: "{name} from an unknown wallet on Hypha was given to {person}", context: "notice alert, title" }),
  },
  "alert.hyphaArrivalStuck": {
    title: msg({ message: "{name} came home from Hypha and could not be put in its member's balance. A steward has to give it to them", context: "notice alert, title" }),
  },
  "alert.hyphaReadingFailed": {
    title: msg({ message: "The village could not finish reading {name} from Hypha, so nothing of it crosses. Someone needs to look", context: "notice alert, title" }),
  },
  "alert.hyphaTokenLinked": {
    title: msg({ message: "{name} was tied to a contract on Hypha. Look whether it is the village's own", context: "notice alert, title" }),
  },
  "alert.hyphaWalletTyped": {
    title: msg({ message: "A steward linked a Hypha wallet to {person}", context: "notice alert, title" }),
  },
  "alert.hyphaArrivalCloseAsked": {
    title: msg({ message: "A second steward has to agree to close {name} that came home from Hypha and is nobody's", context: "notice alert, title" }),
  },
  "alert.hyphaArrivalClosed": {
    title: msg({ message: "{name} that came home from Hypha was closed as nobody's: made by mistake, or sent back there", context: "notice alert, title" }),
  },
  "alert.hyphaListStuck": {
    title: msg({ message: "Proposal {id} on Hypha ended, and its list of {name} still waits, because the village cannot read all of Hypha's proposals. Look at the Base address it reads from", context: "notice alert, title" }),
  },
  "alert.hyphaTokenStopped": {
    title: msg({ message: "{name} stopped crossing to Hypha, both ways. Someone needs to look", context: "notice alert, title" }),
  },
  "alert.interviewSkipped": {
    title: msg({ message: "Nobody is left to interview for {skippedRole}, so that conversation was skipped", context: "notice alert, title" }),
  },
  "alert.confirmationBounced": {
    title: msg({ message: "The confirmation email for an application did not arrive: {roles}", context: "notice alert, title" }),
  },
  "alert.confirmationSpam": {
    title: msg({ message: "The confirmation email for an application was marked as spam: {roles}", context: "notice alert, title" }),
  },
  "alert.keptEmailFailed": {
    title: msg({ message: "A proposal came in, but its confirmation email failed. We kept it, marked as not confirmed, and will try the email again every hour.", context: "notice alert, title" }),
  },
  "alert.launchVoteNotLanded": {
    title: msg({ message: "A carried launch vote could not land: {title}", context: "notice alert, title" }),
  },
  "alert.libraryDigest": {
    title: msg({ message: "Library digest: {overdue} overdue loan(s)", context: "notice alert, title" }),
  },
  "alert.libraryDigestStalled": {
    title: msg({ message: "Library digest: {overdue} overdue loan(s), {stalled} intake(s) waiting on a second signature: a donor is owed credits", context: "notice alert, title" }),
  },
  "alert.mechanicsAwaitsApply": {
    title: msg({ message: "A passed mechanics proposal awaits verification and apply: {title}", context: "notice alert, title" }),
  },
  "alert.mechanicsToHypha": {
    title: msg({ message: "A mechanics proposal went to Hypha for the vote: {title}", context: "notice alert, title" }),
  },
  "alert.memberCancelledReservation": {
    title: msg({ message: "{name} cancelled a reservation, the item is free again", context: "notice alert, title" }),
  },
  "alert.memberReservedItem": {
    title: msg({ message: "{name} reserved {itemName}", context: "notice alert, title" }),
  },
  "alert.memberReturnedItem": {
    title: msg({ message: "{name} returned an item, settle the loan", context: "notice alert, title" }),
  },
  "alert.messageReported": {
    title: msg({ message: "A reported message is waiting for review", context: "notice alert, title" }),
  },
  "alert.noSeasonRunning": {
    title: msg({ message: "No season is running, and every term is measured against the calendar", context: "notice alert, title" }),
  },
  "alert.nobodyToDecide": {
    title: msg({ message: "A role proposal from outside the village is waiting, and nobody in a role can accept it now: {roles}", context: "notice alert, title" }),
  },
  "alert.nobodyToDecideNoRole": {
    title: msg({ message: "A role proposal from outside the village is waiting, and nobody in a role can accept it now: a role", context: "notice alert, title" }),
  },
  "alert.openingAfterDeparture": {
    title: msg({ message: "An opening in {roleId} (departure resolved)", context: "notice alert, title" }),
  },
  "alert.paymentReversed": {
    title: msg({ message: "Payment reversed: {productName} (receipt #{receiptNo}, {periodKey})", context: "notice alert, title" }),
  },
  "alert.paymentReversedClawedBack": {
    title: msg({ message: "Payment reversed: {productName} (receipt #{receiptNo}, {periodKey}). {tokenAmount} {tokenSlug} clawed back", context: "notice alert, title" }),
  },
  "alert.paymentReversedNothingToClaw": {
    title: msg({ message: "Payment reversed: {productName} (receipt #{receiptNo}, {periodKey}). Nothing to claw back; this period was charged but never delivered", context: "notice alert, title" }),
  },
  "alert.powerGrantNotLanded": {
    title: msg({ message: "A carried power grant could not land: {title}", context: "notice alert, title" }),
  },
  "alert.powerHandoverNotLanded": {
    title: msg({ message: "A carried power handover could not land: {title}", context: "notice alert, title" }),
  },
  "alert.productPurchasesStuck": {
    title: msg({ message: "{count} product purchase(s) have charges recorded but are still marked pending. They were NOT released: {ids}", context: "notice alert, title" }),
  },
  "alert.proposalNotLanded": {
    title: msg({ message: "A carried proposal could not land: {title}", context: "notice alert, title" }),
  },
  "alert.proposalPartlyApplied": {
    title: msg({ message: "A ballot-passed proposal could not fully apply: {title} ({refused} change(s) refused)", context: "notice alert, title" }),
  },
  "alert.purposeChangeNotLanded": {
    title: msg({ message: "A carried purpose change could not land: {title}", context: "notice alert, title" }),
  },
  "alert.questStuck": {
    title: msg({ message: "{name} is stuck on {questTitle}", context: "notice alert, title" }),
  },
  "alert.questWobble": {
    title: msg({ message: "{name} flagged a wobble on {questTitle}", context: "notice alert, title" }),
  },
  "alert.raisedHand": {
    title: msg({ message: "{name} raised a hand for {roleName}", context: "notice alert, title" }),
  },
  "alert.recordReady": {
    title: msg({ message: "The record of \"{title}\" is ready to read", context: "notice alert, title" }),
  },
  "alert.referencesIn": {
    title: msg({ message: "References arrived for an application for {roles}. Claim the ones you will follow up.", context: "notice alert, title" }),
  },
  "alert.referencesInNoRole": {
    title: msg({ message: "References arrived for an application for a role. Claim the ones you will follow up.", context: "notice alert, title" }),
  },
  "alert.roleDeclarationNotLanded": {
    title: msg({ message: "A carried role declaration could not land: {title}", context: "notice alert, title" }),
  },
  "alert.seatingNotLanded": {
    title: msg({ message: "A carried seating could not land: {title}", context: "notice alert, title" }),
  },
  "alert.stayOrderDisputedUndelivered": {
    title: msg({ message: "Stay order {orderId} was disputed but never delivered any credits. Nothing was clawed back. Check why the mint failed.", context: "notice alert, title" }),
  },
  "alert.stayOrderRefundedUndelivered": {
    title: msg({ message: "Stay order {orderId} was refunded but never delivered any credits. Nothing was clawed back. Check why the mint failed.", context: "notice alert, title" }),
  },
  "alert.stayPastGrace": {
    title: msg({ message: "A stay is past its grace window (balance {balance})", context: "notice alert, title" }),
  },
  "alert.stayPurchasesStuck": {
    title: msg({ message: "{count} stay purchase(s) hold ledger entries but are still marked pending. They were NOT released: {ids}", context: "notice alert, title" }),
  },
  "alert.toolLinksDead": {
    title: msg({ message: "{count} tool link(s) not answering: {links}", context: "notice alert, title" }),
  },
  "alert.voteWeightNotLanded": {
    title: msg({ message: "A carried change to how votes are weighed could not land: {title}", context: "notice alert, title" }),
  },
  "alert.waitingOnAgreement": {
    title: msg({ message: "A role is waiting on the confidentiality agreement, and the village has not written it yet", context: "notice alert, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof ALERT_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
