-- 0459: a verified visitor fills out the same profile a member does (the lead, 7 Dec 2026: "in the profile
-- section just like other members", and Human Design and Gene Keys "open for visitor accounts as well").
--
-- THE CONTRACT IS shared/visitorLook.ts; the SQL is server/repos/visitorLooks.ts, and the routes sit in
-- server/routes/visitorLook.ts.
--
-- A visitor is still NOT an account (0434). Nothing here makes a users row, and nothing a visitor writes
-- here gives a seat, a vote, a stage or a power. A promotion copies it into the member's own records
-- (player_characters, users.bio, character_portraits, member_gene_keys) at the moment of joining.
--
-- `portal_visitor_looks`, one row per verified address that saved anything:
--   id               `pvl-` and 20 hex characters
--   email_key        the address, trimmed and lowercased, as on `portal_entries` and `portal_visitors`
--   bio              a few words about them, or NULL
--   photo            a file `stampedName` minted on the uploads volume (`portrait-` prefix), or NULL
--   characters       up to five { archetypeKey, presentation, tone }, the first leads, or NULL
--   gk_chart         the Gene Keys chart as member_gene_keys keeps it (0272): the 26 activations, read
--                    in the visitor's own browser. NO BIRTH DATE, TIME OR PLACE, here or anywhere.
--   gk_profile, gk_hd_type, gk_hd_authority, gk_source, gk_calc_version
--                    what member_gene_keys keeps beside its chart
--   gk_sun, gk_moon, gk_rising   the three signs, 0 to 11, or NULL (as 0309)
--   gk_saved_at      when the chart was saved, or NULL
--   created_at, updated_at       from Node's clock
--
-- PRIVATE, ALL OF IT. Read by the visitor themselves and by nobody else: no public read path exists for
-- a visitor. Removed with the visit when the visitor deletes their data or an admin forgets the address
-- (server/lib/forgetVisitorAddress.ts), and the photo's file with it.
--
-- EXPAND ONLY. A new table the previous release never reads.
CREATE TABLE IF NOT EXISTS `portal_visitor_looks` (
  `id` varchar(32) NOT NULL,
  `email_key` varchar(320) NOT NULL,
  `bio` text NULL,
  `photo` varchar(160) NULL,
  `characters` json NULL,
  `gk_chart` text NULL,
  `gk_profile` varchar(3) NULL,
  `gk_hd_type` varchar(32) NULL,
  `gk_hd_authority` varchar(32) NULL,
  `gk_source` varchar(8) NULL,
  `gk_calc_version` smallint NULL,
  `gk_sun` tinyint NULL,
  `gk_moon` tinyint NULL,
  `gk_rising` tinyint NULL,
  `gk_saved_at` timestamp(3) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `portal_visitor_looks_email` (`email_key`(191))
);
