-- What the village's own words said before and after a change made with Edit words, and why (docs/EDIT_WORDS_SPEC.md
-- section 14; 31 Dec 2026). The app's own sentences have kept their history in ui_word_changes since 0458. The words a
-- village writes live in its records and are saved through each record's own route, so nothing kept what they said before.
--
-- It only adds: one new table, nothing existing is altered. The previous release can ignore it.
--
--   place_id     which piece of which record, as Edit words names it ("camp:words:about", "page:visit:hero:headline")
--   place_name   the same in the words a person reads, as it stood that day
--   reason       why it was changed, in the person's words; blank when they gave none
--   made_by      the person; kept when they leave, like ui_word_changes, and shown then as a former member
CREATE TABLE IF NOT EXISTS `village_word_changes` (
  `id` varchar(40) NOT NULL,
  `place_id` varchar(190) NOT NULL,
  `place_name` varchar(300) NOT NULL DEFAULT '',
  `locale` varchar(12) NOT NULL,
  `before_text` mediumtext NOT NULL,
  `after_text` mediumtext NOT NULL,
  `reason` varchar(400) NOT NULL DEFAULT '',
  `page_path` varchar(200) NOT NULL DEFAULT '',
  `made_by` varchar(64) NULL,
  `made_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `village_word_changes_made` (`made_at`),
  KEY `village_word_changes_place` (`place_id`, `locale`)
);
