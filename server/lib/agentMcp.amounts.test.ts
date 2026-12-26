/**
 * NO FIGURE WITH A CURRENCY OR A TOKEN IN ANY VALUE OR KEY A CONNECTOR TOOL ANSWERS FROM A PAID MEMBER'S BODIES, with
 * no database.
 *
 *   the detector   finds a figure with a currency or a token in words (server/testkit/amountWords.ts). Proven here on
 *                  a planted sentence, on what is no amount, and on the code's own formatter for every currency
 *   the names      `CONNECTOR_REDACTED_NAMES`, each read as a whole key, what a result keeps of an invoice block, the
 *                  note on a returned recap (typed words come through, a note composed with a figure is left out),
 *                  and the record of a field's change
 *   the walk       every tool in the table, a read as a read and a write as its first call, against a holder whose
 *                  routes answer with a paid member's bodies in each state the review reaches: a draft, waiting on
 *                  the work, waiting on the invoice, returned with each note the code composes, approved, and paid.
 *                  The recap and the invoice are built by the functions the routes use. A string or a key that holds
 *                  a figure with a currency or a token fails the walk at any depth, and so does any number the
 *                  bodies hold as money, however its digits are grouped
 *
 * The same walk runs against the built server, with a seated member whose terms carry pay, in
 * server/agentMcp.routes.e2e.test.ts. The returned, approved and paid states are held by this file.
 */
import { describe, expect, it } from "vitest";
import { ACCOMPLISHED_WORDS, accomplishedComparison, applyAdjusts } from "../../shared/accomplishedReview";
import { DEFAULT_AGENT_ADMIN_PATHS } from "../../shared/agentAdmin";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import {
  authorityNote, invoiceStatusLine, linesFromTerms, PACK_FORBIDDEN_KEY, rangeChangedNote, RECAP_STATUS_WORDS, scaleBySplit,
  type InvoiceLine, type MoonReviewSettings, type Payer, type TermsInForce,
} from "../../shared/moonRecap";
import { fieldDiffs, groupLessons, type Lesson } from "../../shared/proposedChanges";
import { shareLine } from "../../shared/rewardShare";
import { moneyWords } from "../../shared/seatSettings";
import type { InvoiceRow, RecapRow } from "../repos/moonRecaps";
import { payKeysOf } from "../routes/proposedChanges";
import { amountDetector, amountsIn, figuresIn, knownCurrencyCodes, MINUS, NBSP, numbersIn, sampleArgs } from "../testkit/amountWords";
import { CONNECTOR_REDACTED_NAMES, handleMcpMessage, INVOICE_KEPT, isComposedReturnNote, isRedactedKey, MCP_TOOLS, MONEY_WORDS, namesAmountField, redactToolResult, type ToolContext } from "./agentMcp";
import { CONFIRM_REASON_SENTENCE, mintConfirmToken, verifyConfirmToken } from "./agentTokens";
import { invoiceViewOf, moonOf, recapView } from "./moonRecap";

const SECRET = "test-secret-for-the-amounts-walk"; // module-review-ok: a throwaway confirm-token key for a fake holder
const INFO = { name: "Example Village", version: "1.0.0" };
const EURO = String.fromCharCode(0x20ac);
const detect = amountDetector();

