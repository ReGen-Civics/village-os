-- 0482: people link their Hypha accounts.
--
-- A member asks for their Hypha wallet to be linked, and a steward confirms it after looking at the
-- member's own Hypha profile. Or the member signs in to Hypha, and Hypha says which wallet is theirs.
-- Either way the wallet itself lives in `hypha_wallets` (0479), whose rules do not change: an address
-- belongs to one member for good, and a member uses one at a time.
--
-- TWO NEW TABLES.
--   hypha_link_requests  what a member asked for and what a steward answered. One waiting at a time,
--                        held under the member's own row lock. One that is withdrawn is deleted.
--   hypha_connects       a sign-in to Hypha on its way. It holds two hashes and no secret: the browser
--                        that started it keeps the only copy of what answers them. Used once, and gone
--                        after ten minutes.
--
-- AND TWO COLUMNS on `hypha_wallets`: the account's own id on Hypha, which Hypha vouched for, and the
-- last part of the person's profile address there, which they typed or Hypha said. The id stays on the
-- server.
--
-- EXPAND ONLY. Two new tables, two nullable columns and an index that is not unique. The previous release names its columns on every
-- write and never reads these.

CREATE TABLE IF NOT EXISTS `hypha_link_requests` (
  `id` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `address` varchar(42) NOT NULL,
  `profile_slug` varchar(80) NULL,
  `state` varchar(16) NOT NULL DEFAULT 'waiting',
  `reason` varchar(500) NULL,
  `decided_by` varchar(64) NULL,
  `asked_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `decided_at` timestamp NULL,
  PRIMARY KEY (`id`),
  KEY `hypha_link_requests_user_idx` (`user_id`, `state`),
  KEY `hypha_link_requests_state_idx` (`state`, `asked_at`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_connects` (
  `state_hash` varchar(64) NOT NULL,
  `browser_hash` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `issuer` varchar(300) NOT NULL,
  `expires_ms` bigint NOT NULL,
  PRIMARY KEY (`state_hash`),
  KEY `hypha_connects_user_idx` (`user_id`),
  KEY `hypha_connects_expires_idx` (`expires_ms`)
) ENGINE=InnoDB;

ALTER TABLE `hypha_wallets`
  ADD COLUMN `hypha_id` varchar(160) NULL DEFAULT NULL,
  ADD COLUMN `profile_slug` varchar(80) NULL DEFAULT NULL,
  ADD KEY `hypha_wallets_hypha_idx` (`hypha_id`);
