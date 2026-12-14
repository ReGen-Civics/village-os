-- 0468: old Pulse lines name their module (the lead, 7 Dec 2026: members means members only).
--
-- The Pulse leaves out a line when its reader does not reach the line's module (#2307), but only for a line
-- that names one in `origin_module_id`. `moduleActivity` (server/lib/modules.ts) wrote its lines with no
-- module until #2376, so a visitor still read the OLD lines of a members-only module. New lines carry it.
--
-- Each kind below is written only by `moduleActivity`, for one module, so its kind names its module:
--   automation  automation   call syntheses and call notes
--   exchange    exchange     a swap settled
--   forum       forum        a thread started
--   decision    forum        a decision recorded on a thread
--   regen       health       the land's ledger grew
--   resources   resources    spending rules and funding sources changed
--   tools       tools        a tool added to the toolbox
--
-- Only public rows that name no module are touched. An admin row, a row of any other kind and a row already
-- naming a module stay as they are. Run twice, the second run changes nothing.
--
-- What changes: a visitor stops reading these old lines while their module is not public. A member and an
-- admin read what they read before.

UPDATE `health_events` SET `origin_module_id` = 'automation' WHERE `origin_module_id` IS NULL AND `audience` = 'public' AND `kind` = 'automation';

UPDATE `health_events` SET `origin_module_id` = 'exchange' WHERE `origin_module_id` IS NULL AND `audience` = 'public' AND `kind` = 'exchange';

UPDATE `health_events` SET `origin_module_id` = 'forum' WHERE `origin_module_id` IS NULL AND `audience` = 'public' AND `kind` = 'forum';

UPDATE `health_events` SET `origin_module_id` = 'forum' WHERE `origin_module_id` IS NULL AND `audience` = 'public' AND `kind` = 'decision';

UPDATE `health_events` SET `origin_module_id` = 'health' WHERE `origin_module_id` IS NULL AND `audience` = 'public' AND `kind` = 'regen';

UPDATE `health_events` SET `origin_module_id` = 'resources' WHERE `origin_module_id` IS NULL AND `audience` = 'public' AND `kind` = 'resources';

UPDATE `health_events` SET `origin_module_id` = 'tools' WHERE `origin_module_id` IS NULL AND `audience` = 'public' AND `kind` = 'tools';
