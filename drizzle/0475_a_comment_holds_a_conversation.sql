-- A comment on a Gate card holds a whole conversation (the lead, 23 Dec 2026).
--
-- `gate_card_comments.body` was `text`, 64 KB. A comment now holds 200,000 characters (shared/wholeCall.ts), as a
-- conversation's notes already could (`application_conversation_notes.body`, mediumtext since 0444).
--
-- EXPAND ONLY. One column widened, still NOT NULL. No row changes, and the previous release reads and writes it as before.
ALTER TABLE `gate_card_comments`
  MODIFY COLUMN `body` mediumtext NOT NULL;
