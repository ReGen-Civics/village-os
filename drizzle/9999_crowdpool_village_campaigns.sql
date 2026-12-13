-- The village's own crowdpool campaign (crowdpool program, lane ENGINE, task ENGINE-1).
--
-- A village pools what it needs from its co-founders: each takes a lot or a seat (or none) and
-- offers parts, a role always among them, cash, equipment, land and more. The rules live in the
-- contract `shared/crowdpool/` (checkOffer, canMove, acceptAll, the tally); these tables are what
-- the server keeps so it can run them. The plan is `internal/spec/crowdpool/plan.md` section 3 in
-- the operations repository.
--
-- NUMBERED AT LANDING. `9999_` is the program's placeholder: the integrator takes the real number
-- from a fresh scan when it lands (fleet ledger 27b), and `check-migration-numbers` refuses this
-- name until then, by design.
--
-- WHERE THE NUMBERS LIVE (the 0156 doctrine). These tables hold PROMISES (what a co-founder
-- offers, what a steward agreed a thing is worth) and SCHEDULES (what falls due when). Nothing
-- here is a balance and nothing here is ever read as one: what a person HOLDS lives only in the
-- ledger (Earned Equity, through postOwed) and in money_in (invested equity and cash received).
-- A delivery row keeps the ledger key or the money_in id, never a held amount of its own.
--
-- PRIVATE BY DEFAULT. Holder names, email keys, display names and every per-offer figure are
-- read only by the offer's maker and by whoever holds `crowdpool.manage`. Public reads are the
-- contract's floored totals, never a row.
--
-- DEDUPE KEYS ARE NOT NULL. MySQL unique indexes exempt NULLs, so every column inside a UNIQUE
-- key that exists to stop a repeat is NOT NULL (interest per address, a delivery per due date).
--
-- EXPAND ONLY. Eighteen new tables and no change to any existing one, so the previous release
-- never reads or writes anything here. No function is called but CURRENT_TIMESTAMP. Every
-- statement is `CREATE TABLE IF NOT EXISTS`, so a second run, or a renumber at landing that
-- replays the file under its new name, is a no-op.

-- ── crowdpool_campaigns ──────────────────────────────────────────────────────
-- One row per campaign: the contract's `CampaignSettings` and the value table's rate. Every
-- village figure starts blank (NULL) and a blank figure fails closed (`settingsProblems`).
-- The repository writes every column on every insert, so a DEFAULT here is documentation of the
-- ruled default, and never what makes a write succeed.
CREATE TABLE IF NOT EXISTS `crowdpool_campaigns` (
  -- 'cp-' and sixteen hex characters.
  `id` varchar(40) NOT NULL,
  -- The page's address, /crowdpool/<slug>. Lowercase letters, digits and hyphens.
  `slug` varchar(80) NOT NULL,
  `title` varchar(200) NOT NULL,
  `summary` text NULL,
  -- draft, open, accepting or closed. Only `open` takes new offers.
  `status` varchar(16) NOT NULL DEFAULT 'draft',
  -- lots or seats (R10).
  `mode` varchar(8) NOT NULL DEFAULT 'seats',
  -- ISO 4217, blank until the village writes it.
  `currency` char(3) NULL,
  `value_per_seat_minor` bigint NULL,
  -- R2: default 0.
  `min_cash_per_place_minor` bigint NOT NULL DEFAULT 0,
  -- R20: default 7 (superseding R7's 3).
  `max_years` decimal(5,2) NOT NULL DEFAULT 7.00,
  -- Blank: derived from the lots' minimums or the seats (clarify Q12).
  `target_value_minor` bigint NULL,
  `target_cash_minor` bigint NULL,
  `target_seats` int NULL,
  -- R11: blank means the target itself.
  `floor_value_minor` bigint NULL,
  `floor_cash_minor` bigint NULL,
  -- R8: at least one year.
  `min_role_years` decimal(5,2) NOT NULL DEFAULT 1.00,
  -- R12: 14 days, written by the repository. NULL: no window, nothing lapses.
  `confirm_window_days` int NULL,
  -- REC-29: the days the village promises to answer an offer in. NULL: no promise.
  `answer_within_days` int NULL,
  -- The tier the public cash figures read: shortlisted or confirmed.
  `public_basis` varchar(12) NOT NULL DEFAULT 'confirmed',
  `public_floor` int NOT NULL DEFAULT 3,
  -- K11: public money figures round down to this many whole units of the currency (never below 10,000).
  `public_rounding_whole` int NOT NULL DEFAULT 10000,
  -- R29 item 7: four tallies, offered and confirmed public by default.
  `public_offered` tinyint NOT NULL DEFAULT 1,
  `public_shortlisted` tinyint NOT NULL DEFAULT 0,
  `public_confirmed` tinyint NOT NULL DEFAULT 1,
  `public_delivered` tinyint NOT NULL DEFAULT 0,
  -- REC-35: days past due before a part reads as behind. NULL: never.
  `behind_after_days` int NULL,
  -- R27, R29 item 2: first-come (the default) or steward.
  `lot_assignment` varchar(12) NOT NULL DEFAULT 'first-come',
  -- The steward's published criteria, when lots are assigned by a steward.
  `assignment_criteria` text NULL,
  -- REC-45: days members may comment on the shortlist. NULL: no window.
  `comment_window_days` int NULL,
  -- Clarify Q22: one close date, one announced extension, in the village's zone.
  `closes_on` date NULL,
  `extended_to` date NULL,
  -- R13: tokens per one whole unit of the currency, blank until the village writes it.
  `tokens_per_unit` decimal(18,6) NULL,
  -- R16: the village's own co-founder words. NULL: the platform's neutral default.
  `disclaimer` text NULL,
  -- R32: the words a person acknowledges before the crowdpool opens to them. NULL: the platform's
  -- own. Their version is a digest of the words, worked out by the server, never typed.
  `ack_text` text NULL,
  `investor_url` varchar(300) NULL,
  -- C2: "Share on the hub".
  `shared` tinyint NOT NULL DEFAULT 0,
  -- The first time it was shared, set once: a withdrawn document is told from a slug never shared.
  `first_shared_at` timestamp(3) NULL,
  `created_by` varchar(64) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `crowdpool_campaigns_slug_uq` (`slug`)
);

-- ── crowdpool_lot_categories, crowdpool_lots ─────────────────────────────────
-- R9, R23: categories each with a minimum; any lot may carry its own. Ids are the village's own
-- names made into slugs, unique inside a campaign. `place_ref` is the places registry key the
-- investor path's invitations also carry, so one inventory serves both doors. A lot that came
-- from a CSV or an agent's draft is unconfirmed until a steward confirms it, and takes no offer
-- until then.
CREATE TABLE IF NOT EXISTS `crowdpool_lot_categories` (
  `campaign_id` varchar(40) NOT NULL,
  `id` varchar(80) NOT NULL,
  `label` varchar(120) NOT NULL,
  `minimum_minor` bigint NOT NULL,
  `sort` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`campaign_id`, `id`)
);

