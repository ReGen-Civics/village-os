/**
 * HOW MANY MINOR UNITS A CURRENCY HAS: 2 for cents, 0 for yen, 3 for dinars.
 *
 * The contract's own copy of the seat settings model's `minorDigits` (shared/seatSettings.ts), K31, v1.2.11. The
 * ledger and the economy read the contract, and no value-moving module may reach the seat settings model, even
 * through one function (shared/seatSettings.boundary.test.ts), so the contract declares this rather than importing
 * it. `digits.test.ts` pins the two equal over every ISO 4217 code the runtime knows, an unknown code, a malformed
 * one and a blank.
 *
 * Pure: no Node builtins, no clock, no database.
 */

/** The currency's minor-unit digits, as Intl knows them; 2 when the currency is blank or not one Intl can read. */
export function minorDigits(currency: string | undefined): number {
  if (!currency) return 2;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}
