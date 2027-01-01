/**
 * THE ALERT AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). Each key here is an alert to the admins whose
 * producer builds its English in a helper or a constant (`SESSION_NOTICES.recordReady(closed.title)`, `OPEN_WORDS.keptAlertTitle`), which the
 * gate cannot read off the call: it holds the producer to the exact source text below, and server/lib/alertProofs.test.ts runs the real
 * helper with sample values and holds the key's English to what it says.
 */
import type { NoticeProof } from "./noticeProof";

const STAY = "`Stay order ${orderId} was ${refund ? \"refunded\" : \"disputed\"} but never delivered any credits. Nothing was clawed back. Check why the mint failed.`";
const EXCHANGE = "`Exchange order ${orderId} was ${refund ? \"refunded\" : \"disputed\"} but never delivered any ${order.token_slug}. Nothing was clawed back. The treasury was probably short when it settled.`";
const DIGEST = "`Library digest: ${overdue.length} overdue loan(s)${stalled.length ? `, ${stalled.length} intake(s) waiting on a second signature: a donor is owed credits` : \"\"}`";

// A member's act told to the stewards names the member, and when the member has no name says "A member" in the same template (`user.name ?? "A member"`): a
// named member is a value, and no name is its own whole-sentence key, so the English fallback is never passed as a value.
const RESERVED = "`${user.name ?? \"A member\"} reserved ${item.name}`";
const CANCELLED = "`${user.name ?? \"A member\"} cancelled a reservation, the item is free again`";
const RETURNED = "`${user.name ?? \"A member\"} returned an item, settle the loan`";

// The alert that a product payment was reversed adds a clause to the same expression by what was granted: nothing is added when the product grants no token, ". N token clawed back" when
// the period had been delivered, and ". Nothing to claw back; ..." when it had not. Each case is its own whole-sentence key, named under the nested conditions the producer branches on.
const REVERSED = "`Payment reversed: ${row.product_name} (receipt #${row.receipt_no}, ${periodKey})` + (row.token_slug ? wasDelivered ? `. ${row.token_amount} ${row.token_slug} clawed back` : `. Nothing to claw back; this period was charged but never delivered` : \"\")";
const REVERSED_BASE = { productName: "row.product_name", receiptNo: "row.receipt_no", periodKey: "periodKey" };

export const ALERT_NOTICE_PROOFS = {
  "alert.paymentReversed": { title: { src: REVERSED, guards: ["!(row.token_slug)"] }, params: REVERSED_BASE },
  "alert.paymentReversedClawedBack": { title: { src: REVERSED, guards: ["row.token_slug", "wasDelivered"] }, params: { ...REVERSED_BASE, tokenAmount: "row.token_amount", tokenSlug: "row.token_slug" } },
  "alert.paymentReversedNothingToClaw": { title: { src: REVERSED, guards: ["row.token_slug", "!(wasDelivered)"] }, params: REVERSED_BASE },
  "alert.aMemberCancelledReservation": { title: { src: CANCELLED, guards: ["!(user.name != null)"] }, params: {} },
  "alert.aMemberReservedItem": { title: { src: RESERVED, guards: ["!(user.name != null)"] }, params: { itemName: "item.name" } },
  "alert.aMemberReturnedItem": { title: { src: RETURNED, guards: ["!(user.name != null)"] }, params: {} },
  "alert.memberCancelledReservation": { title: { src: CANCELLED, guards: ["user.name != null"] }, params: { name: "user.name" } },
  "alert.memberReservedItem": { title: { src: RESERVED, guards: ["user.name != null"] }, params: { name: "user.name", itemName: "item.name" } },
  "alert.memberReturnedItem": { title: { src: RETURNED, guards: ["user.name != null"] }, params: { name: "user.name" } },
  "alert.exchangeOrderDisputedUndelivered": { title: { src: EXCHANGE, guards: ["!(refund)"] }, params: { orderId: "orderId", tokenSlug: "order.token_slug" } },
  "alert.exchangeOrderRefundedUndelivered": { title: { src: EXCHANGE, guards: ["refund"] }, params: { orderId: "orderId", tokenSlug: "order.token_slug" } },
  "alert.libraryDigest": { title: { src: DIGEST, guards: ["!(stalled.length)"] }, params: { overdue: "overdue.length" } },
  "alert.libraryDigestStalled": { title: { src: DIGEST, guards: ["stalled.length"] }, params: { overdue: "overdue.length", stalled: "stalled.length" } },
  "alert.stayOrderDisputedUndelivered": { title: { src: STAY, guards: ["!(refund)"] }, params: { orderId: "orderId" } },
  "alert.stayOrderRefundedUndelivered": { title: { src: STAY, guards: ["refund"] }, params: { orderId: "orderId" } },
  "alert.applicationClosing": {
    title: { src: "title" },
    params: { roles: "closingRoles", days: "closeDays - age" },
  },
  "alert.confirmationBounced": { title: { src: "LETTER_LOST_WORDS.title(spam, names)", guards: ["!(spam)"] }, params: { roles: "names" } },
  "alert.confirmationSpam": { title: { src: "LETTER_LOST_WORDS.title(spam, names)", guards: ["spam"] }, params: { roles: "names" } },
  "alert.keptEmailFailed": {
    title: { src: "OPEN_WORDS.keptAlertTitle" },
    params: {},
  },
  "alert.nobodyToDecide": {
    title: { src: "OPEN_NOTICE_WORDS.nobodyToDecideTitle(names)", guards: ["names.length"] },
    params: { roles: "names" },
  },
  "alert.nobodyToDecideNoRole": {
    title: { src: "OPEN_NOTICE_WORDS.nobodyToDecideTitle(names)", guards: ["!(names.length)"] },
    params: {},
  },
  "alert.recordReady": {
    title: { src: "SESSION_NOTICES.recordReady(closed.title)" },
    params: { title: "closed.title" },
  },
  "alert.referencesIn": {
    title: { src: "ONBOARDING_NOTICES.referencesIn(names)", guards: ["names.length"] },
    params: { roles: "names" },
  },
  "alert.referencesInNoRole": {
    title: { src: "ONBOARDING_NOTICES.referencesIn(names)", guards: ["!(names.length)"] },
    params: {},
  },
  "alert.waitingOnAgreement": {
    title: { src: "START_WORDS.noAgreement" },
    params: {},
  },
} as const satisfies Record<string, NoticeProof>;
