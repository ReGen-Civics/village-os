-- 0474: the crowdpool's member notice (K49, under K6; crowdpool lane ENGINE).
--
-- A steward never answers an offer that names them while somebody else holds the power. With nobody else, the
-- steward opens a notice on the offer: a village vote (the existing ballot engine, subject `crowdpool_notice`) runs
-- 7 days and may stop it, and once passed the whole answer to that offer as sent may go ahead for 30 days. One row
-- per notice. The rules are in shared/crowdpoolNotice.ts and the repository is server/repos/crowdpoolNotices.ts.
--
-- ONE LIVE NOTICE AN OFFER. `live_key` is the offer's id while a notice runs or has passed, and the notice's own id
-- once it is stopped, ended or expired. It is NOT NULL, because a unique key exempts NULLs and this one exists to
-- stop two presses opening two notices for one offer.
--
-- A STOP IS FINAL for that person in that campaign: `person_key` is the steward the notice is about, read with
-- `campaign_id` and `state`.
--
-- EXPAND ONLY. One new table and no change to any existing one, so the previous release never reads or writes it.
-- No function is called. `CREATE TABLE IF NOT EXISTS`, so a second run is a no-op. Unreleased when written: changed in
-- place before its first landing (K49).
CREATE TABLE IF NOT EXISTS `crowdpool_notices` (
  `id` varchar(40) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `offer_id` varchar(40) NOT NULL,
  `person_key` varchar(64) NOT NULL,
  `lot_id` varchar(40) NULL,
  `live_key` varchar(64) NOT NULL,
  `fingerprint` char(64) NOT NULL,
  `opened_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ends_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `covers_until` timestamp(3) NULL,
  `ballot_id` varchar(64) NULL,
  `vote_outcome` varchar(16) NULL,
  `state` varchar(16) NOT NULL,
  `state_at` timestamp(3) NULL,
  `end_reason` varchar(32) NULL,
  `test` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `crowdpool_notices_live` (`live_key`),
  KEY `crowdpool_notices_offer` (`offer_id`, `opened_at`),
  KEY `crowdpool_notices_person` (`campaign_id`, `person_key`, `state`),
  KEY `crowdpool_notices_state` (`state`)
);
