-- The camp: an invited gathering of several days that its guests shape together (module `camp`, off by default).
--
-- WHAT THIS IS FOR.
-- The lead, 25 Dec 2026: a page where invited guests read what the camp is about, say which days they can
-- come, see the schedule grow, offer things to do, and send the hosts suggestions, with a desk at /camp/admin
-- where the team plans who to invite. The contract is shared/camp.ts.
--
--   camps          one gathering: its dates, its words, and `rev`, a counter every write moves so an open
--                  page can ask cheaply whether anything changed.
--   camp_people    the desk's list. One row a person, with or without an account. What a guest tells the
--                  hosts sits in its own columns so a guest's view and the tidy job can leave it out by name.
--   camp_votes     one vote a member a person.
--   camp_codes     a sign-in code waiting to be typed. Only its hash is kept.
--   camp_days      what each day is for.
--   camp_blocks    the schedule. Times are minutes after midnight, village time.
--   camp_offers    offers and asks, and `camp_interest`, who would come.
--   camp_feedback  words to the hosts, open to every guest or for the hosts alone.
--   camp_harvest   what a session leaves behind.
--   camp_answers   the questions guests ask and the one answer everybody gives.
--
-- EXPAND ONLY, AND THE ROLLBACK HOLDS.
-- New tables only. The previous release reads and writes none of them.