describe("the detector (server/testkit/amountWords.ts)", () => {
  it("catches a planted sentence with a price, and the ways a formatter writes one", () => {
    for (const text of [
      "The first invoice is US$1,234.57 a moon.", "US$5,000 a month x 12 / 365.25 x 30 days", `CRC${NBSP}500,000 per moon`, `${EURO}1,234.56 per moon`,
      `900${NBSP}${EURO}`, `1234,5${NBSP}US$`, "USD 900", "900 USD", "A flat allowance of 200 USD a moon", `ALL${NBSP}500,000`,
      // A sign in front, a code no list names beside a formatter's space, and an amount whose currency nobody set.
      `-CRC${NBSP}500,000`, `+CRC${NBSP}500,000`, `${MINUS}CRC${NBSP}500,000`, "-500 CRC", "USD -5 on the line", `XTS${NBSP}1,500 a month`, `1,500${NBSP}XTS`,
      "4,000 a moon (currency not set)", "Between 3,000 and 5,000 a month (currency not set)",
    ]) expect(detect(text), text).toMatchObject({ kind: "currency" });
  });

  it("passes a date, a count, a version and a percentage, and an id that holds a code", () => {
    for (const text of [
      "6 November 2026", "2026-12-23", "2026-12-23T10:15:00.000Z", "12 open tasks", "2 of 4 goals done, 1 partly", "version 1.6.2", "Commitment: 60%",
      "Goal progress is under 75%: 1 of 4 goals done.", "up to 18,000 characters", "ALL 3 roles", "the TOP 5 tasks", "SDG 11", "INV-7", "abc-TOP4xyz", "x_USD5", "USD-5",
      "Fixed pay per month", "1 voice note", "A token works once and for ten minutes.", "Earned Equity 101", "Credits and thanks: see below", "the currency is not set",
      "Waiting on approval from the Operations role, due 13 November 2026", "Approved, waiting to be paid. Expected by 20 November 2026", "Your pay is sent on 18 November 2026",
    ]) expect(detect(text), text).toBeNull();
  });

  it("catches the moon review's own formatter for every currency the code knows, as written, below zero and signed", () => {
    const codes = knownCurrencyCodes();
    expect(codes.length).toBeGreaterThan(150);
    for (const code of codes) {
      const words = moneyWords(123_457, code);
      for (const form of [words, moneyWords(-123_457, code), `+${words}`, `${MINUS}${words}`]) expect(detect(`Agreed: ${form} for 4 goals.`), `${code}: ${form}`).not.toBeNull();
    }
  });

  it("catches a figure beside a token's name, in the forms the code writes, and beside a village's own name for one", () => {
    for (const text of ["2,600 Earned Equity", "Worth 50 credits", "500 Village Tokens", "3 EQUITY", "Earned Equity: 2,600 is now 2,000. Two goals were delivered.", "Credits: 50"]) expect(detect(text), text).toMatchObject({ kind: "token" });
    expect(detect("You hold 40 River Shells")).toBeNull();
    expect(amountDetector(["River Shells"])("You hold 40 River Shells")).toMatchObject({ kind: "token" });
    expect(amountDetector(["River Shells"])("River Shells: 40 is now 30")).toMatchObject({ kind: "token" });
  });

  it("reads a key as well as a value, and a figure's digits however they are grouped", () => {
    const hits = amountsIn({ said: { words: { "Agreed: US$1,000 for 4 goals.": { k: "moon.agreed" }, "Fixed pay per month": { k: "card.pay" } } } }, detect);
    expect(hits).toEqual([{ at: "said.words.Agreed: US$1,000 for 4 goals. (the key)", rule: "a sign, then a figure", kind: "currency", text: "Agreed: US$1,000 for 4 goals." }]);
    const found = figuresIn({ a: { n: 73_190_462, major: 731_904.62, words: "Agreed: US$731,904.62", plain: "ok", confirmToken: "abc73190462def", list: [1, `731${NBSP}904,62`] } }, [73_190_462, 58_204_917]);
    expect(found.map((h) => h.at)).toEqual(["a.n", "a.major", "a.words", "a.list[1]"]);
    // A time of day is no figure, whatever its digits are.
    expect(figuresIn({ at: "2026-11-02T10:00:00.000Z" }, [100_000])).toEqual([]);
    // A confirm token is an encoded payload and its signature, so a code and a digit that fall together in one are
    // no figure. The same text under any other key is read.
    expect(detect("eyJwIjoi.USD9qOlx")).toMatchObject({ kind: "currency" });
    expect(amountsIn({ echo: { taskId: "x-1" }, confirmToken: "eyJwIjoi.USD9qOlx" }, detect)).toEqual([]);
    expect(amountsIn({ note: "eyJwIjoi.USD9qOlx" }, detect).map((h) => h.at)).toEqual(["note"]);
  });
});