CREATE TABLE IF NOT EXISTS `crowdpool_lots` (
  `campaign_id` varchar(40) NOT NULL,
  `id` varchar(80) NOT NULL,
  `category_id` varchar(80) NOT NULL,
  `label` varchar(120) NOT NULL,
  `minimum_minor` bigint NULL,
  `place_ref` varchar(64) NULL,
  -- hand, csv or agent-draft.
  `source` varchar(16) NOT NULL DEFAULT 'hand',
  `confirmed` tinyint NOT NULL DEFAULT 0,
  `confirmed_by` varchar(64) NULL,
  `confirmed_at` timestamp(3) NULL,
  `sort` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`campaign_id`, `id`),
  KEY `crowdpool_lots_place` (`place_ref`)
);

-- ── crowdpool_lot_leases ─────────────────────────────────────────────────────
-- R19, clarify Q16: the units a holding lease locks from claim, redemption, sending and the exit
-- sweep, while the member keeps them and every right they carry. `units` is whole token units
-- (`leaseUnitsForLot`), a lock on what the ledger holds and never a balance of its own. A lot id
-- is unique only inside its campaign, so the campaign is named beside it.
CREATE TABLE IF NOT EXISTS `crowdpool_lot_leases` (
  `id` varchar(40) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `lot_id` varchar(80) NOT NULL,
  `offer_id` varchar(40) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `units` bigint NOT NULL,
  `holds` tinyint NOT NULL DEFAULT 1,
  `started_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ended_at` timestamp(3) NULL,
  PRIMARY KEY (`id`),
  KEY `crowdpool_lot_leases_user` (`user_id`, `holds`),
  KEY `crowdpool_lot_leases_lot` (`campaign_id`, `lot_id`)
);

-- ── crowdpool_value_guides ───────────────────────────────────────────────────
-- Per-unit guides for appraised kinds, shown beside a stated value. Guides only, never a price.
CREATE TABLE IF NOT EXISTS `crowdpool_value_guides` (
  `campaign_id` varchar(40) NOT NULL,
  `kind` varchar(16) NOT NULL,
  `unit` varchar(40) NOT NULL,
  `value_per_unit_minor` bigint NOT NULL,
  PRIMARY KEY (`campaign_id`, `kind`)
);

