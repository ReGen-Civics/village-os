-- A PERSON'S YES, PRESSED IN THE APP (30 Nov 2026; the coordinator's design on Rye's "Go with the rest of your
-- suggestions"). A write an agent makes with full access, or as a lead-approved write, waits here until the person
-- who holds the agent presses Yes in the app on exactly what will be written. The confirm token the agent holds is
-- bound to this row (its echo carries the row id), so a token the agent minted can never also be the yes.
--
-- One row per asked write: who holds the agent, which key asked, what will be written (the echo's hash, the summary,
-- the platform's own line, the recipients or items), what the agent says was approved (kept as its claim), and who
-- pressed Yes or No, when. Rows name a member and go in member erasure (server/repos/memberAgent.ts).
--
-- Expand only: one new table.
CREATE TABLE IF NOT EXISTS `agent_write_confirmations` (
  `id` varchar(40) NOT NULL,
  `holder_user_id` varchar(64) NOT NULL,
  `token_id` varchar(64) NULL,
  `tool` varchar(60) NOT NULL,
  `kind` varchar(30) NOT NULL,
  `method` varchar(10) NULL,
  `path` varchar(400) NULL,
  `echo_hash` char(64) NOT NULL,
  `summary` varchar(600) NOT NULL,
  `platform_says` varchar(600) NULL,
  `detail_json` text NULL,
  `approved_by_claim` varchar(200) NULL,
  `approval_note` varchar(1200) NULL,
  `status` varchar(16) NOT NULL DEFAULT 'waiting',
  `created_at` datetime NOT NULL,
  `expires_at` datetime NOT NULL,
  `decided_by_user_id` varchar(64) NULL,
  `decided_at` datetime NULL,
  PRIMARY KEY (`id`),
  KEY `agent_write_confirmations_holder` (`holder_user_id`, `status`),
  KEY `agent_write_confirmations_echo` (`holder_user_id`, `echo_hash`)
);
