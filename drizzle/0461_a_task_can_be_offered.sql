-- A task on a member's board can arrive as an OFFER (shared/memberTasks.ts,
-- OFFER_STATES): it waits under "Offered to you" until the member accepts it,
-- hands it on, or says later. Only Accept makes it theirs. An offer nobody
-- takes up goes back to its role and onto that circle's agenda items, never
-- onto another person (server/lib/memberTaskOffers.ts).
--
-- And a task can say where it came from: the call or meeting, the words said,
-- the day, the season goal it serves and the role it belongs to.
--
-- Expand only. Every column is nullable, so the previous release, which names
-- its columns on every INSERT, writes NULL and reads nothing new.
--
-- offer_state is NULL for an ordinary task, else offered, accepted or returned.

ALTER TABLE `member_tasks`
  ADD COLUMN `offer_state` varchar(12) NULL,
  ADD COLUMN `offered_at` timestamp NULL,
  ADD COLUMN `origin_kind` varchar(16) NULL,
  ADD COLUMN `origin_ref` varchar(128) NULL,
  ADD COLUMN `origin_quote` varchar(600) NULL,
  ADD COLUMN `origin_date` date NULL,
  ADD COLUMN `season_goal_id` varchar(64) NULL,
  ADD COLUMN `role_id` varchar(64) NULL;

-- The return sweep reads open offers by age.
CREATE INDEX `member_tasks_offer_state` ON `member_tasks` (`offer_state`, `offered_at`);
