-- The fix desk (docs/FIX_DESK_SPEC.md section 4.1): a report carries the page's state, a read-back and the
-- guide's answers, and the desk can link repeats, read a judge's lane, accept, and talk with the reporter.
--
-- It only adds. The five statuses stay exactly as they are, so the previous release reads every row.
-- feedback_items is written with a hand-named INSERT (recordFeedback, server/lib/feedback.ts), so a column
-- the previous release does not name is simply NULL on its rows. Every column here is nullable but
-- picture_to_builders and reopen_count.
--
-- claimed_by and claimed_at say which builder took a work order and when (docs/FIX_DESK_SPEC.md section 8.1:
-- POST /api/fix-desk/orders/:id/claim). claimed_by is the builder's own label, at most 80 characters, for example
-- github:owner/repo#123, and never a member's id: the desk token signs nobody in. A claim nobody reports on for
-- 48 hours returns to the queue (the fix-desk-claims job), and a release or a give-up clears both.
--
-- reopen_count counts how many times a reporter said "Not yet" to a live fix, so a fix that goes live again
-- tells them again under a new key (feedback:<id>:done:<n>) and they can answer "Is it fixed?" again.
--
-- picture_to_builders is the promise the form made to this person about their picture, recorded at capture
-- exactly as may_relay records the relay's (Rye, 4 Dec 2026: "yes to showing the images if possible or
-- whatever the builder needs"). It is 1 only when the village let builders see pictures at that moment, and a
-- picture sent under the old promise is never shown to a builder. NOT NULL with a DEFAULT is safe here: the
-- previous release names its columns in its INSERT and never names this one, so the default applies to its rows.
--
-- The relay (relayFeedback) selects named columns, and none of these is added to it: the hub gets the
-- words, never the page's state, the answers or anything the desk wrote (server/lib/feedbackRelay.pin.test.ts).
--
-- context_json and answers_json are cleared when their reporter is erased (server/lib/erasure.ts, the step
-- feedback-screenshots-after-tombstone), and author_id on their notes is nulled.
ALTER TABLE `feedback_items`
  ADD COLUMN `context_json` text NULL,
  ADD COLUMN `understood` text NULL,
  ADD COLUMN `answers_json` text NULL,
  ADD COLUMN `duplicate_of` varchar(64) NULL,
  ADD COLUMN `judge_lane` varchar(8) NULL,
  ADD COLUMN `judge_note` text NULL,
  ADD COLUMN `judged_at` timestamp NULL,
  ADD COLUMN `accepted_how` varchar(16) NULL,
  ADD COLUMN `accepted_by` varchar(64) NULL,
  ADD COLUMN `accepted_at` timestamp NULL,
  ADD COLUMN `work_state` varchar(16) NULL,
  ADD COLUMN `work_ref` varchar(191) NULL,
  ADD COLUMN `work_brief` text NULL,
  ADD COLUMN `reporter_verdict` varchar(12) NULL,
  ADD COLUMN `picture_to_builders` tinyint(1) NOT NULL DEFAULT 0,
  ADD COLUMN `reopen_count` int NOT NULL DEFAULT 0,
  ADD COLUMN `claimed_by` varchar(80) NULL,
  ADD COLUMN `claimed_at` timestamp NULL;

-- live_at is when a fix went live on this village (markLive sets it as the root moves), so the Fire's board counts
-- the fixes that went live in the last 30 days. Its own statement, so it joins cleanly with the other lanes' columns.
ALTER TABLE `feedback_items`
  ADD COLUMN `live_at` timestamp NULL;

-- What the later pieces of the fix desk keep on a report (docs/FIX_DESK_SPEC.md 7a to 7d), added here in one
-- statement because this file has shipped nowhere yet. All nullable, or NOT NULL with a default.
--   size, size_by            how big the change is (small, medium, large) and who said so (judge, builder, person).
--                            It decides what a helper is thanked (Rye, 4 Dec 2026: 1, 5 and 10).
--   fix_files, fix_lines,    the fix's own measure, sent by the builder when it reports the work in review.
--   fix_migration
--   confirmed_by, _at        a founder's "Confirm it works", when no reporter answered whether it is fixed.
--   desk_review, _note, _at  what a person at the desk said of the builder's before and after pictures.
--   watch_note, watch_at     a job's plain sentence when a page's errors rose after its fix went live.
--   show_name                the reporter chose to show their name beside this fix. Off unless they say so.
ALTER TABLE `feedback_items`
  ADD COLUMN `size` varchar(8) NULL,
  ADD COLUMN `size_by` varchar(8) NULL,
  ADD COLUMN `fix_files` int NULL,
  ADD COLUMN `fix_lines` int NULL,
  ADD COLUMN `fix_migration` tinyint(1) NULL,
  ADD COLUMN `confirmed_by` varchar(64) NULL,
  ADD COLUMN `confirmed_at` timestamp NULL,
  ADD COLUMN `desk_review` varchar(12) NULL,
  ADD COLUMN `desk_review_note` text NULL,
  ADD COLUMN `desk_review_at` timestamp NULL,
  ADD COLUMN `watch_note` text NULL,
  ADD COLUMN `watch_at` timestamp NULL,
  ADD COLUMN `show_name` tinyint(1) NOT NULL DEFAULT 0;

-- The desk's board reads by how far the work is, and a root report counts its repeats.
ALTER TABLE `feedback_items`
  ADD KEY `feedback_work_idx` (`work_state`, `created_at`),
  ADD KEY `feedback_duplicate_idx` (`duplicate_of`);

-- What the reporter and the desk say to each other about one report, and later what the judge and a
-- builder note. author_kind is reporter, desk, judge or builder. author_id is the person, when one wrote it.
CREATE TABLE IF NOT EXISTS `feedback_notes` (
  `id` varchar(64) NOT NULL,
  `feedback_id` varchar(64) NOT NULL,
  `author_kind` varchar(12) NOT NULL,
  `author_id` varchar(64) NULL,
  `body` text NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `feedback_notes_item_idx` (`feedback_id`, `created_at`)
);
