-- 9999 (number taken at landing): money in, recorded once, and units a lease can lock.
--
-- WHY. Cash and goods a person brings to the village earn the village's equity
-- token once the person has confirmed the exact record and a sign-off holder
-- who is neither the person nor the recorder has signed it off (voice-from-money
-- E1, E2; investor path R2). Nothing in this file issues anything: it adds the
-- record that issuance reads, and the ledger refuses an issuing posting that no
-- signed-off record backs (server/lib/ledger.ts, the money-in law).
--
-- ONE TOKEN (crowdpool ruling R18, 2026-12-12). There is no second equity
-- token. A record issues the village's own equity token (`earned-equity`,
-- 0266, renamed per village in Admin then Tokens), and HOW the units were got
-- is the ledger row's `source`: `investment` for the investor path,
-- `crowdpool_cash` and `crowdpool_goods` for a co-founder's crowdpool gifts.
-- `token_slug` is stored so the record says what it issues in words a reader
-- can check against the posting; the server writes only `earned-equity`.
--
-- money_in, one row per contribution received:
--   kind            'investment' (investor path) or 'contribution' (crowdpool)
--   form            'cash' or 'goods'. Cash on the crowdpool path is HELD while
--                   the village's legal switch is off (R5), counted from
--                   `received_on` (R24)
--   dedupe_key      `<channel>:<receipt>`: one receipt backs one record (E3,
--                   E5). NOT NULL because MySQL unique keys exempt NULLs. A
--                   record that ends without standing (disowned, declined,
--                   reversed) has its key rewritten to `ended:<id>`, which
--                   frees the receipt for a corrected record
--   units           the record's own units, floored, frozen when it is
--                   recorded (the crowdpool contract's `tokenUnitsFor`); the
--                   person confirms this
--   issued_units    what actually posted: the contract's `tokensWithCarry` over
--                   the person's carry at this record's rate (adversary finding
--                   1; coordinator ruling K22). Written in the issue's own
--                   transaction, and the ledger refuses any other amount
--   delivery_ref    the crowdpool delivery a record stands behind, when one does:
--                   its dedupe key is then the delivery's own, whatever the channel
--   rate_snapshot   the rate and scales the units were computed at, as text
--   fingerprint     sha-256 of the issuing fields: the person confirms THIS
--   status          awaiting_holder_yes, awaiting_signoff, in_notice, held,
--                   signed_off, issued, reversed, disowned, declined
--   notice_ends_at  when a record in its seven-day member notice may go on
--                   (the recorder signed it off as the only holder, or nobody
--                   signed in seven days); a village vote can stop it first
--   debt_units      what a reversed record still owes back (K17): when its
--                   reversal could take only the person's free units, the rest
--                   stands here, the lock standing, and later units above the
--                   account's locks pay it down. 0 for every other record
--   written_off_*   a debt two stewards wrote off with a note (K24): only so
--                   may a remainder go. writeoff_first_* is the first steward's
--                   press, waiting for a second, different person's (K26 keys)
--   voice_*         cash only (R36): voice_basis_minor is the value in the
--                   currency Voice is scaled in when the cash came in another
--                   (X6); voice_posting_key is the one Voice key, fixed at
--                   record; voice_minor what it earns, worked out when its units
--                   issue; voice_status none, zero, held (unsigned, II.18),
--                   issued or reversed. K25: voice_currency, the basis and,
--                   when a model was saved, voice_price (its voicePerUnit and the
--                   cash percent) are frozen at recording, and voice_ref keeps the
--                   X6 reference rate the basis was checked against. A record
--                   recorded before any model, whose first model counts in
--                   another currency, has its basis restated by two stewards
--                   (voice_restated_*), and keeps both bases. restate_first_* is
--                   the first steward's press and value, waiting for a second,
--                   different person's press at the same value (K26 keys)
--   posting_key     the one ledger idempotency key the record issues under,
--                   fixed when it is recorded. The ledger finds the record by
--                   this key and refuses an issuing posting under any other
--
-- money_in_carry, the crowdpool contract's carry (K22, K23): one row per person,
-- token, currency, exact rate (`carryRateKey`, "803/50" for 16.06) and campaign
-- (the id in a `campaign:<id>` earmark, empty outside a campaign), holding
-- two running totals, the value paid in and the units issued against it. Each
-- issue posts the floor of ALL the value at that rate less what already issued,
-- so a person holds exactly the floor of their total. A reversal takes its own
-- value and units back off its row. A fraction never pools across rates,
-- currencies or campaigns: a carry belongs to one rate in one campaign, as
-- FLOW's does, so a campaign's owed units equal what money in issues for it.
--
-- unit_lock_backing, which money-in records back a lock. Only the reversal of a
-- record that backs a lock may take that lock's units, and it releases the lock
-- in the same transaction (coordinator ruling K6, adversary findings 2 and 7).
--
-- unit_locks, units a member holds that may not leave their account while the
-- lock stands (R19: the units backing a lease are not claimed across, redeemed,
-- sent or taken at exit). The ledger reads the active sum on every debit of a
-- non-faucet account and refuses one that would cut into it. A lock is
-- released by stamping `released_at`; the row stays as the record.
--   lock_ref        the caller's occurrence (for a lease, `lease:<id>`), stored
--                   in one canonical form (NFKC, trimmed, case-folded); UNIQUE,
--                   so a retried lock is the same lock
--   released_by     who released it, or `reversal:<record>` when the
--                   reversal of a backing record took its units
--
-- EXPAND, NEVER CONTRACT. Four new tables, no change to any existing one, no
-- function call, no backfill. Both statements are IF NOT EXISTS, so a second
-- run is a no-op (server/moneyIn.migration.test.ts runs it twice).

CREATE TABLE IF NOT EXISTS `money_in` (
  `id` varchar(36) NOT NULL,
  `kind` varchar(24) NOT NULL,
  `form` varchar(16) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `amount_minor` bigint NOT NULL,
  `currency` char(3) NOT NULL,
  `channel` varchar(16) NOT NULL,
  `receipt_ref` varchar(120) NOT NULL,
  `dedupe_key` varchar(160) NOT NULL,
  `agreement_ref` varchar(200) NULL,
  `earmark` varchar(128) NOT NULL DEFAULT '',
  `commitment_id` varchar(64) NULL,
  `delivery_ref` varchar(100) NULL,
  `received_on` date NOT NULL,
  `token_slug` varchar(32) NOT NULL,
  `units` bigint NOT NULL,
  `issued_units` bigint NULL,
  `debt_units` bigint NOT NULL DEFAULT 0,
  `written_off_units` bigint NOT NULL DEFAULT 0,
  `written_off_by` varchar(140) NULL,
  `written_off_note` text NULL,
  `written_off_at` datetime NULL,
  `writeoff_first_by` varchar(64) NULL,
  `writeoff_first_keys` text NULL,
  `writeoff_first_note` text NULL,
  `writeoff_first_at` datetime NULL,
  `rate_snapshot` text NOT NULL,
  `fingerprint` char(64) NOT NULL,
  `status` varchar(24) NOT NULL,
  `recorded_by` varchar(64) NOT NULL,
  `recorded_at` datetime NOT NULL,
  `confirmed_at` datetime NULL,
  `signed_by` varchar(64) NULL,
  `signed_at` datetime NULL,
  `posting_key` varchar(191) NOT NULL,
  `voice_basis_minor` bigint NULL,
  `voice_posting_key` varchar(191) NOT NULL,
  `voice_minor` bigint NULL,
  `voice_status` varchar(16) NOT NULL DEFAULT 'none',
  `voice_rate_snapshot` text NULL,
  `voice_issued_at` datetime NULL,
  `voice_currency` char(3) NULL,
  `voice_price` text NULL,
  `voice_ref` text NULL,
  `voice_restated_basis_minor` bigint NULL,
  `voice_restated_currency` char(3) NULL,
  `voice_restated_ref` text NULL,
  `voice_restated_by` varchar(140) NULL,
  `voice_restated_at` datetime NULL,
  `restate_first_by` varchar(64) NULL,
  `restate_first_keys` text NULL,
  `restate_first_basis_minor` bigint NULL,
  `restate_first_at` datetime NULL,
  `notice_ends_at` datetime NULL,
  `issued_at` datetime NULL,
  `ended_at` datetime NULL,
  `ended_by` varchar(64) NULL,
  `end_reason` text NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `money_in_dedupe` (`dedupe_key`),
  UNIQUE KEY `money_in_posting` (`posting_key`),
  UNIQUE KEY `money_in_voice_posting` (`voice_posting_key`),
  KEY `money_in_voice_status` (`voice_status`),
  KEY `money_in_user` (`user_id`),
  KEY `money_in_status` (`status`)
);

CREATE TABLE IF NOT EXISTS `unit_locks` (
  `id` varchar(36) NOT NULL,
  `lock_ref` varchar(160) NOT NULL,
  `account_id` varchar(80) NOT NULL,
  `token_type` varchar(32) NOT NULL,
  `units` bigint NOT NULL,
  `reason` varchar(200) NOT NULL DEFAULT '',
  `locked_by` varchar(64) NOT NULL,
  `locked_at` datetime NOT NULL,
  `released_at` datetime NULL,
  `released_by` varchar(200) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unit_locks_ref` (`lock_ref`),
  KEY `unit_locks_account` (`account_id`, `token_type`)
);

CREATE TABLE IF NOT EXISTS `unit_lock_backing` (
  `lock_id` varchar(36) NOT NULL,
  `record_id` varchar(36) NOT NULL,
  PRIMARY KEY (`lock_id`, `record_id`),
  KEY `unit_lock_backing_record` (`record_id`)
);

CREATE TABLE IF NOT EXISTS `money_in_carry` (
  `user_id` varchar(64) NOT NULL,
  `token_slug` varchar(32) NOT NULL,
  `currency` char(3) NOT NULL,
  `rate_key` varchar(80) NOT NULL,
  `campaign_id` varchar(128) NOT NULL DEFAULT '',
  `paid_minor` bigint NOT NULL DEFAULT 0,
  `issued_units` bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (`user_id`, `token_slug`, `currency`, `rate_key`, `campaign_id`)
);
