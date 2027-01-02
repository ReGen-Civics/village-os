-- When each reader last read an application, so the team's walkthrough marks
-- what the applicant changed since (the lead, 8 Dec 2026: "they can edit
-- EVERYTHING ... and that any edits are noted"; shared/proposalEdits.ts).
--
-- One row per application and reader, written each time that reader opens
-- the walkthrough. It holds no applicant's words: the edits themselves are
-- kept on the application and go with it when it is anonymised.
--
-- Expand only. A new table, which the previous release never reads or writes.

CREATE TABLE IF NOT EXISTS `application_reads` (
  `ref` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `read_at` timestamp(3) NOT NULL,
  PRIMARY KEY (`ref`, `user_id`),
  KEY `application_reads_user` (`user_id`)
);
