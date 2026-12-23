-- 0474: the crowdpool's 7-day member notice (K14, under K6; crowdpool lane ENGINE).
--
-- A steward never acts on an offer that names them while another holder of the power exists. With none, the act
-- opens a notice: it runs 7 days, a village vote (the existing ballot engine, subject `crowdpool_notice`) can stop it,
-- and once it has passed the same act may go ahead, once. One row per notice. The rules are in
-- shared/crowdpoolNotice.ts and the repository is server/repos/crowdpoolNotices.ts.
--
-- ONE LIVE NOTICE PER ACT. `live_key` is the offer and the act's key while a notice runs or has passed, and the
-- notice's own id once it is stopped, ended or acted, which frees the act for a fresh notice. It is NOT NULL, because
-- a unique key exempts NULLs and this one exists to stop two presses opening two notices for one act.
--
-- EXPAND ONLY. One new table and no change to any existing one, so the previous release never reads or writes it.
-- No function is called. `CREATE TABLE IF NOT EXISTS`, so a second run is a no-op.
CREATE TABLE IF NOT EXISTS `crowdpool_notices` (
  `id` varchar(40) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `offer_id` varchar(40) NOT NULL,
  `act` varchar(32) NOT NULL,
  `act_key` varchar(512) NOT NULL,
  `live_key` varchar(191) NOT NULL,
  `fingerprint` char(64) NOT NULL,
  `opened_by` varchar(64) NOT NULL,
  `opened_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ends_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ballot_id` varchar(64) NULL,
  `vote_outcome` varchar(16) NULL,
  `state` varchar(16) NOT NULL,
  `state_at` timestamp(3) NULL,
  `end_reason` varchar(32) NULL,
  `test` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `crowdpool_notices_live` (`live_key`),
  KEY `crowdpool_notices_offer` (`offer_id`, `opened_at`),
  KEY `crowdpool_notices_campaign` (`campaign_id`)
);
