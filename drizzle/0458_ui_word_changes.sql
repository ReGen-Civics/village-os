-- Changing the app's own words in place (docs/EDIT_WORDS_SPEC.md section 5.1). Rye, 5 Dec 2026: admins edit text on the
-- app, it feels real-time to the person editing, changes go into a queue, and every 24 hours everything in the queue
-- is applied.
--
-- It only adds: one new table, nothing existing is altered. The previous release can ignore it.
--
-- One row is one change to one message in one language.
--   msg_id        the message's id, the first 6 characters of the hash Lingui gives it (dist/i18n/en.words.json)
--   state         waiting (saved, goes live at the next publish), live (in force), withdrawn (undone before it went
--                 live), replaced (a newer one took its place), lost (an update removed its sentence), dismissed
--   words_json    the compiled words that replace the message; NULL means "put back the platform's words"
--   words_text    the same words as plain text, for the lists and for search
--   source_json   the platform's compiled words when this was written; source_text is the same as plain text
--   source_files  the files that used the message when this was written (a JSON list), so that after an update a
--                 message with the same words in one of the same files can be told from a message that is gone
--   page_path     the page it was changed on, cleaned like a report's path
--   drafted       1 when a model wrote it and no person has said yes; a drafted row is never published
--   made_by       the person; kept when they leave, like content translations, and shown then as a former member
--   publish_run   one id for each publish, so a notice is sent once
--
-- At most one waiting and one live row for each (msg_id, locale) is kept by the code, inside a transaction that
-- locks the pair's rows. There is no unique index: the previous release must be able to ignore the table.
CREATE TABLE IF NOT EXISTS `ui_word_changes` (
  `id` varchar(40) NOT NULL,
  `msg_id` varchar(16) NOT NULL,
  `locale` varchar(12) NOT NULL,
  `state` varchar(16) NOT NULL,
  `words_json` mediumtext NULL,
  `words_text` text NULL,
  `source_json` mediumtext NOT NULL,
  `source_text` text NOT NULL,
  `source_files` text NULL,
  `page_path` varchar(200) NOT NULL DEFAULT '',
  `drafted` tinyint(1) NOT NULL DEFAULT 0,
  `made_by` varchar(64) NULL,
  `made_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `live_at` timestamp NULL,
  `ended_at` timestamp NULL,
  `publish_run` varchar(40) NULL,
  PRIMARY KEY (`id`),
  KEY `ui_word_changes_state` (`state`, `locale`),
  KEY `ui_word_changes_msg` (`msg_id`, `locale`, `state`)
);