describe("the names a connector result never carries whole", () => {
  it("reads each as a whole key in every case style, and leaves a longer name alone", () => {
    expect([...CONNECTOR_REDACTED_NAMES].sort()).toEqual(["authority note", "basis line", "invoice"]);
    expect([...INVOICE_KEPT].sort()).toEqual(["expectedOn", "paidOn", "sendRefusal", "status", "statusLine"]);
    for (const k of ["invoice", "Invoice", "basisLine", "basis_line", "authorityNote", "authority_note"]) expect(isRedactedKey(k), k).toBe(true);
    for (const k of ["returnedNote", "returned_note", "sendRefusal", "invoiceNeeded", "invoiceTo", "invoices", "invoiceApprovers", "queueNote", "reviewNote", "statusLine", "status", "expectedOn", "paidOn", "budgetLine", "fundedFrom", "sentence", "accomplished", "authority", "proposed", "accepted"]) expect(isRedactedKey(k), k).toBe(false);
  });

  it("keeps where an invoice stands, its two days and what stands in the way of sending it, and nothing else of the block", () => {
    const invoice = {
      id: "mv-0000000000000001", status: "approved", statusLine: "Approved, waiting to be paid. Expected by 20 November 2026", expectedOn: "2026-11-20", paidOn: null, memberNumber: "INV-7",
      period: "10 October to 8 November 2026", lines: [{ kind: "pay", basisLine: "US$1,000 per moon", reward: { equityUnits: 2600, creditsUnits: 0 } }], accomplished: { sentence: "Agreed: US$1,000 for 4 goals." },
      billTo: { invoiceTo: "invoices@example.org", invoiceCc: [] }, workSummary: "A Member, for Example Payer", sendRefusal: "Choose your pay route before you send an invoice. Your recap sends without one.",
      authorityNote: "Written authorization given, up to US$2,000 a month.", queueNote: "Pay from the operating account.", hash: "h-1",
    };
    const kept = { status: "approved", statusLine: "Approved, waiting to be paid. Expected by 20 November 2026", expectedOn: "2026-11-20", paidOn: null, sendRefusal: "Choose your pay route before you send an invoice. Your recap sends without one." };
    expect(redactToolResult({ moon: { invoiceNeeded: true, invoice }, rows: [{ name: "Wren Alder", invoiceApprovers: ["Ash Rowan"], invoice }, { name: "Ash Rowan", invoice: null }] })).toEqual({
      moon: { invoiceNeeded: true, invoice: kept },
      rows: [{ name: "Wren Alder", invoiceApprovers: ["Ash Rowan"], invoice: kept }, { name: "Ash Rowan", invoice: null }],
    });
    // A kept key that holds anything but words is left out, and so is a key the block gains later.
    expect(redactToolResult({ invoice: { status: { nested: "US$5" }, statusLine: 7, expectedOn: ["2026-11-20"], paidOn: true, sendRefusal: { nested: "US$5" }, lateKey: "US$5" } })).toEqual({ invoice: {} });
    // A value under the name that is no block is left out with its key.
    expect(redactToolResult({ a: { invoice: "INV-7" }, b: { invoice: 7 }, c: { invoice: ["US$5"] }, d: { Invoice: { status: "paid", lines: [] } } })).toEqual({ a: {}, b: {}, c: {}, d: { Invoice: { status: "paid" } } });
  });

  it("drops the notes the site composes with a figure, and keeps what stands beside them", () => {
    const out = redactToolResult({
      moon: { invoiceNeeded: true, recap: { status: "returned", statusLine: RECAP_STATUS_WORDS.returned, returnedNote: rangeChangedNote(["Water keeper"], "US$900 a month") } },
      rows: [{ name: "Wren Alder", lines: [{ basisLine: "US$1,000 per moon", roleNames: ["Water keeper"] }], authorityNote: "Written authorization given, up to US$2,000 a month." }],
      card: { roles: [{ cardSeat: { card: { budgetLine: "Stewardship", fundedFrom: "The operating fund" } } }] },
    });
    expect(out).toEqual({
      moon: { invoiceNeeded: true, recap: { status: "returned", statusLine: RECAP_STATUS_WORDS.returned } },
      rows: [{ name: "Wren Alder", lines: [{ roleNames: ["Water keeper"] }] }],
      card: { roles: [{ cardSeat: { card: { budgetLine: "Stewardship", fundedFrom: "The operating fund" } } }] },
    });
  });

  it("keeps the note a reviewer typed on a returned recap, and leaves out the two the site composes with a figure", () => {
    const typed = "Please add the photo of the tank, then send it again.";
    const composed = [rangeChangedNote(["Water keeper"], "US$900 a month"), ACCOMPLISHED_WORDS.returned("Water keeper", "US$2,400", "The tank was half built")];
    for (const key of ["returnedNote", "returned_note"]) {
      expect(redactToolResult({ recap: { status: "returned", [key]: typed } }), key).toEqual({ recap: { status: "returned", [key]: typed } });
      for (const note of composed) {
        expect(isComposedReturnNote(note), note).toBe(true);
        expect(redactToolResult({ recap: { status: "returned", [key]: note } }), note).toEqual({ recap: { status: "returned" } });
      }
    }
    // Typed words are no composed note, and neither is the note for a withdrawn proposal, which holds no figure.
    for (const note of [typed, "", "Water keeper: Finance set the range last moon.", ACCOMPLISHED_WORDS.withdrawn("Water keeper") + ": agreed in the circle"]) expect(isComposedReturnNote(note), note).toBe(false);
    for (const other of [null, 7, [composed[0]], { note: composed[0] }]) expect(isComposedReturnNote(other)).toBe(false);
    // The test the filter makes rests on each composer opening with fixed words ahead of its figure.
    expect(rangeChangedNote(["<role>"], "<figure>").indexOf("<figure>")).toBeGreaterThan(3);
    expect(ACCOMPLISHED_WORDS.returned("<role>", "<figure>", "a reason").indexOf("<figure>")).toBeGreaterThan(3);
  });

  it("reads the money words off the moon pack's own list, each a plain whole word", () => {
    expect(MONEY_WORDS.size).toBeGreaterThanOrEqual(10);
    for (const w of MONEY_WORDS) {
      expect(w, w).toMatch(/^[a-z]+$/);
      expect(PACK_FORBIDDEN_KEY.test(w), w).toBe(true);
    }
    expect([...MONEY_WORDS]).toEqual(expect.arrayContaining(["pay", "amount", "minor", "currency"]));
  });

  it("a record of a field's change keeps the field and loses both values when the field says pay or another amount", () => {
    expect(redactToolResult({ field: "pay.amountMinor", proposed: 400_000, accepted: 450_000, summary: "Set what the role pays." })).toEqual({ field: "pay.amountMinor", summary: "Set what the role pays." });
    expect(redactToolResult({ field: "pay.currency", proposed: "USD", accepted: "EUR" })).toEqual({ field: "pay.currency" });
    for (const field of ["pay", "pay.kind", "sections.payCeiling.amount", "valueMinor", "cashCurrency", "fees.0", "termsOffer.allowance.amountMinor", "valueTokens", "value_tokens", "valueTokens.0.amount"]) {
      expect(namesAmountField(field), field).toBe(true);
      expect(redactToolResult({ field, proposed: 1, accepted: 2 }), field).toEqual({ field });
    }
    // A change to words keeps both, and so does a name that only holds a money word inside another word.
    for (const field of ["words.term", "words.allowance", "strategyLine", "feeling", "payerNote", "sections.paid", "parameters.budgetLine", "goals.0.text", "value", "tokens", "termsOffer.clocks.commitmentPct"]) {
      expect(namesAmountField(field), field).toBe(false);
      expect(redactToolResult({ field, proposed: "Six moons", accepted: "Seven moons" }), field).toEqual({ field, proposed: "Six moons", accepted: "Seven moons" });
    }
    // A group of lessons holds no value of its own, and a refusal that names a field keeps every word.
    expect(redactToolResult({ field: "pay.currency", changes: [] })).toEqual({ field: "pay.currency", changes: [] });
    expect(redactToolResult({ index: 0, reason: "too_long", field: "pay.note" })).toEqual({ index: 0, reason: "too_long", field: "pay.note" });
    for (const field of [null, undefined, 7, {}, ""]) expect(namesAmountField(field)).toBe(false);
  });

  it("reads every pay key of the role routes as an amount", () => {
    const keys = payKeysOf("setting", { path: "/api/admin/org/roles/r-water" });
    expect(keys.length).toBeGreaterThanOrEqual(10);
    // The terms block is read leaf by leaf, so its own name says nothing: its pay and its allowance name themselves.
    for (const k of keys) expect(namesAmountField(k), k).toBe(!/^terms_?offer$/i.test(k));
    for (const leaf of ["termsOffer.pay.amountMinor", "termsOffer.pay.minMinor", "termsOffer.pay.currency", "termsOffer.allowance.amountMinor"]) expect(namesAmountField(leaf), leaf).toBe(true);
    expect(payKeysOf("role_card", {})).toEqual(["pay"]);
  });
});

