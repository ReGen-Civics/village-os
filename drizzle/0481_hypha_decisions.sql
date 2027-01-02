-- 0481: decisions and Hypha.
--
-- One row for each decision this village records on Hypha, or takes there for the vote. It holds the exact
-- words a person puts on Hypha, which proposal there carries them, who named that proposal, who read it and
-- said the words match, and what Base says became of it.
--
-- `waits` is 1 when the change does not take effect here before Hypha passes it. It is written once, when the
-- vote here carries, so a dial moved later never changes a decision already made.
--
-- `chain_key` is the chain and the proposal's number, and it is unique: one proposal on Hypha records one
-- decision here. It is NULL until a proposal is named, and MySQL lets any number of rows be NULL.
--
-- `ends_at` is when the vote there ends, in milliseconds from Base's own clock. It is kept here so a change never
-- waits past that end because Base stopped answering.
--
-- `hypha_ballots` holds one row for each vote opened while the village decides in both places: whether what it
-- decides waits for Hypha once it carries. It is written in the transaction that opens the vote, so nobody's hand
-- on a switch while the vote runs changes what the voters were told.
--
-- EXPAND ONLY. Two new tables. The previous release never reads them. It also knows nothing of a change that
-- waits, so after a rollback such a change takes effect at its own instant, as it did before this release.

CREATE TABLE IF NOT EXISTS `hypha_decisions` (
  `id` varchar(64) NOT NULL,
  `kind` varchar(16) NOT NULL,
  `ref` varchar(128) NOT NULL,
  `code` varchar(16) NOT NULL,
  `title` varchar(64) NOT NULL,
  `body` text NOT NULL,
  `document` mediumtext NOT NULL,
  `digest` char(64) NOT NULL,
  `waits` tinyint NOT NULL DEFAULT 0,
  `state` varchar(16) NOT NULL DEFAULT 'prepared',
  `chain_id` int NULL,
  `space_id` varchar(32) NULL,
  `proposal_id` varchar(32) NULL,
  `chain_key` varchar(64) NULL,
  `proposal_url` varchar(500) NULL,
  `chain_seen` varchar(16) NULL,
  `ends_at` bigint NULL,
  `bound_by` varchar(64) NULL,
  `matched_by` varchar(64) NULL,
  `matched_alone` tinyint NOT NULL DEFAULT 0,
  `note` varchar(1000) NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `bound_at` timestamp NULL,
  `matched_at` timestamp NULL,
  `settled_at` timestamp NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `hypha_decisions_ref_unique` (`kind`, `ref`),
  UNIQUE KEY `hypha_decisions_code_unique` (`code`),
  UNIQUE KEY `hypha_decisions_chain_unique` (`chain_key`),
  KEY `hypha_decisions_state_idx` (`state`, `created_at`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_ballots` (
  `ballot_id` varchar(64) NOT NULL,
  `waits` tinyint NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`ballot_id`)
) ENGINE=InnoDB;
