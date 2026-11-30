-- 0451: a Gate card keeps the history of its votes, and who removed a comment or a conversation note, and when
-- (the lead, 30 Nov 2026: "track every point of interaction in this process"; U3 and U4 on the applicant timeline).
--
-- The rules live in shared/applicantTimeline.ts and shared/gateCards.ts; the SQL is server/repos/gateCards.ts.
--
-- `gate_card_vote_history`, one row each time a person's vote on a card changes:
--   application_ref  the application's ref (`op-` or `sa-`)
--   user_id          the person whose vote it is
--   action           `cast` (a first vote), `changed` (up to down or back) or `withdrawn` (taken off)
--   vote             1 up, -1 down, the vote after the change; NULL when withdrawn
--   acted_at         when, written from Node's clock
-- Read only by the applicant timeline, and a direction only by the readers who see vote totals. A vote sorts the
-- board and does nothing else; this table changes none of that.
--
-- `application_removals`, one row each time a comment on a card or a conversation note is taken off:
--   application_ref, kind (`comment` or `note`), removed_by (the person who took it off), removed_at.
-- NEVER the words, the file or the author's reason: the removed thing is gone, and this row says only that it was.
--
-- Both go with the application's review (`clearReviewOf`) and with the member they name (`forgetMemberReview`).
--
-- EXPAND ONLY. Two new tables the previous release never reads or writes. No UNIQUE key, no foreign key, no ALTER,
-- no function but CURRENT_TIMESTAMP.
CREATE TABLE IF NOT EXISTS `gate_card_vote_history` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `application_ref` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `action` varchar(12) NOT NULL,
  `vote` tinyint NULL,
  `acted_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `gate_card_vote_history_ref` (`application_ref`, `acted_at`),
  KEY `gate_card_vote_history_user` (`user_id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `application_removals` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `application_ref` varchar(64) NOT NULL,
  `kind` varchar(12) NOT NULL,
  `removed_by` varchar(64) NOT NULL,
  `removed_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `application_removals_ref` (`application_ref`, `removed_at`),
  KEY `application_removals_by` (`removed_by`)
) ENGINE=InnoDB;