// ── A paid member's bodies, built by the functions the routes use ─────────────

const MOON = moonOf(LUNAR_CLOCK.boundsFor(new Date("2026-10-20T12:00:00Z")), "UTC");
const APP = "sa-0000000000000001";
/** Figures nothing else in these bodies comes near, so their digits can be looked for anywhere. */
const PAY = 73_190_462;
const MONTHLY = 58_204_917;
const ALLOWANCE = 6_402_913;
const RANGE = { min: 30_117_245, max: 90_335_611, proposed: 40_228_133, final: 61_449_287 };
const PROPOSAL = 47_911_326;
const CEILING = 86_420_135;
const SENT = "2026-11-09T10:00:00.000Z";
const WORK_APPROVED = "2026-11-10T10:00:00.000Z";
const FINANCE_APPROVED = "2026-11-11T10:00:00.000Z";

function terms(over: Partial<TermsInForce> = {}): TermsInForce {
  return {
    applicationId: APP, firstSeatId: "seat-1", roleIds: ["r-water"], roleNames: ["Water keeper"],
    settings: { v: 1, pay: { kind: "fixed", currency: "USD", amountMinor: PAY, per: "moon" } }, deliverables: null,
    daysHeld: MOON.days.days, ...over,
  };
}

/** A payer with neutral example values, as shared/moonRecap.test.ts writes one. */
function payer(over: Partial<Payer> = {}): Payer {
  return {
    key: "us-payer", legalName: "Example Payer", address: "1 Main St", taxId: null, country: "US", currencies: ["USD"],
    invoiceTo: "invoices@example.org", invoiceCc: [], invoicing: true, routes: ["abroad", "nomad"],
    authority: { kind: "none", date: null, routes: [], monthlyCeilingMinor: null, ceilingCurrency: null, filedWhere: null },
    queueNote: null, ...over,
  };
}

