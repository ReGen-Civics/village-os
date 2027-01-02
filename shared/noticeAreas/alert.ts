/**
 * ALERT NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/alert.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const ALERT_NOTICE_KEYS = {
  "alert.aMemberCancelledReservation": { type: "library", values: {} },
  "alert.aMemberReservedItem": { type: "library", values: { itemName: "text" } },
  "alert.aMemberReturnedItem": { type: "library", values: {} },
  "alert.agreementNotLanded": { type: "governance", values: { title: "text" } },
  "alert.applicationClosing": { type: "governance", values: { roles: "text", days: "count" } },
  "alert.askedToBeConfirmed": { type: "submission", values: { name: "text", seatName: "text" } },
  "alert.badgeVoteNotLanded": { type: "governance", values: { title: "text" } },
  "alert.calendarUnread": { type: "season", values: {} },
  "alert.closingPolicyNotLanded": { type: "governance", values: { title: "text" } },
  "alert.conflictAgreementNotLanded": { type: "governance", values: { title: "text" } },
  "alert.emergencyPasswordMadeFounder": { type: "emergency_password", values: { name: "text" } },
  "alert.emergencyPasswordNewFounder": { type: "emergency_password", values: {} },
  "alert.emergencyPasswordUsed": { type: "emergency_password", values: { name: "text" } },
  "alert.exchangeOrderDisputedUndelivered": { type: "payment", values: { orderId: "text", tokenSlug: "text" } },
  "alert.exchangeOrderRefundedUndelivered": { type: "payment", values: { orderId: "text", tokenSlug: "text" } },
  "alert.exchangeOrdersStuck": { type: "payment", values: { count: "count", ids: "text" } },
  "alert.forumPostFlagged": { type: "moderation", values: {} },
  "alert.forumReportSerious": { type: "moderation", values: {} },
  "alert.hyphaSpaceChanged": { type: "payments_alert", values: {} },
  "alert.hyphaBooksChanged": { type: "governance", values: {} },
  "alert.hyphaSignalsStopped": { type: "governance", values: {} },
  "alert.hyphaPassedBrakeOn": { type: "governance", values: { title: "text" } },
  "alert.hyphaPassedLinkedOnly": { type: "governance", values: { title: "text" } },
  "alert.hyphaPassedUnchecked": { type: "governance", values: { title: "text" } },
  "alert.hyphaPassedVotedHere": { type: "governance", values: { title: "text" } },
  "alert.hyphaRecordAgain": { type: "governance", values: { title: "text" } },
  "alert.hyphaRecordEnded": { type: "governance", values: { title: "text" } },
  "alert.hyphaRecordRead": { type: "governance", values: { title: "text" } },
  "alert.hyphaRecordReady": { type: "governance", values: { title: "text" } },
  "alert.hyphaMadeAgain": { type: "payments_alert", values: { id: "text", name: "text" } },
  "alert.hyphaArrivalAsked": { type: "payments_alert", values: { name: "text" } },
  "alert.hyphaArrivalGiven": { type: "payments_alert", values: { name: "text", person: "text" } },
  "alert.hyphaArrivalStuck": { type: "payments_alert", values: { name: "text" } },
  "alert.hyphaReadingFailed": { type: "payments_alert", values: { name: "text" } },
  "alert.hyphaTokenLinked": { type: "payments_alert", values: { name: "text" } },
  "alert.hyphaWalletTyped": { type: "payments_alert", values: { person: "text" } },
  "alert.hyphaArrivalCloseAsked": { type: "payments_alert", values: { name: "text" } },
  "alert.hyphaArrivalClosed": { type: "payments_alert", values: { name: "text" } },
  "alert.hyphaListStuck": { type: "payments_alert", values: { id: "text", name: "text" } },
  "alert.hyphaTokenStopped": { type: "payments_alert", values: { name: "text" } },
  "alert.hyphaBooksOlder": { type: "payments_alert", values: {} },
  "alert.hyphaDeliveryGas": { type: "payments_alert", values: { name: "text", need: "text" } },
  "alert.hyphaDeliveryStuck": { type: "payments_alert", values: { name: "text" } },
  "alert.interviewSkipped": { type: "governance", values: { skippedRole: "text" } },
  "alert.confirmationBounced": { type: "application_unconfirmed", values: { roles: "commaList" } },
  "alert.confirmationSpam": { type: "application_unconfirmed", values: { roles: "commaList" } },
  "alert.keptEmailFailed": { type: "governance", values: {} },
  "alert.launchVoteNotLanded": { type: "governance", values: { title: "text" } },
  "alert.libraryDigest": { type: "library", values: { overdue: "count" } },
  "alert.libraryDigestStalled": { type: "library", values: { overdue: "count", stalled: "count" } },
  "alert.mechanicsAwaitsApply": { type: "governance", values: { title: "text" } },
  "alert.mechanicsToHypha": { type: "governance", values: { title: "text" } },
  "alert.memberCancelledReservation": { type: "library", values: { name: "text" } },
  "alert.memberReservedItem": { type: "library", values: { name: "text", itemName: "text" } },
  "alert.memberReturnedItem": { type: "library", values: { name: "text" } },
  "alert.messageReported": { type: "moderation", values: {} },
  "alert.noSeasonRunning": { type: "season", values: {} },
  "alert.nobodyToDecide": { type: "governance", values: { roles: "list" } },
  "alert.nobodyToDecideNoRole": { type: "governance", values: {} },
  "alert.openingAfterDeparture": { type: "exit_opened", values: { roleId: "text" } },
  "alert.paymentReversed": { type: "payment", values: { productName: "text", receiptNo: "count", periodKey: "text" } },
  "alert.paymentReversedClawedBack": { type: "payment", values: { productName: "text", receiptNo: "count", periodKey: "text", tokenAmount: "count", tokenSlug: "text" } },
  "alert.paymentReversedNothingToClaw": { type: "payment", values: { productName: "text", receiptNo: "count", periodKey: "text" } },
  "alert.powerGrantNotLanded": { type: "governance", values: { title: "text" } },
  "alert.powerHandoverNotLanded": { type: "governance", values: { title: "text" } },
  "alert.productPurchasesStuck": { type: "payment", values: { count: "count", ids: "text" } },
  "alert.proposalNotLanded": { type: "governance", values: { title: "text" } },
  "alert.proposalPartlyApplied": { type: "governance", values: { title: "text", refused: "count" } },
  "alert.purposeChangeNotLanded": { type: "governance", values: { title: "text" } },
  "alert.questStuck": { type: "quest_help", values: { name: "text", questTitle: "text" } },
  "alert.questWobble": { type: "quest_help", values: { name: "text", questTitle: "text" } },
  "alert.raisedHand": { type: "submission", values: { name: "text", roleName: "text" } },
  "alert.recordReady": { type: "session_record_ready", values: { title: "text" } },
  "alert.referencesIn": { type: "governance", values: { roles: "commaList" } },
  "alert.referencesInNoRole": { type: "governance", values: {} },
  "alert.roleDeclarationNotLanded": { type: "governance", values: { title: "text" } },
  "alert.seatingNotLanded": { type: "governance", values: { title: "text" } },
  "alert.stayOrderDisputedUndelivered": { type: "payment", values: { orderId: "text" } },
  "alert.stayOrderRefundedUndelivered": { type: "payment", values: { orderId: "text" } },
  "alert.stayPastGrace": { type: "stays", values: { balance: "count" } },
  "alert.stayPurchasesStuck": { type: "payment", values: { count: "count", ids: "text" } },
  "alert.toolLinksDead": { type: "tools", values: { count: "count", links: "text" } },
  "alert.voteWeightNotLanded": { type: "governance", values: { title: "text" } },
  "alert.waitingOnAgreement": { type: "governance", values: {} },
} as const satisfies Record<string, NoticeKeyDef>;

export const ALERT_NOTICE_MESSAGES = {
  "alert.aMemberCancelledReservation": {
    title: { message: "A member cancelled a reservation, the item is free again", context: "notice alert, title" },
  },
  "alert.aMemberReservedItem": {
    title: { message: "A member reserved {itemName}", context: "notice alert, title" },
  },
  "alert.aMemberReturnedItem": {
    title: { message: "A member returned an item, settle the loan", context: "notice alert, title" },
  },
  "alert.agreementNotLanded": {
    title: { message: "A carried agreement could not land: {title}", context: "notice alert, title" },
  },
  "alert.applicationClosing": {
    title: { message: "An application for {roles} closes in {days} days unless somebody decides it", context: "notice application, title" },
  },
  "alert.askedToBeConfirmed": {
    title: { message: "{name} asks to be confirmed as {seatName}", context: "notice alert, title" },
  },
  "alert.badgeVoteNotLanded": {
    title: { message: "A carried badge vote could not land: {title}", context: "notice alert, title" },
  },
  "alert.calendarUnread": {
    title: { message: "The calendar could not be read, and every term is measured against it", context: "notice alert, title" },
  },
  "alert.closingPolicyNotLanded": {
    title: { message: "A carried change to what closing means could not land: {title}", context: "notice alert, title" },
  },
  "alert.conflictAgreementNotLanded": {
    title: { message: "A carried change to the conflict agreement could not land: {title}", context: "notice alert, title" },
  },
  "alert.emergencyPasswordMadeFounder": {
    title: { message: "The server's emergency password made somebody a founder", context: "notice alert, title" },
    body: { message: "{name} is a founder now, and there is a link that sets the password of that account. If nobody who runs the server did this, that account must not stay a founder, and ADMIN_PASSWORD has to change where the village is hosted.", context: "notice alert, body" },
  },
  "alert.emergencyPasswordNewFounder": {
    title: { message: "The server's emergency password made somebody a founder", context: "notice alert, title" },
    body: { message: "There is a new founder account, and a link that sets its password. If nobody who runs the server did this, that account must not stay, and ADMIN_PASSWORD has to change where the village is hosted.", context: "notice alert, body" },
  },
  "alert.emergencyPasswordUsed": {
    title: { message: "The server's emergency password was used", context: "notice alert, title" },
    body: { message: "It made a link that sets the password of the founder account of {name}. If nobody who runs the server did this, that account needs a new password, and ADMIN_PASSWORD has to change where the village is hosted.", context: "notice alert, body" },
  },
  "alert.exchangeOrderDisputedUndelivered": {
    title: { message: "Exchange order {orderId} was disputed but never delivered any {tokenSlug}. Nothing was clawed back. The treasury was probably short when it settled.", context: "notice alert, title" },
  },
  "alert.exchangeOrderRefundedUndelivered": {
    title: { message: "Exchange order {orderId} was refunded but never delivered any {tokenSlug}. Nothing was clawed back. The treasury was probably short when it settled.", context: "notice alert, title" },
  },
  "alert.exchangeOrdersStuck": {
    title: { message: "{count} exchange order(s) hold ledger entries but are still marked pending. They were NOT released: {ids}", context: "notice alert, title" },
  },
  "alert.forumPostFlagged": {
    title: { message: "A forum post was flagged for review", context: "notice alert, title" },
  },
  "alert.forumReportSerious": {
    title: { message: "A serious report on a forum post is waiting for review", context: "notice alert, title" },
  },
  "alert.hyphaSpaceChanged": {
    title: { message: "Something about your space on Hypha needs a look. The Hypha module's page says what", context: "notice alert, title" },
  },
  "alert.hyphaBooksChanged": {
    title: { message: "The ledger no longer matches a sealed moon. Someone needs to look", context: "notice alert, title" },
  },
  "alert.hyphaSignalsStopped": {
    title: { message: "Signals are not reaching Hypha. Someone needs to look", context: "notice alert, title" },
  },
  "alert.hyphaPassedBrakeOn": {
    title: { message: "Hypha passed this, and applying is switched off here: {title}", context: "notice alert, title" },
  },
  "alert.hyphaPassedLinkedOnly": {
    title: { message: "Hypha passed a proposal whose number was linked to this, so a person looks whether it is the same one: {title}", context: "notice alert, title" },
  },
  "alert.hyphaPassedUnchecked": {
    title: { message: "Hypha passed this, and nobody could check whose space voted, so a person decides: {title}", context: "notice alert, title" },
  },
  "alert.hyphaPassedVotedHere": {
    title: { message: "Hypha passed this, and the village votes on it here: {title}", context: "notice alert, title" },
  },
  "alert.hyphaRecordAgain": {
    title: { message: "Hypha closed this with no answer, so it can be put there again: {title}", context: "notice alert, title" },
  },
  "alert.hyphaRecordEnded": {
    title: { message: "Hypha ended this without passing it: {title}", context: "notice alert, title" },
  },
  "alert.hyphaRecordRead": {
    title: { message: "Read this on Hypha and say whether the words match: {title}", context: "notice alert, title" },
  },
  "alert.hyphaRecordReady": {
    title: { message: "A carried change waits to be put on Hypha: {title}", context: "notice alert, title" },
  },
  "alert.hyphaBooksOlder": {
    title: { message: "Automatic delivery to Hypha switched itself off. The village's key has sent more on Base than is written here, so nothing is signed until someone has looked", context: "notice alert, title" },
  },
  "alert.hyphaDeliveryGas": {
    title: { message: "{name} is waiting to be made on Hypha. The village's key needs at least {need} ether on Base", context: "notice alert, title" },
  },
  "alert.hyphaDeliveryStuck": {
    title: { message: "{name} is waiting to be made on Hypha, and automatic delivery could not do it. Someone needs to look", context: "notice alert, title" },
  },
  "alert.hyphaMadeAgain": {
    title: { message: "Proposal {id} on Hypha would make {name} a second time. Withdraw it, or vote no", context: "notice alert, title" },
  },
  "alert.hyphaArrivalAsked": {
    title: { message: "A second steward has to agree whose {name} came home from Hypha", context: "notice alert, title" },
  },
  "alert.hyphaArrivalGiven": {
    title: { message: "{name} from an unknown wallet on Hypha was given to {person}", context: "notice alert, title" },
  },
  "alert.hyphaArrivalStuck": {
    title: { message: "{name} came home from Hypha and could not be put in its member's balance. A steward has to give it to them", context: "notice alert, title" },
  },
  "alert.hyphaReadingFailed": {
    title: { message: "The village could not finish reading {name} from Hypha, so nothing of it crosses. Someone needs to look", context: "notice alert, title" },
  },
  "alert.hyphaTokenLinked": {
    title: { message: "{name} was tied to a contract on Hypha. Look whether it is the village's own", context: "notice alert, title" },
  },
  "alert.hyphaWalletTyped": {
    title: { message: "A steward linked a Hypha wallet to {person}", context: "notice alert, title" },
  },
  "alert.hyphaArrivalCloseAsked": {
    title: { message: "A second steward has to agree to close {name} that came home from Hypha and is nobody's", context: "notice alert, title" },
  },
  "alert.hyphaArrivalClosed": {
    title: { message: "{name} that came home from Hypha was closed as nobody's: made by mistake, or sent back there", context: "notice alert, title" },
  },
  "alert.hyphaListStuck": {
    title: { message: "Proposal {id} on Hypha ended, and its list of {name} still waits, because the village cannot read all of Hypha's proposals. Look at the Base address it reads from", context: "notice alert, title" },
  },
  "alert.hyphaTokenStopped": {
    title: { message: "{name} stopped crossing to Hypha, both ways. Someone needs to look", context: "notice alert, title" },
  },
  "alert.interviewSkipped": {
    title: { message: "Nobody is left to interview for {skippedRole}, so that conversation was skipped", context: "notice alert, title" },
  },
  "alert.confirmationBounced": {
    title: { message: "The confirmation email for an application did not arrive: {roles}", context: "notice alert, title" },
  },
  "alert.confirmationSpam": {
    title: { message: "The confirmation email for an application was marked as spam: {roles}", context: "notice alert, title" },
  },
  "alert.keptEmailFailed": {
    title: { message: "A proposal came in, but its confirmation email failed. We kept it, marked as not confirmed, and will try the email again every hour.", context: "notice alert, title" },
  },
  "alert.launchVoteNotLanded": {
    title: { message: "A carried launch vote could not land: {title}", context: "notice alert, title" },
  },
  "alert.libraryDigest": {
    title: { message: "Library digest: {overdue} overdue loan(s)", context: "notice alert, title" },
  },
  "alert.libraryDigestStalled": {
    title: { message: "Library digest: {overdue} overdue loan(s), {stalled} intake(s) waiting on a second signature: a donor is owed credits", context: "notice alert, title" },
  },
  "alert.mechanicsAwaitsApply": {
    title: { message: "A passed mechanics proposal awaits verification and apply: {title}", context: "notice alert, title" },
  },
  "alert.mechanicsToHypha": {
    title: { message: "A mechanics proposal went to Hypha for the vote: {title}", context: "notice alert, title" },
  },
  "alert.memberCancelledReservation": {
    title: { message: "{name} cancelled a reservation, the item is free again", context: "notice alert, title" },
  },
  "alert.memberReservedItem": {
    title: { message: "{name} reserved {itemName}", context: "notice alert, title" },
  },
  "alert.memberReturnedItem": {
    title: { message: "{name} returned an item, settle the loan", context: "notice alert, title" },
  },
  "alert.messageReported": {
    title: { message: "A reported message is waiting for review", context: "notice alert, title" },
  },
  "alert.noSeasonRunning": {
    title: { message: "No season is running, and every term is measured against the calendar", context: "notice alert, title" },
  },
  "alert.nobodyToDecide": {
    title: { message: "A role proposal from outside the village is waiting, and nobody in a role can accept it now: {roles}", context: "notice alert, title" },
  },
  "alert.nobodyToDecideNoRole": {
    title: { message: "A role proposal from outside the village is waiting, and nobody in a role can accept it now: a role", context: "notice alert, title" },
  },
  "alert.openingAfterDeparture": {
    title: { message: "An opening in {roleId} (departure resolved)", context: "notice alert, title" },
  },
  "alert.paymentReversed": {
    title: { message: "Payment reversed: {productName} (receipt #{receiptNo}, {periodKey})", context: "notice alert, title" },
  },
  "alert.paymentReversedClawedBack": {
    title: { message: "Payment reversed: {productName} (receipt #{receiptNo}, {periodKey}). {tokenAmount} {tokenSlug} clawed back", context: "notice alert, title" },
  },
  "alert.paymentReversedNothingToClaw": {
    title: { message: "Payment reversed: {productName} (receipt #{receiptNo}, {periodKey}). Nothing to claw back; this period was charged but never delivered", context: "notice alert, title" },
  },
  "alert.powerGrantNotLanded": {
    title: { message: "A carried power grant could not land: {title}", context: "notice alert, title" },
  },
  "alert.powerHandoverNotLanded": {
    title: { message: "A carried power handover could not land: {title}", context: "notice alert, title" },
  },
  "alert.productPurchasesStuck": {
    title: { message: "{count} product purchase(s) have charges recorded but are still marked pending. They were NOT released: {ids}", context: "notice alert, title" },
  },
  "alert.proposalNotLanded": {
    title: { message: "A carried proposal could not land: {title}", context: "notice alert, title" },
  },
  "alert.proposalPartlyApplied": {
    title: { message: "A ballot-passed proposal could not fully apply: {title} ({refused} change(s) refused)", context: "notice alert, title" },
  },
  "alert.purposeChangeNotLanded": {
    title: { message: "A carried purpose change could not land: {title}", context: "notice alert, title" },
  },
  "alert.questStuck": {
    title: { message: "{name} is stuck on {questTitle}", context: "notice alert, title" },
  },
  "alert.questWobble": {
    title: { message: "{name} flagged a wobble on {questTitle}", context: "notice alert, title" },
  },
  "alert.raisedHand": {
    title: { message: "{name} raised a hand for {roleName}", context: "notice alert, title" },
  },
  "alert.recordReady": {
    title: { message: "The record of \"{title}\" is ready to read", context: "notice alert, title" },
  },
  "alert.referencesIn": {
    title: { message: "References arrived for an application for {roles}. Claim the ones you will follow up.", context: "notice alert, title" },
  },
  "alert.referencesInNoRole": {
    title: { message: "References arrived for an application for a role. Claim the ones you will follow up.", context: "notice alert, title" },
  },
  "alert.roleDeclarationNotLanded": {
    title: { message: "A carried role declaration could not land: {title}", context: "notice alert, title" },
  },
  "alert.seatingNotLanded": {
    title: { message: "A carried seating could not land: {title}", context: "notice alert, title" },
  },
  "alert.stayOrderDisputedUndelivered": {
    title: { message: "Stay order {orderId} was disputed but never delivered any credits. Nothing was clawed back. Check why the mint failed.", context: "notice alert, title" },
  },
  "alert.stayOrderRefundedUndelivered": {
    title: { message: "Stay order {orderId} was refunded but never delivered any credits. Nothing was clawed back. Check why the mint failed.", context: "notice alert, title" },
  },
  "alert.stayPastGrace": {
    title: { message: "A stay is past its grace window (balance {balance})", context: "notice alert, title" },
  },
  "alert.stayPurchasesStuck": {
    title: { message: "{count} stay purchase(s) hold ledger entries but are still marked pending. They were NOT released: {ids}", context: "notice alert, title" },
  },
  "alert.toolLinksDead": {
    title: { message: "{count} tool link(s) not answering: {links}", context: "notice alert, title" },
  },
  "alert.voteWeightNotLanded": {
    title: { message: "A carried change to how votes are weighed could not land: {title}", context: "notice alert, title" },
  },
  "alert.waitingOnAgreement": {
    title: { message: "A role is waiting on the confidentiality agreement, and the village has not written it yet", context: "notice alert, title" },
  },
} as const satisfies Readonly<Record<keyof typeof ALERT_NOTICE_KEYS, NoticeKeyMessages>>;
