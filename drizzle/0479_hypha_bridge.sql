-- 0479: the Hypha bridge. A village token can go to Hypha and come home again.
--
-- A token stays the village's own here (`tokens.governance` is still platform). What a link adds is a
-- contract on the chain that stands for it there. A token is in one place at a time: it leaves the
-- member's balance before anybody makes it on Hypha, and it is at the space's treasury there before it
-- is given back here.
--
-- WHERE THE AMOUNT SITS MEANWHILE. `sys:hypha-bridge`, NOT a faucet, for the reason every hold account
-- in this ledger gives: what sits there has to have come from somebody, so it can never go below zero,
-- so more can never come home than went out.
--
-- FOUR TABLES.
--   hypha_links    one row per village token that crosses: its contract, its space, the address tokens
--                  come home to (the space's treasury, read from the chain and never typed), and
--                  `scan_block`, the last settled block the village has read. The block moves on only in
--                  the transaction that wrote what was found up to it, with how many of the token there
--                  were at it and how many of those the treasury held. What is read next has to account
--                  for every change to both.
--   hypha_wallets  whose address is whose. An address belongs to one member for good. `spoken_at` is when that
--                  member said it is theirs: they asked for it, signed in with it, pressed that it is, or sent
--                  tokens to it. While it is NULL only a steward has said so, nothing goes to it by itself and
--                  nothing from it is paid out by itself. `goes_from` is the day balances may first go to it by
--                  themselves, fixed when it was linked: a setting changed later can move it back and never forward.
--   hypha_moves    every crossing, both ways. `source_key` is unique: a second press of the same ask, or
--                  a second reading of the same transfer, finds the row that is already there.
--                  `asked_for`, `asked_by`, `asked_why` and `asked_at` hold what one steward said about a
--                  large arrival from an address nobody linked, until a second steward agrees. With no
--                  `asked_for` they said it is nobody's: it was made by mistake, or was sent back there.
--   hypha_batches  the lists a steward makes and publishes on Hypha, fifty lines at most. `also_open`
--                  holds the proposals that would make a finished list's lines again.
--
-- `wei` is the chain's own count, kept as digits: it can be longer than any number type here holds.
--
-- EXPAND ONLY. Four new tables and one new system account row, `INSERT IGNORE`. The unique keys are on
-- the new tables, which the previous release never writes. No existing table changes.

INSERT IGNORE INTO `ledger_accounts` (`id`, `kind`, `user_id`, `label`, `faucet`) VALUES
  ('sys:hypha-bridge', 'system', NULL, 'Moved to Hypha', 0);

CREATE TABLE IF NOT EXISTS `hypha_links` (
  `token_slug` varchar(64) NOT NULL,
  `contract_address` varchar(42) NULL,
  `chain_id` int NULL,
  `space_id` varchar(40) NULL,
  `bridge_address` varchar(42) NULL,
  `chain_decimals` int NOT NULL DEFAULT 18,
  `can_move` tinyint(1) NOT NULL DEFAULT 0,
  `state` varchar(16) NOT NULL DEFAULT 'pending',
  `state_reason` text NULL,
  `prepared` json NULL,
  `scan_block` bigint NOT NULL DEFAULT 0,
  `scan_supply` varchar(80) NOT NULL DEFAULT '0',
  `scan_treasury` varchar(80) NOT NULL DEFAULT '0',
  `linked_by` varchar(64) NULL,
  `linked_at` timestamp NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`token_slug`),
  UNIQUE KEY `hypha_links_contract` (`contract_address`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_wallets` (
  `id` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `address` varchar(42) NOT NULL,
  `proof` varchar(32) NOT NULL,
  `active` tinyint(1) NOT NULL DEFAULT 1,
  `added_by` varchar(64) NOT NULL,
  `added_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `spoken_at` timestamp NULL,
  `goes_from` timestamp NULL,
  `retired_at` timestamp NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `hypha_wallets_address` (`address`),
  KEY `hypha_wallets_user_idx` (`user_id`, `active`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_moves` (
  `id` varchar(64) NOT NULL,
  `move_no` bigint NOT NULL AUTO_INCREMENT,
  `direction` varchar(8) NOT NULL,
  `token_slug` varchar(64) NOT NULL,
  `user_id` varchar(64) NULL,
  `address` varchar(42) NOT NULL DEFAULT '',
  `units` bigint NOT NULL,
  `wei` varchar(80) NOT NULL,
  `state` varchar(16) NOT NULL,
  `batch_id` varchar(64) NULL,
  `tx_hash` varchar(66) NULL,
  `log_index` int NULL,
  `source_key` varchar(190) NOT NULL,
  `note` varchar(500) NULL,
  `asked_for` varchar(64) NULL,
  `asked_by` varchar(64) NULL,
  `asked_why` varchar(500) NULL,
  `asked_at` timestamp NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `settled_at` timestamp NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `hypha_moves_no` (`move_no`),
  UNIQUE KEY `hypha_moves_source` (`source_key`),
  KEY `hypha_moves_token_idx` (`token_slug`, `state`, `move_no`),
  KEY `hypha_moves_user_idx` (`user_id`, `state`),
  KEY `hypha_moves_batch_idx` (`batch_id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_batches` (
  `id` varchar(64) NOT NULL,
  `token_slug` varchar(64) NOT NULL,
  `state` varchar(16) NOT NULL DEFAULT 'listed',
  `proposal_id` varchar(40) NULL,
  `from_block` bigint NOT NULL,
  `line_count` int NOT NULL,
  `total_units` bigint NOT NULL,
  `digest` varchar(64) NOT NULL,
  `last_check` json NULL,
  `also_open` json NULL,
  `made_by` varchar(64) NOT NULL,
  `made_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `closed_at` timestamp NULL,
  `closed_reason` varchar(500) NULL,
  PRIMARY KEY (`id`),
  KEY `hypha_batches_token_idx` (`token_slug`, `state`),
  KEY `hypha_batches_state_idx` (`state`, `made_at`)
) ENGINE=InnoDB;