/** A village that has filled in its settings, with neutral example values. */
const SETTINGS: MoonReviewSettings = {
  hostCountry: { code: "XX", name: "Examplia" }, hostVatRateBp: 1300, hostRateSource: "The central bank's reference rate", hostCurrency: "XXX",
  pilotAck: { text: "This pay process is a pilot.", version: "v1" },
  taxForms: [{ key: "form-a", label: "Form A" }, { key: "form-b", label: "Form B" }],
  taxFormRoutes: ["abroad", "nomad"],
  holds: [{ taxFormKey: "form-b", workCountry: "YY", note: "Form B holders who worked in YY." }],
  seraInbox: null,
};

/** A recap as the store holds it. A draft unless a case says otherwise. */
function recapRow(over: Partial<RecapRow> = {}): RecapRow {
  return {
    id: "mr-0000000000000001", userId: "u-wren", cycleId: MOON.bounds.id, seasonId: null, status: "draft", round: 0, ownWords: "Fixed the pump and tested the water.", roleAuditJson: null,
    workApprovedAt: null, workApprovedBy: null, financeApprovedAt: null, financeApprovedBy: null, approvalHash: null, returnedNote: null, returnedBy: null, returnedAt: null, sentAt: null,
    seraState: null, selfApproved: false, createdAt: null, thanksJson: null, score: null, ...over,
  };
}

/** A sent invoice as the store holds it, carrying these lines. */
function invoiceRow(lines: InvoiceLine[], over: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: "mv-0000000000000001", recapId: "mr-0000000000000001", userId: "u-wren", cycleId: MOON.bounds.id, payerKey: "us-payer", revision: 1, billRefSeq: 1, memberNumber: "INV-7",
    currency: "USD", totalMinor: PAY, linesJson: JSON.stringify(lines), fromJson: null, attestation: null, externalInvoiceKey: null, status: "waiting", approvalHash: null, expectedOn: null,
    sentAt: SENT, approvedAt: null, approvedBy: null, paidOn: null, paidAmountMinor: null, paidCurrency: null, fxRate: null, fxSource: null, fxDate: null, feesMinor: null, fundsSource: null,
    voidOf: null, voidedAt: null, selfApproved: false, ...over,
  };
}

const ROLES = [{ roleId: "r-water", name: "Water keeper" }];
const COMPARE = { goals: [], items: [], roles: ROLES, farOffPct: 25 };

/** What a person changed before accepting a role card: its words, what it pays and the most it pays. */
const LESSONS: Lesson[] = fieldDiffs(
  { words: { aim: "Keeps the water clean." }, pay: { kind: "fixed", currency: "USD", amountMinor: 40_000_007, per: "moon" }, sections: { payCeiling: { amount: 55_000_003, currency: "USD", per: "month" } } },
  { words: { aim: "Keeps the water clean and tested." }, pay: { kind: "fixed", currency: "EUR", amountMinor: 45_000_001, per: "moon" }, sections: { payCeiling: { amount: 60_000_009, currency: "USD", per: "month" } } },
).map((d) => ({ proposalId: "pc-0000000000000001", kind: "role_card" as const, target: "Water keeper", summary: "Reword the card and set what it pays.", ...d, acceptedAt: "2026-11-02T10:00:00.000Z" }));

interface World {
  name: string;
  body: Record<string, unknown>;
}

interface State {
  /** How the recap stands. Left out: a draft. */
  recap?: Partial<RecapRow>;
  /** The sent invoice's row. Left out: nothing was sent, and the invoice is the draft the terms draw. */
  sent?: Partial<InvoiceRow>;
  queuePayer?: Payer;
}

