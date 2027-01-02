-- A token can expire (credits lane; the lead, 8 Dec 2026). Usage credits expire at a
-- month's end for the person first given them, and a provider's balance never expires
-- (shared/usageCredits.ts, server/lib/usageCredits.ts).
--
-- Expand only. The column is nullable and NULL means the token never expires, which is
-- every token that exists today. The previous release neither reads nor writes it, so a
-- rollback over a migrated database is safe: on that release a usage credit simply does
-- not expire.

ALTER TABLE `tokens`
  ADD COLUMN `expiry_policy` varchar(32) NULL;

-- The two system accounts usage credits need. `sys:usage-mint` is a FAUCET: its negative
-- balance is the usage credits issued to date. `sys:usage-expired` is a SINK, not a
-- faucet, like `sys:redeemed` (0201): expired credits land there and never leave, so the
-- issued figure never falls and what expired is a balance anybody can read. Expand only:
-- the previous release never posts to either.

INSERT IGNORE INTO `ledger_accounts` (`id`, `kind`, `user_id`, `label`, `faucet`) VALUES
  ('sys:usage-mint', 'system', NULL, 'Usage credits issued', 1),
  ('sys:usage-expired', 'system', NULL, 'Usage credits expired', 0);
