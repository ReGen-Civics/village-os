-- A STOP THAT HOLDS (Rye, 28 Nov 2026, item 22: "Let's go with yes").
-- An agent account a person has stopped gets no new key, cannot sign in, and no key of
-- its resolves, until a person lifts the stop. Three nullable columns on users, so the
-- previous release reads and writes users exactly as before. Add only.
ALTER TABLE `users`
  ADD COLUMN `agent_stopped_at` datetime NULL,
  ADD COLUMN `agent_stopped_by` varchar(64) NULL,
  ADD COLUMN `agent_stop_reason` varchar(400) NULL;
