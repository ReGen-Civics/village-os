-- What people gave before the Game began, carried by the launch vote (the founder, 27 Nov 2026).
--
-- One row per person, token and kind. `total_units` is what they gave and `given_units` what
-- already reached them by hand; the launch sends the difference. `ballot_id` is stamped inside the
-- transaction that opens a launch vote, with `stamped_revision`, and only a row stamped with the
-- vote that carried and unchanged since is ever sent. Whether a line was sent lives in `quest_owed_postings`, never here. Expand only: the
-- previous release neither reads nor writes this table.

CREATE TABLE IF NOT EXISTS `launch_contributions` (
  `id` varchar(64) NOT NULL,
  `to_user_id` varchar(64) NOT NULL,
  `token_slug` varchar(64) NOT NULL,
  `kind` varchar(8) NOT NULL DEFAULT 'other',
  `total_units` bigint NOT NULL,
  `given_units` bigint NOT NULL DEFAULT 0,
  `decimals` int NOT NULL,
  `reason` varchar(500) NOT NULL,
  `entered_by` varchar(64) NOT NULL,
  `entered_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `changed_by` varchar(64) NULL,
  `ballot_id` varchar(64) NULL,
  `revision` int NOT NULL DEFAULT 1,
  `stamped_revision` int NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_launch_contributions_line` (`to_user_id`, `token_slug`, `kind`),
  KEY `idx_launch_contributions_ballot` (`ballot_id`)
);
