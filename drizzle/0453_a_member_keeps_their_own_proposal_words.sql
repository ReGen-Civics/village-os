-- 0453: a person keeps their own words from their proposal, in their own profile.
--
-- The lead, 1 Dec 2026: when a person is accepted, their proposal's own words are copied into their own profile
-- data, as a starting point that fills out the profile. Copied, never moved: the application stays exactly as the
-- deciders accepted it. Their own words only (where they are based, their languages, their story, the three
-- answers and Beyond the role); references and the background-check consent stay on the application.
--
-- One new table and nothing else, so this file is expand-only: the previous release neither reads nor writes it,
-- and rolling an image back over a migrated database leaves a table nobody asks about.
--
-- member_joining_words: one row per person. `words_json` is the words, which the person edits from then on, and
-- their edits never touch the application. `shown_json` holds which parts they show on their public profile;
-- NULL is every part private, which is how every row starts. `from_ref` names the application or open proposal
-- the first copy came from. A later acceptance fills only parts still empty, so it never overwrites an edit.
--
-- READERS: the person themselves, and their public profile for the parts they chose to show. Never a reviewer,
-- never another member's view of the application, never an AI (server/lib/proposalAbout.privacy.test.ts).
--
-- ERASURE (server/repos/joiningWords.ts `forgetJoiningWords`): the row is deleted with the person.
CREATE TABLE IF NOT EXISTS `member_joining_words` (
  `user_id` varchar(64) NOT NULL,
  `words_json` json NOT NULL,
  `shown_json` json NULL,
  `from_ref` varchar(40) NULL,
  `kept_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NULL,
  PRIMARY KEY (`user_id`)
);