/** One body that answers every GET: the moon, the review queue, the role card, the lessons and the task board. */
function world(name: string, lines: InvoiceLine[], state: State = {}): World {
  const queuePayer = state.queuePayer ?? payer();
  const stored = state.sent ? invoiceRow(lines, state.sent) : null;
  const drawn = invoiceViewOf({ stored, terms: [terms()], moon: MOON, route: null, payers: { payers: [queuePayer] }, settings: SETTINGS, today: MOON.days.lastDay, compare: COMPARE });
  if (!drawn) throw new Error("terms that carry pay draw an invoice");
  // A draft is drawn from the terms in force: it takes this world's lines, and what was agreed is read from them.
  const invoice = stored ? drawn : { ...drawn, lines, accomplished: accomplishedComparison({ lines, ...COMPARE }) };
  const recap = recapView(recapRow(state.recap), !!stored, "UTC");
  return {
    name,
    body: {
      moon: MOON.ref, recap, items: [], roles: [], invoiceNeeded: true, noTermsLine: null, invoice,
      rows: [{
        recapId: recap.id, userId: "u-wren", name: "Wren Alder", status: recap.status, waitingOn: recap.waitingOn, dueOn: recap.dueOn, selfApproved: false, workApprovers: [], invoiceApprovers: [], roles: [],
        outsideMyRoles: 0, hash: "h-1", items: [],
        invoice: { ...invoice, routeCheck: null, taxFormValid: true, authorityNote: authorityNote(queuePayer), queueNote: "Pay from the operating account.", hash: "h-1" },
      }],
      // A person's own typed words on a role card, as a village writes them: the name of a budget line, and where it is paid from.
      card: { roles: [{ roleId: "r-water", name: "Water keeper", cardSeat: { card: { budgetLine: "Stewardship", fundedFrom: "The operating fund" } } }] },
      note: "Each entry is a field a person changed before accepting a proposal.", count: LESSONS.length, groups: groupLessons(LESSONS),
      open: [{ id: "x-1", title: "Water the seedlings", status: "open", version: 1 }], done: [], removed: [],
    },
  };
}

const fixed = linesFromTerms([terms()], MOON.days);
const monthly = linesFromTerms([terms({ daysHeld: 12, settings: { v: 1, pay: { kind: "fixed", currency: "USD", amountMinor: MONTHLY, per: "month" }, allowance: { kind: "flat", currency: "USD", amountMinor: ALLOWANCE, per: "moon" } } })], MOON.days);
const rangeTerms = terms({ settings: { v: 1, pay: { kind: "range", currency: "USD", minMinor: RANGE.min, maxMinor: RANGE.max, per: "month" } } });
const ranged = linesFromTerms([rangeTerms], MOON.days, { [APP]: RANGE.proposed }, { [APP]: RANGE.final });
const two = [terms(), terms({ applicationId: "sa-0000000000000002", firstSeatId: "seat-2", roleIds: ["r-garden"], roleNames: ["Garden keeper"] })];
const split = scaleBySplit(linesFromTerms(two, MOON.days), [{ roleId: "r-water", share: 60 }, { roleId: "r-garden", share: 40 }], ["r-water", "r-garden"], { totalPct: 100, pricedPct: { [APP]: 100, "sa-0000000000000002": 100 } });
const REASON = "Two of the four goals were delivered.";
const proposed = applyAdjusts(fixed, { [APP]: { adjustedMinor: PROPOSAL, reason: REASON, proposedBy: "u-treasurer", proposedAt: "2026-11-02T10:00:00.000Z" } });
const SHAPE = [{ label: "Cash", pct: 60 }, { label: "Earned Equity", pct: 40 }];
const shared = fixed.map((l) => ({ ...l, contractShape: SHAPE, reward: shareLine(l.amountMinor, { contract: SHAPE, card: [], village: [] }, { equityMeaningWritten: true, tokens: { equity: "earned-equity", credits: "credits" } }) }));
const noSign = linesFromTerms([terms({ settings: { v: 1, pay: { kind: "fixed", currency: "CRC", amountMinor: 81_566_203, per: "moon" } } })], MOON.days);
const ceilingPayer = payer({ authority: { kind: "bridge_agreement", date: "2026-11-01", routes: [], monthlyCeilingMinor: CEILING, ceilingCurrency: "USD", filedWhere: "The finance folder" } });
const approvedRecap = { status: "approved" as const, sentAt: SENT, workApprovedAt: WORK_APPROVED, workApprovedBy: "u-ops", financeApprovedAt: FINANCE_APPROVED, financeApprovedBy: "u-finance" };

