/**
 * THE CONTRACT'S PAY CEILING IS THE ROLE CARD'S (v1.2.10). model.ts declares `PayCeiling` itself and never imports
 * the role card, whose imports reach shared/seatSettings.ts: a file no value-moving module may reach, even through a
 * type, and the ledger and the economy read the contract (shared/seatSettings.boundary.test.ts). That walk skips test
 * files, so this one may import both and pin them equal. The pins below are checked by the `Typecheck tests` step
 * (tsconfig.tests.json): the day either side gains, loses or changes a field, that step fails. The period check also
 * fails vitest the day the card gains or loses a period.
 */
import { describe, expect, it } from "vitest";
import { CEILING_PERIODS, type PayCeiling as CardCeiling } from "../roleCardSections";
import type { PayCeiling } from "./model";

/** True only when each type is assignable to the other. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** Each is assignable to the other: the same fields, of the same types. */
const SAME_SHAPE: Same<PayCeiling, CardCeiling> = true;
/** The same field names, so a field one side adds, even an optional one, fails too. */
const SAME_FIELDS: Same<keyof PayCeiling, keyof CardCeiling> = true;
/** The same periods, exactly. */
const SAME_PERIODS: Same<PayCeiling["per"], CardCeiling["per"]> = true;

/** One entry per period the contract allows; the compiler refuses a missing or an extra one. */
const CONTRACT_PERIODS: Record<PayCeiling["per"], true> = { month: true, moon: true, year: true };

describe("the contract's PayCeiling is the role card's, field for field (v1.2.10)", () => {
  it("is pinned equal at compile time", () => {
    expect([SAME_SHAPE, SAME_FIELDS, SAME_PERIODS]).toEqual([true, true, true]);
  });

  it("allows exactly the periods the card allows", () => {
    expect(Object.keys(CONTRACT_PERIODS).sort()).toEqual(Array.from(CEILING_PERIODS).sort());
  });

  it("carries a card's ceiling into an offer and back unchanged", () => {
    const card: CardCeiling = { amount: 9000, currency: "USD", per: "moon" };
    const band: PayCeiling = card;
    const back: CardCeiling = band;
    expect(back).toEqual({ amount: 9000, currency: "USD", per: "moon" });
  });
});
