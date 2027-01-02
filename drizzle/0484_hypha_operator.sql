-- 0484: automatic delivery to Hypha, through a village's own contract.
--
-- It ships off and it does nothing until a village chooses it. No amount of anybody's tokens is kept in
-- these five tables: the moves themselves stay in hypha_moves (0479).
--
--   hypha_operator_contracts  which contract on the chain may make a token's moves, and who switched it on
--                             after writing that it has had no outside review. Rows are never deleted: a
--                             contract that was used once may still have moves to read.
--   hypha_operator_lanes      the next number a key's transactions take. The row is the lock: one key has one
--                             line of transactions, whatever token each of them is for.
--   hypha_operator_sends      one row for one move, ever, with the one transaction number it was given. The
--                             unique key on move_id is the rule that a move never has two.
--   hypha_operator_tries      every signed form of that transaction (the same number, a higher fee). Written
--                             BEFORE it is sent, so a server that stops in between knows what may be out there.
--                             The signed bytes are emptied once the move is settled. An empty one (`makes_nothing` = 1)
--                             makes nothing: it uses the number up when the token was stopped first.
--   hypha_operator_refusals   the waiting moves the contract would not take, and when it last said so. They
--                             are asked about again after everybody who was never refused.
--
-- EXPAND ONLY. Five new tables. Nothing existing changes, and the previous release never reads them.

CREATE TABLE IF NOT EXISTS `hypha_operator_contracts` (
  `contract_address` varchar(42) NOT NULL,
  `token_slug` varchar(64) NOT NULL,
  `chain_id` int NOT NULL,
  `deploy_tx` varchar(66) NOT NULL,
  `state` varchar(16) NOT NULL DEFAULT 'ready',
  `added_by` varchar(64) NOT NULL,
  `added_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `armed_by` varchar(64) NULL,
  `armed_at` timestamp NULL,
  `armed_words` varchar(200) NULL,
  PRIMARY KEY (`contract_address`),
  KEY `hypha_operator_contracts_token_idx` (`token_slug`, `state`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_operator_lanes` (
  `chain_id` int NOT NULL,
  `operator_address` varchar(42) NOT NULL,
  `next_nonce` bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (`chain_id`, `operator_address`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_operator_sends` (
  `id` varchar(64) NOT NULL,
  `move_id` varchar(64) NOT NULL,
  `move_no` bigint NOT NULL,
  `token_slug` varchar(64) NOT NULL,
  `contract_address` varchar(42) NOT NULL,
  `chain_id` int NOT NULL,
  `operator_address` varchar(42) NOT NULL,
  `nonce` bigint NOT NULL,
  `gas_limit` bigint NOT NULL,
  `state` varchar(16) NOT NULL DEFAULT 'open',
  `settled_block` bigint NULL,
  `reason` varchar(300) NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `hypha_operator_sends_move` (`move_id`),
  UNIQUE KEY `hypha_operator_sends_nonce` (`chain_id`, `operator_address`, `nonce`),
  KEY `hypha_operator_sends_state_idx` (`state`, `token_slug`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_operator_tries` (
  `tx_hash` varchar(66) NOT NULL,
  `send_id` varchar(64) NOT NULL,
  `try_no` int NOT NULL,
  `raw` text NOT NULL,
  `max_fee` varchar(40) NOT NULL,
  `tip` varchar(40) NOT NULL,
  `makes_nothing` tinyint(1) NOT NULL DEFAULT 0,
  `signed_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `sent_at` timestamp NULL,
  `answer` varchar(200) NULL,
  PRIMARY KEY (`tx_hash`),
  UNIQUE KEY `hypha_operator_tries_no` (`send_id`, `try_no`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_operator_refusals` (
  `move_id` varchar(64) NOT NULL,
  `why` varchar(120) NOT NULL,
  `refused_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`move_id`)
) ENGINE=InnoDB;
