-- Thanks in tokens for the fix desk (docs/FIX_DESK_SPEC.md section 7a). Rye, 4 Dec 2026: "1. Only send tokens when
-- confirmed, token sending is in the store with a list of which accounts did what changes and how many total tokens
-- (so I can confirm a total amount for an account or piecemeal)".
--
-- It only adds. A new table, and two nullable columns on admin_mint_requests.
--
-- feedback_thanks holds one row per (report, person) once a person pressed Send or Skip for it. No row means the
-- thanks is still owed. The unique key is what stops two presses claiming one thanks, so every column in it is NOT
-- NULL (a nullable column in a unique key admits endless duplicates). The ledger's own idempotency key,
-- fix_thanks:<report id>:<user id>, is the second guard: a thanks that moved can never move again even if this row
-- is gone.
--   role         reported (the root's own reporter) or also_reported (someone who reported the same thing)
--   size         small, medium or large, as it counted when the press was made
--   amount       whole units of token_slug
--   status       sending (claimed, the door is being called), sent, pending (waits for a second signature, see
--                mint_request_id) or skipped
--   note         the sentence a person wrote when skipping, or what the server said
CREATE TABLE IF NOT EXISTS `feedback_thanks` (
  `id` varchar(64) NOT NULL,
  `feedback_id` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `root_id` varchar(64) NOT NULL,
  `role` varchar(16) NOT NULL,
  `size` varchar(8) NOT NULL,
  `amount` int NOT NULL DEFAULT 0,
  `token_slug` varchar(64) NOT NULL,
  `status` varchar(12) NOT NULL,
  `mint_request_id` varchar(64) NULL,
  `by_user_id` varchar(64) NOT NULL,
  `at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `note` text NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `feedback_thanks_one` (`feedback_id`, `user_id`),
  KEY `feedback_thanks_user_idx` (`user_id`, `status`),
  KEY `feedback_thanks_root_idx` (`root_id`)
);

-- A grant that waits for a second signature can now say which posting it becomes: the ledger source and the
-- idempotency key the approval posts under. Both are NULL for every grant asked for through the hand-mint itself,
-- which keeps posting as admin_mint under admin_mint:req:<id> exactly as before. A thanks in a minted token over the
-- co-sign line sets them to fix_thanks and fix_thanks:<report id>:<user id>, so a thanks that waits for a second
-- signer and one sent directly share one key and can never both move.
ALTER TABLE `admin_mint_requests`
  ADD COLUMN `ledger_source` varchar(64) NULL,
  ADD COLUMN `ledger_key` varchar(191) NULL;

ALTER TABLE `admin_mint_requests`
  ADD KEY `admin_mint_requests_ledger_key_idx` (`ledger_key`);
