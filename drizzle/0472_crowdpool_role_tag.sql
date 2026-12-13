-- 0472 (taken at landing; written as 9999_ until then): a role offered in a crowdpool carries the
-- crowdpooling tag, and a village marks which of its roles take crowdpool offers.
--
-- WHAT THIS IS FOR.
-- Rye, 12 Dec 2026 (crowdpool program R3): "there is only 1 role system and
-- one crowdpooling system and the crowdpooling points to the roles and using
-- the same application process but just tagged as crowdpooling". So a role a
-- co-founder offers is an ordinary seat application (0257), or an ordinary
-- open role proposal (0305) for somebody with no account, adopted through the
-- same doors as any other, and these columns only say that it came through
-- the crowdpool (server/lib/crowdpoolRoles.ts).
--
--   seat_applications.tag          'crowdpooling', or NULL for every other
--                                  application, which is the honest answer
--                                  for all of them.
--   seat_applications.tag_terms    the crowdpool commitment the village
--                                  adopts with it: campaign, offer and part
--                                  ids, the commitment in percent (tens,
--                                  never hours) and the years. Ids and
--                                  numbers only, never a person's words, so
--                                  erasing the member's words leaves it.
--                                  Written with the row and never updated, as
--                                  `settings_json` is. The season turn reads
--                                  it to open the ready renewal (K2): nothing
--                                  extends a seat by itself (III.4).
--   open_role_proposals.tag        the same tag on a proposal from somebody
--   open_role_proposals.tag_terms  with no account; the application written
--                                  when it is adopted carries both on.
--   org_roles.crowdpool_listed     1 when the village lists this role in the
--                                  crowdpool's role library. NULL or 0: it
--                                  is not offered there. A role must also be
--                                  listed (0362) to show.
--
-- The index serves the season turn's one read: tagged applications by status.
--
-- EXPAND ONLY, AND THE ROLLBACK HOLDS.
-- Five nullable columns with no default, and one non-unique index, on tables
-- whose writers name their own columns in raw SQL (`insertApplication`,
-- `insertOpenProposal`, `createOrgRole`, `updateOrgRole`, the draft apply
-- path, the examples seed). The previous release names none of them, so it
-- keeps reading and writing all three tables unchanged if it is put back over
-- a migrated database.

ALTER TABLE `seat_applications`
  ADD COLUMN `tag` varchar(24) NULL,
  ADD COLUMN `tag_terms` json NULL,
  ADD KEY `seat_applications_tag_idx` (`tag`, `status`);

ALTER TABLE `open_role_proposals`
  ADD COLUMN `tag` varchar(24) NULL,
  ADD COLUMN `tag_terms` json NULL;

ALTER TABLE `org_roles`
  ADD COLUMN `crowdpool_listed` tinyint(1) NULL;
