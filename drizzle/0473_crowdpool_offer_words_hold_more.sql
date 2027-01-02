-- 0473: what a person brings to a crowdpool, in their own words, holds 160 characters.
--
-- Found on the first live TEST offer (Amora, 17 Dec 2026): know-how written out ("permaculture design, water and
-- soil restoration") was cut to 40 characters when it saved, and the steward valued a sentence with its end missing.
-- The builder's field and the route hold the same number (`OFFER_WORDS_MAX`, shared/crowdpoolRoutes.ts).
--
-- A wider column is an expansion: the previous release reads and writes it as it did, 40 characters at most. NULL
-- stays allowed (a role and cash have no such words).
ALTER TABLE `crowdpool_offer_parts`
  MODIFY COLUMN `unit` varchar(160) NULL;
