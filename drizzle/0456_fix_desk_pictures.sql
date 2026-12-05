-- The fix desk's before and after pictures (docs/FIX_DESK_SPEC.md section 7b). The integrator gives this
-- file its number.
--
-- Rye, 4 Dec 2026: "4. yes go with all of them" (before-and-after pictures on the card, so he can approve
-- from the board on his phone), and "4. yes to showing the images if possible or whatever the builder needs."
--
-- One table, new, so it is safe for the previous release still serving on the same database: that release
-- never reads or writes it, and no existing table is altered or locked by this file.
--
-- A row is one picture a BUILDER attached to an order it held: a picture of a TEST village, never a member's
-- screen. The member's own picture keeps its own column (`feedback_items.screenshot_file`), its own private
-- folder (private-feedback-shots) and its own route; these live in private-fix-desk-pictures, beside the
-- uploads volume and never inside it, and are served to an admin alone.
--
--   id           the picture's own id, minted by the server
--   feedback_id  the report (the order) it belongs to
--   which        before or after
--   file_name    the stamped name in the private folder (fixdeskpic-<time>-<8 characters>.<ext>)
--   caption      the builder's short caption, scrubbed and bounded before it is stored
--   attached_by  the builder's own label, as the order's claim gave it
--   created_at   when it was attached
--
-- At most four per order is held by the route, under a lock on the order's row (server/repos/fixDeskOrders.ts).
CREATE TABLE IF NOT EXISTS `fix_desk_pictures` (
  `id` varchar(64) NOT NULL,
  `feedback_id` varchar(64) NOT NULL,
  `which` varchar(8) NOT NULL,
  `file_name` varchar(128) NOT NULL,
  `caption` varchar(200) NULL,
  `attached_by` varchar(80) NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fix_desk_pictures_item_idx` (`feedback_id`, `created_at`)
);
