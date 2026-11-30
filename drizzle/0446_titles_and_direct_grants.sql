-- 9999 (the integrator renumbers it): powers that reach a person through a TITLE or a DIRECT GRANT,
-- and the history of every power given, passed on, lapsed and taken away
-- (docs/POWER_SOURCES.md 2.3; the lead, 28 Nov 2026: "go with your suggestions on all").
--
-- THE CONTRACT IS docs/POWER_SOURCES.md; the SQL is server/repos/powerSources.ts and the rule that
-- turns a row into a power is server/lib/powerSources.ts. Every reader of who holds a power reads
-- the live rows of `power_grants` beside the role plane: the gate's context, the holder count and
-- the proof snapshot.
--
-- `person_titles`, one row per title a person was given (steward today; admin and founder stay on
-- `users.role` for now):
--   live_slot   `<user>:<title>` while the title is live, the row's own id once it ends. NOT NULL
--               under a unique key, so "one live title per person" holds (a unique key exempts NULLs).
--   given_*     who gave it, the ballot when a vote did, and why
--   ended_*     when it was taken away, by whom, and why
--
-- `power_grants`, one row per person and power, for a title's powers and a direct grant:
--   source_kind  title or direct
--   title_id     the title the power comes with, for a title's power
--   starts_at, ends_at   a direct grant may end on its own; a title's power has no end date
--   end_kind     passed, taken, lapsed or returned, once it has ended
--
-- `power_events`, append only: one row per give, pass, lapse, taking away and return.
--
-- EXPAND ONLY. Three new tables the previous release never reads. No foreign key, no ALTER, no
-- backfill: nothing is written here until the steward title is built, so this changes no power.
CREATE TABLE IF NOT EXISTS `person_titles` (
  `id` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `title` varchar(32) NOT NULL,
  `live_slot` varchar(191) NOT NULL,
  `given_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `given_by` varchar(64) NULL,
  `given_by_ballot_id` varchar(64) NULL,
  `reason` varchar(500) NULL,
  `ended_at` timestamp NULL,
  `ended_by` varchar(64) NULL,
  `end_reason` varchar(500) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `person_titles_live_slot` (`live_slot`),
  KEY `person_titles_user` (`user_id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `power_grants` (
  `id` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `capability` varchar(64) NOT NULL,
  `source_kind` varchar(16) NOT NULL,
  `title_id` varchar(64) NULL,
  `starts_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `ends_at` timestamp NULL,
  `given_by` varchar(64) NULL,
  `given_by_ballot_id` varchar(64) NULL,
  `reason` varchar(500) NULL,
  `ended_at` timestamp NULL,
  `end_kind` varchar(16) NULL,
  `ended_by` varchar(64) NULL,
  `end_reason` varchar(500) NULL,
  PRIMARY KEY (`id`),
  KEY `power_grants_user` (`user_id`),
  KEY `power_grants_capability` (`capability`),
  KEY `power_grants_title` (`title_id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `power_events` (
  `id` varchar(64) NOT NULL,
  `at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `act` varchar(16) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `capability` varchar(64) NULL,
  `source_kind` varchar(16) NOT NULL,
  `source_ref` varchar(191) NULL,
  `to_kind` varchar(16) NULL,
  `to_ref` varchar(191) NULL,
  `actor_user_id` varchar(64) NULL,
  `ballot_id` varchar(64) NULL,
  `reason` varchar(500) NULL,
  PRIMARY KEY (`id`),
  KEY `power_events_user` (`user_id`, `at`),
  KEY `power_events_capability` (`capability`, `at`)
) ENGINE=InnoDB;
