-- 0480: where a token lives, and a daily look at what the village trusts on Hypha.
--
-- `hypha_links.home` says where one token lives: `village`, `both` or `hypha`.
--   both      what 0479 built: it works here, and a member may move some across. The DEFAULT, so every
--             link that exists today keeps working exactly as it did.
--   village   nothing new leaves. What is on Hypha already can still come home.
--   hypha     what lands in a member's balance here is sent on to their Hypha wallet by the hypha-bridge
--             job, and members no longer send or spend it here.
--
-- TWO TABLES.
--   hypha_holds   one row per member and token that stays here although the token lives on Hypha: it came
--                 home, or the member took a waiting move back. Without it the job would send the same
--                 tokens out again at once, for ever. The member, or a steward, removes it.
--   hypha_watch   one row per linked token and per space: what was last read on the chain, what a person
--                 has accepted, and what is wrong with it now.
--
-- EXPAND ONLY. One column with a default the previous release never reads, and two new tables.

ALTER TABLE `hypha_links` ADD COLUMN `home` varchar(16) NOT NULL DEFAULT 'both';

CREATE TABLE IF NOT EXISTS `hypha_holds` (
  `user_id` varchar(64) NOT NULL,
  `token_slug` varchar(64) NOT NULL,
  `why` varchar(16) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `token_slug`),
  KEY `hypha_holds_token_idx` (`token_slug`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `hypha_watch` (
  `subject` varchar(96) NOT NULL,
  `seen` json NULL,
  `accepted` json NULL,
  `findings` json NULL,
  `scan_block` bigint NOT NULL DEFAULT 0,
  `checked_at` timestamp NULL,
  PRIMARY KEY (`subject`)
) ENGINE=InnoDB;