-- ── crowdpool_needs ──────────────────────────────────────────────────────────
-- REC-11, REC-12: what the campaign asks for. "Still needed" is computed by `needFill`, never
-- stored. `wanted` is places for a role, minor units for cash, the unit's count for goods.
CREATE TABLE IF NOT EXISTS `crowdpool_needs` (
  `id` varchar(40) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `kind` varchar(16) NOT NULL,
  `label` varchar(200) NOT NULL,
  `wanted` decimal(18,2) NOT NULL,
  `unit` varchar(40) NULL,
  `due_on` date NULL,
  `role_id` varchar(64) NULL,
  `sort` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `crowdpool_needs_campaign` (`campaign_id`)
);

-- ── crowdpool_interest ───────────────────────────────────────────────────────
-- REC-03: people who asked to hear when offers open. Never an offer, never in any tally.
-- `email_key` is the address as `emailKeyOf` keeps it (trimmed, lowercase), and NOT NULL because
-- it is half of the key that makes a second ask a no-op.
CREATE TABLE IF NOT EXISTS `crowdpool_interest` (
  `id` varchar(40) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `email_key` varchar(191) NOT NULL,
  `user_id` varchar(64) NULL,
  `category_id` varchar(80) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `notified_at` timestamp(3) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `crowdpool_interest_once_uq` (`campaign_id`, `email_key`)
);

-- ── crowdpool_offers ─────────────────────────────────────────────────────────
-- One offer from a person, a household or an organisation (R1). The maker is a member
-- (`user_id`) or a Portal visitor known by their verified address (`email_key`). The state moves
-- only through `canMove` (shared/crowdpool/states.ts). `status_token_hash` is the sha256 of the
-- private status link's token; the token itself is never kept.
CREATE TABLE IF NOT EXISTS `crowdpool_offers` (
  `id` varchar(40) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `user_id` varchar(64) NULL,
  `email_key` varchar(191) NULL,
  -- person, household or organisation.
  `seat_kind` varchar(16) NOT NULL,
  -- lot, seat or none.
  `place_kind` varchar(8) NOT NULL,
  `category_id` varchar(80) NULL,
  -- JSON: up to three lot ids, first choice first.
  `preferred_lot_ids` json NULL,
  `assigned_lot_id` varchar(80) NULL,
  `state` varchar(16) NOT NULL DEFAULT 'draft',
  -- The reason a waitlist or a decline carries, and for a decline one real alternative (REC-27).
  `state_reason` text NULL,
  `state_alternative` text NULL,
  `waitlist_position` int NULL,
  `waitlisted_at` timestamp(3) NULL,
  `submitted_at` timestamp(3) NULL,
  -- R27, R29 item 2: when the offer was first sent while passing its checks. Set once, never moved.
  `committed_at` timestamp(3) NULL,
  -- When the offer first met its minimum.
  `completed_at` timestamp(3) NULL,
  `accepted_at` timestamp(3) NULL,
  `confirmed_at` timestamp(3) NULL,
  -- Clarify Q20: the co-founder agreement the person accepted, by version.
  `agreement_text_id` varchar(64) NULL,
  `agreement_text_hash` char(64) NULL,
  -- R25: tokens already held, counted toward the minimum, as a snapshot taken when sent:
  -- [{holderRef, units, decimals}], each at its token's own scale.
  `held_json` json NULL,
  -- R15: the person's own tick, unticked by default.
  `show_name` tinyint NOT NULL DEFAULT 0,
  `display_name` varchar(60) NULL,
  `status_token_hash` char(64) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `crowdpool_offers_campaign_state` (`campaign_id`, `state`),
  KEY `crowdpool_offers_user` (`user_id`),
  KEY `crowdpool_offers_email` (`email_key`),
  KEY `crowdpool_offers_status_token` (`status_token_hash`)
);

-- ── crowdpool_offer_holders ──────────────────────────────────────────────────
-- Who on the offer may hold a role. `ref` is opaque: `self` for the maker, or the offer's own local
-- ref for anybody else. `name` and `email_key` are private and never in a public read (K16: every
-- person named is a verified person before any steward move on the offer).
CREATE TABLE IF NOT EXISTS `crowdpool_offer_holders` (
  `offer_id` varchar(40) NOT NULL,
  `ref` varchar(64) NOT NULL,
  `user_id` varchar(64) NULL,
  `name` varchar(120) NULL,
  -- K16: the address a holder confirms, and when they confirmed it. The maker is verified by the
  -- account or proved address they made the offer with; everybody else confirms through an
  -- emailed link, whose token is kept only as its sha256.
  `email_key` varchar(191) NULL,
  `verified_at` timestamp(3) NULL,
  `confirm_token_hash` char(64) NULL,
  `confirm_sent_at` timestamp(3) NULL,
  `sort` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`offer_id`, `ref`),
  KEY `crowdpool_offer_holders_token` (`confirm_token_hash`),
  KEY `crowdpool_offer_holders_email` (`email_key`)
);

