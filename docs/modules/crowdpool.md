# Module contract: Crowdpool

Provenance: platform

> As-built, written with the code it describes: the hub bridge in round 5 (lane CP), the
> village's own campaign by the crowdpool program's lane ENGINE (12 Dec 2026). Where this file
> and the code disagree, **the code wins**; fix the file.

**One module, two modes, registry id `crowdpool`, shipping OFF.** The main mode is the
village's OWN campaign: co-founders offer what they bring, a role always among cash,
equipment, land, materials, connections and knowledge, take a lot or a seat, and earn the
village's tokens as each part is delivered, never on pledge. Stewards answer each offer and
accept the shortlist. The second mode is the read-only hub bridge below, for a village whose
campaign lives on the hub. Crowdpooling is for people joining as co-founders; anyone
investing uses the investor route.

The rules live in ONE place, the contract `shared/crowdpool/` (types and pure functions:
`checkOffer`, `canMove`, `acceptAll`, the tally, the tokens' routes, the share document). The
member page, the server, the Store room and the share document all call it, so a figure is
never computed two ways and a refusal the server sends is the refusal the page already showed.

## The village's own campaign

### The store

One migration, `drizzle/0471_crowdpool_village_campaigns.sql` (numbered at landing), eighteen
tables, expand only. They hold PROMISES (what a co-founder offers, what a steward agreed a
thing is worth) and SCHEDULES (what falls due when), never a balance: what a person holds lives
only in the ledger and in `money_in`. All SQL is in `server/repos/crowdpool.ts` (campaigns,
lots, needs, interest, agreement versions, updates) and `server/repos/crowdpoolOffers.ts`
(offers, holders, parts, the log, delivered read from confirmed delivery rows, and
`forgetCrowdpoolPerson`). K38 and K39 e: a confirmed delivery whose money_in record was reversed, declined
or disowned counts in no delivered figure, admin or public. Lane FLOW marks it by writing the hold
`reversed`, `declined` or `disowned` into its
`holds_json` (K36 c), and the store leaves a row so marked out of the part's `deliveredMinor`
(`deliveryCounts`), on which the Delivered tally and every delivered value are built. It stays
confirmed, and FLOW keeps it out of the chase.

- A campaign reads back as the contract's `CampaignSettings` plus `ValueTable` (contract v1.2),
  so a route runs the contract on exactly what is stored. `settings.lots` holds every lot with
  its `source` and `confirmed` flag; the contract reads only confirmed ones (`liveLots`), so a
  lot from a CSV or the founder's own agent is a draft until a steward confirms it (R23).
  `settings.approvals` is the latest row of `crowdpool_approvals` (R33): with none, no offer is
  taken. No token scale is stored: each held-units snapshot carries its own decimals.
- The token rate is exact (contract v1.2.4): a decimal of up to six places in `tokens_per_unit`,
  read back as typed (16.06 is 803/50), or a fraction in `tokens_per_unit_numerator` and
  `tokens_per_unit_denominator` for a rate no decimal holds (5 tokens per 7 units). When both
  halves are set they are the rate. A steward's body sends `tokensPerUnit` as either form; a
  decimal with more places, a zero, a negative or a malformed fraction is refused.
- `crowdpool_token_carry` is lane FLOW's exact carry (`tokensWithCarry`): per campaign, person and
  rate (`rate_key` is `carryRateKey(rate)`, the reduced fraction such as "803/50"), two running
  totals, the value paid in and the units issued for it, so no token is ever issued above or
  below the exact amount.
- `crowdpool_acknowledgements` (R32) keeps one row per person per version of the words a person
  acknowledges before the crowdpool opens to them; the version is a digest of the words.
- `first_shared_at` is stamped the first time the share switch goes on, and `received_on` on a
  delivery is the day the cash arrived (R24), which a steward may record later.
- An offer reads back as the contract's `Offer`. A move is compare-and-set on the state the
  caller read, so two presses on one offer land once. `committed_at` (its place in line for
  first come, first served) and the other set-once stamps never move once written.
- `crowdpool_offer_events` is each offer's append-only log. It names a role ("the person",
  "steward", "the village"), never a stranger.
- `crowdpool_agreements` keeps every version of the co-founder agreement; a confirmation
  records the version's id and the sha256 of its words.

### The routes, and who may call each

Every path sits under `/api/crowdpool` or `/api/admin/crowdpool`, which server/index.ts mounts
behind `requireModule("crowdpool")`: 404 while the module is off. Answers are CODES, never
English: the contract's `RefusalCode`, `AcceptAllCode` and `canMove` codes, plus
`CROWDPOOL_ROUTE_CODES` (server/routes/crowdpoolVillage.ts) and `CROWDPOOL_ADMIN_CODES`
(server/routes/crowdpoolAdmin.ts), each a union the client keys its words by.

The co-founder's routes (server/routes/crowdpoolVillage.ts). A READ passes the village's
visitor gate first (server/lib/entrance.ts): no crowdpool path is in `OPEN_APIS`, so while
`entrance.required` is on, a stranger is refused 401 before a handler runs (R29 item 6: the
gate stays; strangers read the ask on the hub through the share switch). A WRITE asks who is
writing: a signed-in member, or a Portal visitor by the address they PROVED with a code. An
offer belongs to the account or the proved address that made it, and to nobody else; the same
404 answers "absent" and "not yours".

