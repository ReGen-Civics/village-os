-- 9999 (the coordinator renumbers): people's votes and comments on the Gate's cards (Rye, 29 Nov 2026: "Anyone who
-- can see those cards can give an up or down vote on it to help prioritize how we go through them. This is simply a
-- sorting mechanism where cards are ranked by vote. and I should be able to add a comment directly on the card").
--
-- THE CONTRACT IS shared/gateCards.ts; the SQL is server/repos/gateCards.ts and the door is server/routes/gateCards.ts.
--
-- `gate_card_votes`, one row per person and application, while that person has a vote on it:
--   application_ref  the application's ref (`op-` or `sa-`)
--   user_id          the person who voted, never an agent account (the applicant doors' guard refuses one)
--   vote             1 up, -1 down; "none" is no row
--   updated_at       when, written from Node's clock
-- A VOTE SORTS AND DOES NOTHING ELSE: no stage, letter or conversation reads this table.
--
-- `gate_card_comments`, people's notes on a card, never sent to the applicant:
--   application_ref, author_user_id, body (their words), created_at
--
-- Both go with the application's review (`clearReviewOf`) and with the member who wrote them (`forgetMemberReview`).
--
-- EXPAND ONLY. Two new tables the previous release never reads. The UNIQUE key sits on a table this file creates,
-- on NOT NULL columns, so no existing row can break it and a NULL can never slip a second vote past it. No foreign
-- key, no ALTER, no function but CURRENT_TIMESTAMP.
CREATE TABLE IF NOT EXISTS `gate_card_votes` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `application_ref` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `vote` tinyint NOT NULL,
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `gate_card_votes_once` (`application_ref`, `user_id`),
  KEY `gate_card_votes_user` (`user_id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `gate_card_comments` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `application_ref` varchar(64) NOT NULL,
  `author_user_id` varchar(64) NOT NULL,
  `body` text NOT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `gate_card_comments_ref` (`application_ref`),
  KEY `gate_card_comments_author` (`author_user_id`)
) ENGINE=InnoDB;