const WORLDS: World[] = [
  world("a draft with nothing sent, on terms that pay by the moon", fixed),
  world("waiting on the work, with a month's pay for part of a moon and an allowance", monthly, { recap: { status: "waiting", sentAt: SENT } }),
  world("returned with the figure Finance set on a range", ranged, { recap: { status: "returned", sentAt: SENT, returnedNote: rangeChangedNote(["Water keeper"], `${moneyWords(RANGE.final, "USD")} a month`) } }),
  world("waiting on the invoice, with two roles scaled by the member's split", split, { recap: { status: "waiting", sentAt: SENT, workApprovedAt: WORK_APPROVED, workApprovedBy: "u-ops" }, sent: { status: "waiting" } }),
  world("returned with an amount a Treasurer proposed", proposed, { recap: { status: "returned", sentAt: SENT, returnedNote: ACCOMPLISHED_WORDS.returned("Water keeper", moneyWords(PROPOSAL, "USD"), REASON) } }),
  world("approved, shared into tokens, with a payer who has a ceiling", shared, { recap: approvedRecap, sent: { status: "approved", expectedOn: "2026-11-20", approvedAt: FINANCE_APPROVED }, queuePayer: ceilingPayer }),
  world("paid, in a currency that prints as its code", noSign, { recap: approvedRecap, sent: { status: "paid", currency: "CRC", totalMinor: 81_566_203, expectedOn: "2026-11-20", approvedAt: FINANCE_APPROVED, paidOn: "2026-11-18" } }),
];

function holder(body: Record<string, unknown>): ToolContext {
  return {
    dispatch: async (method) => (method === "GET" || method === "HEAD" ? { status: 200, body } : { status: 404, body: { error: "Not found" } }),
    mintConfirm: (tool, echo) => mintConfirmToken(SECRET, { action: `mcp:${tool}`, userId: "u-wren", echo }),
    verifyConfirm: (tool, token, echo) => {
      const c = verifyConfirmToken(SECRET, token, { action: `mcp:${tool}`, userId: "u-wren", echo });
      return c.ok ? { ok: true } : { ok: false, reason: c.reason, sentence: CONFIRM_REASON_SENTENCE[c.reason] };
    },
    holderId: "u-wren",
    adminPaths: async () => DEFAULT_AGENT_ADMIN_PATHS,
    applicantDataOpen: async () => false,
    recordAction: async () => undefined,
  };
}

const callOf = async (name: string, args: Record<string, unknown>, body: Record<string, unknown>) => {
  const tool = MCP_TOOLS.find((t) => t.name === name)!;
  const reply = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, { scopes: [tool.scope], info: INFO, ctx: holder(body) })) as any;
  return reply.result as { content: Array<{ text: string }>; structuredContent: any; isError: boolean };
};
/** The two copies a client reads of one answer: the structured one, and the text one read back. */
const copiesOf = (result: { content: Array<{ text: string }>; structuredContent: any }) => [result.structuredContent, JSON.parse(result.content[0]!.text)];