CREATE TABLE IF NOT EXISTS `camps` (
  `id` varchar(40) NOT NULL,
  `title` varchar(160) NOT NULL,
  `starts_on` date NOT NULL,
  `ends_on` date NOT NULL,
  `core_from` date NULL,
  `words` json NOT NULL,
  `desk_words` json NOT NULL,
  `rev` bigint NOT NULL DEFAULT 1,
  `tidied_at` timestamp NULL DEFAULT NULL,
  `created_by` varchar(64) NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `camp_people` (
  `id` varchar(40) NOT NULL,
  `camp_id` varchar(40) NOT NULL,
  `name` varchar(120) NOT NULL,
  `greet` varchar(60) NOT NULL DEFAULT '',
  `role` varchar(160) NOT NULL DEFAULT '',
  `note` varchar(600) NOT NULL DEFAULT '',
  `grp` varchar(16) NOT NULL DEFAULT 'first',
  `sort` int NOT NULL DEFAULT 0,
  `seats` int NOT NULL DEFAULT 1,
  `email` varchar(254) NULL,
  `email_key` varchar(254) NULL,
  `decision` varchar(12) NOT NULL DEFAULT '',
  `decided_by` varchar(64) NULL,
  `decided_at` timestamp NULL DEFAULT NULL,
  `proposal` varchar(12) NOT NULL DEFAULT '',
  `lead_name` varchar(40) NOT NULL DEFAULT '',
  `invited` tinyint(1) NOT NULL DEFAULT 0,
  `invited_by` varchar(64) NULL,
  `invited_at` timestamp NULL DEFAULT NULL,
  `emailed` tinyint(1) NOT NULL DEFAULT 0,
  `emailed_by` varchar(64) NULL,
  `emailed_at` timestamp NULL DEFAULT NULL,
  `email_try_at` timestamp NULL DEFAULT NULL,
  `kind_sent` tinyint(1) NOT NULL DEFAULT 0,
  `kind_by` varchar(64) NULL,
  `kind_at` timestamp NULL DEFAULT NULL,
  `invited_days` json NULL,
  `reply` varchar(12) NOT NULL DEFAULT '',
  `days` json NULL,
  `share_name` tinyint(1) NOT NULL DEFAULT 0,
  `sleeping` varchar(12) NOT NULL DEFAULT '',
  `ride` varchar(12) NOT NULL DEFAULT '',
  `ride_seats` int NOT NULL DEFAULT 0,
  `ride_from` varchar(240) NOT NULL DEFAULT '',
  `with_count` int NOT NULL DEFAULT 0,
  `with_note` varchar(240) NOT NULL DEFAULT '',
  `food` varchar(600) NOT NULL DEFAULT '',
  `photos` varchar(8) NOT NULL DEFAULT '',
  `whatsapp` varchar(40) NOT NULL DEFAULT '',
  `for_hosts` text NULL,
  `pass_version` int NOT NULL DEFAULT 1,
  `opened_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `camp_people_camp_idx` (`camp_id`, `sort`),
  KEY `camp_people_email_idx` (`camp_id`, `email_key`)
);

CREATE TABLE IF NOT EXISTS `camp_votes` (
  `person_id` varchar(40) NOT NULL,
  `voter_id` varchar(64) NOT NULL,
  `camp_id` varchar(40) NOT NULL,
  `vote` varchar(8) NOT NULL,
  PRIMARY KEY (`person_id`, `voter_id`),
  KEY `camp_votes_camp_idx` (`camp_id`),
  KEY `camp_votes_voter_idx` (`voter_id`)
);

CREATE TABLE IF NOT EXISTS `camp_codes` (
  `id` varchar(64) NOT NULL,
  `person_id` varchar(40) NOT NULL,
  `code_hash` varchar(64) NOT NULL,
  `tries` int NOT NULL DEFAULT 0,
  `expires_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `camp_codes_person_idx` (`person_id`, `created_at`)
);

CREATE TABLE IF NOT EXISTS `camp_days` (
  `camp_id` varchar(40) NOT NULL,
  `day` date NOT NULL,
  `text` text NOT NULL,
  `text_es` text NOT NULL,
  PRIMARY KEY (`camp_id`, `day`)
);

CREATE TABLE IF NOT EXISTS `camp_blocks` (
  `id` varchar(40) NOT NULL,
  `camp_id` varchar(40) NOT NULL,
  `day` date NOT NULL,
  `start_min` int NOT NULL,
  `end_min` int NOT NULL,
  `title` varchar(140) NOT NULL,
  `title_es` varchar(140) NOT NULL DEFAULT '',
  `text` text NOT NULL,
  `text_es` text NOT NULL,
  `place` varchar(120) NOT NULL DEFAULT '',
  `kind` varchar(8) NOT NULL DEFAULT 'held',
  `offer_id` varchar(40) NULL,
  PRIMARY KEY (`id`),
  KEY `camp_blocks_camp_idx` (`camp_id`, `day`, `start_min`)
);

CREATE TABLE IF NOT EXISTS `camp_offers` (
  `id` varchar(40) NOT NULL,
  `camp_id` varchar(40) NOT NULL,
  `person_id` varchar(40) NULL,
  `kind` varchar(8) NOT NULL,
  `title` varchar(140) NOT NULL,
  `text` text NOT NULL,
  `minutes` int NOT NULL DEFAULT 0,
  `needs` varchar(240) NOT NULL DEFAULT '',
  `for_block` varchar(40) NULL,
  `state` varchar(12) NOT NULL DEFAULT 'open',
  `merged_into` varchar(40) NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `camp_offers_camp_idx` (`camp_id`, `created_at`),
  KEY `camp_offers_person_idx` (`person_id`)
);

CREATE TABLE IF NOT EXISTS `camp_interest` (
  `offer_id` varchar(40) NOT NULL,
  `person_id` varchar(40) NOT NULL,
  PRIMARY KEY (`offer_id`, `person_id`),
  KEY `camp_interest_person_idx` (`person_id`)
);

CREATE TABLE IF NOT EXISTS `camp_feedback` (
  `id` varchar(40) NOT NULL,
  `camp_id` varchar(40) NOT NULL,
  `person_id` varchar(40) NULL,
  `about` varchar(60) NOT NULL DEFAULT 'camp',
  `text` text NOT NULL,
  `open_to_all` tinyint(1) NOT NULL DEFAULT 0,
  `answer` text NULL,
  `answered_by` varchar(64) NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `camp_feedback_camp_idx` (`camp_id`, `created_at`),
  KEY `camp_feedback_person_idx` (`person_id`)
);

CREATE TABLE IF NOT EXISTS `camp_harvest` (
  `id` varchar(40) NOT NULL,
  `camp_id` varchar(40) NOT NULL,
  `block_id` varchar(40) NOT NULL,
  `person_id` varchar(40) NULL,
  `learned` varchar(600) NOT NULL DEFAULT '',
  `needed` varchar(600) NOT NULL DEFAULT '',
  `carried` varchar(600) NOT NULL DEFAULT '',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `camp_harvest_camp_idx` (`camp_id`, `block_id`),
  KEY `camp_harvest_person_idx` (`person_id`)
);

CREATE TABLE IF NOT EXISTS `camp_answers` (
  `id` varchar(40) NOT NULL,
  `camp_id` varchar(40) NOT NULL,
  `text` varchar(240) NOT NULL,
  `text_es` varchar(240) NOT NULL DEFAULT '',
  `answer` text NOT NULL,
  `answer_es` text NOT NULL,
  `shown` tinyint(1) NOT NULL DEFAULT 0,
  `sort` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `camp_answers_camp_idx` (`camp_id`, `sort`)
);
