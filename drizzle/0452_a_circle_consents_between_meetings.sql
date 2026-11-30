-- 0452: a circle consents between meetings.
--
-- Three new tables and nothing else, so this file is expand-only: the previous
-- release neither reads nor writes any of them, and rolling an image back over
-- a migrated database leaves three tables nobody asks about.
--
-- THE CONTRACT IS shared/circleConsent.ts, and the design is
-- docs/CIRCLE_CONSENT_DESIGN.md. A member holding a live seat sends a proposal
-- to the circle the village marks as its anchor; every other live holder of a
-- seat there is asked to consent, advise, object or ask for a call within a
-- window of hours. Asking for a call pauses the window. An amendment opens a
-- new round and the window starts again.
--
-- consent_proposals: one row per proposal. `round` counts amendments from 1.
-- The window is computed, never stored as one instant: it closes at
-- `window_started_at` plus the window's hours plus `paused_seconds`, and while
-- `paused_since` is set it does not run. `clear_yes` holds the kinds that
-- always need a clear yes, so silence never closes the proposal.
-- `is_high_priority` is the proposer's mark that at least one person's yes is
-- needed as well (the lead, 30 Nov 2026). The outcome
-- keeps the human yes (`yes_count`) and the silence (`silence_count`) apart.
-- `trial` is the trial dial as it read when the outcome was written.
--
-- consent_asks: one row per person asked, per round. `reached_at` is set once
-- the bell notice exists AND the mail service accepted its email; silence
-- counts only for a row that has it. `answer` is NULL while unanswered.
--
-- consent_events: the timeline everyone asked reads. Append-only.
--
-- ERASURE (server/repos/circleConsent.ts `forgetConsentMember`): a member who
-- leaves loses their user id and their words; the role they answered from is
-- kept, so a decision reads the same after.
--
-- Every instant is written from Node's clock and read back with
-- UNIX_TIMESTAMP(col), so the database's own zone never moves one.
--
-- NO FOREIGN KEYS, the same as every table in this schema.

CREATE TABLE IF NOT EXISTS `consent_proposals` (
  `id` varchar(24) NOT NULL,
  `circle_id` varchar(64) NOT NULL,
  `proposer_user_id` varchar(64) NULL,
  `proposer_role_id` varchar(64) NULL,
  `title` varchar(160) NOT NULL,
  `what_text` text NOT NULL,
  `why_text` text NULL,
  `changes_text` text NULL,
  `clear_yes` json NULL,
  `is_high_priority` tinyint(1) NOT NULL DEFAULT 0,
  `round` int NOT NULL DEFAULT 1,
  `status` varchar(16) NOT NULL DEFAULT 'open',
  `window_started_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `window_hours` int NOT NULL DEFAULT 48,
  `paused_since` timestamp(3) NULL,
  `paused_seconds` int NOT NULL DEFAULT 0,
  `outcome` varchar(16) NULL,
  `outcome_at` timestamp(3) NULL,
  `yes_count` int NOT NULL DEFAULT 0,
  `silence_count` int NOT NULL DEFAULT 0,
  `decided_words` varchar(300) NULL,
  `trial` tinyint(1) NOT NULL DEFAULT 1,
  `agenda_library_id` int NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NULL,
  PRIMARY KEY (`id`),
  KEY `consent_proposals_status_idx` (`status`),
  KEY `consent_proposals_proposer_idx` (`proposer_user_id`)
);

CREATE TABLE IF NOT EXISTS `consent_asks` (
  `proposal_id` varchar(24) NOT NULL,
  `round` int NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `role_id` varchar(64) NULL,
  `notification_id` varchar(64) NULL,
  `reached_at` timestamp(3) NULL,
  `answer` varchar(12) NULL,
  `comment` varchar(1000) NULL,
  `answered_at` timestamp(3) NULL,
  `by_agent` tinyint(1) NOT NULL DEFAULT 0,
  `call_held_at` timestamp(3) NULL,
  PRIMARY KEY (`proposal_id`, `round`, `user_id`),
  KEY `consent_asks_holder_idx` (`user_id`, `answer`)
);

CREATE TABLE IF NOT EXISTS `consent_events` (
  `id` int NOT NULL AUTO_INCREMENT,
  `proposal_id` varchar(24) NOT NULL,
  `round` int NOT NULL,
  `user_id` varchar(64) NULL,
  `role_id` varchar(64) NULL,
  `kind` varchar(16) NOT NULL,
  `body` text NULL,
  `by_agent` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `consent_events_proposal_idx` (`proposal_id`, `id`)
);
