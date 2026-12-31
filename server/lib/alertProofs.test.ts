import { LETTER_LOST_WORDS } from "../../shared/confirmationLetter";
import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { ALERT_NOTICE_PROOFS } from "../../shared/noticeProofs/alert";
import { OPEN_WORDS } from "../../shared/openProposals";
import { START_WORDS } from "../../shared/roleStartWords";
import { SESSION_NOTICES } from "../../shared/sessions";
import { ONBOARDING_NOTICES } from "../../shared/applicantOnboarding";
import { OPEN_NOTICE_WORDS } from "../../shared/openProposalDecide";
import { formatNoticeList } from "../../shared/noticeList";
import { NUDGE_WORDS } from "./applicantNudges";

/**
 * THE ALERT KEYS' ENGLISH IS THE HELPER'S ENGLISH (shared/noticeProofs/alert.ts). An alert to the admins whose producer builds its title
 * in a helper or a constant cannot be read off the call by client/src/lib/noticeKeys.gate.test.ts, which instead holds the producer to
 * the exact source text its proof names. This test runs the real helper with sample values and holds the key's message, filled in the
 * same way, to what it says, word for word: a changed word in the helper fails here, naming the key.
 */

/** A message with each `{name}` filled the way the bell fills it in English. */
type Sample = string | number | readonly string[];
const fill = (key: string, message: string, params: Record<string, Sample>) => {
  const kinds = NOTICE_KEYS[key as NoticeKey].values as Record<string, string>;
  return message.replace(/\{(\w+)\}/g, (_m, name: string) => {
    const v = params[name];
    return Array.isArray(v) ? formatNoticeList(v, "en", kinds[name] as "list" | "commaList") : String(v);
  });
};
const ROLES = ["Gate Keeper", "Seed Keeper", "Water Keeper"];

const T = "Weekly \"circle\" of Ana's";

// The sentences server/index.ts writes (copied word for word; the one template picks "refunded" or "disputed", and the digest adds its stalled clause when some intakes wait).
const stayOrder = (orderId: string, refund: boolean) => `Stay order ${orderId} was ${refund ? "refunded" : "disputed"} but never delivered any credits. Nothing was clawed back. Check why the mint failed.`;
const exchangeOrder = (orderId: string, slug: string, refund: boolean) => `Exchange order ${orderId} was ${refund ? "refunded" : "disputed"} but never delivered any ${slug}. Nothing was clawed back. The treasury was probably short when it settled.`;
const digest = (overdue: number, stalled: number) => `Library digest: ${overdue} overdue loan(s)${stalled ? `, ${stalled} intake(s) waiting on a second signature: a donor is owed credits` : ""}`;

const memberAct = (name: string | null, rest: string) => `${name ?? "A member"} ${rest}`;
// server/index.ts: the alert that a product payment was reversed (copied word for word; a clause by what the period had been granted).
const reversed = (name: string, receipt: number, period: string, grant: { slug: string | null; amount: number | null; delivered: boolean }) =>
  `Payment reversed: ${name} (receipt #${receipt}, ${period})` +
  (grant.slug ? (grant.delivered ? `. ${grant.amount} ${grant.slug} clawed back` : `. Nothing to claw back; this period was charged but never delivered`) : "");

const MAKE: Record<string, { params: Record<string, Sample>; title: string }> = {
  "alert.paymentReversed": { params: { productName: "Garden share", receiptNo: 1001, periodKey: "2026-12" }, title: reversed("Garden share", 1001, "2026-12", { slug: null, amount: null, delivered: false }) },
  "alert.paymentReversedClawedBack": { params: { productName: "Garden share", receiptNo: 1001, periodKey: "2026-12", tokenAmount: 12, tokenSlug: "sera" }, title: reversed("Garden share", 1001, "2026-12", { slug: "sera", amount: 12, delivered: true }) },
  "alert.paymentReversedNothingToClaw": { params: { productName: "Garden share", receiptNo: 1001, periodKey: "2026-12" }, title: reversed("Garden share", 1001, "2026-12", { slug: "sera", amount: 12, delivered: false }) },
  "alert.memberReservedItem": { params: { name: "Ana", itemName: "ladder" }, title: memberAct("Ana", "reserved ladder") },
  "alert.aMemberReservedItem": { params: { itemName: "ladder" }, title: memberAct(null, "reserved ladder") },
  "alert.memberCancelledReservation": { params: { name: "Ana" }, title: memberAct("Ana", "cancelled a reservation, the item is free again") },
  "alert.aMemberCancelledReservation": { params: {}, title: memberAct(null, "cancelled a reservation, the item is free again") },
  "alert.memberReturnedItem": { params: { name: "Ana" }, title: memberAct("Ana", "returned an item, settle the loan") },
  "alert.aMemberReturnedItem": { params: {}, title: memberAct(null, "returned an item, settle the loan") },
  "alert.stayOrderRefundedUndelivered": { params: { orderId: "ord-12" }, title: stayOrder("ord-12", true) },
  "alert.stayOrderDisputedUndelivered": { params: { orderId: "ord-12" }, title: stayOrder("ord-12", false) },
  "alert.exchangeOrderRefundedUndelivered": { params: { orderId: "ord-13", tokenSlug: "sera" }, title: exchangeOrder("ord-13", "sera", true) },
  "alert.exchangeOrderDisputedUndelivered": { params: { orderId: "ord-13", tokenSlug: "sera" }, title: exchangeOrder("ord-13", "sera", false) },
  "alert.libraryDigest": { params: { overdue: 3 }, title: digest(3, 0) },
  "alert.libraryDigestStalled": { params: { overdue: 3, stalled: 2 }, title: digest(3, 2) },
  "alert.applicationClosing": { params: { roles: ROLES.join(", "), days: 12 }, title: NUDGE_WORDS.closing(ROLES.join(", "), 12) },
  "alert.nobodyToDecide": { params: { roles: ROLES }, title: OPEN_NOTICE_WORDS.nobodyToDecideTitle(ROLES) },
  "alert.nobodyToDecideNoRole": { params: {}, title: OPEN_NOTICE_WORDS.nobodyToDecideTitle([]) },
  "alert.referencesIn": { params: { roles: ROLES }, title: ONBOARDING_NOTICES.referencesIn(ROLES) },
  "alert.referencesInNoRole": { params: {}, title: ONBOARDING_NOTICES.referencesIn([]) },
  "alert.confirmationBounced": { params: { roles: ROLES }, title: LETTER_LOST_WORDS.title(false, ROLES) },
  "alert.confirmationSpam": { params: { roles: ROLES }, title: LETTER_LOST_WORDS.title(true, ROLES) },
  "alert.keptEmailFailed": { params: {}, title: OPEN_WORDS.keptAlertTitle },
  "alert.recordReady": { params: { title: T }, title: SESSION_NOTICES.recordReady(T) },
  "alert.waitingOnAgreement": { params: {}, title: START_WORDS.noAgreement },
};

describe("an alert key's English is the helper's English", () => {
  it("every proved key has a sample here, and every sample a proof", () => {
    expect(Object.keys(MAKE).sort()).toEqual(Object.keys(ALERT_NOTICE_PROOFS).sort());
  });

  for (const [key, sample] of Object.entries(MAKE)) {
    it(`${key}: the key says what the helper writes`, () => {
      expect(key in NOTICE_KEYS, `${key} is not a key`).toBe(true);
      const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
      expect(fill(key, m.title.message, sample.params), `${key} title`).toBe(sample.title);
      expect(m.body, `${key}: the key carries a body its proof does not run`).toBeUndefined();
    });
  }
});
