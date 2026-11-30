/** Types for checkoutIdentity.mjs, which server/db/distFreshness.ts imports. */
export interface CheckoutIdentity {
  host: string;
  root: string;
  dir: string;
}
export function checkoutIdentity(root: string): CheckoutIdentity;
export function writtenHere(on: unknown, root: string): boolean;