| Route | Who | What decides |
|---|---|---|
| `GET /api/crowdpool/village` | past the visitor gate | every campaign that is not a draft: slug, title, status |
| `GET /api/crowdpool/village/:slug` | past the visitor gate | `buildShareDoc`, the same projection the hub receives (only the public tallies, R29 item 7; confirmed lots; no cash need; names only by their own tick once confirmed), plus the settings and value table the builder runs `checkOffer` on (confirmed lots only; the approvals record without its author or words), the village's zone and the last update |
| `GET /api/crowdpool/village/:slug/acknowledgement` | past the visitor gate | `needsAcknowledgement` for the words in force (R32), and `known`: whether the server knows the reader, by account or by an address they proved (K66) |
| `POST /api/crowdpool/village/:slug/acknowledgement` | a member or a proved visitor | records the version the press names, once |
| `GET /api/crowdpool/village/:slug/roles` | past the visitor gate | lane ROLES' library read (503 until wired), listing only the roles an offer may name (W5: never one opening soon or a future venture, the same cards Send accepts), each with its card's band shown whatever `show_pay_ranges` says: marking a role for the crowdpool publishes its value (K29) |
| `GET /api/crowdpool/village/:slug/agreement` | past the visitor gate | the agreement version in force |
| `GET /api/crowdpool/village/:slug/mine` | a member or a proved visitor | their own offers only |
| `GET /api/crowdpool/village/:slug/named` | a member or a proved visitor | REC-17: the sent offers somebody else made that name them as a holder (by account, or by a confirmed address, compared exactly), each with only their own parts and those parts' deliveries, the money-in fingerprint they say yes to among them; never the maker's other parts, the other holders or an address |
| `POST /api/crowdpool/village/:slug/interest` | a member or a proved visitor | their own address, once per campaign; bounded |
| `POST /api/crowdpool/village/:slug/offers` | a member or a proved visitor | a draft; `checkOffer`'s answer comes back; at most five live offers per maker per campaign; bounded |
| `GET, PUT /api/crowdpool/offers/:id` | its maker | `canEditCore`; once sent, an edit that fails `checkOffer` is refused. R42 ("New place in line"): a sent offer's edit takes its place in line from the contract's `commitAfterEdit`, stored in the same update as the edit: the same category, a cheaper one or leaving every category keeps it; a dearer category, or entering one again, takes a new place from now |
| `POST /api/crowdpool/offers/:id/submit` | its maker | `canMove`, and `checkOffer` must pass on what is stored |
| `POST /api/crowdpool/offers/:id/withdraw` | its maker | `canMove(..., "person")`: on their own until they confirm |
| `POST /api/crowdpool/offers/:id/add-ons` | its maker, once accepted | the part waits for its own answer |
| `POST /api/crowdpool/offers/:id/confirm` | its maker | `canMove`, `lapseDue`, the agreement's id and hash, and K35's `valueVersion`: 400 `BAD_BODY` without it, 409 `OFFER_CHANGED` when the values moved since the person read them; then K36's `shortlistCheck` on the offer as it stands: 409 `HOLDER_UNVERIFIED` (`holders`), `VALUE_ABOVE_CAP`, `BAD_PART` or `VALUE_NOT_AGREED` (`parts`), or `VALUE_BELOW_MINIMUM` |
| `PUT /api/crowdpool/offers/:id/show-name` | its maker | the contract's `nameVerdict` (K28): a refused name answers `NAME_NOT_PUBLISHABLE` with its `reason` (`EMPTY`, `HIDDEN_CHARACTER`, `CONTACT_DETAIL`, `MIXED_SCRIPT`) |
| `POST /api/crowdpool/holders/confirm` | whoever holds a holder's link, signed in or not | K16: the token's sha256 confirms that holder's address, once; bounded by the caller. Mounted BEFORE the module's gate (a holder may have no account), so it reads the lifecycle itself: off and preview answer 404 |
| `GET /api/crowdpool/status/:token` | whoever holds the private link | the token's sha256; bounded by the CALLER's address, never by the token, so guessing buys nothing |