-- ── crowdpool_offer_parts ────────────────────────────────────────────────────
-- What is offered. Promises, never balances. A role's band is copied off its card at offer time
-- (`band_json`), so a later edit to the card never changes an offer on the table. The ids of the
-- tagged seat application or open role proposal a confirmed role became are kept (R3).
CREATE TABLE IF NOT EXISTS `crowdpool_offer_parts` (
  `offer_id` varchar(40) NOT NULL,
  `id` varchar(40) NOT NULL,
  -- role, cash, equipment, land, materials, connections, knowledge or other.
  `kind` varchar(16) NOT NULL,
  `need_id` varchar(40) NULL,
  `years` decimal(5,2) NOT NULL,
  -- The season a role's commitment starts in, when the person chose one.
  `start_season_id` varchar(64) NULL,
  -- NULL for a core part; pending, accepted or declined for one added after acceptance.
  `add_on` varchar(10) NULL,
  -- The holder who holds a role, or in a household the member bringing any other part (REC-17).
  `holder_ref` varchar(64) NULL,
  `role_id` varchar(64) NULL,
  `commitment_pct` tinyint NULL,
  `band_json` json NULL,
  `commitment_min` tinyint NULL,
  `amount_minor` bigint NULL,
  -- JSON: [{dueOn, amountMinor}], the dates the person proposes (clarify Q21).
  `instalments_json` json NULL,
  -- give or lend.
  `goods_mode` varchar(8) NULL,
  `quantity` decimal(14,2) NULL,
  `unit` varchar(40) NULL,
  `stated_value_minor` bigint NULL,
  `agreed_value_minor` bigint NULL,
  `agreed_by` varchar(64) NULL,
  `agreed_at` timestamp(3) NULL,
  -- K18: the second holder whose key an agreed value needed, never the one who proposed it.
  `agreed_second_key_by` varchar(64) NULL,
  -- K10: a steward's value above what the contract computes waits for a second holder's key.
  `agreed_pending_minor` bigint NULL,
  `agreed_pending_by` varchar(64) NULL,
  `application_id` varchar(40) NULL,
  `open_proposal_id` varchar(24) NULL,
  `sort` int NOT NULL DEFAULT 0,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`offer_id`, `id`)
);

-- ── crowdpool_deliveries ─────────────────────────────────────────────────────
-- A part's schedule over the years. `value_minor` is the scheduled share of the promise;
-- `token_units` is what is OWED, issued only through the ledger (`posting_key`) or money_in
-- (`money_in_id`). One row per part per due date: the unique key makes a re-run of the schedule
-- a no-op. The second key is never the recorder (REC-38).
CREATE TABLE IF NOT EXISTS `crowdpool_deliveries` (
  `id` varchar(40) NOT NULL,
  `offer_id` varchar(40) NOT NULL,
  `part_id` varchar(40) NOT NULL,
  `due_on` date NOT NULL,
  `value_minor` bigint NOT NULL,
  -- The day the cash (or the thing) actually arrived, which a steward may record later (R24: tokens
  -- count from the day the cash arrived, never the day it was written down).
  `received_on` date NULL,
  `said_at` timestamp(3) NULL,
  `confirmed_at` timestamp(3) NULL,
  `confirmed_by` varchar(64) NULL,
  `second_key_by` varchar(64) NULL,
  `paused_at` timestamp(3) NULL,
  `token_slug` varchar(40) NULL,
  `token_units` bigint NULL,
  -- JSON: the holds on it, e.g. ["legal-ruling", "money-in-unbuilt"].
  `holds_json` json NULL,
  `posting_key` varchar(191) NULL,
  `money_in_id` varchar(64) NULL,
  `issued_at` timestamp(3) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `crowdpool_deliveries_due_uq` (`offer_id`, `part_id`, `due_on`)
);

