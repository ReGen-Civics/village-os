-- A venture's redemption carries the cash-out fee it was asked under (credits lane; the
-- lead, 8 Dec 2026: providers cash out to colones with a fee, which the lead sets).
--
-- The fee is a dial, `ledger.org_redemption_fee_pct`, and it ships at 0. Each request
-- snapshots it here at the ask, as basis points, the way it snapshots its rate, so a dial
-- moved while a redemption waits never changes what that redemption pays. The fee comes
-- out of the PAYMENT and never off the burn, as a member's redemption fee already does:
-- the credits retire in full, and nothing about the fee is posted to the ledger.
--
-- Expand only. Nullable; NULL is no fee, which is every row before this. The previous
-- release names its columns on INSERT and never writes this one, and it shows the gross,
-- which on a NULL row is what is paid.

ALTER TABLE `org_redemptions`
  ADD COLUMN `fee_bps` int NULL;