describe("a paid member's bodies, through every tool in the table", () => {
  it("the bodies hold the figures: each sentence the code composes trips the detector before it is redacted", () => {
    const at = (w: World) => amountsIn(w.body, detect).map((h) => h.at.replace(/\[\d+\]/g, "[]"));
    for (const w of WORLDS) expect(at(w), w.name).toEqual(expect.arrayContaining(["invoice.lines[].basisLine", "invoice.accomplished.sentence", "rows[].invoice.lines[].basisLine", "rows[].invoice.accomplished.sentence"]));
    expect(at(WORLDS[2]!)).toContain("recap.returnedNote");
    expect(at(WORLDS[4]!)).toContain("recap.returnedNote");
    expect(at(WORLDS[5]!)).toContain("rows[].invoice.authorityNote");
    expect(numbersIn(WORLDS[5]!.body, 100_000).length).toBeGreaterThan(5);
    // Each state the review reaches is here, read off the bodies the route functions built.
    expect(WORLDS.map((w) => [(w.body.recap as any).status, (w.body.recap as any).waitingOn, (w.body.invoice as any).status])).toEqual([
      ["draft", null, "draft"], ["waiting", "work", "draft"], ["returned", null, "draft"], ["waiting", "invoice", "waiting"], ["returned", null, "draft"], ["approved", null, "approved"], ["approved", null, "paid"],
    ]);
  });

  for (const w of WORLDS) {
    it(`${w.name}: no tool answers a figure with a currency or a token, or a number the bodies hold as money`, async () => {
      const money = numbersIn(w.body, 100_000);
      expect(money.length).toBeGreaterThan(0);
      const called: string[] = [];
      for (const tool of MCP_TOOLS) {
        const result = await callOf(tool.name, sampleArgs(tool), w.body);
        for (const copy of copiesOf(result)) {
          expect(amountsIn(copy, detect), tool.name).toEqual([]);
          expect(figuresIn(copy, money), tool.name).toEqual([]);
        }
        called.push(tool.name);
      }
      expect(called).toEqual(MCP_TOOLS.map((t) => t.name));
    });
  }

  it("the reads did answer the bodies, with everything that is no amount still in them", async () => {
    const body = WORLDS[2]!.body;
    const moon = (await callOf("get_my_moon", {}, body)).structuredContent;
    expect(moon.moon).toMatchObject({ invoiceNeeded: true, recap: { status: "returned", statusLine: RECAP_STATUS_WORDS.returned, ownWords: "Fixed the pump and tested the water." } });
    expect(moon.moon.invoice).toEqual({ status: "draft", statusLine: RECAP_STATUS_WORDS.draft, expectedOn: null, paidOn: null, sendRefusal: (body.invoice as any).sendRefusal });
    expect(moon.moon.recap).not.toHaveProperty("returnedNote");
    // The same recap returned with words a reviewer typed: the note comes as it was written.
    const typed = "Please add the photo of the tank, then send it again.";
    const typedMoon = (await callOf("get_my_moon", {}, { ...body, recap: { ...(body.recap as Record<string, unknown>), returnedNote: typed } })).structuredContent;
    expect(typedMoon.moon.recap).toMatchObject({ status: "returned", returnedNote: typed });
    expect(moon.board.open[0]).toMatchObject({ title: "Water the seedlings" });
    // An approved invoice says the day it is expected, and a paid one the day it was paid, in the route's own words.
    const approved = (await callOf("get_my_moon", {}, WORLDS[5]!.body)).structuredContent.moon.invoice;
    expect(approved).toEqual({ status: "approved", statusLine: invoiceStatusLine({ status: "approved", expectedOn: "2026-11-20", paidOn: null }, MOON.days.lastDay), expectedOn: "2026-11-20", paidOn: null, sendRefusal: null });
    const paid = (await callOf("get_my_moon", {}, WORLDS[6]!.body)).structuredContent.moon.invoice;
    expect(paid).toEqual({ status: "paid", statusLine: invoiceStatusLine({ status: "paid", expectedOn: "2026-11-20", paidOn: "2026-11-18" }, MOON.days.lastDay), expectedOn: "2026-11-20", paidOn: "2026-11-18", sendRefusal: null });
    const queue = (await callOf("get_review_queue", {}, WORLDS[5]!.body)).structuredContent;
    expect(queue.rows[0]).toMatchObject({ name: "Wren Alder", status: "approved" });
    expect(Object.keys(queue.rows[0].invoice).sort()).toEqual(["expectedOn", "paidOn", "sendRefusal", "status", "statusLine"]);
    const card = (await callOf("get_my_seats", {}, body)).structuredContent;
    expect(card.card.roles[0].cardSeat.card).toEqual({ budgetLine: "Stewardship", fundedFrom: "The operating fund" });
    const lessons = (await callOf("read_proposal_lessons", {}, body)).structuredContent;
    const changes = lessons.groups.flatMap((g: any) => g.fields.flatMap((f: any) => f.changes));
    const words = changes.find((c: any) => c.field === "words.aim");
    expect(words).toMatchObject({ proposed: "Keeps the water clean.", accepted: "Keeps the water clean and tested." });
    const pay = changes.filter((c: any) => c.field !== "words.aim");
    expect(pay.map((c: any) => c.field).sort()).toEqual(["pay.amountMinor", "pay.currency", "sections.payCeiling.amount"]);
    for (const c of pay) {
      expect(c).not.toHaveProperty("proposed");
      expect(c).not.toHaveProperty("accepted");
      expect(c.summary).toBe("Reword the card and set what it pays.");
    }
    // A write's first call reads the same body: the echo names the task, and holds nothing of the invoice.
    const press = (await callOf("mark_my_task", sampleArgs(MCP_TOOLS.find((t) => t.name === "mark_my_task")!), body)).structuredContent;
    expect(press.echo).toMatchObject({ taskId: "x-1", title: "Water the seedlings" });
  });

  it("finds a sentence nobody named, with its place, through a tool's own answer", async () => {
    const planted = { ...WORLDS[0]!.body, summaryLine: `The agreed pay is ${moneyWords(PAY, "USD")} a moon.` };
    const result = await callOf("get_my_moon", {}, planted);
    expect(amountsIn(result.structuredContent, detect)).toEqual([{ at: "moon.summaryLine", rule: "a sign, then a figure", kind: "currency", text: planted.summaryLine }]);
    expect(figuresIn(result.structuredContent, [PAY])).toEqual([{ at: "moon.summaryLine", figure: PAY }]);
  });
});
