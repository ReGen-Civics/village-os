-- The agenda library asks a few questions when an item is added, and a room can settle an item without taking it
-- onto its agenda (the lead, 7 Dec 2026, after the Monday team session).
--
-- It only adds: four nullable columns and one new table. Nothing existing is altered or narrowed, so the previous
-- release reads and writes every row as it did.
--
-- What it adds to an item:
--   outcome_wanted  "What would settle it?", one line in the bringer's words. NULL when not said.
--   needed_by       the date it is needed by. NULL when not said. The room's suggestions come soonest first.
--   settled_as      how a room settled it without its agenda: resolved (answered on the spot) or dismissed. NULL for
--                   an item a session took up as before. A settled item keeps the status taken_up, so the previous
--                   release reads it as taken up (never as waiting) and "bring it again" still undoes it.
--   resolution      the short answer a room gave when it resolved it. NULL otherwise.
--   settled_by_no   who resolved or dismissed it. NULL otherwise. 0 means a member who has since left the village.
--
-- The new table holds the other circles an item is suggested for, beyond its own `circle_id`, which stays its first
-- circle so the previous release keeps reading the item where it always did. Both columns NOT NULL, so the primary
-- key really holds one row per item and circle.
ALTER TABLE `live_session_library` ADD COLUMN `outcome_wanted` varchar(300) NULL;
ALTER TABLE `live_session_library` ADD COLUMN `needed_by` date NULL;
ALTER TABLE `live_session_library` ADD COLUMN `settled_as` varchar(12) NULL;
ALTER TABLE `live_session_library` ADD COLUMN `resolution` varchar(600) NULL;
ALTER TABLE `live_session_library` ADD COLUMN `settled_by_no` int NULL;
CREATE TABLE IF NOT EXISTS `live_session_library_circles` (
  `library_id` int NOT NULL,
  `circle_id` varchar(64) NOT NULL,
  PRIMARY KEY (`library_id`, `circle_id`),
  KEY `live_session_library_circles_circle_idx` (`circle_id`)
);
