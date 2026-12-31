-- A guest who came in by their private link adds their own address (the lead, 30 Dec 2026).
--
-- `email_added_at` says a guest put the address on their own row, and when, so the hosts can see it and undo it. A
-- host's own change of the address clears it.
--
-- EXPAND ONLY. One nullable column. The previous release names its columns on every write and never reads this one.
ALTER TABLE `camp_people`
  ADD COLUMN `email_added_at` timestamp NULL DEFAULT NULL;