-- ── crowdpool_offer_events ───────────────────────────────────────────────────
-- REC-46: each offer's timestamped log. APPEND ONLY. Names a role ("steward", "the person"),
-- never a stranger's name.
CREATE TABLE IF NOT EXISTS `crowdpool_offer_events` (
  `id` varchar(40) NOT NULL,
  `offer_id` varchar(40) NOT NULL,
  `part_id` varchar(40) NULL,
  `kind` varchar(32) NOT NULL,
  `from_state` varchar(16) NULL,
  `to_state` varchar(16) NULL,
  `actor_role` varchar(120) NULL,
  `note` text NULL,
  `at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `crowdpool_offer_events_offer` (`offer_id`, `at`)
);

-- ── crowdpool_agreements ─────────────────────────────────────────────────────
-- Clarify Q20: the co-founder agreement a person accepts when they confirm, one row per version.
-- APPEND ONLY: a new wording is a new version, and every version anybody confirmed stays
-- readable. `content_hash` is the sha256 the server computes over the version's words.
CREATE TABLE IF NOT EXISTS `crowdpool_agreements` (
  `id` varchar(64) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `version` int NOT NULL,
  `title` varchar(200) NOT NULL,
  `body` text NOT NULL,
  `content_hash` char(64) NOT NULL,
  `created_by` varchar(64) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `crowdpool_agreements_version_uq` (`campaign_id`, `version`)
);

-- ── crowdpool_acknowledgements ──────────────────────────────────────────────
-- R32: a person acknowledged that the crowdpool is a co-founder opportunity, never an investment with
-- passive upside, before it opened to them. One row per person per version of the words: `person_ref`
-- is `user:<id>` for a member or `addr:<email key>` for a Portal visitor known by a proved address,
-- and it is NOT NULL because it is half of the key that makes a second press a no-op.
CREATE TABLE IF NOT EXISTS `crowdpool_acknowledgements` (
  `id` varchar(40) NOT NULL,
  `person_ref` varchar(191) NOT NULL,
  `user_id` varchar(64) NULL,
  `email_key` varchar(191) NULL,
  `text_version` varchar(64) NOT NULL,
  `campaign_id` varchar(40) NULL,
  `at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `crowdpool_acknowledgements_once_uq` (`person_ref`, `text_version`),
  KEY `crowdpool_acknowledgements_user` (`user_id`),
  KEY `crowdpool_acknowledgements_email` (`email_key`)
);

-- ── crowdpool_approvals ──────────────────────────────────────────────────────
-- R33: the village records that its approvals are in place before a campaign opens for offers. APPEND
-- ONLY: the latest row is the record in force, and the rows before it are its log. Recorded only by
-- whoever holds `crowdpool.manage`.
CREATE TABLE IF NOT EXISTS `crowdpool_approvals` (
  `id` varchar(40) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `recorded_by` varchar(64) NOT NULL,
  `recorded_at` timestamp(3) NOT NULL,
  `note` text NOT NULL,
  PRIMARY KEY (`id`),
  KEY `crowdpool_approvals_campaign` (`campaign_id`, `recorded_at`)
);

-- ── crowdpool_token_carry ────────────────────────────────────────────────────
-- Lane FLOW's exact carry per person per campaign per rate (contract v1.2.2, `tokensWithCarry`):
-- two running totals, the value paid in and the units issued for it, so no fraction of a token is
-- ever floored away and none is issued twice. `rate_key` is `carryRateKey(rate)`. Totals of
-- issuance, never a balance: what a person holds is the ledger's.
CREATE TABLE IF NOT EXISTS `crowdpool_token_carry` (
  `campaign_id` varchar(40) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `rate_key` bigint NOT NULL,
  `paid_minor` bigint NOT NULL DEFAULT 0,
  `issued_units` bigint NOT NULL DEFAULT 0,
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`campaign_id`, `user_id`, `rate_key`)
);

-- ── crowdpool_public_snapshots ───────────────────────────────────────────────
-- K11: what the public reads of a campaign's figures, taken once per day in the village's zone, so
-- reading before and after one change cannot give that one offer's value. One row per campaign,
-- replaced by the next day's. Derived and public by construction; stewards read live figures.
CREATE TABLE IF NOT EXISTS `crowdpool_public_snapshots` (
  `campaign_id` varchar(40) NOT NULL,
  `day` date NOT NULL,
  `body` json NOT NULL,
  `taken_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`campaign_id`)
);

-- ── crowdpool_updates ────────────────────────────────────────────────────────
-- REC-37: news the stewards post to co-founders, on a rhythm.
CREATE TABLE IF NOT EXISTS `crowdpool_updates` (
  `id` varchar(40) NOT NULL,
  `campaign_id` varchar(40) NOT NULL,
  `title` varchar(200) NOT NULL,
  `body` text NOT NULL,
  `posted_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `posted_by` varchar(64) NULL,
  PRIMARY KEY (`id`),
  KEY `crowdpool_updates_campaign` (`campaign_id`, `posted_at`)
);
