-- Leaving a live session's room says when the person left, and keeps when they
-- were last seen (server/lib/liveSessions.ts, markLeft).
--
-- Leaving used to empty last_seen_at. When everybody left, the quiet-room close
-- then read a room nobody was ever seen in, stopped the running item's clock at
-- the room's opening, before the item started, and lost its minutes. Now
-- last_seen_at stays as it was and left_at says the person has gone: a person
-- reads as here only while left_at is empty, and a page's next "still here"
-- empties it again.
--
-- Expand only. The column is nullable, so the previous release writes nothing
-- to it and reads nothing new; on that release somebody who left reads as here
-- until the presence window runs out, which is how a locked phone already reads.

ALTER TABLE `live_session_people`
  ADD COLUMN `left_at` timestamp NULL;
