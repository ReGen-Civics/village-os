-- The reserve that backs credits one for one (credits lane; the lead, 8 Dec 2026: credits
-- are backed by a transparent colones reserve, 1 credit = 500 colones, "just our own fun
-- money backed by Colones").
--
-- A RECORD BESIDE THE LEDGER, NEVER INSIDE IT, the way `cash_owed` is (0285): the platform
-- never moves money, so the reserve has no token, no ledger account and no posting, and
-- conservation and every boot invariant are untouched by it. People type what happened in
-- the bank; the platform adds it up and sets it against the credits the reserve backs
-- (server/lib/creditReserve.ts).
--
-- APPEND ONLY. A row is never edited or deleted: a mistake is put right by a `correction`
-- row, so the record always shows what was believed and when.
--
--   entry_kind    deposit | withdrawal | interest | correction
--   amount_minor  minor units of `currency`. Positive for deposit, withdrawal and
--                 interest (a withdrawal is subtracted); a correction carries its sign.
--
-- Expand only. A new table; the previous release never reads or writes it.

CREATE TABLE IF NOT EXISTS `credit_reserve_entries` (
  `id` varchar(36) NOT NULL,
  `entry_kind` varchar(16) NOT NULL,
  `amount_minor` bigint NOT NULL,
  `currency` char(3) NOT NULL,
  `reference` varchar(120) NULL,
  `note` varchar(500) NULL,
  `recorded_by` varchar(64) NULL,
  `recorded_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `credit_reserve_entries_at_idx` (`recorded_at`)
);