**A TEST campaign (K46, under R53).** Until a staging site exists, the crowdpool is tried on the live village inside a
campaign marked TEST. The mark lives in ENGINE's own app_config documents, one per campaign
(`crowdpool-test-campaign:<id>`, `testMarkKey`), so no migration is needed; every campaign read merges it into
`CampaignRecord.test` and `settings.test` (the contract's field from v1.2.14), read from the table every time and never
from a cache (`readTestMark`; the contract's `isTestCampaign(settings)` reads the merged field). The settings write takes `test`: the mark changes
only while the campaign holds no offer (any offer row ever made), under the campaign row's exclusive lock
(`setTestMark`), and every offer is made under that row's shared lock (`insertOffer`), so neither slips past the other;
once an offer exists either change answers 409 `TEST_MARK_LOCKED`. A TEST campaign is never shared to the hub
(`shareCampaignIf`, under the row's lock: 409 `TEST_NOT_SHARED`, and a shared campaign is never marked). The room's
reads and the member's (the campaign page, the list, the maker's and the holder's views) carry `test: true` for the
banner. `POST /api/admin/crowdpool/campaigns/:id/remove-test` with `{ confirm: "<slug>" }` (`crowdpool.manage` and
the admin's `operator.recover`) removes it whole: refused unless it is marked (`NOT_A_TEST_CAMPAIGN`), the slug typed
back (`CONFIRM_MISMATCH`), and lanes FLOW's and ECON's seams wired (`TEST_REMOVAL_UNWIRED`). Then it is ONE
transaction under the campaign row's lock (`removeTestCampaign`): ENGINE and then each lane's seam, on that same
connection, say what of it reached a ledger (`TEST_REACHED_LEDGER` with `what`: ENGINE's issued deliveries and token
carry, FLOW's and ECON's own), and on any answer nothing is removed; then each lane removes its own
(`TestCampaignSeam.remove`), and ENGINE its offers and everything under them, lots, categories, guides, needs, interest,
agreements, acknowledgements, approvals, updates, the campaign, the mark last. A lane that throws rolls it all back;
a lost database race anywhere in it (a deadlock, a lock wait, MariaDB's `ER_CHECKREAD`) answers `TEST_REMOVAL_BUSY`
(ask again). Each lane is handed the campaign's offer and delivery ids, and works on ENGINE's connection: the
composition wires FLOW's `flowTestCampaignSeam` and ECON's `moneyInLedgerReachOfCampaign` and
`removeCampaignMoneyIn` as they are.
The answer counts `{ offers, lots, deliveries, letters, jobs, moneyIn }`, and `test-campaign-removed` is told.

**Nothing lands after a removal (K47, ADV's T4 on K46).** The removal takes the campaign row exclusively before it
deletes anything, so a person's write that takes the same row's shared lock first lands wholly before it (and is
removed with the rest) or wholly after it. Making an offer, saving an edit, sending, and sending an add-on each run as
ONE transaction (`underCampaignLock`): the campaign row's shared lock, then the offer row's, both read again once
granted, then every row the door writes, its history event included. A campaign gone by then answers 404
`CAMPAIGN_GONE`, an offer gone 404 `OFFER_GONE`, and nothing is written; an offer removed after its write committed
answers the same 404 when the door reads it back, never a 500. K48 does the same for every other door that writes
under a campaign: the person's confirm (its event, and each role tag's link and event), withdrawal (which also ends the
offer's member notices), name choice and holder's link, the acknowledgement and the interest (campaign rows, under the
campaign's lock alone), and the stewards' move, lot, value, add-on answer, freed place and each offer of accept all. A
steward's door answers `CAMPAIGN_GONE` / `OFFER_GONE` too (both in `CROWDPOOL_ADMIN_CODES`), and a steward's view
after a write reads the offer again and answers the same 404 when it went.

**One lock order, and a lost race asked again (K50, the review of the locks).** Every door takes its rows in one order:
the campaign, the offer, its parts, its holders, its deliveries, its events. A delivery's press reads its offer before
its transaction opens (a delivery's offer never changes) and locks the offer first; a TEST campaign's removal locks
its offers right after the campaign row, before any of their children. `underCampaignLock` runs its transaction
again, three tries in all, when it lost a race (a deadlock, MariaDB's `ER_CHECKREAD`), so no door answers
a 503 alone. The person's yes moves the offer and writes its event in that one transaction. Accept all is ONE
transaction under the campaign row's EXCLUSIVE lock: it reads the campaign, its offers and each own offer's notice
again there, and accepts everybody in its set or nobody (`PREVIEW_STALE`); a campaign gone meanwhile is
`CAMPAIGN_GONE`, never a 200 with nobody in it, and the room counts the people it emailed from the answer.

**A steward's press checks what it writes, under the lock (K52, the second review of the locks).** Every steward press
that writes on a campaign's offers or lots (a move, the lot press, a freed place, a value, accept all, the lot table, the
CSV import) takes the campaign row EXCLUSIVELY, always, and runs its whole check again inside on the campaign, the offer
and its rivals read there (`stewardPress`: one check a press, for the quick answer before the lock and the real one
inside). No press decides its lock, or skips a check, from what it read before, so three stewards at once never give
one lot to two offers and a person's edit while a press waits is judged as edited. A person's own presses keep the
shared lock. The lot table judges `LOT_HELD` inside the lock that replaces it, so a lot an offer holds is never
removed. A settings save writes settings only, never `status` nor `shared`. Every campaign write (settings, status,
share, lots, categories, needs, guides, the agreement, an update, approvals, the CSV import), the member notice's own
row and the lease note take the campaign row and find it still there (`CampaignGoneError`, 404 `CAMPAIGN_GONE`), or
write nothing; the read after a write answers `CAMPAIGN_GONE` too, never a 500.

**A press is held to what it read, and waits at most 5 seconds (K53, the third review of the locks).** A steward's press
answers `NOT_A_MOVE` and writes nothing when the offer it read is in another state, or holds another lot, once the
lock is granted. A value press answers `VALUE_MOVED` when the part's value moved since it was read; it never
overwrites a colleague's. Whose offer it is is judged inside the lock too, so an offer that came to name the steward
meanwhile is their own (`OWN_OFFER`), in accept all as at each offer. Every press by the person (send, save, add-on,
withdraw, the yes with its agreement and its window) runs its whole check again inside its lock, on the campaign and the
offer read there (`personPress`). The lot table keeps every lot a live offer holds, submitted and waitlisted ones too.
The lot an offer already holds is judged at every shortlist and freed place like one just chosen, so one that is gone
or of another category asks for a lot (`LOT_UNASSIGNED`). A person's save that moves the offer out of its lot's
category clears that lot, with its `lot-cleared` event. `withCampaignWrite` asks a lost race again, and two campaigns
with one slug answer `SLUG_TAKEN`. Each transaction caps its lock wait at `PRESS_LOCK_WAIT_SECONDS` (5), then answers
503 `BUSY` with nothing written, and puts the connection's own setting back before the pool hands it on; one it cannot
put back is destroyed. Accept all that drops its connection as it commits has accepted everybody and sent no letter; the
`crowdpool-reminders` job writes to them from day 7 (K53 point 8, accepted as it stands).

**No cash of 0 (K44 a).** A person cannot send cash of 0: sending an offer that carries one, editing a sent offer so it
carries one, or adding one as an add-on answers 422 `CASH_AMOUNT_ZERO` with the parts (`cashAtZero`,
server/routes/crowdpoolVillage.ts). Confirmed, it would count 0 with nothing to schedule. A draft may hold one while it
is written; the builder holds Send.

**The yes names the values read (K35).** The maker's view (`GET /api/crowdpool/offers/:id`, and the
status link's read) serves `valueVersion`, a digest of every part with the person's own figure and the
value the contract counts now (`offerValueVersion`, server/repos/crowdpoolOffers.ts). The confirm
carries it back. The store compares it with the offer as it stands once the offer row's lock is held
(`moveOfferIf`), the lock every value write takes first, so a figure a steward moved after the person
read it refuses the yes with `OFFER_CHANGED` and nothing is confirmed; the page reads the offer again and
asks again. A steward's value move before the yes (agreed, cleared or second-keyed, on an offer not yet
in the confirmed tier) is told as `offer-value-changed`, with the offer's new version, so the person
hears of it. Who keyed a figure, and when, move nothing. Only a move of the figure the person reads is
told (walk 3, W21: `valueMoveBeforeConfirm`, the contract's `partValue` before and after the write, the
"before" read under the offer's lock): a part nobody has valued already counts at the person's own stated
figure, so a steward agreeing that very figure sends nothing, though the version still moves.
K39 a: the event is built from the offer as the store read it under the offer's lock either side of the
one write (`agreePartValueIf`, `secondKeyPartValueIf` answer with both reads), never from a read after the
lock is released, and it carries that write's own `actId`, so FLOW keys the letter by the move: two
stewards at once are each told their own move, and a figure that returns to an earlier one is told again.

**The yes reads its campaign under a shared lock (K39 c).** The confirm takes the campaign row `LOCK IN
SHARE MODE` (`lockCampaignShared`) before the offer row `FOR UPDATE`, both before any plain read, in one
transaction, and judges the campaign read there. Every write that changes what the yes judges takes the
campaign row exclusively first: its own UPDATE, the lot table (`replaceLotTable`), the categories
(`mergeCategories`) and which lots are live (`confirmLots`). So a minimum raised in the same instant either
lands before the yes reads (and refuses it) or waits until the yes has landed. One order everywhere,
campaign then offer; accept all moves each offer and then the campaign as single statements, holding no
lock across them, so it cannot wait on the yes in a ring.

**The yes re-runs the offer's own checks (K36).** The version names values only: a place's minimum
raised after acceptance leaves it as it was. So under the same lock, once the version matches, the yes
runs the contract's `shortlistCheck` on the offer as it stands, the rule a steward met to shortlist and
accept it: every person named verified, every counted part valued and none over the cap or badly
stated, the agreed values plus village equity held reaching the place's minimum. It refuses with the
contract's code (`confirmRefusal`, server/routes/crowdpoolVillage.ts). The version is answered first, so
a page that is out of date reads the offer again before any other reason is given. While the offer is
`accepted` the maker's view carries the same verdict as `confirmCheck` (`{ ok: true }`, or the code with
its `holders` or `parts`; null in every other state), so the page says why and the confirm button
waits. And a steward never empties a counted part after acceptance (K36 b): on an accepted offer a core
part, or an add-on once accepted, may have its value changed but never cleared (409
`VALUE_REQUIRED_AFTER_ACCEPT`, judged under the offer row's lock, and the store's `VALUE_CLEARABLE` for
any caller). Before K36 a cleared part reached the yes, was locked unvalued by K32, and never brought a
delivery or a unit.

Every offer write (start, edit, send, add-on, confirm) also needs the person's acknowledgement of
the words in force (R32: `ACKNOWLEDGEMENT_NEEDED`, carrying the words and their version), and
starting or sending needs the campaign open (`offersOpen`: `APPROVALS_MISSING` before the
approvals are on record, R33; `CAMPAIGN_CLOSED` after the close date). At Send the server
snapshots the village equity each holder with an account already holds (R25): the ledger
balance, less what their lot leases lock and what their other live offers already count
(`availableHeldUnits`), into `heldUnits`, which counts toward the minimum and never toward the
campaign's value. `committedAt`, the offer's place in line for first come, first served, is set
the first time it is sent and never again.

**Every person named is a verified person (K16).** The maker is known by the account or proved
address they write with. Anybody else an offer names (a household member, an organisation's
person) gives an address, and each is sent a link when the offer is sent (the
`holder-confirm-requested` event; lane FLOW's mail sends it, and the store keeps only the token's
sha256), at most `HOLDER_ASKS_PER_HOUR` links an hour per maker. An unconfirmed holder never stops
Send (K16 timing, contract v1.2.3); every steward move refuses one instead (`HOLDER_UNVERIFIED`:
shortlisting and accepting through `shortlistCheck`, valuing through `unverifiedHolders`, placing
through `canPlace`). An edit keeps a confirmation only for the same holder at the same address.
Before shortlisting, a sent offer may name somebody new, who is sent a link at once. A holder
nobody can reach does stop Send (K33, contract v1.2.12): with no account, no confirmed address and
no address on file, `checkOffer` refuses `HOLDER_UNREACHABLE` by their ref, at Send and on any
edit of a sent offer. The store tells the contract only that an address is on file
(`contractHolderOf`, `hasAddress`), never the address itself.

**Lots by category (K33, contract v1.2.12).** An offer that names its category and ranks no lot
is given the category's first lot still free and within its reach when the village accepts all,
after every offer that ranked one. Accept all writes the contract's plan, so no route has its own
rule for this.

**A category says what a place in it buys (K34, contract v1.2.13).** A lot category may carry a
`description`, one line of plain text (`crowdpool_lot_categories.description`, at most 280
characters). The room's editor sets or clears one category's description alone (`PUT
.../categories/:categoryId/description`, ROOM's ask), so it never resends the lot table and a lot
another steward has just typed is never dropped. The steward's lot table also takes one: it keeps
what the contract's `descriptionVerdict` returns, or refuses `BAD_BODY` on
`categories.<id>.description` with the contract's reason; null or blank clears it, and a body that
leaves it out keeps the category's own. The lots CSV brings it in its `category_description` column. A file that describes a
category the campaign already has must describe it as the campaign does
(`CATEGORY_DESCRIPTION_DIFFERS`, nothing written), and a blank field keeps the campaign's. The
steward reads carry it with the campaign. The public read carries it in the settings the builder
checks, and beside its category in `categories` (`describedCategories`, which runs
`publishableDescription` again on the way out). A stored description the rule refuses makes
`settingsProblems` name "categories", so the campaign takes no offers until a steward mends it.

**A stated value counts for the person, an agreed one for the village (K19).** The person's own
Send check reads what they stated. Everything the village counts (the floors, accept all, the
tallies, the public figures, `canPlace`) reads only agreed values for goods and help: cash at
face, a role at the contract's value, and nothing while a part awaits valuation. Shortlisting
and accepting refuse an offer with a part over the cap (`VALUE_ABOVE_CAP`, since the cap may have
come back down after Send) or with a bad amount (`BAD_PART`), then one with a part still at its
stated figure (`VALUE_NOT_AGREED`), each naming the parts, and then re-check the place's minimum
on agreed values (`VALUE_BELOW_MINIMUM`, at a lot `LOT_OUT_OF_REACH`).

**One part's cap scales with the campaign (K20 (d)).** No part is worth more than ten times the
largest live place minimum (or the campaign's value per place), in any currency. A village may raise
it, never lower it, with the game variable `crowdpool.part_value_cap_whole` (K21: ring open, so the
village governs it; blank keeps the formula). The campaign store reads it into every campaign's
`partValueCapWhole`, so every lane prices parts under the same cap. No steward route writes it, and
nothing stores it per campaign.

**The public read is live (R45).** Rye ruled that people guessing who made which offer is
acceptable, so the campaign read shows the same moment the room does, with no daily snapshot. What
holds: a public tier shows no totals below the floor of 3 offers (no village sets it lower), and a
co-founder is named only while their own tick is on, so unticking removes the name at once. The
read also carries the village's `today`, which the member page passes to `checkOffer` as `asOf`.
Public money is exact: no rounding step (contract v1.2.3).

**Stewards value down, never up (K18).** An agreed value never passes the contract's
`agreedValueCeiling`: what the person stated for the part (`VALUE_ABOVE_STATED`). Where they
stated nothing (a role whose card has no price, or a band in another currency), the ceiling is
the campaign's largest place minimum (`VALUE_OVER_CAP`) and a second steward must key the same
figure; the store records both (`agreed_by`, `agreed_second_key_by`), so the contract's
`hasSecondKey` counts it only when two different people keyed it.

**Dates are the village's (v1.2.2).** Every `checkOffer` and `acceptAll` call passes the
village's today as `asOf`, which instalment due dates are read against.

A role part's band and least commitment are COPIED OFF THE ROLE CARD on the server (listed,
open cards the village marked for the crowdpool only, K29: any other role answers `UNKNOWN_ROLE`, and with
ROLES' mark unwired every role does), never taken from the body, so nobody raises their own offer by sending a
bigger band. Agreed values, delivered figures, an add-on's answer and an assigned lot are a
steward's or the server's, and a body carrying them has them dropped. A holder named `self` is
the maker; no body can name another member's account.

The steward's routes (server/routes/crowdpoolAdmin.ts). Every one asks the one gate for
`crowdpool.manage` before it reads or writes (`guardCapability`, which also marks the admin
default-deny): admins pass as the gate says, a role carrying the power passes, and with no
live holder a village vote takes the act. **A steward never acts on their own offer** (K6), matched
against everybody the offer names, by account and by address. An address names the person, not
the spelling (K26, the contract's `personKeyOf`): it is compared after NFKC, lowercasing and dropping everything from the first +
in the local part, with the domain's trailing dot dropped and its punycode and Unicode spellings
read as one, so steward+cp@ is the steward. Gmail dots, -tags and look-alike letters are not folded:
while another holder of the power exists, the act is refused `OWN_OFFER` and the other holder
answers it; with nobody else, the answer waits on a member notice the village can stop (K49, below).

**The member notice (K49, which replaced K14's notice per act after the review of #2542; K51 after its second review).** A steward's press on an
offer that names them, with nobody else holding the power to answer it, writes nothing and answers `NOTICE_NEEDED`.
"Named" means by account or by address, and the presser by every address they hold, the one their device proved at
the entrance too (point 12; the same match decides who counts as somebody else). The room then shows ONE panel
(`GET /api/admin/crowdpool/offers/:id/notice`): what members will read, word for word, and one button
(`POST`, carrying the words' hash, so what opens is what was read) that is the steward's consent to show those figures.

- **One notice an offer** (`crowdpool_notices`, 0482; the rules in shared/crowdpoolNotice.ts), one vote, one bell. The
  vote is a real ballot (subject `crowdpool_notice`, opened by the system, its reference `<steward>@<notice>` so
  erasure finds it by the person, and by the first name its title holds). The roll leaves out everyone the offer names,
  and no delegated vote passes through them (`registerDelegationChainBlock`); one person one vote; more yes than no
  stops it once 20% have voted, or the village's own lower quorum; a tie stops nothing. The numbers live in
  `NOTICE_RULES` alone (Rye's to change). The words are plain text: "Stop Sol from answering their own offer?", the
  first name only, the total and the value per kind at the most the steward may agree (the person's stated figure, K51
  point 3), how many people, the campaign's title on one line of at most 80 characters with no quotation, control or
  direction marks, and the rule in the people the quorum counts. On this vote the buttons read "Stop it" and "Let it go
  ahead"; the words quote neither.
- **The vote and the permission are two things (K51 point 1).** `closeBallot` refuses this subject before its close for
  anybody, the system included, and `withdrawBallot` refuses it for everybody. Ending a notice takes back the permission
  only: its vote runs its days, the roll is told once that nothing goes ahead on it now and the vote still counts, and a
  carried vote stops the person whatever state the notice is in, found by its own reference, whatever governance is set
  to. While such a vote runs, or has closed and is not read, no fresh notice opens on that offer or for that steward in
  that campaign (`NOTICE_RUNNING`). It is in `NO_WINDOW_SUBJECTS`, so the steward it is about holds no veto window.
- **Passed, it covers the whole answer to the offer as sent for 30 days, then expires:** agreeing values at or under
  what the person stated, shortlisting and accepting, on the lot it names
  when the offer asks for a lot. Each act checks it again under the campaign lock, in the transaction that writes, on
  the offer and the campaign as read under that lock (`noticeAllows`); there is no claim to spend. A fingerprint of the
  offer as sent, the campaign's token rate, the named lot's label, place and price and its category's minimum ends it
  when any of them moves (never a steward's or a delivery's figure). Anything else (declining, a clear, a value above
  the person's own or needing a second key, an add-on's value or answer, waitlisting, another lot) is
  `NOTICE_NOT_COVERED`: somebody else's (K51 point 6). Its lots are judged on the values the person stated (K51 point 5),
  and when none can be named the panel says why in place of the button; past the 30 days the button works at once.
- **A stop is final** in that campaign (`NOTICE_STOPPED`), whatever is changed or sent again, and covers the offer as
  well as the person (K51 point 2): the person stopped answers no offer that names them, nobody named on the stopped
  offer answers it, and nobody answers their own offer that names the person stopped.
- **It ends on its own** when the person edits or withdraws the offer, anybody declines it, the campaign closes, or
  governance drops below members (on the switch itself, through `onModuleLifecycleChange`, and again at a close that
  did not carry); its vote runs on (above). One left with no vote after 5 minutes adopts the vote that names it, or ends. It opens only when
  governance is at members or wider, read again right before the vote opens (K52 point 5); a TEST campaign opens no
  vote and its notice passes after 7 days. The vote's id is stored on the notice before any bell; a notice that ended
  while members were being told answers `NOTICE_ENDED` (its vote, if one opened, runs and counts).
- **Accept all** leaves out an own offer with no passed notice covering it on the lot it would hold (the planned one,
  else the one it holds already: K51 point 4), says which (`skipped`), and accepts the rest.
- **Deliveries leave the notice:** an own delivery always needs somebody else's key, and a pause or a lease by anybody
  the offer names is refused (`OWN_DELIVERY`). Money in keeps its own `in_notice`.

The steward's offer read carries `notice` (the one running or passed, else the newest) and `notices`; the room draws one
line a state, with its date and a link to the vote, never in the alarm colour.

| Route | What decides |
|---|---|
| `GET, POST /api/admin/crowdpool/campaigns`, `GET, PUT /api/admin/crowdpool/campaigns/:id` | `settingsProblems`; once an offer is sent the mode and currency hold |
| `PUT /api/admin/crowdpool/campaigns/:id/lots` | a lot a shortlisted offer holds cannot be taken out |
| `PUT /api/admin/crowdpool/campaigns/:id/categories/:categoryId/description` | K34: one category's description alone; `null` clears it; `descriptionVerdict`, else 400 `BAD_DESCRIPTION` with its reason; 404 `NO_CATEGORY` |
| `PUT /api/admin/crowdpool/campaigns/:id/needs`, `.../guides` | a thing asked for says how many, of what, by when |
| `POST /api/admin/crowdpool/campaigns/:id/status` | opening needs the approvals on record (R33) and no blank figure. The moves are draft to open, open to closed, closed to open, and from a campaign that has accepted (`accepting`) to open or to closed; the letter to the people who asked to hear goes only when a draft first opens |
| `POST /api/admin/crowdpool/campaigns/:id/approvals` | records that the approvals are in place, with a note; append only |
| `POST /api/admin/crowdpool/campaigns/:id/lots/import` | `parseLotCsv`; `?dryRun=1` stores nothing; a file with any problem imports nothing; every lot a draft |
| `POST /api/admin/crowdpool/campaigns/:id/agreement`, `.../updates` | append only |
| `PUT /api/admin/crowdpool/campaigns/:id/share` | the share switch |
| `GET /api/admin/crowdpool/campaigns/:id/board` | `tallyOf`, `publicTally`, `lotConflicts`, `preferenceQueue`, `waitlistOrder`, `acceptAll`; each offer carries `names` |
| `POST /api/admin/crowdpool/offers/:id/move` | `canMove(..., "steward", reason)`; never to `accepted` one by one |
| `POST /api/admin/crowdpool/offers/:id/leaving` | K63: a confirmed co-founder leaves. See "Leaving after confirming" below. The bare move to `withdrawn` is refused `WITHDRAW_THROUGH_LEAVING` and names this door |
| `POST /api/admin/crowdpool/offers/:id/lot` | a confirmed lot of its category nobody shortlisted holds |
| `POST /api/admin/crowdpool/offers/:id/parts/:partId/agree` | an agreed value (cash counts at face) or an add-on's answer. K32: once the offer is confirmed, agreeing, re-agreeing, proposing, second-keying or clearing a part's value is refused `VALUE_LOCKED_AT_CONFIRM`, and the store's update finds no row (`VALUE_OPEN`, in the update's own WHERE, after the store takes the offer row's lock, so a value move and the person's confirm never interleave: whichever lands second waits for the first); an add-on still waiting for its answer is valued on its own. K35: an add-on the village values (goods, help, a role the contract cannot price) is accepted only once its value is agreed (`needsValuation`, the shortlist's rule), else 409 `VALUE_NOT_AGREED` with the part; both that and `checkOffer` with the add-on are judged under the offer row's lock (`acceptAddOnIf`), so a value cleared meanwhile is seen. K36: on an accepted offer, clearing the value of a part that counts (a core part, or an add-on once accepted) is refused 409 `VALUE_REQUIRED_AFTER_ACCEPT` with the state and the part, judged under the offer row's lock (`agreePartValueIf`), and the store's clear finds no row for any caller (`VALUE_CLEARABLE`); changing it stays allowed and moves the version. A waiting or declined add-on's figure may still be cleared. K39 d: a 0 is a clear (`isClear`), by an agreement, a proposal or a second key, refused the same way. K41 a: nothing counted is worth 0. A core part is never agreed at 0 in any state: before acceptance 409 `VALUE_ZERO_CORE_PART` (with the state and the part; after it, K39 d's code), by the agreement, the proposal and the second key, and the store's write finds no row for any caller (`VALUE_NONZERO_CORE`); a core part worth nothing is taken out with the person. An add-on may be valued 0 while it waits, but accepting it at 0 is refused 409 `VALUE_ZERO_ADD_ON` (`addOnAcceptRefusal`, judged under the lock); it is declined instead |
| `POST /api/admin/crowdpool/campaigns/:id/accept-all` | `acceptAll`; `?preview=1` shows the list, and the press must carry that same list |
| `POST /api/admin/crowdpool/offers/:id/offer-place` | only the first on the waitlist (`waitlistOrder`), meeting its minimum on that place |
| `POST /api/admin/crowdpool/lots/confirm` | drafted lots become lots |
| `GET /api/admin/crowdpool/offers/:id` | one offer with its log and `names`: the maker's and each holder's account name beside the name the maker typed, and the address a steward reaches each at (`makerEmail`, each holder's `email`: the account's, else the one typed on the offer; `stewardNamesOf`, W17). Admin only, and the same on every steward read (the board, each move's answer); the person's "show my name" tick governs the public read alone, which names a person only while it is on |

### Leaving after confirming (K63, K65 and K66, from R56)

A person withdraws on their own until they confirm. After that a steward records it, through one door,
`POST /api/admin/crowdpool/offers/:id/leaving` (server/lib/crowdpoolLeaving.ts), for a confirmed or delivering offer
and never their own.

**The part worked is counted.** Of each role period still running on the last day: `floor(value x days worked / days
in the period)` in whole minor units (`partWorked`, shared/crowdpool/leaving.ts), the days running from the period
before's due day, or the day the offer was confirmed, to the last day, and never from before the work began: the day a
steward accepted the role as an add-on (the offer's log, `add-on-accepted`), or the first day of the season it starts in
(`seasonStart`, the village's calendar). A season no longer on the calendar has no day to read, and the confirmation
stands. Work already confirmed settles it: work began no later than the first period confirmed did, whatever a season or
an acceptance says (K66). The period's own days stay the divisor. On a place that is a lot it always counts. On any
other place the campaign says `kept` or `lost` (`CampaignSettings.partWorked`, unset reads `kept`): it changes only while
the campaign is a draft (`PART_WORKED_SETTLED` after), and the person reads it before they confirm. A paused period
counts as not worked. Nothing already confirmed is ever touched.

**The body.** `lastDay` (YYYY-MM-DD, the village's day) and `basedOn` (the offer's mark, needed here). With
`dryRun: true` it records nothing of the leaving and answers `{ plan, shown, told }`. `open` is what nobody confirmed and the steward
answers first: each role period that ended, unless it ended on or before the day the work began, and each payment, thing or
other help that was due by the last day, that its person says they delivered, or that was recorded once and whose record
money_in ended (K66: declined, disowned or reversed, `mayRecordAgain`). A record money_in ended since the morning's heal is
set aside before the plan is read, with no connection held (`setEndedAside`), for the dry run and for the press. One still to come and unsaid ends without a question. `running` is each running period with its
days and value, the day its days count from, and what keeps the part from issuing now (`waits`, from `waitsNow`: empty when
it issues). Then the rule, the lot that comes free, `payments` already recorded in money_in, `seats` (the role parts their
person still holds in the role system, which this press does not end: Unseat, in the org chart), and `told`, everybody who
gets a letter. The press
adds `reason` (the person reads it), `notDone` (the ids of what was not done or has no arrival recorded) and that answer's `shown`. The plan is worked out again under the lock, and one that is no longer what was shown is
refused, so nothing is done that was not shown.

| Answer | When |
|---|---|
| 400 `BAD_BODY` with `field` | `basedOn`, `lastDay`, `notDone` or `shown` is missing or unreadable |
| 400 `LEAVING_REASON_NEEDED` | the reason is blank |
| 403 `OWN_OFFER`, 409 `OWN_OFFER_NO_OTHER_HOLDER` | the offer names the steward, by account or by either address they hold |
| 409 `OFFER_CHANGED` | the offer (`field: "basedOn"`) or the plan (`field: "shown"`) moved since the page showed it |
| 409 `LEAVING_NOT_CONFIRMED` | the offer is not confirmed or delivering |
| 409 `LEAVING_DAY_OUT_OF_RANGE` with `earliest`, `latest` | before the confirmation, before a role period already confirmed ends, or after today |
| 409 `LEAVING_PERIODS_OPEN` with `periods` | one of `open` is neither confirmed nor named as not done or with no arrival recorded |

**One transaction**, campaign then offer then deliveries: the running row is cut to its part and to the last day, then
confirmed and settled by the same path and the same posting key as any role period (`confirmWorkOn`), the event `left` is
written and the offer moves to `withdrawn`. A blank rate, no account or no launch leaves the part owed, and its first key
pressed again pays it after the leaving. A TEST campaign's issues nothing. After the commit the offer's lease ends and
`offer-left` is told, which sends the letters. A lease that did not end then ends with the daily lease sweep, which ends
every lease still holding for an offer that is withdrawn or lapsed (`offersOutlivedByLease`), and never a complete one's: that
one is a steward's to record and to end (K66).

**The letters** (`leavingReaders`): the maker reads the whole offer and the reason, each line naming its role and whose it
is when it is somebody else's. Each person named on the offer who confirmed they are on it, and held a role or has anything
of theirs in it (K66), reads their own part alone, without the reason.

Whatever was not confirmed ends with the offer: `deliveryState` reads `ended`, so it is never due, behind or chased. Once
somebody left, their page shows what was confirmed, a payment by the day it arrived, what was not done, what has no arrival
recorded, and no date or figure for years that will not come. Cash, goods and the rest are always named "no arrival recorded", which
is true whatever the steward knows: the village may have had money it could not record.

A person named on the offer reads their own part on the campaign's page. Once the offer was confirmed it stands above the
co-founder gate (K66: `NamedOffers` with `confirmedOnly`, asked for only when the gate's read says `known`), so their yes and
their leaving never wait behind it. A part's dates that ask nothing of them fold, as on the maker's page, so the gate stays
in reach. Everything else on that page waits behind it, an offer not confirmed yet included.
What each leaving came to (`LeftOffer`) and the campaign's rule are kept in one app_config document a campaign,
`crowdpool-leaving:<id>`, removed with a TEST campaign.

### What the rest of the server hears

`onCrowdpoolEvent` (server/routes/crowdpoolEvents.ts) is told every act after it is written:
`campaign-opened`, `offer-submitted` (with the private status link's token, the one moment it
exists), `offer-withdrawn`, `offer-moved`, `offer-left` (K63), `offers-accepted`, `place-offered`,
`offer-confirmed`, `add-on-sent`, `add-on-answered`, and `offer-value-changed` (K35 and W21: the part
by id and as a letter names it, `part: { kind, unit, roleId }`, its figure `fromMinor` and `toMinor` in
the campaign's `currency`, the offer's state, its new `valueVersion` and the write's own `actId`, which FLOW
keys the letter by (K39); FLOW writes to the maker alone). The mail and the jobs listen there; a
listener that throws is logged and the act stands.

### The stewards hear when an offer is sent

When a person sends an offer, each steward gets one notice on the bell (server/lib/crowdpoolOfferSent.ts;
keys `crowdpool.offerSent` and `crowdpool.offerSentTest`, type `crowdpool.offer_sent`). It carries the
campaign's title and a door to the room's Offers part, and nothing of the person or the offer: no name,
no address, no amount.

- Once per offer and steward. It listens to `offer-submitted` alone, which an offer announces once: a save
  of a sent offer, a second Send (409) and a steward's move back to waiting tell nobody. Under that the
  notification spine holds one key per offer and steward, `cp:<offer>:sent:<steward>`.
- The stewards are whoever the one capability gate passes for `crowdpool.manage`: the list every crowdpool
  steward notice goes to (the lapse, behind and digest jobs' `stewards`).
- A steward the offer names is left out: its maker and each holder, by account or by address, by the rule
  the steward's routes refuse them with (`offerNamesPerson`, server/lib/crowdpoolOwnOffer.ts; K6, K26).
- A TEST campaign's notice says TEST first and carries the TEST key (K46).
- The person's Send never waits on it and never fails with it: the listener returns at once, the notices
  follow in the background, and a failure is logged. It is in the bell only; no letter goes out.

It listens from `registerCrowdpoolJobs` (server/lib/crowdpoolJobs.ts), which already holds the notification
spine and the list of stewards; the reads are the job store's `sentOffer` and `accountAddress`.

### What holds the module's switch

The module refuses `off` while a campaign that is not marked TEST has something in the middle
(`crowdpoolOpenState`, server/lib/crowdpoolOpenState.ts, attached as the module's `openStateCheck` by
`registerCrowdpoolVillage`):

- an offer that is `accepted`, `confirmed` or `delivering`;
- a payment recorded in money in for the campaign (earmark `campaign:<id>`) whose status is anything
  but `issued` or an ending (`declined`, `disowned`, `reversed`). With `crowdpool.cash_tokens_on` off,
  cash that is signed off stays `held`, and a held payment holds the switch.

A TEST campaign never holds it, whatever it carries. The admin reads the count and where to look: the
campaigns by title (three, then a count of the rest), offers under Confirmations and Deliveries, payments
under Deliveries. The sentence is English in every language, as every module's open-state sentence is: the
screen translates the frame around it.

A confirmed or delivering offer lets go of the switch in two ways. It is complete (the steward's move route;
the room has no press for it yet), or its person leaves, which a steward records in the room's Confirmations
(K63, "Leaving after confirming" above) and which moves the offer to `withdrawn`. A payment of theirs that is
recorded and still waiting holds the switch after they leave, until it is issued or ended. The part worked
that a leaving leaves owed (a blank rate, no account, no launch) is work: it is in no money-in record and its
offer has ended, so it does not hold the switch.

### The power and the dial

- `crowdpool.manage` (shared/capabilities.ts): role-granted, deniable, not badge-grantable,
  and not yet transferable to the village (spec S4: a new transferable power needs the
  founder's word). Its registry entry is in server/lib/capabilityRegistry.ts.
- `crowdpool.cash_tokens_on` (shared/gameVariables.ts, default off): cash tokens are counted
  from the day the cash arrives and held as owed until the village's legal review rules; on,
  they issue, each dated to its receipt (R5, R24).

### Built elsewhere in the program, or not yet

- Mail, the lapse, reminder, behind and digest jobs, lots and the home lease, deliveries and
  tokens, and the share publisher are lane FLOW's (server/lib/crowdpool*, the share routes).
- The application a confirmed role becomes, tagged crowdpooling, is lane ROLES'
  (server/lib/crowdpoolRoles.ts), handed to `registerCrowdpoolVillage` as `tagRole`
  (`createTaggedApplication`, for a member holder with their own user row) and `tagOpenProposal`
  (`createTaggedOpenProposal`, for the maker with no account or one the member door answers
  `members_only`, from the address they proved). `roleLibrary` is ROLES' `crowdpoolRoleLibrary`.
  Until wired, a confirmed role waits and its log says `role-application-waiting`; the next
  confirm press makes it. A role is asked for in the season the person chose (`startSeasonId`); when that
  season is over by the yes, in the first one after it. ROLES' season turn asks `commitmentStillLive`
  (server/repos/crowdpoolOffers.ts) through its `answerCommitmentLive`.
- The member pages are lane MEMBER's; the Store's Crowdpool room is lane ROOM's.
- Closing an account reaches the crowdpool through `closeCrowdpoolOf` (server/lib/crowdpoolErasure.ts), a step of the
  erasure sweep after the tombstone, and once at the first start for accounts closed earlier. It ends every private link,
  withdraws what the person never confirmed, and calls `forgetCrowdpoolPerson`. A column added here that can hold a person's
  name, address or words belongs in that function. A confirmed offer keeps its state, figures, words for what it brings, the
  others who hold it, deliveries, payments and leases. An offer the person went on with after an earlier closing stays theirs.
- Lots' leases are lane FLOW's; ENGINE calls FLOW's `endLotLease` (injected) when an offer is
  withdrawn or completed and when its lot moves, so every lease's units are freed exactly once.

## The hub bridge (the second mode)

### Where the data comes from

The hub serves a public, no-auth tRPC API at `/api/trpc`. Six procedures are
read. Five were measured live 2026-08-22, and `meta.contract` joined on
2026-09-14. Four of them are the per-campaign bundle, dialled in parallel, with
`meta.contract` beside them on every sync; `campaigns.list` runs only for a key
that has never synced. This paragraph said FOUR and listed five from the day it
shipped, and so did `server/lib/crowdpool.ts:5`; both were corrected on
2026-09-04.

- `campaigns.list` (input `{}`), used once per key to resolve a slug to an id
- `campaigns.getById` (input `{id}`): one flat record with items, images,
  coverImage and contributorsCount embedded
- `campaigns.getItems` (input `{campaignId}`): the needs, each with the
  three-slot `quantityWanted` / `quantityClaimed` / `quantityDelivered` meter,
  a `kind` (item, role, shift, loan, knowledge, crypto, financial_link: seven,
  and the hub owns the enum, so read it and never assume it), and one of the hub's nine `capitalType` values
- `campaigns.getActivity` (input `{campaignId}`): the public Pool Ledger
- `campaigns.getPartnerLinks` (input `{campaignId}`): partner funders with the
  hub's own cached raised, percent and contributor count
- `meta.contract` (input `{}`): the hub's contract versions, one integer per
  surface. This module reads `crowdpool` and serves it on each campaign as
  `hubContract`; the section below says what the number changes

The hub sends no CORS headers, so a browser cannot read any of this directly.
The game server proxies through `guardedFetchJson`, the same pinned,
range-checked dialer the feedback relay and the peer network use: https only,
private and loopback ranges refused, every redirect hop re-vetted.

`endsAt` is DERIVED as `startedAt + durationDays`; the hub stores no end
column. Campaign progress is `pledgedTotal / totalValue`; the delivered share
weights each need's delivered fraction by its estimated value, clamped at 1 per
need.

### Three hub-side defects, and what this side does about each

Measured by the Crowdpooling session against a scratch database of their own on
2026-09-04 and relayed to this lane. This side re-verified only its own half.
None of the three is fixable here, and all three change what this module may
honestly claim.

| Their defect | What it does to us | What we do |
|---|---|---|
| `pledgedTotal` is summed filtering on the ACCEPTED status alone, and delivered and thanked are later states of the same lifecycle | the ring shrinks when a village succeeds, and the drop is DEFERRED to the next unrelated acceptance, so it looks unrelated to the delivery that caused it | still divide by the hub's number, and NAME it as a floor everywhere a reader meets it unless the hub has said, through `meta.contract`, that it counts delivered pledges. No correction is computed: a guess at the delivered value would be worse than an honest gap |
| the fulfil path is not idempotent, so two stewards at once put `quantityDelivered` at 2 where 1 was wanted (ten trials out of ten) | a need can arrive with more delivered than wanted | `percentDelivered` clamps each need's share at 1 so the walls cannot pass the ring; the meter draws against what is WANTED and says out loud that more arrived than were wanted; the campaign page stops filing such a need away as quietly met |
| a financial pledge is stored as a total and a financial SUBTOTAL, and three of the hub's own surfaces add the two, so a ten thousand pledge headlines as twenty thousand | nothing: we read them as separate fields and divide by the total alone | **our figure is right where their gallery is wrong.** `server/lib/crowdpoolPledgeNeverSums.test.ts` pins that to one spelling across the whole bridge, so a later lane cannot quietly "fix" ours to match theirs |

The first two went to the hub to fix. The first landed as hub `b835c28` on
2026-09-05, and the hub now says which pledged sum it serves, so a village no
longer has to assume. Rye ruled on 2026-09-14 to add the version number.

- **What the hub publishes.** `meta.contract` (hub commit `3c70b12c`) answers
  `{"crowdpool": 2}` today. The history is in section 10 of
  CROWDPOOL_HUB_CONTRACT.md in the hub's own repository, not this one: at
  `crowdpool` 1, `pledgedTotal`
  sums accepted pledges only and is a floor; at 2 it sums accepted, fulfilled
  and thanked. The number rises only when a field a village already reads
  changes meaning.
- **What this side does with it.** `fetchCampaignBundle` dials it beside the
  four campaign reads, once per sync, and it can never fail or hold the
  campaign. A missing procedure, an error, a non-object, a missing key or a value
  that is not a positive integer all read as 1
  (`HUB_CONTRACT_CROWDPOOL_FALLBACK`), because a hub that predates the field is
  the older contract. A contract read still travelling when the four reads land
  waits at most `HUB_CONTRACT_GRACE_MS`, then reads as 1.
- **Where it travels.** Each campaign carries `hubContract: { crowdpool }`, on
  the campaign page payload and on every list card, so a stale snapshot keeps
  the version it was fetched with. A snapshot persisted before the field
  existed comes back as 1.
- **What the page says.** `pledgedIsFloor` in
  `client/src/components/crowdpool/PoolPieces.tsx` is the one reading: the
  figure is a floor when the served version is below 2 or absent. The money
  line, both rings, the tip and the plaque paragraph all take its answer as a
  required argument. It replaced the module constant
  `HUB_PLEDGED_TOTAL_IS_A_FLOOR`, which could not tell one hub from another. A
  floor is never shown as a total.

### Config shape

Module config (`module_settings`, edited from Admin -> The Game -> Crowdpool):

```json
{
  "villageCampaigns": [
    { "id": 79, "slug": "harmony-valley-ecovillage" },
    { "slug": "second-raising", "hubBaseUrl": "https://hub.example" }
  ]
}
```

- Each entry needs a numeric hub `id` or a lowercase `slug`; a slug without an
  id is resolved against `campaigns.list` by slugified title.
- `hubBaseUrl` is per-campaign and optional. The default comes from the
  `governance.hub_url` game variable, so a fork points the whole module at its
  own hub by changing one founder-held variable and no code.
- The list is a LIST on purpose: one village, several raisings. `/campaigns`
  renders one card per entry.

### Surfaces

- `GET /api/crowdpool/campaigns`: one summary per configured campaign.
- `GET /api/crowdpool/campaign?slug=<key>`: the full normalized campaign.
- `GET /api/admin/crowdpool/status` (admin): per-key `lastSyncAt`,
  `lastAttemptAt`, `lastError`. The smallest honest last-sync surface.
- Client pages `/campaigns` (the list) and `/campaign/:slug` (the bridge
  page), both behind `ModuleGate("crowdpool")`. All `/api/crowdpool` routes
  mount behind `requireModule("crowdpool")`; the module ships OFF like every
  non-core module.

### Privacy posture (ruled: aggregate-first)

- Backer COUNTS, capital coverage and per-need slot meters travel. Per-pledge
  amounts never do: the activity normalizer copies only an id, a folded verb
  (pledged, delivered, thanked), the need's label, a timestamp, and a public
  display name exactly as the hub's public feed gives it. A row with no public
  name travels as "A contributor". Amount, value and user id fields are never
  read off the row, and a test holds the wire clean of them.
- Capital types tint the needs tiles. The hub's nine-segment capital-stack
  widget is deliberately absent: the capitals framework is not part of the
  map's vocabulary.

### Degrade behavior (ruled: honestly)

Every successful fetch becomes the snapshot for its key (memory, persisted in
the `crowdpool-snapshots` app_config document so a reboot with the hub dark
still has its last morning's numbers). Cache TTL is 90 seconds. When the hub
stops answering, the snapshot is served with `stale: true` and its real
`lastSyncAt`, and the page names the age instead of pretending. A key that has
NEVER synced answers null and the page says the hub is out of reach. There is
no path that renders fake zeros.

Sync instrumentation: the `crowdpool-sync` scheduler job (10 min while the
module is on) refreshes every configured campaign and writes its summary into
the job ledger; the first tick lands about 15 seconds after boot and logs one
line. The admin status route above is the on-demand view.

### What is deliberately deferred

- **The map door.** The living map artifact (`docs/prototypes/grounds-v0.html`)
  is frozen under a landing train, so the funding structure on the map does
  not yet open `/campaign/:slug`. When the artifact unfreezes, the door is a
  route entry plus a pin on the funding structure; this page is built to be
  its destination.
- **Painted sprite art for the growth strip.** The blueprint -> wip -> painted
  strip ships as stylized SVG keyed to the delivered share. A painted sprite
  set is a follow-up, priced against the image budget when it exists.
- **The commitments module (D7)** is superseded by the village's own campaign
  above, and its design document is retired (see the last section).


## What became of the commitments dashboard design

The commitments dashboard design (2026-07-26) is superseded by the village's own campaign and
was deleted with this change, by the worklist rule in CLAUDE.md. Each of its items, checked
against the crowdpool program's spec and the code:

- Superseded: the hub as the intake (the village is the record, and the hub reads its signed
  share document); money never earning a token (tokens on delivery, cash held until the legal
  ruling); the eight-capital enum (the village uses part kinds); CSV import of pledges and the
  hub webhook; Gratitude as recognition (constitution II.4: Gratitude is only member to member).
- Carried in: the append-only event log (`crowdpool_offer_events`); instalments (a cash part's
  proposed dates); evidence on a delivery and by-email linking (an offer made by a proved
  address is the same maker once they sign in); aggregates public and names only by choice.
- Still owed, as follow-ups: a delivered piece of equipment offered to the material library as a
  draft item, and a skill offered as a draft quest.
