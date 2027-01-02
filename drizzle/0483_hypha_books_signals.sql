-- 0483: the sealed books, and the signals a village sends to its space on Hypha.
--
-- BOOKS. When a moon has been closed by a person, every ledger row up to its end that no earlier seal
-- holds is written down once more as a line of text, and the lines are joined into one short code
-- (shared/hyphaSeal.ts). Put that code in a Hypha agreement and anybody can check later that the rows
-- are still what they were.
--
--   hypha_seals       one row per sealed moon. `header` is the exact text the seal is the hash of, and it
--                     names the seal before it, so a moon cannot be dropped from the middle.
--   hypha_seal_rows   one row per sealed ledger row. `ledger_id` is unique, so a row is sealed once for
--                     ever. `line` is the frozen text with members written as codes and the day alone.
--                     `row_salt` opens the code of the row's own words, and is handed to the members on
--                     that row. `key_salt` is the village's own and is never handed out.
--   hypha_seal_codes  whose side of a sealed row is whose, and the salt that makes the code written there.
--                     Every side of every row has a code of its own, so a file never says which rows
--                     belong to one person. `line_no` of `line_of` is in the code as well: which of that
--                     account's lines in that moon it is, so a member notices when one is missing.
--
-- SOMEBODY WHO LEAVES. Their rows in `hypha_seal_codes` are deleted and `key_salt` is emptied on the rows
-- they are part of (server/repos/hyphaBooks.ts). `row_salt` is emptied where their name was in the words of
-- somebody else's row, because those words are rewritten. The sealed file holds no salt of theirs, so it
-- does not change by one letter and its seal still holds, and nobody can work out which code was theirs
-- from an id.
--
-- SIGNALS. `hypha_signals` is an outbox: one row per thing that happened, `source_key` is unique and is the
-- id Hypha is given, so a second send finds the first. A kind that is switched on writes a `before` row for
-- everything that already happened, so a village's past is never sent.
--
-- EXPAND ONLY. Four new tables. No existing table changes.

CREATE TABLE IF NOT EXISTS `hypha_seals` (
  `id` varchar(64) NOT NULL,
  `seal_no` bigint NOT NULL AUTO_INCREMENT,
  `moon_id` varchar(64) NOT NULL,
  `until_at` bigint NOT NULL,
  `row_count` int NOT NULL,
  `header` text NOT NULL,
  `seal` varchar(64) NOT NULL,
  `previous` varchar(64) NOT NULL,
  `published_ref` varchar(300) NULL,
  `published_at` timestamp NULL,
  `made_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `hypha_seals_no` (`seal_no`),
  UNIQUE KEY `hypha_seals_moon` (`moon_id`),
  UNIQUE KEY `hypha_seals_previous` (`previous`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_seal_rows` (
  `seal_id` varchar(64) NOT NULL,
  `place` int NOT NULL,
  `ledger_id` varchar(64) NOT NULL,
  `line` text NOT NULL,
  `salt` varchar(32) NOT NULL,
  `leaf` varchar(64) NOT NULL,
  `row_salt` varchar(32) NULL,
  `key_salt` varchar(32) NULL,
  PRIMARY KEY (`seal_id`, `place`),
  UNIQUE KEY `hypha_seal_rows_ledger` (`ledger_id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_seal_codes` (
  `seal_id` varchar(64) NOT NULL,
  `place` int NOT NULL,
  `side` varchar(4) NOT NULL,
  `account_id` varchar(80) NOT NULL,
  `line_no` int NOT NULL,
  `line_of` int NOT NULL,
  `salt` varchar(32) NOT NULL,
  PRIMARY KEY (`seal_id`, `place`, `side`),
  KEY `hypha_seal_codes_account_idx` (`account_id`, `seal_id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_signals` (
  `id` varchar(64) NOT NULL,
  `source_key` varchar(190) NOT NULL,
  `kind` varchar(16) NOT NULL,
  `state` varchar(16) NOT NULL,
  `words` varchar(200) NULL,
  `attempts` int NOT NULL DEFAULT 0,
  `next_try_at` bigint NOT NULL DEFAULT 0,
  `last_error` varchar(300) NULL,
  `url` varchar(300) NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `sent_at` timestamp NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `hypha_signals_source` (`source_key`),
  KEY `hypha_signals_due_idx` (`state`, `next_try_at`)
) ENGINE=InnoDB;
