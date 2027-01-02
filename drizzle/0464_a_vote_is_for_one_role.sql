-- 0464: a vote on a Gate card is for one role application (the lead, 8 Dec 2026, the Anchor call: "up and down votes
-- must count per role application, not per person across all their roles").
--
-- A proposal for two roles stands in both roles' sections on the board, and one vote used to count in both. Now a
-- person's vote is for one role of the application. The rules live in shared/gateCards.ts; the SQL is
-- server/repos/gateCards.ts.
--
-- `gate_card_role_votes`, one row per person, application and role, while that person has said something on it:
--   application_ref  the application's ref (`op-` or `sa-`)
--   role_id          the role the vote is for; '' for a card that names no role (a form, a conversation)
--   user_id          the person who voted, never an agent account (the applicant doors' guard refuses one)
--   vote             1 up, -1 down, 0 none: a 0 is kept so it can stand in front of the person's older vote
--   updated_at       when, written from Node's clock
-- A VOTE SORTS AND DOES NOTHING ELSE: no stage, letter or conversation reads this table.
--
-- VOTES FROM BEFORE THIS FILE stay in `gate_card_votes`, untouched. One counts for every role of its application
-- until that person votes on a role, and their vote on that role then stands in front of it there. Nothing is moved,
-- rewritten or deleted.
--
-- `gate_card_vote_history.role_id`, the role a change in the history was for; NULL for the rows written before it.
--
-- Both go with the application's review (`clearReviewOf`) and with the member who voted (`forgetMemberReview`).
--
-- EXPAND ONLY. A new table the previous release never reads or writes, and a NULLABLE column on a table only the new
-- code reads. The UNIQUE key sits on the table this file creates, on NOT NULL columns, so no existing row can break it
-- and a NULL can never slip a second vote past it. No foreign key, no function but CURRENT_TIMESTAMP.
CREATE TABLE IF NOT EXISTS `gate_card_role_votes` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `application_ref` varchar(64) NOT NULL,
  `role_id` varchar(64) NOT NULL DEFAULT '',
  `user_id` varchar(64) NOT NULL,
  `vote` tinyint NOT NULL,
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `gate_card_role_votes_once` (`application_ref`, `role_id`, `user_id`),
  KEY `gate_card_role_votes_user` (`user_id`)
) ENGINE=InnoDB;

ALTER TABLE `gate_card_vote_history` ADD COLUMN `role_id` varchar(64) NULL;
