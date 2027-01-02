# Game variables

Every dial a village can turn: what it does, what it is set to before anybody touches it, how far it may move, and who is allowed to move it.

This is the BEHAVIOUR plane, which is how much, how often and which mode. A village's identity (its names, its images, its stage ladder) lives in `shared/gameConfig.ts` and is a different question. The rules no village may change at all are constitutional, live in code, and are published in `shared/constitution.ts`.

The database stores CHANGED values only. A dial nobody has touched reads the platform default, so the defaults printed here are the game a fresh village is playing on day one.

## How to read this file

This file is generated. `scripts/generate-variables-doc.mjs` reads `shared/gameVariables.ts`, works out the facts, and writes the whole document. `scripts/check-variables-doc.mjs` regenerates it and fails the build when the committed text and the code have come apart.

Editing this file by hand does not hold. Change the code, then run:

```bash
node scripts/generate-variables-doc.mjs
```

Every word below this section comes out of the registry. The labels and the descriptions are the ones a founder reads in Admin, so a sentence that reads badly here reads badly there too, and both are fixed in the same place.

There is no timestamp and no author line, on purpose. Both would change on every run and turn an honest diff into noise. The git history is the record of when this changed.

## Who may change what

Every dial carries a RING, which is the platform's ceiling on who may move it. There are 2 of them, and today 339 open and 89 founder:

- **open**, the whole village. Community-governable. These are the dials the village decides together, through the proposal loop. A founder can close one of these to their community; the platform ceiling says it may be open.
- **founder**, the founder or an admin. Founder-held. Legal posture, infrastructure, privacy windows and abuse guards. They stay visible to everybody and they are never proposable. Nothing can open one of these to the village.

The BOUNDS are constitutional in every case. Governance moves a value between the min and the max printed below; nothing here moves the min or the max. That is what keeps a vote from turning a dial into a different mechanism.

Each dial also says WHEN a change lands. 401 of them as soon as it is saved, and 27 of them at the next cycle close.

- **instant**, as soon as it is saved. The new value is live immediately.
- **cycle-close**, at the next cycle close. Changing one of these mid-cycle would move the basis a settlement is already being measured against, so the new value waits for the cycle to close. That gap is deliberate: it gives the village the window between a decision passing and the decision biting.

## At a glance

428 dials in 41 categories. 207 carry a minimum and a maximum. By type: 167 integer, 21 decimal, 20 percentage, 68 boolean, 42 choice, 97 text, 13 longtext.

| Category | Dials | the whole village | the founder or an admin |
| --- | --- | --- | --- |
| Membership | 3 | 3 | 0 |
| Season places | 5 | 5 | 0 |
| Governance | 63 | 53 | 10 |
| Village | 14 | 13 | 1 |
| Gratitude | 12 | 12 | 0 |
| Ledger | 33 | 20 | 13 |
| The Mint | 8 | 7 | 1 |
| Progression | 36 | 36 | 0 |
| Quests | 3 | 3 | 0 |
| Tokens | 4 | 1 | 3 |
| Hypha | 8 | 0 | 8 |
| Tools | 2 | 2 | 0 |
| Accounts & sessions | 2 | 0 | 2 |
| Email and reminders | 15 | 11 | 4 |
| Abuse guards | 11 | 0 | 11 |
| Data lifecycle | 3 | 0 | 3 |
| Automation | 1 | 0 | 1 |
| Village map | 12 | 9 | 3 |
| The village's people | 59 | 47 | 12 |
| Companions | 3 | 3 | 0 |
| The founding team | 30 | 30 | 0 |
| Events | 3 | 3 | 0 |
| Forum | 1 | 1 | 0 |
| Messages | 2 | 2 | 0 |
| Feed | 3 | 3 | 0 |
| Stays | 10 | 10 | 0 |
| Exchange | 5 | 5 | 0 |
| Library | 9 | 9 | 0 |
| Payments | 4 | 4 | 0 |
| Health | 1 | 1 | 0 |
| Badges | 1 | 1 | 0 |
| Platform | 18 | 1 | 17 |
| Calendar | 4 | 4 | 0 |
| Introductions | 4 | 4 | 0 |
| Exit | 10 | 10 | 0 |
| Needs | 5 | 5 | 0 |
| Journal | 4 | 4 | 0 |
| Hidden map | 11 | 11 | 0 |
| Connector | 2 | 2 | 0 |
| Live Sessions | 2 | 2 | 0 |
| Language | 2 | 2 | 0 |

## Every dial by name

The whole registry in one table, for finding a dial. Each one is written out in full below.

| Dial | Key | Category | Type | Default | Who may change it |
| --- | --- | --- | --- | --- | --- |
| Vouches that admit a member | `membership.vouches_required` | Membership | integer | `3` | the whole village |
| Joining is by invitation | `membership.invite_only` | Membership | boolean | `true` | the whole village |
| The role that greets a new arrival | `arrival.greeter_role` | Membership | text | blank | the whole village |
| What takes part each season | `season_places.who` | Season places | choice | `circle` | the whole village |
| Seasons before no proposal is needed | `season_places.free_after` | Season places | integer | blank, which is every season needs a proposal | the whole village |
| Places in a season | `season_places.cap` | Season places | integer | blank, which is no cap | the whole village |
| The role that picks a circle's team | `season_crew.picker_role` | Season places | text | blank | the whole village |
| A circle needs a season place to pick a team | `season_crew.needs_place` | Season places | boolean | `false` | the whole village |
| What a role asks for before anyone applies | `roles.prerequisites` | Governance | longtext | blank | the whole village |
| How sensing is weighted | `governance.voice_weighting` | Governance | choice | `equal` | the whole village |
| The proposer bar: earned recognition to propose | `governance.hypha_threshold` | Governance | integer | `0` | the whole village |
| How long a topic stays open for sensing | `governance.sensing_days` | Governance | integer | `7` | the whole village |
| Mechanics proposals per member per cycle | `governance.proposals_per_member_per_cycle` | Governance | integer | `5` | the whole village |
| Supporters before a proposal can go to the vote | `governance.proposal_support_threshold` | Governance | integer | `0` | the whole village |
| Governance hub URL | `governance.hub_url` | Governance | text | blank | the founder or an admin |
| Apply verified proposals automatically | `governance.auto_apply_enabled` | Governance | boolean | `true` | the founder or an admin |
| Which decisions a steward can stop | `governance.steward_subjects` | Governance | text | `all` | the whole village |
| Which sizes of decision a steward can stop | `governance.steward_veto_tiers` | Governance | text | `constitutional` | the whole village |
| Payouts above this wait three days before they are sent | `governance.payout_delay_over` | Governance | integer | `1000` | the whole village |
| A veto needs a majority of the stewards | `governance.steward_council` | Governance | boolean | `false` | the whole village |
| How long a steward has to stop a change | `governance.veto_hours` | Governance | integer | `72` | the whole village |
| How long a change waits when every steward already said yes | `governance.consent_notice_hours` | Governance | integer | `24` | the whole village |
| Cycles a passed decision waits before it is written off | `governance.landing_expiry_cycles` | Governance | integer | `3` | the whole village |
| Cooldown after a governed rule change | `governance.change_cooldown_days` | Governance | integer | `0` | the whole village |
| Changes one proposal may carry | `governance.change_set_cap` | Governance | integer | `22` | the whole village |
| Change requests one member may gather at once | `governance.change_requests_gathering_per_member` | Governance | integer | `5` | the whole village |
| Days a change request is reviewed before its vote | `governance.change_request_review_days` | Governance | integer | `3` | the whole village |
| When a change to the Game Mechanics can go to the vote | `governance.window_changeset` | Governance | text | `always_open` | the whole village |
| When a change to what the village mints can go to the vote | `governance.window_mint_rule` | Governance | text | `always_open` | the whole village |
| When a change to how votes are counted can go to the vote | `governance.window_governance_mode` | Governance | text | `always_open` | the whole village |
| When declaring a role can go to the vote | `governance.window_role_declare` | Governance | text | `always_open` | the whole village |
| When seating a role can go to the vote | `governance.window_role_seat` | Governance | text | `always_open` | the whole village |
| When taking a role back can go to the vote | `governance.window_role_unseat` | Governance | text | `always_open` | the whole village |
| When moving a power to a role can go to the vote | `governance.window_power_transfer` | Governance | text | `always_open` | the whole village |
| When granting a power can go to the vote | `governance.window_power_grant` | Governance | text | `always_open` | the whole village |
| When handing a power back can go to the vote | `governance.window_power_return` | Governance | text | `always_open` | the whole village |
| When changing the governing purpose can go to the vote | `governance.window_gps_change` | Governance | text | `always_open` | the whole village |
| How long a proposal coming back may open outside its window | `governance.window_grace_days` | Governance | integer | `7` | the whole village |
| How voting weight is assigned | `governance.weight_mode` | Governance | choice | `equal` | the founder or an admin |
| The weight token | `governance.weight_token` | Governance | text | `gratitude` | the founder or an admin |
| Cap one member's voting weight | `governance.weight_cap_on` | Governance | boolean | `false` | the founder or an admin |
| The most voting weight one member can carry | `governance.weight_cap_pct` | Governance | percentage | `20` | the founder or an admin |
| Cap the weight one member counts from cash | `governance.weight_cap_cash_on` | Governance | boolean | `false` | the founder or an admin |
| The most weight one member counts from cash | `governance.weight_cap_cash` | Governance | integer | `0` | the founder or an admin |
| Cap the weight one member counts from other contributions | `governance.weight_cap_other_on` | Governance | boolean | `false` | the founder or an admin |
| The most weight one member counts from other contributions | `governance.weight_cap_other` | Governance | integer | `0` | the founder or an admin |
| Unity needed to pass | `governance.unity_pct` | Governance | percentage | `80` | the whole village |
| Quorum needed to count | `governance.quorum_pct` | Governance | percentage | `20` | the whole village |
| Ask again when too few vote | `governance.quorum_fallback` | Governance | choice | `off` | the whole village |
| How long a ballot stays open | `governance.vote_days` | Governance | integer | `7` | the whole village |
| How long a consent window stays open | `governance.consent_window_days` | Governance | integer | `7` | the whole village |
| How village-wide ballots decide | `governance.default_method` | Governance | choice | `custom` | the whole village |
| Routine changes: quorum floor | `governance.tier_routine_quorum_pct` | Governance | percentage | `0` | the whole village |
| Routine changes: unity floor | `governance.tier_routine_unity_pct` | Governance | percentage | `0` | the whole village |
| Structural changes: quorum floor | `governance.tier_structural_quorum_pct` | Governance | percentage | `50` | the whole village |
| Structural changes: unity floor | `governance.tier_structural_unity_pct` | Governance | percentage | `80` | the whole village |
| Constitutional changes: quorum floor | `governance.tier_constitutional_quorum_pct` | Governance | percentage | `97` | the whole village |
| Constitutional changes: unity floor | `governance.tier_constitutional_unity_pct` | Governance | percentage | `97` | the whole village |
| The tier a veto override is passed at | `governance.highest_tier` | Governance | choice | `constitutional` | the whole village |
| Yeses it takes to launch | `governance.launch_min_electorate` | Governance | integer | `3` | the whole village |
| Who the launch vote asks | `governance.launch_roll` | Governance | choice | `founders` | the whole village |
| Minting rule changes: quorum floor | `governance.subject_mint_rule_quorum_pct` | Governance | percentage | `50` | the whole village |
| Minting rule changes: unity floor | `governance.subject_mint_rule_unity_pct` | Governance | percentage | `0` | the whole village |
| Roles speaking for other beings count toward quorum | `governance.nonhuman_in_quorum` | Governance | boolean | `false` | the whole village |
| Cycles of silence before a role leaves the count | `governance.absent_cycles` | Governance | integer | `3` | the whole village |
| Consent between meetings runs as a trial | `consent.trial` | Governance | boolean | `true` | the whole village |
| Hours the anchor circle has to answer a proposal | `consent.window_hours` | Governance | integer | `48` | the whole village |
| The roles that consent to a member's role proposal | `org.role_proposal_consent_roles` | Governance | text | blank | the whole village |
| The fewest yeses that consent a member's role proposal | `org.role_proposal_min_consents` | Governance | integer | `0` | the whole village |
| The roles that advise on a member's role proposal | `org.role_proposal_advise_roles` | Governance | text | blank | the whole village |
| A daily notice of the proposals waiting on a member's answer | `consent.daily_digest` | Governance | boolean | `false` | the whole village |
| The village's own circle, for budget lines about the whole village | `budgets.village_circle_id` | Village | text | blank | the whole village |
| Light mode's paper | `look.light_paper` | Village | choice | `plain` | the whole village |
| Light or dark on a first visit | `look.default_mode` | Village | choice | `light` | the whole village |
| Fill the phone's bottom bar from where members go | `nav.responsive_bar` | Village | boolean | `false` | the whole village |
| Places on the bottom bar for the village's most visited pages | `nav.popular_slots` | Village | integer | `2` | the whole village |
| Keep one bottom bar place for each member's own most visited page | `nav.personal_slot` | Village | boolean | `true` | the whole village |
| How often the bottom bar's village pages are looked at again | `nav.refresh_days` | Village | integer | `7` | the whole village |
| How clearly a page must lead before it takes a place on the bottom bar | `nav.swap_margin_pct` | Village | integer | `20` | the whole village |
| Pages the bottom bar always keeps | `nav.pinned` | Village | text | blank | the whole village |
| Pages the bottom bar never shows | `nav.excluded` | Village | text | blank | the whole village |
| Village Pulse length | `village.pulse_max_entries` | Village | integer | `30` | the whole village |
| Where the land's satellite picture comes from | `village.satellite_provider` | Village | choice | blank | the whole village |
| The date this village counts Moon 1 from | `village.first_moon_at` | Village | text | blank | the founder or an admin |
| Where this village shares its own source code | `village.source_url` | Village | text | blank | the whole village |
| Base sending allowance per cycle | `gratitude.base_budget` | Gratitude | integer | `105` | the whole village |
| Value pool distributed at each cycle close | `gratitude.pool_per_cycle` | Gratitude | integer | `1000` | the whole village |
| Which token the pool pays | `gratitude.pool_token` | Gratitude | text | `credits` | the whole village |
| Full sends per cycle | `gratitude.full_sends_per_cycle` | Gratitude | integer | `7` | the whole village |
| Require a message with every acknowledgment | `gratitude.require_message` | Gratitude | boolean | `true` | the whole village |
| Days before close to nudge unsent gratitude | `gratitude.nudge_days_before_close` | Gratitude | integer | `3` | the whole village |
| The rhythm the village keeps time by | `cycle.mode` | Gratitude | choice | `lunar` | the whole village |
| How the end of a moon comes to a decision | `cycle.settlement_mode` | Gratitude | choice | `proposal` | the whole village |
| How long the village has to answer a settlement | `cycle.settlement_vote_days` | Gratitude | integer | `3` | the whole village |
| When a member's moon invoice is due | `moon.invoice_due_days_after_review` | Gratitude | integer | `0` | the whole village |
| Gratitude each heart sends | `feed.heart_amount` | Gratitude | integer | `1` | the whole village |
| Hearts one member can tap for another per cycle | `feed.max_hearts_per_recipient_per_cycle` | Gratitude | integer | `5` | the whole village |
| Issuance cap per lunar cycle | `ledger.admin_mint_cycle_cap` | Ledger | integer | `10000` | the whole village |
| Second steward needed above | `ledger.admin_mint_cosign_over` | Ledger | integer | `100` | the whole village |
| Members can pay a venture's account | `ledger.org_accounts_open` | Ledger | boolean | `false` | the whole village |
| Credits marked to expire do expire at month end | `ledger.usage_expiry_on` | Ledger | boolean | `false` | the whole village |
| A venture keeps the seat fees for its own gatherings | `ledger.org_service_routing` | Ledger | boolean | `false` | the whole village |
| Ventures can redeem their credits | `ledger.org_redemption_open` | Ledger | boolean | `false` | the founder or an admin |
| Cash brought to the crowdpool earns its tokens | `crowdpool.cash_tokens_on` | Ledger | boolean | `false` | the founder or an admin |
| Raise the most one crowdpool part may be worth | `crowdpool.part_value_cap_whole` | Ledger | integer | blank, which is ten times the largest place minimum | the whole village |
| Most credits ventures may redeem per cycle | `ledger.org_redemption_moon_cap` | Ledger | decimal | `100` | the founder or an admin |
| What one credit is worth when a venture redeems | `ledger.org_redemption_rate` | Ledger | decimal | `1` | the founder or an admin |
| Currencies a venture may be paid in | `ledger.org_redemption_currencies` | Ledger | text | `USD` | the founder or an admin |
| Bonus for a circle that finished under its cap | `resources.circle_cap_bonus_pct` | Ledger | percentage | `10` | the whole village |
| Hold the tokens while a redemption is open | `redemption.holds_on_propose` | Ledger | boolean | `true` | the founder or an admin |
| Which tokens may be redeemed | `redemption.tokens` | Ledger | text | blank | the founder or an admin |
| Redemptions one member may open per cycle | `redemption.per_member_per_cycle` | Ledger | integer | `2` | the whole village |
| A redemption expires after | `redemption.expires_after_days` | Ledger | integer | `30` | the whole village |
| Currencies a member may redeem into | `redemption.currencies` | Ledger | text | blank | the founder or an admin |
| Where the rate comes from | `redemption.rate_source` | Ledger | choice | `exchange` | the founder or an admin |
| Rate set here, per whole token | `redemption.rate_per_token` | Ledger | decimal | `0` | the founder or an admin |
| Fee taken from the payment | `redemption.fee_pct` | Ledger | percentage | `0` | the founder or an admin |
| Fixed fee taken from the payment | `redemption.fee_fixed` | Ledger | decimal | `0` | the founder or an admin |
| Smallest redemption, in money | `redemption.min_amount` | Ledger | decimal | `0` | the whole village |
| Most in one redemption, in money | `redemption.max_per_request` | Ledger | decimal | blank, which is no ceiling | the whole village |
| Most one member may redeem per cycle, in money | `redemption.max_per_member_per_cycle` | Ledger | decimal | blank, which is no ceiling | the whole village |
| How redemption works here | `redemption.process_text` | Ledger | longtext | blank | the founder or an admin |
| Most the village will redeem per cycle, in money | `redemption.max_village_per_cycle` | Ledger | decimal | blank, which is no ceiling | the whole village |
| How far under the suggestion one person may set pay | `valuation.band_below_pct` | Ledger | integer | blank, which is follows the valuation model | the whole village |
| How far over the suggestion one person may set pay | `valuation.band_above_pct` | Ledger | integer | blank, which is follows the valuation model | the whole village |
| Thanks for a small fix | `feedback.thanks_small` | Ledger | integer | `1` | the whole village |
| Thanks for a medium fix | `feedback.thanks_medium` | Ledger | integer | `5` | the whole village |
| Thanks for a large fix | `feedback.thanks_large` | Ledger | integer | `10` | the whole village |
| What thanks for fixes are paid in | `feedback.thanks_token` | Ledger | text | `gratitude` | the whole village |
| Most recognition Game Builder gives in a moon | `feedback.thanks_gratitude_moon_cap` | Ledger | integer | `200` | the whole village |
| Voice needed before a member can claim | `economy.voice_claim_threshold` | The Mint | integer | `100` | the whole village |
| Earned equity needed before a member can claim | `economy.equity_claim_threshold` | The Mint | integer | `1` | the whole village |
| Voice for cash, as a share of the work rate | `voice.cash_pct` | The Mint | percentage | `10` | the whole village |
| How many days Claims Week stays open | `economy.claims_week_days` | The Mint | integer | `7` | the whole village |
| When each Claims Week begins | `economy.claims_week_starts` | The Mint | text | `03-21,06-21,09-23,12-21` | the whole village |
| Your Hypha space | `economy.hypha_space` | The Mint | text | blank | the founder or an admin |
| How much Voice wanes each cycle | `economy.voice_decay_pct` | The Mint | percentage | `1` | the whole village |
| Which Voice wanes | `economy.voice_decay_basis` | The Mint | choice | `all` | the whole village |
| How long a member has for their season review | `season.review_window_days` | Progression | integer | `7` | the whole village |
| How often every role reopens | `org.reassignment_cadence` | Progression | choice | `season_turn` | the whole village |
| Most changes one outside batch can propose | `org.proposal_change_limit` | Progression | integer | `500` | the whole village |
| A role starts only after: confidentiality | `org.start_after_confidentiality` | Progression | boolean | `false` | the whole village |
| A role starts only after: membership | `org.start_after_membership` | Progression | boolean | `false` | the whole village |
| A paid role starts only after its terms | `org.start_after_paid_terms` | Progression | boolean | `false` | the whole village |
| The style for portraits drawn for members | `characters.forge_style` | Progression | longtext | blank | the whole village |
| Sending-budget multiplier: Visitor | `progression.multiplier.visitor` | Progression | decimal | `0` | the whole village |
| Sending-budget multiplier: Guest | `progression.multiplier.guest` | Progression | decimal | `1` | the whole village |
| Sending-budget multiplier: Immersant | `progression.multiplier.immersant` | Progression | decimal | `1` | the whole village |
| Sending-budget multiplier: Participant | `progression.multiplier.participant` | Progression | decimal | `1` | the whole village |
| Sending-budget multiplier: Member | `progression.multiplier.member` | Progression | decimal | `2` | the whole village |
| Sending-budget multiplier: Contributor | `progression.multiplier.contributor` | Progression | decimal | `2` | the whole village |
| Sending-budget multiplier: Quest Seeker | `progression.multiplier.quest-seeker` | Progression | decimal | `2` | the whole village |
| Sending-budget multiplier: Initiate | `progression.multiplier.initiate` | Progression | decimal | `2` | the whole village |
| Sending-budget multiplier: Co-Creator | `progression.multiplier.co-creator` | Progression | decimal | `3` | the whole village |
| Sending-budget multiplier: Role Holder | `progression.multiplier.role-holder` | Progression | decimal | `3` | the whole village |
| Sending-budget multiplier: Guide | `progression.multiplier.guide` | Progression | decimal | `4` | the whole village |
| Sending-budget multiplier: Sage | `progression.multiplier.sage` | Progression | decimal | `5` | the whole village |
| Consented quests to reach Quest Seeker | `progression.quests_for.quest-seeker` | Progression | integer | `3` | the whole village |
| Stage that unlocks: forum.post | `progression.unlock.forum.post` | Progression | choice | `member` | the whole village |
| Stage that unlocks: proposal.open | `progression.unlock.proposal.open` | Progression | choice | `co-creator` | the whole village |
| Stage that unlocks: map.viewPeople | `progression.unlock.map.viewPeople` | Progression | choice | `guest` | the whole village |
| Stage that unlocks: terms.read | `progression.unlock.terms.read` | Progression | choice | `member` | the whole village |
| Stage that unlocks: map.contact | `progression.unlock.map.contact` | Progression | choice | `member` | the whole village |
| Stage that unlocks: stay.member_rate | `progression.unlock.stay.member_rate` | Progression | choice | `member` | the whole village |
| Stage that unlocks: message.send | `progression.unlock.message.send` | Progression | choice | `member` | the whole village |
| Stage that unlocks: exchange.buy | `progression.unlock.exchange.buy` | Progression | choice | `member` | the whole village |
| Stage that unlocks: exchange.swap | `progression.unlock.exchange.swap` | Progression | choice | `member` | the whole village |
| Stage that unlocks: mechanics.propose | `progression.unlock.mechanics.propose` | Progression | choice | `member` | the whole village |
| Stage that unlocks: event.rsvp | `progression.unlock.event.rsvp` | Progression | choice | `guest` | the whole village |
| Stage that unlocks: ballot.vote | `progression.unlock.ballot.vote` | Progression | choice | `member` | the whole village |
| Stage that unlocks: member.vouch | `progression.unlock.member.vouch` | Progression | choice | `contributor` | the whole village |
| Stage that unlocks: map.photograph | `progression.unlock.map.photograph` | Progression | choice | `member` | the whole village |
| Stage that unlocks: session.template | `progression.unlock.session.template` | Progression | choice | `member` | the whole village |
| Stage that unlocks: companion.use | `progression.unlock.companion.use` | Progression | choice | `member` | the whole village |
| Require submitted work before consent | `quest.require_submission_before_consent` | Quests | boolean | `true` | the whole village |
| Let quests ask a minimum age | `quest.minimum_ages` | Quests | boolean | `false` | the whole village |
| Founder may self-consent below this many members | `quest.self_consent_until_members` | Quests | integer | `6` | the whole village |
| Equity token contract address on Base | `tokens.equity_address` | Tokens | text | blank | the founder or an admin |
| Governance token contract address on Base | `tokens.voice_address` | Tokens | text | blank | the founder or an admin |
| Show the economics section | `tokens.show_economics_section` | Tokens | boolean | `false` | the whole village |
| Base RPC endpoint | `tokens.base_rpc_url` | Tokens | text | `https://mainnet.base.org` | the founder or an admin |
| Your Hypha DHO address | `hypha.org_url` | Hypha | text | blank | the founder or an admin |
| Hypha space id (on-chain) | `hypha.space_id` | Hypha | text | blank | the founder or an admin |
| DAO treasury address on Base | `hypha.treasury_address` | Hypha | text | blank | the founder or an admin |
| Founder Base account address | `hypha.founder_base_address` | Hypha | text | blank | the founder or an admin |
| Override: governance link | `hypha.link_governance` | Hypha | text | blank | the founder or an admin |
| Override: proposals link | `hypha.link_proposals` | Hypha | text | blank | the founder or an admin |
| Override: treasury link | `hypha.link_treasury` | Hypha | text | blank | the founder or an admin |
| Override: members link | `hypha.link_members` | Hypha | text | blank | the founder or an admin |
| Count tool opens | `tools.click_tracking` | Tools | boolean | `true` | the whole village |
| Days between automatic link checks | `tools.link_check_days` | Tools | integer | `0` | the whole village |
| Signed-in session length | `auth.session_days` | Accounts & sessions | integer | `30` | the founder or an admin |
| Most emails one member receives per day | `notify.daily_email_cap` | Accounts & sessions | integer | `20` | the founder or an admin |
| Earliest hour a path email is sent | `comms.quiet_start_hour` | Email and reminders | integer | `8` | the whole village |
| Latest hour a path email is sent | `comms.quiet_end_hour` | Email and reminders | integer | `20` | the whole village |
| Most automated emails one person receives per day | `comms.daily_cap` | Email and reminders | integer | `2` | the whole village |
| When gathering reminders go out | `comms.event_reminder_minutes` | Email and reminders | text | `1440,120` | the whole village |
| When a host is asked for the recap | `comms.host_nudge_minutes` | Email and reminders | integer | `60` | the whole village |
| How long a recap can still be sent | `comms.recap_window_days` | Email and reminders | integer | `3` | the whole village |
| Guests may say they are coming | `comms.guests_default` | Email and reminders | boolean | `true` | the whole village |
| When a voted time stops moving | `comms.time_poll_freeze_hours` | Email and reminders | integer | `48` | the whole village |
| How long a time must lead before the gathering moves | `comms.time_poll_settle_minutes` | Email and reminders | integer | `0` | the whole village |
| Most letters the village sends in a day | `comms.letters_per_day` | Email and reminders | integer | `3` | the whole village |
| How long the record of each email is kept | `comms.retention_months` | Email and reminders | integer | `18` | the founder or an admin |
| Emails sent per second | `comms.send_rate_per_second` | Email and reminders | integer | `2` | the founder or an admin |
| How long a notification email may wait | `comms.notice_expiry_minutes` | Email and reminders | integer | `120` | the whole village |
| Count when emails are opened | `comms.open_tracking` | Email and reminders | boolean | `false` | the founder or an admin |
| Count which links are clicked | `comms.click_tracking` | Email and reminders | boolean | `false` | the founder or an admin |
| Registrations per IP per hour | `abuse.register_per_ip_hourly` | Abuse guards | integer | `30` | the founder or an admin |
| Failed logins per IP per 15 minutes | `abuse.login_ip_per_quarter_hour` | Abuse guards | integer | `30` | the founder or an admin |
| Failed logins per account per 15 minutes | `abuse.login_account_per_quarter_hour` | Abuse guards | integer | `10` | the founder or an admin |
| Password-reset requests per IP per hour | `abuse.password_reset_per_ip_hourly` | Abuse guards | integer | `10` | the founder or an admin |
| Investor-packet requests per IP per hour | `abuse.investor_docs_per_ip_hourly` | Abuse guards | integer | `3` | the founder or an admin |
| Most of the guide's day one account may use | `assistant.account_day_share_percent` | Abuse guards | integer | `25` | the founder or an admin |
| Fewest guide calls one account may use in a day | `assistant.account_day_share_floor` | Abuse guards | integer | `5` | the founder or an admin |
| Guide calls a day for visitors with no account | `assistant.anonymous_day_calls` | Abuse guards | integer | `150` | the founder or an admin |
| Guide calls a day for one address with no account | `assistant.anonymous_address_day_calls` | Abuse guards | integer | `40` | the founder or an admin |
| Model drafts from a document per account per hour | `documents.model_drafts_per_hour` | Abuse guards | integer | `6` | the founder or an admin |
| Model drafts from a document per account per day | `documents.model_drafts_per_day` | Abuse guards | integer | `12` | the founder or an admin |
| Keep handled form submissions for | `retention.submissions_days` | Data lifecycle | integer | `365` | the founder or an admin |
| Keep read notifications for | `retention.notifications_days` | Data lifecycle | integer | `90` | the founder or an admin |
| Leave an unreferenced upload alone for | `uploads.orphan_grace_days` | Data lifecycle | integer | `30` | the founder or an admin |
| Draft call syntheses in the background at half price | `assistant.synthesis_batch` | Automation | boolean | `false` | the founder or an admin |
| Show the map's structure to visitors | `map.public_structure` | Village map | boolean | `true` | the whole village |
| Show the coordination concierge | `map.concierge_enabled` | Village map | boolean | `true` | the whole village |
| Contact requests a member may send per day | `map.contact_daily_cap` | Village map | integer | `5` | the whole village |
| Contact requests one person receives per day | `map.contact_recipient_daily_cap` | Village map | integer | `3` | the whole village |
| Show open quests on the map | `map.show_quests` | Village map | boolean | `true` | the whole village |
| Highlight openings | `map.vacant_highlight` | Village map | boolean | `true` | the whole village |
| Keep contact message bodies for | `map.contact_retention_days` | Village map | integer | `180` | the founder or an admin |
| Largest photograph a member may upload | `map.photo_max_mb` | Village map | integer | `8` | the founder or an admin |
| Photographs one place may hold | `map.photos_per_place` | Village map | integer | `60` | the whole village |
| Photographs one member may add per day | `map.photos_per_member_daily` | Village map | integer | `12` | the whole village |
| Reports that hide a photograph on their own | `map.photo_report_hide_threshold` | Village map | integer | `3` | the whole village |
| Keep the record of a removed photograph for | `map.photo_tombstone_days` | Village map | integer | `180` | the founder or an admin |
| Show who holds each role to visitors | `org.public_people` | The village's people | boolean | `true` | the founder or an admin |
| Ask visitors for their name and email before the portal | `entrance.required` | The village's people | boolean | `false` | the founder or an admin |
| Keep the investor page for the investors you accept | `investors.gate` | The village's people | boolean | `false` | the founder or an admin |
| Portal entrance: Turnstile site key | `entrance.turnstile_site_key` | The village's people | text | blank | the founder or an admin |
| Portal entrance: Brevo list | `entrance.brevo_list_id` | The village's people | integer | `0` | the founder or an admin |
| Portal entrance: who to write to about what is kept | `entrance.privacy_contact` | The village's people | text | blank | the founder or an admin |
| Portal entrance: background video | `entrance.background_video` | The village's people | text | blank | the founder or an admin |
| Portal entrance: background video on phones | `entrance.background_video_mobile` | The village's people | text | blank | the founder or an admin |
| Portal entrance: background still image | `entrance.background_poster` | The village's people | text | blank | the founder or an admin |
| Portal entrance: minutes to look around before the code | `entrance.look_minutes` | The village's people | integer | `3` | the founder or an admin |
| Portal entrance: pages to look at before the code | `entrance.look_pages` | The village's people | integer | `3` | the founder or an admin |
| Portal entrance: keep the pages visitors opened for | `entrance.views_keep_days` | The village's people | integer | `365` | the founder or an admin |
| Ask the circle to consent after the conversations | `org.consent_after_interviews` | The village's people | boolean | `false` | the whole village |
| A factual AI note on each application, for the people reviewing | `gate.ai_note` | The village's people | boolean | `false` | the whole village |
| The words of the letters tick on the role proposal form | `proposals.letters_tick` | The village's people | text | `Yes, send me news and invitations from the village, like open calls and gatherings. I can stop any time.` | the whole village |
| The role that sends first replies to applicants | `org.onboarding_role` | The village's people | text | blank | the whole village |
| The role that decides applicants beside the welcoming role | `org.community_role` | The village's people | text | blank | the whole village |
| The role that follows up with an applicant's references | `org.reference_followup_role` | The village's people | text | blank | the whole village |
| The role that makes the final call on an applicant | `org.final_call_role` | The village's people | text | blank | the whole village |
| Short role names on an applicant's booking buttons | `org.role_short_labels` | The village's people | text | blank | the whole village |
| The standard questions for a reference's follow-up | `org.reference_questions` | The village's people | text | `How do you know them, and for how long? What are they great at? Where might they need support? Would you work with them again? Why? Anything else we should know?` | the whole village |
| Days before an applicant is reminded to book a conversation | `org.nudge_book_days` | The village's people | integer | `3` | the whole village |
| Days before the team is reminded of a step that waits | `org.nudge_step_days` | The village's people | integer | `3` | the whole village |
| Days the step with the anchor circle usually takes | `org.agreement_step_days` | The village's people | integer | `7` | the whole village |
| Days after arrival when the team is warned a proposal will close | `org.close_warning_days` | The village's people | integer | `75` | the whole village |
| The all-hands meeting's day | `org.all_hands_day` | The village's people | text | `Monday` | the whole village |
| The all-hands meeting's time | `org.all_hands_time` | The village's people | text | `12:00` | the whole village |
| The all-hands meeting's time zone | `org.all_hands_timezone` | The village's people | text | `America/Costa_Rica` | the whole village |
| The all-hands meeting's video link | `org.all_hands_link` | The village's people | text | blank | the whole village |
| Days before an undecided proposal closes | `org.application_close_days` | The village's people | integer | `90` | the whole village |
| Longest reply in days a proposer was ever promised (a floor for the moon cycles) | `org.applicant_reply_days` | The village's people | integer | `7` | the whole village |
| Moon cycles we tell a proposer they will hear back within | `org.reply_window_moons` | The village's people | integer | `1` | the whole village |
| The role that answers partner proposals | `org.partnerships_role` | The village's people | text | blank | the whole village |
| Voice clips an applicant may record beside their answers | `org.voice_clips_max` | The village's people | integer | `24` | the whole village |
| Longest voice clip outside the role proposal | `org.voice_clip_seconds` | The village's people | integer | `180` | the whole village |
| Spoken recordings one member may have written down in an hour | `org.voice_dictation_per_hour` | The village's people | integer | `20` | the whole village |
| Spoken recordings one member may have written down in a day | `org.voice_dictation_per_person_day` | The village's people | integer | `40` | the whole village |
| Spoken recordings written down for all members in a day | `org.voice_dictation_per_day` | The village's people | integer | `200` | the whole village |
| Review each proposal before the conversations | `org.review_before_conversations` | The village's people | boolean | `false` | the whole village |
| The team that signs letters to applicants | `org.letter_team` | The village's people | text | blank | the whole village |
| The way to stay close, named in the not-invited letter | `org.stay_close_name` | The village's people | text | blank | the whole village |
| Where the way to stay close is | `org.stay_close_link` | The village's people | text | blank | the whole village |
| A gathering to invite people to | `org.letter_gathering` | The village's people | text | blank | the whole village |
| Where the letters point for events | `org.letter_events_link` | The village's people | text | blank | the whole village |
| Roles accepted from a sync start unlisted | `org.sync_starts_unlisted` | The village's people | boolean | `false` | the whole village |
| The track a role without one reads as | `org.default_track` | The village's people | text | blank | the whole village |
| A role needs a complete card before anyone can apply | `org.apply_needs_complete_card` | The village's people | boolean | `false` | the whole village |
| The role that holds first conversations | `org.first_conversation_role` | The village's people | text | blank | the whole village |
| The circle that consents paid roles | `org.paid_consent_circle` | The village's people | text | blank | the whole village |
| Show the CCOS term on circle and role card headings | `org.ccos_terms` | The village's people | boolean | `true` | the whole village |
| How we see conflict, before the conflict steps | `org.conflict_intro` | The village's people | longtext | `Conflict helps us evolve. As a culture, we meet it as an opportunity for growth, so everyone in it can take something good from it. Together we seek to understand what each conflict teaches us, so that every one helps us grow stronger.` | the whole village |
| Feature the founding team on the Roles page | `org.founding_team` | The village's people | boolean | `false` | the whole village |
| The founding team's roles | `org.founding_team_roles` | The village's people | text | blank | the whole village |
| Show pay ranges on role cards | `org.show_pay_ranges` | The village's people | boolean | `false` | the whole village |
| Show each reward share as its own amount | `org.pay_split_amounts` | The village's people | boolean | `false` | the whole village |
| Beyond the role: the prompt about growing through the work | `org.beyond_prompt_grow` | The village's people | text | blank | the whole village |
| Beyond the role: the prompt about showing up for the team | `org.beyond_prompt_team` | The village's people | text | blank | the whole village |
| Beyond the role: the prompt about the land and the community | `org.beyond_prompt_land` | The village's people | text | blank | the whole village |
| Beyond the role: the prompt about a gift beyond the role | `org.beyond_prompt_gift` | The village's people | text | blank | the whole village |
| How your guide speaks | `guide.voice` | Companions | longtext | blank | the whole village |
| Questions one companion may ask a day | `companions.max_questions_per_day` | Companions | integer | `3` | the whole village |
| Roles that have a companion | `companions.role_ids` | Companions | text | `all` | the whole village |
| When a moon counts as far from what was agreed | `moon_review.far_off_pct` | The founding team | integer | `25` | the whole village |
| How compensation works, on every role card | `org.pay_shape` | The founding team | text | blank | the whole village |
| The at-risk line under the pay shape | `org.pay_shape_at_risk` | The founding team | text | blank | the whole village |
| The note under the pay shape | `org.pay_shape_note` | The founding team | text | blank | the whole village |
| Ways to get to know us before applying | `org.founding_know_us` | The founding team | longtext | `Join a community call Visit the land Share a meal with us` | the whole village |
| The note while a way to get to know us is not ticked | `org.founding_know_us_note` | The founding team | longtext | `We encourage you to do these, but if you haven't, you can still apply, especially if you've been invited to, or if you live far away and the next call is more than a week away, or if you feel you're an incredibly strong candidate.` | the whole village |
| The last community call recording | `org.founding_recording_link` | The founding team | text | blank | the whole village |
| Where to join the next community call | `org.founding_call_link` | The founding team | text | blank | the whole village |
| Where to book a land tour | `org.founding_tour_link` | The founding team | text | blank | the whole village |
| Where to find the next potluck | `org.founding_potluck_link` | The founding team | text | blank | the whole village |
| Land tours and potlucks are running | `org.tours_resumed` | The founding team | boolean | `false` | the whole village |
| Where someone completely new explores first | `org.founding_steward_path_link` | The founding team | text | blank | the whole village |
| Where to sign up for the newsletter | `org.newsletter_link` | The founding team | text | blank | the whole village |
| What the first cycle looks like | `org.founding_first_cycle` | The founding team | longtext | `Your first cycle is one month. At its end, either side may choose to stop there, with thanks.` | the whole village |
| The first conversations after joining | `org.founding_first_conversations` | The founding team | longtext | blank | the whole village |
| A note when the proposal changes | `org.founding_updated_note` | The founding team | text | blank | the whole village |
| Lines every role card shows under what the village needs | `org.role_card_shared` | The founding team | longtext | blank | the whole village |
| The sessions every role attends | `org.role_card_rhythm` | The founding team | longtext | blank | the whole village |
| When a role's first review happens | `org.role_card_first_review` | The founding team | text | blank | the whole village |
| Nationality line on every open role | `org.role_card_nationality` | The founding team | text | blank | the whole village |
| The first steps once someone is selected | `org.role_card_onboarding` | The founding team | longtext | blank | the whole village |
| Tooltips for your own words on the role cards | `org.role_card_word_tips` | The founding team | longtext | blank | the whole village |
| Other ways to join: the resident path tile | `org.other_ways_seeder_title` | The founding team | text | `Become a Founding Seeder` | the whole village |
| Other ways to join: the line under the resident path tile | `org.other_ways_seeder_line` | The founding team | text | `Live here one day? Start on the resident path.` | the whole village |
| Other ways to join: the gifts tile | `org.other_ways_gifts_title` | The founding team | text | `Offer your gifts` | the whole village |
| Other ways to join: the line under the gifts tile | `org.other_ways_gifts_line` | The founding team | text | `Volunteer or work-trade: tell us what you would like to give.` | the whole village |
| Decline letter: offer next steps | `org.decline_next_steps_on` | The founding team | boolean | `true` | the whole village |
| Decline letter: the line above the next steps | `org.decline_next_steps_intro` | The founding team | text | `If you would like to stay close, here are three ways in.` | the whole village |
| Decline letter: the waitlist line | `org.decline_next_steps_waitlist` | The founding team | text | `Other roles are coming soon. Ask to hear when one opens:` | the whole village |
| Decline letter: the quests line | `org.decline_next_steps_quests` | The founding team | text | `Quests anyone can take today:` | the whole village |
| Let members RSVP | `events.rsvp_enabled` | Events | boolean | `true` | the whole village |
| Show gatherings this far ahead | `events.upcoming_days` | Events | integer | `90` | the whole village |
| Keep finished gatherings listed for | `events.past_visible_days` | Events | integer | `30` | the whole village |
| Soft reports that auto-hide a post | `forum.report_hide_threshold` | Forum | integer | `3` | the whole village |
| Messages one member may send per minute | `messaging.sends_per_minute` | Messages | integer | `20` | the whole village |
| Largest group conversation | `messaging.max_members` | Messages | integer | `50` | the whole village |
| Which forum category the feed shows | `feed.category_slug` | Feed | text | `village-life` | the whole village |
| Weave the village's own milestones into the feed | `feed.show_system_events` | Feed | boolean | `true` | the whole village |
| How much of a long post the feed shows | `feed.max_post_length` | Feed | integer | `600` | the whole village |
| Guests can request stays | `stay.guest_booking_enabled` | Stays | boolean | `true` | the whole village |
| New stays autopay by default | `stay.autopay_default` | Stays | boolean | `true` | the whole village |
| Hour nightly credits post (UTC) | `stay.autopay_post_hour` | Stays | integer | `10` | the whole village |
| Low-balance warning threshold | `stay.low_balance_warn_nights` | Stays | integer | `2` | the whole village |
| Grace nights below zero | `stay.grace_nights` | Stays | integer | `2` | the whole village |
| Most nights purchasable at once | `stay.max_purchase_nights` | Stays | integer | `60` | the whole village |
| Credit expiry (0 = never) | `stay.credit_expiry_days` | Stays | integer | `0` | the whole village |
| Members can gift credits to each other | `stay.credits_transferable` | Stays | boolean | `false` | the whole village |
| Work-exchange quest tag | `stay.work_exchange_tag` | Stays | text | `work-exchange` | the whole village |
| Stay requests per member per day | `stay.request_daily_cap` | Stays | integer | `5` | the whole village |
| Largest single price change | `exchange.price_change_max_pct` | Exchange | integer | `20` | the whole village |
| The village's share of each swap | `exchange.swap_spread_bps` | Exchange | integer | `0` | the whole village |
| Abandoned card checkouts are released after | `exchange.order_expiry_hours` | Exchange | integer | `48` | the whole village |
| Card-bought tokens settle before they can be swapped | `exchange.swap_fiat_hold_days` | Exchange | integer | `45` | the whole village |
| Most a member can receive in one swap | `exchange.swap_max_receive_per_order` | Exchange | integer | `500` | the whole village |
| Intake award, % of appraisal | `library.intake_award_pct` | Library | integer | `75` | the whole village |
| Intake credits per member per cycle | `library.intake_member_cycle_cap` | Library | integer | `500` | the whole village |
| Dual sign-off above (appraisal) | `library.intake_dual_signoff_over` | Library | integer | `200` | the whole village |
| Borrowing escrow, % of value | `library.escrow_pct` | Library | integer | `25` | the whole village |
| Usage fee per loan, % of value | `library.usage_fee_pct` | Library | integer | `5` | the whole village |
| Loan length | `library.loan_days_default` | Library | integer | `14` | the whole village |
| Dispute deadline | `library.dispute_deadline_days` | Library | integer | `14` | the whole village |
| Intake stall alarm | `library.intake_stall_days` | Library | integer | `7` | the whole village |
| Library reservations per member per day | `library.reserve_daily_cap` | Library | integer | `10` | the whole village |
| Largest single purchase (USD) | `payments.purchase_limit_per_order_usd` | Payments | integer | `1000` | the whole village |
| 30-day purchase limit per member (USD) | `payments.purchase_limit_30d_usd` | Payments | integer | `3000` | the whole village |
| Annual purchase limit per member (USD) | `payments.purchase_limit_annual_usd` | Payments | integer | `10000` | the whole village |
| Largest checkout donation | `payments.donation_max_usd` | Payments | integer | `50000` | the whole village |
| Alert when a metric moves this much | `health.alert_change_pct` | Health | integer | `40` | the whole village |
| Featured badges per member | `badges.max_featured` | Badges | integer | `3` | the whole village |
| Share bug reports and ideas with the platform team | `platform.feedback_relay` | Platform | boolean | `true` | the founder or an admin |
| Turn accepted reports into work orders | `feedback.fix_desk` | Platform | boolean | `false` | the founder or an admin |
| Who accepts a small, clear fix | `feedback.green_lane` | Platform | choice | `hold` | the founder or an admin |
| Work orders a day | `feedback.fix_desk_day_orders` | Platform | integer | `5` | the founder or an admin |
| Builders may see a report's picture | `feedback.builders_see_pictures` | Platform | boolean | `false` | the founder or an admin |
| Cooling-off before a key lands with nobody to co-sign | `platform.cosign_cooling_hours` | Platform | integer | `48` | the founder or an admin |
| How long a key waits for its co-sign | `platform.cosign_expiry_hours` | Platform | integer | `72` | the founder or an admin |
| The guide's helper in Admin | `platform.admin_helper` | Platform | boolean | `true` | the founder or an admin |
| The guide's dock in Admin | `platform.admin_guide_dock` | Platform | choice | `auto` | the founder or an admin |
| The garden in Admin | `platform.admin_garden` | Platform | boolean | `true` | the founder or an admin |
| The guide prepares money settings | `platform.admin_guide_money` | Platform | boolean | `true` | the founder or an admin |
| Addresses that hear about crashes | `ops.crash_alert_recipients` | Platform | text | blank | the whole village |
| Visitors who must hit a crash before it emails | `ops.crash_spread_visitors` | Platform | integer | `3` | the founder or an admin |
| Window for counting visitors who hit a crash | `ops.crash_spread_minutes` | Platform | integer | `60` | the founder or an admin |
| Hours between emails about the same crash | `ops.crash_email_every_hours` | Platform | integer | `24` | the founder or an admin |
| Days browser crash reports are kept | `ops.crash_keep_days` | Platform | integer | `30` | the founder or an admin |
| Let admins change the app's words in place | `words.edit_in_place` | Platform | boolean | `true` | the founder or an admin |
| Hour the changed words go live | `words.publish_hour` | Platform | integer | `4` | the founder or an admin |
| The solar event that opens the village year | `calendar.year_anchor` | Calendar | choice | `december_solstice` | the whole village |
| Hemisphere | `calendar.hemisphere` | Calendar | choice | `north` | the whole village |
| Mark the cross-quarter days | `calendar.cross_quarters` | Calendar | boolean | `false` | the whole village |
| Your village's own seasons | `calendar.seasons` | Calendar | text | blank | the whole village |
| Introductions one person receives per day | `introductions.recipient_daily_cap` | Introductions | integer | `3` | the whole village |
| Match score floor | `introductions.match_floor` | Introductions | integer | `3` | the whole village |
| Days an introduction stays open | `introductions.opportunity_days` | Introductions | integer | `10` | the whole village |
| Keep match reasoning for | `introductions.retention_days` | Introductions | integer | `90` | the whole village |
| Share of credits a leaver keeps | `exit.keep_pct.credit` | Exit | percentage | `100` | the whole village |
| Share of Voice a leaver keeps | `exit.keep_pct.voice` | Exit | percentage | `100` | the whole village |
| Share of recognition a leaver keeps | `exit.keep_pct.recognition` | Exit | percentage | `0` | the whole village |
| Share of equity a leaver keeps | `exit.keep_pct.equity` | Exit | percentage | `100` | the whole village |
| Where the rest of a settled balance goes | `exit.remainder_account` | Exit | choice | `settlement` | the whole village |
| Days of cooling before a balance settles | `exit.cooling_days` | Exit | integer | `0` | the whole village |
| What happens to Voice at a departure | `exit.voice_on_exit` | Exit | choice | `keep` | the whole village |
| Credits per Voice when converting | `exit.voice_convert_rate` | Exit | decimal | `0` | the whole village |
| Value above which a departure needs the village to agree | `exit.vote_over` | Exit | integer | `0` | the whole village |
| A leaver may sell kept credits back to the village | `exit.sellback_enabled` | Exit | boolean | `false` | the whole village |
| Share of its members' needs this village aims to meet | `needs.totality_target_pct` | Needs | percentage | `0` | the whole village |
| Rung a need aims for when nobody said otherwise | `needs.default_depth_target` | Needs | choice | `satisfied` | the whole village |
| Share of members a need aims to reach when nobody said otherwise | `needs.default_breadth_pct` | Needs | integer | `100` | the whole village |
| Smallest count of members that may be shown | `needs.aggregate_floor` | Needs | integer | `3` | the whole village |
| Whether naming the village's needs target is asked before launch | `needs.launch_requirement` | Needs | choice | `recommended` | the whole village |
| Members who must answer before a pulse average shows | `journal.pulse_floor` | Journal | integer | `1` | the whole village |
| Every member has a task board unless a steward turns one off | `memberTasks.listDefault` | Journal | boolean | `true` | the whole village |
| Tasks from Organisational Memory arrive as offers | `memberTasks.libraryOffers` | Journal | boolean | `false` | the whole village |
| Days an offered task waits | `memberTasks.offerReturnDays` | Journal | integer | `14` | the whole village |
| Vouched pins that open the whole map | `hiddenmap.unlock_pins` | Hidden map | integer | `7` | the whole village |
| Vouches one pin needs before it counts | `hiddenmap.vouches_per_pin` | Hidden map | integer | `1` | the whole village |
| How exactly a new pin is shown beyond the open members | `hiddenmap.default_precision` | Hidden map | choice | `region` | the whole village |
| Show dots to members whose map has not opened | `hiddenmap.teaser` | Hidden map | boolean | `false` | the whole village |
| What the hidden map is drawn on | `hiddenmap.basemap` | Hidden map | choice | `none` | the whole village |
| Closest the picture under the pins will zoom | `hiddenmap.basemap_max_zoom` | Hidden map | integer | `13` | the whole village |
| Days the record of who looked is kept | `hiddenmap.access_log_days` | Hidden map | integer | `90` | the whole village |
| Hours a second member has to approve a copy of the map | `hiddenmap.export_hours` | Hidden map | integer | `24` | the whole village |
| Days between paid return visits to the same pin | `hiddenmap.visit_pay_days` | Hidden map | integer | `30` | the whole village |
| Vouched plantings paid per member each week | `hiddenmap.paid_plantings_per_week` | Hidden map | integer | `5` | the whole village |
| Largest photo a member may add to a pin | `hiddenmap.photo_max_mb` | Hidden map | integer | `12` | the whole village |
| Our agent may make the changes we approve in the chat | `agents.lead_approved_writes` | Connector | boolean | `true` | the whole village |
| A person's agent may send the letters they approve to applicants and to people who sent a form | `agents.send_applicant_letters` | Connector | boolean | `true` | the whole village |
| The place line read at drop in | `sessions.place_line` | Live Sessions | text | blank | the whole village |
| How long a live session runs unless its opener says otherwise | `sessions.default_minutes` | Live Sessions | integer | `60` | the whole village |
| Default language | `village.default_locale` | Language | choice | `en` | the whole village |
| Offer Español | `village.offer_locale.es` | Language | boolean | `true` | the whole village |

## Membership

3 dials. 3 for the whole village.

### Vouches that admit a member

How many people have to say they know somebody before that person becomes a member. The default matches how a village starts: it launches when a founder brings two more and all three carry the launch, which leaves exactly the vouchers the fourth member needs, so this number is read from the launch bar itself. A vouch cannot be taken back, so this bar is only ever crossed forwards. 0 turns vouching off: no number of vouches admits anybody, and a steward's super vouch is how people are admitted. Raise it and a young village may not be able to admit anybody at all, which is what the steward override exists for.

| Fact | Value |
| --- | --- |
| Key | `membership.vouches_required` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 0 to 20 |
| Counted in | vouches |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Joining is by invitation

When on, an account can only be made with an invitation link a member sent, by email sign-up or by Google. Anybody else can still look around, and is asked to send a request to join, which lands in the admin queue. When off, anybody can make an account, and an invitation link still counts as the inviter's vouch.

| Fact | Value |
| --- | --- |
| Key | `membership.invite_only` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### The role that greets a new arrival

The role whose holders are told the moment somebody joins. Greeting belongs to a role, so the village re-seats it each season and the message follows with nobody editing a setting. Leave it empty and the founders hear it, which is also what happens when the role is named and nobody is sitting in it: a village that has not built its org chart yet, and one whose greeter stepped down last week, both still find out that a person arrived. Paste the role id from the org chart.

| Fact | Value |
| --- | --- |
| Key | `arrival.greeter_role` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Season places

5 dials. 5 for the whole village.

### What takes part each season

Who proposes to take part in a season: each circle, which a live holder of any role in it proposes for, or each member for themselves. Places, the waitlist and seasons served are all counted in this unit.

| Fact | Value |
| --- | --- |
| Key | `season_places.who` |
| Type | choice, one of a fixed list |
| Default | `circle` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

What it may be set to:

- `circle` Each circle. A circle proposes together, and holds one place.
- `member` Each member. Every member proposes for themselves.

### Seasons before no proposal is needed

After holding a place in this many seasons, a circle takes part in the next one without a proposal. The season it is in now counts. Leave it blank and every season needs a proposal. 0 means nobody ever needs one.

| Fact | Value |
| --- | --- |
| Key | `season_places.free_after` |
| Type | integer, a whole number |
| Default | blank, which is every season needs a proposal |
| Range | 0 to 40 |
| Counted in | seasons |
| Left blank | every season needs a proposal, and 0 is the number zero |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Places in a season

How many circles can take part in one season. Over it, a circle that was adopted, or that has served its seasons, waits in order and takes the first place that frees, and its people are told. Lowering it removes nobody: places already held stand. Leave it blank for no cap. 0 means no places.

| Fact | Value |
| --- | --- |
| Key | `season_places.cap` |
| Type | integer, a whole number |
| Default | blank, which is no cap |
| Range | 0 to 100000 |
| Counted in | places |
| Left blank | no cap, and 0 is the number zero |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The role that picks a circle's team

Every season starts fresh: each member applies, and each circle's team for the season is picked from everyone who applied. Name the role whose holder in each circle picks it, as your circles call it. Leave it blank, or leave a circle without a live holder of that role, and every role holder in the circle can pick.

| Fact | Value |
| --- | --- |
| Key | `season_crew.picker_role` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### A circle needs a season place to pick a team

When on, a circle picks a team for a season only while it holds a place in that season, so the places in a season cap how many circles take part.

| Fact | Value |
| --- | --- |
| Key | `season_crew.needs_place` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

## Governance

63 dials. 53 for the whole village, 10 for the founder or an admin.

### What a role asks for before anyone applies

Roles that ask for something completed before a member may apply: a product they paid for, a quest consented to them, or both. One entry per role, joined by semicolons: role-id = product:product-id, quest:quest-id. A reversed payment does not count. Leave it blank and no role asks for anything.

| Fact | Value |
| --- | --- |
| Key | `roles.prerequisites` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### How sensing is weighted

Sensing gathers support before a ballot opens. Choose whether it gives everyone an equal voice, or mirrors Voice holdings so you can see how a weighted vote would land. Where the binding vote itself happens, here or on your DAO, is decided by the governance module and its own weight setting.

| Fact | Value |
| --- | --- |
| Key | `governance.voice_weighting` |
| Type | choice, one of a fixed list |
| Default | `equal` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `equal` One person, one voice. Everyone's sensing counts the same, regardless of what they hold. Simplest and most equal.
- `hypha-mirror` Mirror Hypha Voice holdings. Sensing is weighted by each member's Voice token balance, so the informal step previews how a formal Hypha decision would land.

### The proposer bar: earned recognition to propose

Earned recognition a member needs before they can OPEN mechanics proposals and sponsor others' drafts (below it, they can still draft; a qualified member's sponsorship opens a draft). The base posture is 0: any member may propose. Raise it to ask for earned standing first. Admins and founders always qualify.

| Fact | Value |
| --- | --- |
| Key | `governance.hypha_threshold` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 10000000 |
| Counted in | Gratitude |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How long a topic stays open for sensing

Days a proposal collects perspectives before it can move to a decision. Long enough that quiet people get heard, short enough that momentum survives.

| Fact | Value |
| --- | --- |
| Key | `governance.sensing_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 90 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Mechanics proposals per member per cycle

How many game-rule change proposals one member may open per cycle. A ceiling on flooding, not on participation: supporting and sponsoring other proposals is never limited.

| Fact | Value |
| --- | --- |
| Key | `governance.proposals_per_member_per_cycle` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 1 to 100 |
| Counted in | per cycle |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Supporters before a proposal can go to the vote

How many members must support a mechanics proposal in-game before it can be taken to the binding vote. The sensing step: proposals gather perspectives here first, and only what the village actually wants reaches a ballot. Where that ballot happens is set by how village-wide ballots decide, on this village's own dials or in your Hypha space. 0 turns the gate off, and any open proposal can go straight to the vote.

| Fact | Value |
| --- | --- |
| Key | `governance.proposal_support_threshold` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 10000 |
| Counted in | supporters |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Governance hub URL

Base URL of the hub that listens to the chain for this village. When a proposal's Hypha URL is pasted in, the platform registers the on-chain proposal id with this hub (signed with the shared governance secret) so the verified outcome can find its way home. Empty means this village has no hub: nothing is registered and nothing is sent anywhere. Fill it in only if you run a hub or have been given one to point at.

| Fact | Value |
| --- | --- |
| Key | `governance.hub_url` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Apply verified proposals automatically

When on, a proposal verified as passed on-chain applies itself: instantly for instant dials, at the next cycle close when the set touches any cycle-timed dial (the whole set waits together; a set applies atomically or not at all). Turning this OFF is the founder's emergency brake: verified proposals hold, stewards are notified, and applying becomes a human act until it is turned back on. Founder-held on purpose.

| Fact | Value |
| --- | --- |
| Key | `governance.auto_apply_enabled` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Which decisions a steward can stop

A steward can stop a decision the village has already carried, inside the window before it lands, and has to say why. This names which kinds of decision are inside that reach. Leave it as all while the village is young; name a shorter list, or none, as it learns to trust its own agreements. A village with no steward and self-executing agreements is a healthy village, not a broken one. Advisory votes are never in reach, because they change nothing. Neither is the ballot that seats or unseats a steward, so the role can never stop its own removal.

| Fact | Value |
| --- | --- |
| Key | `governance.steward_subjects` |
| Type | text, free text, one line |
| Default | `all` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Which sizes of decision a steward can stop

Every decision carries a size: routine, structural, or constitutional. This names the sizes a steward may stop inside the window before a decision lands, and a veto needs the decision to be in reach on both this list and the one above. The default is constitutional on its own, so the role can pause the changes that reshape the village and leaves the smaller ones alone. Write them separated by commas, or write all. Leave it empty and no steward can stop anything, which is a healthy village and not a broken one. Changing this is priced at the top tier and no steward can stop the change, because a role that could veto an edit to its own limits would have none.

| Fact | Value |
| --- | --- |
| Key | `governance.steward_veto_tiers` |
| Type | text, free text, one line |
| Default | `constitutional` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Payouts above this wait three days before they are sent

A payout the village votes through is sent the moment it passes. Above this amount it waits the steward window first, so somebody can catch a send that would empty a purse or reward the wrong work. The amount is counted in whole tokens of whatever token is being sent, so a village holding several tokens with very different sizes should set this against the one it actually pays people in. Zero makes every payout wait.

| Fact | Value |
| --- | --- |
| Key | `governance.payout_delay_over` |
| Type | integer, a whole number |
| Default | `1000` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### A veto needs a majority of the stewards

Off by default, and off means any one seated steward can stop a decision on their own. Turn it on and a village with several stewards runs them as a council: stopping a decision then takes a majority of the seated roles, so one role alone cannot hold the village up. Changing this is priced at the top tier, and no steward can stop the change, because a role that could veto an edit to its own limits would have none.

| Fact | Value |
| --- | --- |
| Key | `governance.steward_council` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### How long a steward has to stop a change

A change to the Game that the village has passed does not take effect straight away. It is stamped with a landing instant and a steward may stop it until then, with a reason that goes on the record. This is the least notice a steward gets, counted from the moment the vote closes. 72 hours is the floor and cannot be lowered; a village may give its stewards longer. A decision that sends tokens is not held by this: a steward stops one of those by voting no while the ballot is still open.

| Fact | Value |
| --- | --- |
| Key | `governance.veto_hours` |
| Type | integer, a whole number |
| Default | `72` |
| Range | 72 to 720 |
| Counted in | hours |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### How long a change waits when every steward already said yes

When every seated steward votes yes on a decision, nobody is left to stop it, so it does not need the whole steward window. It still waits this many hours after the vote closes, because the countdown is the village's notice that a change is coming. It only ever shortens the wait: a number above the steward window counts as the steward window. A village with no seated stewards never gets this, because nobody said yes. Zero lets a change land as soon as the vote closes whenever every steward agrees.

| Fact | Value |
| --- | --- |
| Key | `governance.consent_notice_hours` |
| Type | integer, a whole number |
| Default | `24` |
| Range | 0 to 720 |
| Counted in | hours |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Cycles a passed decision waits before it is written off

A decision the village passed is stamped with the instant it takes effect. If it is still sitting there this many cycles after that instant, it is closed and the village is told. The door back is to withdraw and rewrite it, which keeps everybody who backed it. Set it higher for a village that turns the automatic landing off for long stretches.

| Fact | Value |
| --- | --- |
| Key | `governance.landing_expiry_cycles` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 12 |
| Counted in | cycles |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Cooldown after a governed rule change

After a dial is changed by a passed proposal, this many days must pass before a new proposal may move that same dial again. Prevents rule-thrash and vote fatigue. 0 turns the cooldown off.

| Fact | Value |
| --- | --- |
| Key | `governance.change_cooldown_days` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 365 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Changes one proposal may carry

The most changes a single proposal may gather and put to one vote. Connected changes travel together and pass or fail as one, at the bar of the hardest change among them. A smaller number keeps every proposal short enough to read in one sitting. 1 to 50.

| Fact | Value |
| --- | --- |
| Key | `governance.change_set_cap` |
| Type | integer, a whole number |
| Default | `22` |
| Range | 1 to 50 |
| Counted in | changes |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Change requests one member may gather at once

How many change requests one member may be gathering at the same time, before they open them for review. Reviewing, commenting on and supporting other members' change requests is never limited.

| Fact | Value |
| --- | --- |
| Key | `governance.change_requests_gathering_per_member` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 1 to 50 |
| Counted in | change requests |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Days a change request is reviewed before its vote

How long the village has to ask questions, raise concerns and objections, and suggest edits before a change request may go to the vote. The clock starts again whenever a change or the why is edited. 0 lets a change request go to the vote as soon as its objections are answered.

| Fact | Value |
| --- | --- |
| Key | `governance.change_request_review_days` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 0 to 30 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When a change to the Game Mechanics can go to the vote

always_open lets anyone take a change set to the vote on any day. last_days_of_cycle:7 opens it in the last seven days before the moon turns, so the village reads its changes together. last_days_of_season:14 opens it in the last two weeks of the season that is running. custom:1-7 names your own days of the cycle, counted from the moon. A window decides when a vote may OPEN: a vote already running is never closed by a window shutting, and a proposal coming back after a veto or an objection opens outside its window for the grace named below.

| Fact | Value |
| --- | --- |
| Key | `governance.window_changeset` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When a change to what the village mints can go to the vote

The window a minting change opens in, in the same words as the change set window above. This one is separate because a village that wants its minting read together can hold minting to a window while everything else stays open. A change set carrying a minting element is held to the stricter of the two.

| Fact | Value |
| --- | --- |
| Key | `governance.window_mint_rule` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When a change to how votes are counted can go to the vote

The window a vote-mode switch opens in, in the same words as the change set window above. A change set carrying a mode switch is held to this window as well as its own, so the biggest change in a bundle cannot ride into an open week under a small one.

| Fact | Value |
| --- | --- |
| Key | `governance.window_governance_mode` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When declaring a role can go to the vote

The window a proposal that declares a new role opens in, in the same words as the change set window above.

| Fact | Value |
| --- | --- |
| Key | `governance.window_role_declare` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When seating a role can go to the vote

The window a proposal that asks somebody to sit in a role opens in, in the same words as the change set window above. Hold this one open while a village is young: a role nobody can be asked to fill is a role that stays empty until the calendar allows it.

| Fact | Value |
| --- | --- |
| Key | `governance.window_role_seat` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When taking a role back can go to the vote

The window a proposal that takes a role back opens in, in the same words as the change set window above. A village that windows this one is choosing to wait before it can remove somebody, so leave it always open unless you have a reason you can say out loud.

| Fact | Value |
| --- | --- |
| Key | `governance.window_role_unseat` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When moving a power to a role can go to the vote

The window a proposal that moves a power from the admin panel to a role opens in, in the same words as the change set window above.

| Fact | Value |
| --- | --- |
| Key | `governance.window_power_transfer` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When granting a power can go to the vote

The window a proposal that grants a power to a role opens in, in the same words as the change set window above.

| Fact | Value |
| --- | --- |
| Key | `governance.window_power_grant` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When handing a power back can go to the vote

The window a proposal that hands a power back to the admin panel opens in, in the same words as the change set window above.

| Fact | Value |
| --- | --- |
| Key | `governance.window_power_return` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### When changing the governing purpose can go to the vote

The window a proposal that changes this village's governing purpose statement opens in, in the same words as the change set window above. This is the sentence every other change is judged against, so a village that wants it read together is the village most likely to window it.

| Fact | Value |
| --- | --- |
| Key | `governance.window_gps_change` |
| Type | text, free text, one line |
| Default | `always_open` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### How long a proposal coming back may open outside its window

A resubmission after objections, a veto override and a renewal of a trial are all proposals coming back, and the village has already been asked once. Each of them may open outside its kind's window for this many days after the decision it comes back from closed. Set this to 0 and a single steward's veto becomes unanswerable until the next window opens.

| Fact | Value |
| --- | --- |
| Key | `governance.window_grace_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 0 to 90 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### How voting weight is assigned

What one member's vote weighs on an on-site ballot. Equal gives every eligible member the same single vote. Token weighs votes by each member's balance of the weight token at the moment a ballot opens. Custom weighs votes by the allocation table you keep under Voting weights, where a member with no allocation weighs zero. Whatever you choose, each ballot freezes the weights when it opens, and every allocation change is on a permanent record any member can read.

| Fact | Value |
| --- | --- |
| Key | `governance.weight_mode` |
| Type | choice, one of a fixed list |
| Default | `equal` |
| Range | one of the choices below |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

What it may be set to:

- `equal` One person, one vote. Every eligible member weighs the same.
- `token` Token balance. Weight is each member's balance of the weight token when the ballot opens.
- `custom` Custom allocation. Weight comes from the allocation table. No allocation means no weight.

### The weight token

Which token weighs votes when the weight mode is token. Only tokens this platform itself governs can be chosen: a token governed on Hypha is a display-only mirror here, and a ballot may never make this platform a second source of truth for it. The default is the recognition token, which nobody can buy, so weight in the default posture is earned appreciation.

| Fact | Value |
| --- | --- |
| Key | `governance.weight_token` |
| Type | text, free text, one line |
| Default | `gratitude` |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Cap one member's voting weight

Turns on a ceiling on how much of the vote any one member carries. It only matters when the weight mode is token, where a member weighs their balance, so one large holder could meet quorum alone or carry a vote. With this on, when a ballot opens no member carries more than the share below of that ballot's vote, and the rest of the vote is shared among everyone else in proportion to what they hold. What it costs: a large holder's balance past the cap stops counting, and on a small roll balances stop counting at all: with fewer than 5 members holding weight at the default 20 (100 divided by the cap), everyone weighs the same. It is off unless you turn it on.

| Fact | Value |
| --- | --- |
| Key | `governance.weight_cap_on` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### The most voting weight one member can carry

While the cap above is on, the largest share of a ballot's vote that one member can carry. It only matters in token mode, and only with the cap switched on. At 20, a member holding 90 beside four members holding 2.5 each carries a fifth of the vote, the same as each of them, and members under the cap keep their balance in full. With fewer than 5 members holding weight at 20, everyone weighs the same, because five shares of 20 is the least that makes a whole vote. Lower spreads power wider and needs more holders before balances count at all. To have no cap, turn the switch off. This number never does that.

| Fact | Value |
| --- | --- |
| Key | `governance.weight_cap_pct` |
| Type | percentage, a percentage |
| Default | `20` |
| Range | 1 to 100 |
| Counted in | % |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Cap the weight one member counts from cash

Turns on a ceiling on how much of one member's weight token balance a ballot counts from cash they put in: Voice from donations, investment, dues, and hand-mints a steward marked as cash. It only matters when the weight mode is token. Nothing is taken from anybody: the balance stays exactly as minted, and only the ballot's count stops at the number below. Raising or lowering it applies from the next ballot that opens. Works with: 'The most weight one member counts from cash'. It is off unless you turn it on.

| Fact | Value |
| --- | --- |
| Key | `governance.weight_cap_cash_on` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |
| Shown to the public | Members only. A signed-out visitor does not see it on the rules page, in the change history or in the village's news; every member sees it in full and may propose a change. |

### The most weight one member counts from cash

While the cash cap above is on, the most of one member's balance, in whole tokens, that a ballot counts from cash. A member's balance is split into its cash part and its other part by the share of everything minted to them that came from each, so waning takes from both alike. At 1000, a member holding 3000 that came from cash counts 1000 of it on every ballot, and any part from work or other contributions counts under its own cap. At 0, with the switch on, nothing from cash counts at all, because a cap of zero means zero. To have no cash cap, turn the switch off.

| Fact | Value |
| --- | --- |
| Key | `governance.weight_cap_cash` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 1000000000 |
| Counted in | tokens |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |
| Shown to the public | Members only. A signed-out visitor does not see it on the rules page, in the change history or in the village's news; every member sees it in full and may propose a change. |

### Cap the weight one member counts from other contributions

Turns on a ceiling on how much of one member's weight token balance a ballot counts from everything that is not cash: quests, roles, accepted proposals, and hand-mints marked as something other than cash. A source nobody has classified counts here. It only matters when the weight mode is token. The balance stays exactly as minted, and only the ballot's count stops at the number below. Raising or lowering it applies from the next ballot that opens. Works with: 'The most weight one member counts from other contributions'. It is off unless you turn it on.

| Fact | Value |
| --- | --- |
| Key | `governance.weight_cap_other_on` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |
| Shown to the public | Members only. A signed-out visitor does not see it on the rules page, in the change history or in the village's news; every member sees it in full and may propose a change. |

### The most weight one member counts from other contributions

While the cap above is on, the most of one member's balance, in whole tokens, that a ballot counts from contributions other than cash. With both caps on, the most any one member counts is the two numbers added together. At 0, with the switch on, nothing from other contributions counts, because a cap of zero means zero. To have no cap on other contributions, turn the switch off.

| Fact | Value |
| --- | --- |
| Key | `governance.weight_cap_other` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 1000000000 |
| Counted in | tokens |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |
| Shown to the public | Members only. A signed-out visitor does not see it on the rules page, in the change history or in the village's news; every member sees it in full and may propose a change. |

### Unity needed to pass

Of the votes cast for or against, the share that must be in favor for a ballot run on the village's own dials to pass. Abstentions help a ballot reach quorum and take no side here. 100 asks for consensus in effect; the Hypha surface this inherits from runs at 80.

| Fact | Value |
| --- | --- |
| Key | `governance.unity_pct` |
| Type | percentage, a percentage |
| Default | `80` |
| Range | 50 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Quorum needed to count

The share of the electorate's total voting weight that must show up, counting abstentions, before a ballot's outcome counts at all. Below this the ballot closes as no quorum, whatever the votes said. Each ballot freezes this number when it opens.

| Fact | Value |
| --- | --- |
| Key | `governance.quorum_pct` |
| Type | percentage, a percentage |
| Default | `20` |
| Range | 1 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### Ask again when too few vote

Off by default, and off means a ballot that misses quorum ends there. Turn it on and a ballot that misses quorum opens once more on the same question, for as many days as the first, needing half the quorum. If that one misses too, a simple majority of the votes cast decides it: more yes than no carries it and a tie does not. Only ballots opened after it is switched on are asked again. A steward or an admin may switch it on at any time as a failsafe, and every switch is recorded and announced on the village feed. Switching it off is the village's to decide.

| Fact | Value |
| --- | --- |
| Key | `governance.quorum_fallback` |
| Type | choice, one of a fixed list |
| Default | `off` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

What it may be set to:

- `off` Off. A ballot that misses quorum ends as it closes.
- `on` On. A ballot that misses quorum is asked again once, at half the quorum.

### How long a ballot stays open

Days between a ballot opening and its votes locking. Votes can be changed freely until then. The clock closes the ballot when the window ends and the village's own engine reads the result, so nobody chooses the moment. A change to the Game then waits again, for the window a steward can stop it in.

| Fact | Value |
| --- | --- |
| Key | `governance.vote_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 30 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### How long a consent window stays open

Days an objection window runs on a consent ballot. A consent decision passes when the window has ended, participation met quorum, and no objection still stands open. Objections are ruled by a facilitator, and every ruling is attributed and explained on the record.

| Fact | Value |
| --- | --- |
| Key | `governance.consent_window_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 30 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How village-wide ballots decide

The method a village-wide ballot uses when nothing more specific applies. Your own dials use the unity and quorum settings above. Majority means more than half of the votes cast carries it. Consensus means everyone who takes a side agrees. Consent means a decision passes when nobody sustains a reasoned objection. Hypha keeps the shipped loop: proposals go to your Hypha space for the binding vote.

| Fact | Value |
| --- | --- |
| Key | `governance.default_method` |
| Type | choice, one of a fixed list |
| Default | `custom` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

What it may be set to:

- `custom` This village's own dials. Uses the unity and quorum settings above.
- `majority` Majority. More than half of the votes cast carries it.
- `consensus` Consensus. Everyone who takes a side agrees.
- `consent` Consent. Passes when no reasoned objection stands.
- `hypha` Decide on Hypha. The shipped loop: the binding vote happens in your Hypha space.

### Routine changes: quorum floor

The least share of the village's voting weight that must turn up before an ordinary change to the Game can be decided. Ordinary means a number the village tunes while it plays. 0 leaves it entirely to your own quorum setting above, which is the shipped posture. Raise it to ask for more attention on every change, however small.

| Fact | Value |
| --- | --- |
| Key | `governance.tier_routine_quorum_pct` |
| Type | percentage, a percentage |
| Default | `0` |
| Range | 0 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Routine changes: unity floor

The least share of the votes cast for or against that must be in favour before an ordinary change to the Game carries. 0 leaves it entirely to your own unity setting above, which is the shipped posture.

| Fact | Value |
| --- | --- |
| Key | `governance.tier_routine_unity_pct` |
| Type | percentage, a percentage |
| Default | `0` |
| Range | 0 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Structural changes: quorum floor

The least share of the village's voting weight that must turn up before a structural change can be decided. Structural means it changes how the village decides or who belongs to it: the unity and quorum settings themselves, how ballots decide, who may be admitted, what the village mints, and turning a part of the Game on or off. The shipped 50 is this platform's starting number and your village may raise it. It cannot go below the platform floor.

| Fact | Value |
| --- | --- |
| Key | `governance.tier_structural_quorum_pct` |
| Type | percentage, a percentage |
| Default | `50` |
| Range | 50 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Structural changes: unity floor

The least share of the votes cast for or against that must be in favour before a structural change carries. The shipped 80 is the number this platform inherited from Hypha, and it is a starting point your village may raise. It cannot go below the platform floor.

| Fact | Value |
| --- | --- |
| Key | `governance.tier_structural_unity_pct` |
| Type | percentage, a percentage |
| Default | `80` |
| Range | 80 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Constitutional changes: quorum floor

The least share of the village's voting weight that must turn up before a constitutional change can be decided. Constitutional means it changes the rules for changing the rules: how voting weight is assigned, which token carries weight, and these bars themselves. The shipped number is 97, which leaves room for 3 in 100 to be unreachable on the day. Going higher is allowed and the Game will warn you why it is risky.

| Fact | Value |
| --- | --- |
| Key | `governance.tier_constitutional_quorum_pct` |
| Type | percentage, a percentage |
| Default | `97` |
| Range | 97 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Constitutional changes: unity floor

The least share of the votes cast for or against that must be in favour before a constitutional change carries. The shipped number is 97. Going higher is allowed and the Game will warn you why it is risky.

| Fact | Value |
| --- | --- |
| Key | `governance.tier_constitutional_unity_pct` |
| Type | percentage, a percentage |
| Default | `97` |
| Range | 97 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### The tier a veto override is passed at

A steward can veto a change the village passed. The village can bring the same proposal back and pass it again at this tier, and then it lands whatever any steward says. This names which tier that is: the highest one your village works at. Moving this setting costs whatever the tier it currently names costs, so lowering it is as hard as the bar you are lowering.

| Fact | Value |
| --- | --- |
| Key | `governance.highest_tier` |
| Type | choice, one of a fixed list |
| Default | `constitutional` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

What it may be set to:

- `routine` Routine. Your own unity and quorum settings decide an override.
- `structural` Structural. An override asks the structural bar: how the village decides.
- `constitutional` Constitutional. An override asks the highest bar this platform ships.

### Yeses it takes to launch

How many of the people the launch asks must say yes for the village to start its Game. The vote cannot open with fewer than this many on its roll, and it carries the moment this many have said yes, unless somebody on the roll has said no. The default is three, and it is never fewer. A founder sets it before the Game starts. After that it moves only by a vote at the highest tier your village works at.

| Fact | Value |
| --- | --- |
| Key | `governance.launch_min_electorate` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 3 to 50 |
| Counted in | members |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Who the launch vote asks

Who is on the roll when the village votes to start its Game. Each person on it counts once, and a no from any one of them holds the vote until they change their answer. A founder sets this before the Game starts. After that it moves only by a vote at the highest tier your village works at, which every member answers.

| Fact | Value |
| --- | --- |
| Key | `governance.launch_roll` |
| Type | choice, one of a fixed list |
| Default | `founders` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

What it may be set to:

- `founders` Founding members. Only members who hold the founder role answer the launch vote.
- `members` Every member. Every member who holds a voice answers the launch vote.

### Minting rule changes: quorum floor

The least share of the village's voting weight that must turn up before a change to what the village mints can be decided. This one sits on top of the structural tier, so raising it asks for more attention on minting alone without moving every other structural change with it. Cannot be set below the platform floor.

| Fact | Value |
| --- | --- |
| Key | `governance.subject_mint_rule_quorum_pct` |
| Type | percentage, a percentage |
| Default | `50` |
| Range | 50 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Minting rule changes: unity floor

The least share of the votes cast for or against that must be in favour before a change to what the village mints carries. 0 leaves it to the structural tier and your own unity setting.

| Fact | Value |
| --- | --- |
| Key | `governance.subject_mint_rule_unity_pct` |
| Type | percentage, a percentage |
| Default | `0` |
| Range | 0 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Roles speaking for other beings count toward quorum

Your village can seat a voice for a being that is not a person: a mountain, a river, the trees, the wolves. A member or a bot holds that role and casts its vote. This says whether the weight on such a role is part of the count that decides whether enough of the village turned up. Off, which is how it ships, leaves that weight out of the count on both sides of the sum, and a vote cast from the role still counts toward agreement. On counts it like any member's, and weight that provably cannot answer drops out of the count instead.

| Fact | Value |
| --- | --- |
| Key | `governance.nonhuman_in_quorum` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Cycles of silence before a role leaves the count

When roles speaking for other beings do count toward quorum, this is how many cycles of casting nothing it takes before such a role's weight drops out of the count. A role nobody holds drops out straight away. The weight is always shown beside the people count, so the village can see how much of its Voice is silent. Nothing here changes a threshold: it changes what the threshold is measured against.

| Fact | Value |
| --- | --- |
| Key | `governance.absent_cycles` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 24 |
| Counted in | cycles |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

### Consent between meetings runs as a trial

On, proposals sent to the anchor circle for consent run in full (asks, notices, tasks, answers, results) and every page and record says nothing binds yet. Off, the results are the circle's decisions. Switch it off when the circle is ready.

| Fact | Value |
| --- | --- |
| Key | `consent.trial` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Hours the anchor circle has to answer a proposal

How long a proposal sent for consent stays open. Asking for a call pauses it; an amendment starts it again. Silence counts as consent only for a person the message reached, and never on a proposal tagged as needing a clear yes.

| Fact | Value |
| --- | --- |
| Key | `consent.window_hours` |
| Type | integer, a whole number |
| Default | `48` |
| Range | 1 to 336 |
| Counted in | hours |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The roles that consent to a member's role proposal

The roles whose holders are asked to consent or object when a member submits a role proposal for next season. Paste role ids from the org chart, separated by commas, or write anchor for every role seated in the anchor circle. A person holding several of them is asked once, and the member who proposes is never asked about their own proposal. Leave it empty and the holders of the circles the proposed roles sit in are asked. A holder of the power to place people in roles still records the adoption.

| Fact | Value |
| --- | --- |
| Key | `org.role_proposal_consent_roles` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### The fewest yeses that consent a member's role proposal

Set above 0, a member's role proposal is consented the moment this many of the people asked have said yes and nobody has objected. Any objection blocks it, silence never counts, and answers stay open until it is decided. 0 keeps the platform's rule: everyone asked says yes, or the 2 business days pass with no objection and at least one yes.

| Fact | Value |
| --- | --- |
| Key | `org.role_proposal_min_consents` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 20 |
| Counted in | yeses |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### The roles that advise on a member's role proposal

The roles whose holders are sent a submitted role proposal to read and advise on. Advice is a comment the circle and the member read; it never counts toward consent and never blocks. Paste role ids from the org chart, separated by commas. A holder of a consenting role consents instead. Leave it empty and nobody is sent a proposal to advise on.

| Fact | Value |
| --- | --- |
| Key | `org.role_proposal_advise_roles` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### A daily notice of the proposals waiting on a member's answer

On, a member with proposals still waiting on their answer gets one notice a day listing them. Off, they get the first notice only.

| Fact | Value |
| --- | --- |
| Key | `consent.daily_digest` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Village

14 dials. 13 for the whole village, 1 for the founder or an admin.

### The village's own circle, for budget lines about the whole village

Every cash budget line belongs to a circle. A line for the whole village, like a sheet row that names no circle, goes on this one. Leave it empty and the budget finds it on the org chart: the active circle set as the link circle, or else the lead circle, or else the one circle with no parent. With none of those, an upload row that names no circle is refused until this is set. Paste the circle id from the org chart.

| Fact | Value |
| --- | --- |
| Key | `budgets.village_circle_id` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Light mode's paper

How light mode draws the member pages. Plain is the clean Golden Hour page. Weathered map turns it into an old map: aged, crumpled and foxed paper with a burnt edge, cards on weathered pages each torn its own way, and Garamond headings. Dark mode and Admin stay as they are.

| Fact | Value |
| --- | --- |
| Key | `look.light_paper` |
| Type | choice, one of a fixed list |
| Default | `plain` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `plain` Plain. The clean Golden Hour page.
- `sea-chart` Weathered map. Weathered paper, pages torn each their own way, and Garamond headings.

### Light or dark on a first visit

Which mode a person sees the first time they arrive, before they have chosen one. Anyone can switch in the header, and their own choice is kept from then on. Weathered map shows only in light mode.

| Fact | Value |
| --- | --- |
| Key | `look.default_mode` |
| Type | choice, one of a fixed list |
| Default | `light` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `light` Light. The day page, and Weathered map where the village chose it.
- `dark` Dark. The night page.

### Fill the phone's bottom bar from where members go

On, a signed-in member's bottom bar on a phone keeps its fixed places (Home first, the member's path, More last) and fills the two places between with the pages members visit most across the village, plus one place for the page that member visits most on their own phone. Visits are counted per page per day with no person in the count, and the personal place is worked out on the member's own phone and never sent. Off, every member sees the village's fixed bar, as before.

| Fact | Value |
| --- | --- |
| Key | `nav.responsive_bar` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Places on the bottom bar for the village's most visited pages

How many of the bar's two changing places go to the pages members visit most across the village, pinned pages included. Home, the member's path and More never move. With the personal place on, it takes the second of the two.

| Fact | Value |
| --- | --- |
| Key | `nav.popular_slots` |
| Type | integer, a whole number |
| Default | `2` |
| Range | 1 to 2 |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Keep one bottom bar place for each member's own most visited page

On, one place on the bar shows the page that member visits most, when it is not already on the bar. It is worked out on their own phone from their own visits and changes at most once a day. Off, both changing places go to the village's most visited pages.

| Fact | Value |
| --- | --- |
| Key | `nav.personal_slot` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How often the bottom bar's village pages are looked at again

The village's most visited pages are worked out again at most this often, from the visits of the four periods before. Between times the bar stays exactly as it is, so a member's thumb learns where things are.

| Fact | Value |
| --- | --- |
| Key | `nav.refresh_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 90 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How clearly a page must lead before it takes a place on the bottom bar

A page not on the bar replaces one that is only when it was visited this many percent more. Higher keeps the bar steadier; 0 lets the bar follow every small change.

| Fact | Value |
| --- | --- |
| Key | `nav.swap_margin_pct` |
| Type | integer, a whole number |
| Default | `20` |
| Range | 0 to 200 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Pages the bottom bar always keeps

Addresses that always take the bar's first places after Home, in this order, whatever the visits say: for example /quests. Separate them with commas or new lines. They count toward the places above.

| Fact | Value |
| --- | --- |
| Key | `nav.pinned` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Pages the bottom bar never shows

Addresses that never take a place on the bar, for the village or for a member's own place, however often they are visited. Separate them with commas or new lines.

| Fact | Value |
| --- | --- |
| Key | `nav.excluded` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Village Pulse length

How many recent happenings the public activity feed shows. Nothing is deleted; this is how far back the page reaches, not how much the village keeps.

| Fact | Value |
| --- | --- |
| Key | `village.pulse_max_entries` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 10 to 200 |
| Counted in | entries |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where the land's satellite picture comes from

Which imagery provider Where the Land Is fetches the village's picture from. A provider that needs a key reads it from Admin, Integrations, where its card appears once it is chosen here. Blank leaves the choice to the host, which may have set one for this deployment. Some providers forbid keeping their pictures, and Where the Land Is says which before anything is fetched.

| Fact | Value |
| --- | --- |
| Key | `village.satellite_provider` |
| Type | choice, one of a fixed list |
| Default | blank |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `` Left to the host. Reads SATELLITE_PROVIDER on the host. With nothing there either, no picture is fetched and the map draws its own ground.
- `village-upload` The village's own aerial photograph. No provider and no key: an admin uploads the picture.
- `esri-open` Esri World Imagery, no key. Kept on the village's own volume.
- `sentinel2` Copernicus Sentinel-2. Needs the address of a Sentinel-2 WMS service.
- `mapbox` Mapbox Static Images. Needs a Mapbox token.
- `google` Google Maps Static. Needs a Google Maps Static API key.
- `esri` Esri World Imagery. Needs an ArcGIS API key.

### The date this village counts Moon 1 from

Leave blank and Moon 1 is the moon your village launched under, which is what almost every village wants. Set a date here to count from a different moon: the moon containing the date you give becomes Moon 1, and every moon after it counts on from there. A date in the future is allowed, and until it arrives your moons are shown with their dates and no number. Moon numbers are a label the platform works out each time it draws a screen, so moving this date renames what people see and changes nothing that has been recorded, settled or paid.

| Fact | Value |
| --- | --- |
| Key | `village.first_moon_at` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where this village shares its own source code

The footer shows a second source link, named for your village, when this is set. Leave it empty if you run the software as published, because the footer already links the public Village OS code. If this village runs a changed version, set it to the https address of your own copy of the code, because the licence says the people who use your village must be able to get it.

| Fact | Value |
| --- | --- |
| Key | `village.source_url` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Gratitude

12 dials. 12 for the whole village.

### Base sending allowance per cycle

THE allowance behind every way of giving in this village: written acknowledgments on the Gratitude page, and taps of appreciation on the feed. A member's own figure is this number times their stage multiplier under Progression, so the stock ladder runs from 105 a cycle at Guest to 525 at Sage. Set it to 0 and nobody gives anything at any stage. Raise it and every stage rises with it, and so does the amount any one person may receive, because that ceiling is this figure divided by 'Full sends per cycle'. The default is 105 because it divides evenly by the default of 7 full sends, which is what makes a full send a whole 15 Gratitude at Guest and 75 at Sage. A figure that does not divide evenly still works: the ceiling rounds down and the remainder is given as a smaller gift. Unused allowance does not roll over. Giving mints fresh Gratitude for the person being thanked and takes nothing from the giver's own balance, so this allowance is what bounds it. Works with: 'Full sends per cycle', 'Gratitude each heart sends', 'Hearts one member can tap for another per cycle', and 'Sending-budget multiplier' under Progression.

| Fact | Value |
| --- | --- |
| Key | `gratitude.base_budget` |
| Type | integer, a whole number |
| Default | `105` |
| Range | 0 to 100000 |
| Counted in | Gratitude |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Value pool distributed at each cycle close

How many tokens the village shares out when a lunar cycle closes. The pool is split among everyone in proportion to the recognition they received that cycle, so you decide how much there is and the community's appreciation decides where it goes. Set it to 0 to turn distribution off and let gratitude stay a signal on its own.

| Fact | Value |
| --- | --- |
| Key | `gratitude.pool_per_cycle` |
| Type | integer, a whole number |
| Default | `1000` |
| Range | 0 to 1000000000 |
| Counted in | tokens |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Which token the pool pays

The token the cycle pool pays out, for example your village's credits. The list holds the tokens this village issues itself, and it leaves out the recognition token on purpose: recognition is the signal, this is the value, and keeping them apart is what stops appreciation from becoming a price. Rename your tokens in the token registry and they change here too.

| Fact | Value |
| --- | --- |
| Key | `gratitude.pool_token` |
| Type | text, free text, one line |
| Default | `credits` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Full sends per cycle

How many people it takes to give a whole allowance away, and so how many full-strength gifts a member has each cycle. At the default of 7 the most any one person can receive is a seventh of the giver's allowance, across as many sends as they like, so thanking seven people spends everything. Set it to 1 and one person can receive somebody's whole allowance. Set it to 100 and it takes a hundred people to spend one. Sending to more people than this is allowed and always was: the ceiling bounds the AMOUNT one person may receive and never the number of sends, so a wider circle simply means smaller gifts. It counts written acknowledgments and feed hearts TOGETHER, so neither channel can carry what the other refuses. The ceiling is the base sending allowance times the giver's stage multiplier, divided by this number, so at the stock ladder 7 means 15 Gratitude to one person at Guest and 75 at Sage. It never falls below 1 Gratitude, so a small allowance and a large count cannot combine into a village where nobody can give anything at all. This is also the dial that bounds concentrated VOICE while Gratitude is the weight token under Governance: it decides how much of one member's standing may come from a single relationship. Works with: 'Base sending allowance per cycle', 'Gratitude each heart sends', 'Hearts one member can tap for another per cycle', and 'Sending-budget multiplier' under Progression.

| Fact | Value |
| --- | --- |
| Key | `gratitude.full_sends_per_cycle` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 1000 |
| Counted in | full sends |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Require a message with every acknowledgment

When on, Gratitude cannot be sent silently. The message is what makes recognition mean something to the person receiving it.

| Fact | Value |
| --- | --- |
| Key | `gratitude.require_message` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days before close to nudge unsent gratitude

How many days before a cycle closes each member who still has gratitude to send gets one warm note saying how much is left and when the cycle closes, with the people they worked with this cycle one tap away on the send panel. Once per member per cycle, never more. The note sends nothing itself: every gift still goes through the send panel. A member can turn it off in their notification settings. Set it to 0 to switch the nudge off for the whole village.

| Fact | Value |
| --- | --- |
| Key | `gratitude.nudge_days_before_close` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 0 to 14 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The rhythm the village keeps time by

Whether a cycle is a moon or a calendar month. The moon is the default and is what every village has run on: budgets refill, caps reset and the settlement lands at the new moon, so the village keeps its own rhythm instead of the one on an office wall. Calendar months suit a village whose money and reporting already run that way. The switch is a constitutional change and lands only where a cycle ends, with every finished cycle settled first, so no cycle is ever cut in half or settled against a clock it was not played on. Every cycle already closed keeps the name and the dates it closed under, whichever rhythm the village moves to.

| Fact | Value |
| --- | --- |
| Key | `cycle.mode` |
| Type | choice, one of a fixed list |
| Default | `lunar` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a constitutional vote, at the highest bar the village has set |

What it may be set to:

- `lunar` The moon. New moon to new moon, about 29.5 days. Boundaries come from a checked-in table of true new moons.
- `calendar` The calendar month. First of the month to first of the month, UTC. Cycles carry ids like month-2026-09.

### How the end of a moon comes to a decision

What happens when a moon ends and its value is waiting to be released. On 'The village votes', which is the default, the platform notices the moon ended, works out exactly what each member would receive, writes that split down and opens a ballot on it; the value moves only if the village passes it, and it pays precisely the amounts the ballot showed even if a setting changes while the vote is open. On 'A founder settles by hand', no ballot is opened and the moon waits for somebody to press Close on the Cycles desk, which is how every village worked before this dial existed. Neither setting lets the platform release value on its own. A moon the village votes down stays open and no value moves; a moon nobody votes on is asked once more and then waits for a person. Works with: 'How long the village has to answer a settlement' below, and 'Cycle pool size' under Gratitude, which is the value being decided.

| Fact | Value |
| --- | --- |
| Key | `cycle.settlement_mode` |
| Type | choice, one of a fixed list |
| Default | `proposal` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

What it may be set to:

- `proposal` The village votes. The moon's split is frozen and put to a ballot. Passing it releases exactly the amounts shown.
- `manual` A founder settles by hand. No ballot is opened. The moon waits for the Close button on the Cycles desk.

### How long the village has to answer a settlement

How many days a settlement ballot stays open. It is held under a moon on purpose: a window longer than a cycle means each moon's vote is still running when the next moon's opens, and a village would be answering two settlements at once with no way to tell them apart. Only read when 'How the end of a moon comes to a decision' is set to 'The village votes'. Works with: 'How the end of a moon comes to a decision' above.

| Fact | Value |
| --- | --- |
| Key | `cycle.settlement_vote_days` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 21 |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### When a member's moon invoice is due

How many days after the new moon review a member's invoice for that moon is due. 0 means the same day: the invoice goes in with the review, on the same day each moon (the lead's rule, 8 Dec 2026). The moon popover and My moon show the date. Works with: the review's send-by day, which the village's moon rhythm sets.

| Fact | Value |
| --- | --- |
| Key | `moon.invoice_due_days_after_review` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 14 |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Gratitude each heart sends

What one tap of appreciation on the feed is worth. A heart is a real send: it comes out of the tapper's own cycle allowance the same way a written acknowledgment does, so a larger heart empties an allowance faster and reaches the per-person share sooner. It will not go above 5, which keeps a tap a small and frequent gesture. Raising it makes every heart heavier and changes nothing about how many a member can leave. Works with: 'Base sending allowance per cycle', 'Share of an allowance any one person can receive', 'Hearts one member can tap for another per cycle', and 'Sending-budget multiplier' under Progression.

| Fact | Value |
| --- | --- |
| Key | `feed.heart_amount` |
| Type | integer, a whole number |
| Default | `1` |
| Range | 1 to 5 |
| Counted in | Gratitude |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Hearts one member can tap for another per cycle

How many separate taps of appreciation one member can leave for another in a cycle. THE ONLY LIMIT IN THE VILLAGE THAT COUNTS TAPS: every other limit on giving counts Gratitude. Each tap spends the tapper's own cycle allowance, so the real ceiling is whichever runs out first, this count or the share of the allowance any one person can receive. At the stock dials a member can leave 5 hearts worth 1 each, well inside a share of 25. Set it to 1 to make a heart a once-per-cycle gesture; set it high and the share becomes the only thing holding the channel. Works with: 'Base sending allowance per cycle', 'Share of an allowance any one person can receive', 'Gratitude each heart sends', and 'Sending-budget multiplier' under Progression.

| Fact | Value |
| --- | --- |
| Key | `feed.max_hearts_per_recipient_per_cycle` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 1 to 20 |
| Counted in | hearts |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

## Ledger

33 dials. 20 for the whole village, 13 for the founder or an admin.

### Issuance cap per lunar cycle

The most this village can bring into existence of one token in one lunar cycle. It counts what the mint faucet issues: hand-mints, co-signed grants, treasury stocking, stay-credit comps, purchases and adjustments, and the credits a work-exchange quest releases all spend the same number. Pay for quests, roles and accepted proposals, and the gratitude pool, issue from faucets of their own and are not counted. COUNTED IN WHOLE TOKENS, so 100 means a hundred of the token and not a hundred of whatever the ledger stores underneath. It is counted NET, so a credit a member spends back into the faucet inside the same cycle stops counting and can be issued again. Two consequences worth knowing before you set it. A busy month of stays or quests can use the cap up before a steward has minted anything by hand, and the refusal a steward then meets says how much of the lunation's issuance came from those doors. And 0 disables every door of the mint faucet for this token, because a cap of zero means zero.

| Fact | Value |
| --- | --- |
| Key | `ledger.admin_mint_cycle_cap` |
| Type | integer, a whole number |
| Default | `10000` |
| Range | 0 to 10000000 |
| Counted in | tokens |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Second steward needed above

A hand-mint larger than this waits for a SECOND steward to agree before any tokens move. COUNTED IN WHOLE TOKENS, so 100 means a hundred of the token. Set it against what a large grant looks like in your village, and know that it is the only place a second pair of eyes is required. The record keeps who asked, who agreed, when, and the exact amount and token, so nobody can change what was signed for afterwards. 0 turns the second signature off. Minting to your own account is refused at any amount and this dial does not reach that rule.

| Fact | Value |
| --- | --- |
| Key | `ledger.admin_mint_cosign_over` |
| Type | integer, a whole number |
| Default | `100` |
| Range | 0 to 10000000 |
| Counted in | tokens |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Members can pay a venture's account

When on, a member can send credits to the account of a venture the village has opened one for, and the people seated in that venture's role see what it holds and every payment in and out. Admins can open venture accounts and read them while this is off, so you can set one up before you switch the door on. A member who runs a venture cannot pay that venture with their own credits. Credits in a venture's account never expire.

| Fact | Value |
| --- | --- |
| Key | `ledger.org_accounts_open` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Credits marked to expire do expire at month end

When on, at the start of each month in the village's timezone, whatever a member still holds of a token marked "Expires each month" in Admin, Tokens moves out of their account and is gone. Only what they held when the month ended is taken. A venture's balance never expires, and a member with a departure open is left for the departure to settle. Off, those credits do not expire. Tokens not marked to expire are never touched.

| Fact | Value |
| --- | --- |
| Key | `ledger.usage_expiry_on` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A venture keeps the seat fees for its own gatherings

When on, the seat fee for a gathering you have marked as run by a venture goes to that venture's account once the gathering is held. Off, or for any gathering no venture runs, the fee goes to the village treasury as it always has. A fee paid by somebody who runs that venture still goes to the treasury.

| Fact | Value |
| --- | --- |
| Key | `ledger.org_service_routing` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Ventures can redeem their credits

When on, the people seated in a venture's role can ask to turn credits the venture holds into money. The credits are held at once, the Treasury pays the venture outside the platform and then confirms with the payment's reference, and only then are the credits destroyed. Nobody who runs the venture can confirm its redemption. Leave this off until your legal review says the village may pay out. Turning it off stops new requests; anything already waiting can still be confirmed, refused or cancelled.

| Fact | Value |
| --- | --- |
| Key | `ledger.org_redemption_open` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Cash brought to the crowdpool earns its tokens

Off, cash a co-founder brings is recorded on the day it arrives, and the tokens it earns are counted from that day and held as owed. On, every held amount is issued, each dated to the day its cash arrived, and new cash earns as it arrives. Leave this off until your legal review says cash may earn the village's tokens. Roles and other help earn on delivery either way.

| Fact | Value |
| --- | --- |
| Key | `crowdpool.cash_tokens_on` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Raise the most one crowdpool part may be worth

No single part of a co-founder's offer may be worth more than ten times the campaign's largest place minimum, in the campaign's own currency. Set a higher figure here, in whole units, to let an unusual offer through. A figure at or below that ceiling changes nothing, so the ceiling can be raised and never lowered. Leave it blank to keep ten times the largest place minimum. Stewards cannot change it.

| Fact | Value |
| --- | --- |
| Key | `crowdpool.part_value_cap_whole` |
| Type | integer, a whole number |
| Default | blank, which is ten times the largest place minimum |
| Range | 0 to 1000000000000 |
| Left blank | ten times the largest place minimum, and 0 is the number zero |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most credits ventures may redeem per cycle

Counted across every venture together, in whole credits, for each cycle: requests still waiting and confirmed ones count, refused and cancelled ones give their credits back and count for nothing. The count starts again at the new cycle. 0 means zero: no venture redeems anything. Start low while the village tries this out, and let whoever holds the village's legal and financial structure set the real number.

| Fact | Value |
| --- | --- |
| Key | `ledger.org_redemption_moon_cap` |
| Type | decimal, a number, fractions allowed |
| Default | `100` |
| Range | 0 to 1000000000 |
| Counted in | credits per cycle |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### What one credit is worth when a venture redeems

In the first currency of the list below. A venture paid in another listed currency is converted at that day's rate, and the rate used is written on the redemption. 0 means there is no rate, and no venture can redeem. Works with: 'Currencies a venture may be paid in'.

| Fact | Value |
| --- | --- |
| Key | `ledger.org_redemption_rate` |
| Type | decimal, a number, fractions allowed |
| Default | `1` |
| Range | 0 to 1000000000 |
| Counted in | per credit |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Currencies a venture may be paid in

Three-letter codes separated by commas. The venture chooses one when it asks. The first one is the currency the rate above is written in.

| Fact | Value |
| --- | --- |
| Key | `ledger.org_redemption_currencies` |
| Type | text, free text, one line |
| Default | `USD` |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Bonus for a circle that finished under its cap

The share of a circle's UNMINTED capacity that comes back to the circle as a bonus, once the village has voted that the circle completed its work. It applies only to circles running on a spending cap, because a cap's unused room disappears when the period turns and there is nothing to reward in a treasury, which the circle simply keeps. COUNTED AS A PERCENTAGE of what the circle did not issue, so 10 against 1000 of unused room pays 100. A bonus is newly minted, so it meets this village's issuance cap for the cycle it is paid in and can be refused there. 0 means no bonus is ever paid, and the completion vote still stands on its own as the village's answer about the work.

| Fact | Value |
| --- | --- |
| Key | `resources.circle_cap_bonus_pct` |
| Type | percentage, a percentage |
| Default | `10` |
| Range | 0 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Hold the tokens while a redemption is open

When this is on, asking to redeem moves the tokens into a holding account straight away. They stay the member's, they stop being spendable, and they come back in full if the redemption is refused, withdrawn, or left to expire. Turning it off leaves them spendable until the moment a steward confirms, which means a member can be paid off the platform on Tuesday, spend the same tokens on Wednesday, and leave the confirmation with nothing to destroy on Thursday. The village has then paid for tokens it never received, and no part of this software notices. Founder held for that reason.

| Fact | Value |
| --- | --- |
| Key | `redemption.holds_on_propose` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Which tokens may be redeemed

Leave this empty and every token this village issues as a spendable credit may be redeemed. Type a comma-separated list of token slugs to narrow it to exactly those. This dial can only ever NARROW. Tokens governed on Base, recognition, voice and standing examples are refused whatever is typed here, so nothing set on this dial can make this platform the source of truth for a cap table, and nothing set here turns governance weight into money. Of the credits a module issues against its own service, a stay credit may be redeemed and a library credit may not: a library credit is a deposit against a shelf and it comes back when the item does.

| Fact | Value |
| --- | --- |
| Key | `redemption.tokens` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Redemptions one member may open per cycle

How many redemptions one member may open in one lunar cycle, counting the ones still waiting on a steward. This is deliberately its own number and not the rule-change proposal cap: asking for value back is a different act from asking to change how the village works, and spending one budget on the other would mean a member who redeems twice has three rule changes left for the moon. 0 closes redemption to everybody.

| Fact | Value |
| --- | --- |
| Key | `redemption.per_member_per_cycle` |
| Type | integer, a whole number |
| Default | `2` |
| Range | 0 to 100 |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A redemption expires after

How long a redemption waits for an answer before it expires on its own and the held tokens go back to the member in full. It is here so a request nobody answers ends by itself instead of holding somebody's balance for as long as the village stays busy. Set it to 0 and a redemption waits forever, which is a real choice for a village that would sooner answer late than expire something.

| Fact | Value |
| --- | --- |
| Key | `redemption.expires_after_days` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 0 to 3650 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Currencies a member may redeem into

Leave this empty and redemptions are counted in the currency this project counts in, which you set on the road to launch, at Set the money. Type a comma-separated list of three-letter codes to offer more than one, and a member chooses which one when they ask. A currency this village cannot convert into still works: what it cannot do is follow the exchange's posted price, and the request then carries what the member asked for and no arithmetic.

| Fact | Value |
| --- | --- |
| Key | `redemption.currencies` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where the rate comes from

Following the exchange means a token is worth what this village currently sells it for, so the two prices can never drift apart while nobody is looking. Setting a rate here is for a village that pays back at a different number from the one it sells at, and it is shown with a warning whenever it pays more than the exchange sells for, because a member could then buy on the exchange and redeem at a profit until the treasury is empty. The warning never blocks anything.

| Fact | Value |
| --- | --- |
| Key | `redemption.rate_source` |
| Type | choice, one of a fixed list |
| Default | `exchange` |
| Range | one of the choices below |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `exchange` Follow the exchange's posted price. The token is worth what this village sells it for right now. A token with no posted price has no rate, and a request for one carries words instead of a number.
- `set` Set a rate here. The village pays back at its own number, whatever it sells at. Set it below.

### Rate set here, per whole token

What one whole token is worth in the first of this village's redemption currencies, read only while the rate above is set here instead of followed. A rate of 0 means there is no rate, so a request carries what the member asked for and no arithmetic, which is the honest state for a village that redeems into services or a share and prices neither. Works with: 'Where the rate comes from' and 'Currencies a member may redeem into'.

| Fact | Value |
| --- | --- |
| Key | `redemption.rate_per_token` |
| Type | decimal, a number, fractions allowed |
| Default | `0` |
| Range | 0 to 1000000000 |
| Counted in | per whole token |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Fee taken from the payment

A share of what a redemption is worth, kept by the village and taken out of the payment it makes off the platform. The tokens are still destroyed in full: a fee is never a smaller burn, and nothing about it is posted to the ledger, because the money it comes out of never entered this software. The member is shown what they asked for, the fee, and what is left, before they ask.

| Fact | Value |
| --- | --- |
| Key | `redemption.fee_pct` |
| Type | percentage, a percentage |
| Default | `0` |
| Range | 0 to 100 |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Fixed fee taken from the payment

A flat amount in the redemption's own currency, kept by the village on top of the share above, for the cost of making a payment at all: a transfer fee, a trip to the bank. Taken out of the payment the same way, and the tokens are still destroyed in full. Works with: 'Fee taken from the payment'.

| Fact | Value |
| --- | --- |
| Key | `redemption.fee_fixed` |
| Type | decimal, a number, fractions allowed |
| Default | `0` |
| Range | 0 to 1000000000 |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Smallest redemption, in money

The least a member may ask to redeem at once, counted in the redemption's own currency, so a village is not settling payments worth less than the transfer costs. 0 means there is no floor. A token with no rate cannot be measured against this, so while this is above 0 a request for an unpriced token is refused instead of passing unmeasured.

| Fact | Value |
| --- | --- |
| Key | `redemption.min_amount` |
| Type | decimal, a number, fractions allowed |
| Default | `0` |
| Range | 0 to 1000000000 |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most in one redemption, in money

The most a member may ask for at once, counted in the redemption's own currency. Leave it blank for no ceiling. 0 means zero: no redemption may be worth anything. Same rule as the floor: while this holds a number, 0 included, a token with no rate is refused instead of passing unmeasured.

| Fact | Value |
| --- | --- |
| Key | `redemption.max_per_request` |
| Type | decimal, a number, fractions allowed |
| Default | blank, which is no ceiling |
| Range | 0 to 1000000000 |
| Left blank | no ceiling, and 0 is the number zero |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most one member may redeem per cycle, in money

Counted across every request one member opens in a lunar cycle, the ones still waiting included, in the redemption's own currency. This is the money twin of 'Redemptions one member may open per cycle', which counts requests and not value: a village that cares how much it pays wants this one, and a village that cares how often it is asked wants that one. Leave it blank for no ceiling. 0 means zero: no member may redeem anything.

| Fact | Value |
| --- | --- |
| Key | `redemption.max_per_member_per_cycle` |
| Type | decimal, a number, fractions allowed |
| Default | blank, which is no ceiling |
| Range | 0 to 1000000000 |
| Left blank | no ceiling, and 0 is the number zero |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How redemption works here

The village's own words for what happens after a member asks: who to speak to, what they will be asked for, how the money actually reaches them. A member reads this before they ask and on every request they have open, and whoever confirms reads it beside the request, so both sides are working from the same instructions. It is shown as plain text with the line breaks you type, and web addresses become links. It is never read as HTML, so nothing typed here can style or script a member's page. Leave it empty and no such card is shown.

| Fact | Value |
| --- | --- |
| Key | `redemption.process_text` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most the village will redeem per cycle, in money

Counted across every member's requests in a lunar cycle, the ones still waiting included. This is the village's own ability to pay, said as a number, and it is the one cap that two members asking at the same moment could otherwise walk through together. Leave it blank for no ceiling. 0 means zero: the village redeems nothing.

| Fact | Value |
| --- | --- |
| Key | `redemption.max_village_per_cycle` |
| Type | decimal, a number, fractions allowed |
| Default | blank, which is no ceiling |
| Range | 0 to 1000000000 |
| Left blank | no ceiling, and 0 is the number zero |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How far under the suggestion one person may set pay

The valuation engine suggests a figure for a role's pay or a quest's price. A figure from this far under the suggestion up to the top of the band is set by one person's word. A figure lower than that needs a written reason and a second signer, or the village decides. A whole percent of the suggestion: 20 means the band starts at 80% of it, and 0 means nothing under the suggestion is inside. Leave it blank to follow the valuation model, which is 10% unless the village saved its own.

| Fact | Value |
| --- | --- |
| Key | `valuation.band_below_pct` |
| Type | integer, a whole number |
| Default | blank, which is follows the valuation model |
| Range | 0 to 100 |
| Counted in | % |
| Left blank | follows the valuation model, and 0 is the number zero |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How far over the suggestion one person may set pay

The other side of the same band. A figure from the bottom of the band up to this far over the suggestion is set by one person's word. A figure higher than that needs a written reason and a second signer, or the village decides. A whole percent of the suggestion: 0 means the suggestion itself is the top of the band, and 10 means up to 110% of it. Leave it blank to follow the valuation model, which is 10% unless the village saved its own.

| Fact | Value |
| --- | --- |
| Key | `valuation.band_above_pct` |
| Type | integer, a whole number |
| Default | blank, which is follows the valuation model |
| Range | 0 to 100 |
| Counted in | % |
| Left blank | follows the valuation model, and 0 is the number zero |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Thanks for a small fix

How much a person is thanked for a small fix they reported, once it is live and someone confirmed it works. Everyone who reported the same thing is thanked this much too. Small is a fix of at most 8 files and 150 changed lines, in the app's pages only, with no change to the database. 0 sends nothing.

| Fact | Value |
| --- | --- |
| Key | `feedback.thanks_small` |
| Type | integer, a whole number |
| Default | `1` |
| Range | 0 to 1000 |
| Counted in | tokens |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Thanks for a medium fix

How much the person who first reported it is thanked for a medium fix, once it is live and someone confirmed it works. Medium is anything between small and large. 0 sends nothing.

| Fact | Value |
| --- | --- |
| Key | `feedback.thanks_medium` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 0 to 1000 |
| Counted in | tokens |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Thanks for a large fix

How much the person who first reported it is thanked for a large fix, once it is live and someone confirmed it works. Large is more than 20 files or 600 changed lines, or a change to the database. 0 sends nothing.

| Fact | Value |
| --- | --- |
| Key | `feedback.thanks_large` |
| Type | integer, a whole number |
| Default | `10` |
| Range | 0 to 1000 |
| Counted in | tokens |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### What thanks for fixes are paid in

The recognition token, given by Game Builder: the village gives it, up to its limit each moon, and it counts toward each person's share of the moon's pool. Or any token the Treasury's mint could mint, minted to them under the same limits as a hand-mint. Choose it in the Store.

| Fact | Value |
| --- | --- |
| Key | `feedback.thanks_token` |
| Type | text, free text, one line |
| Default | `gratitude` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most recognition Game Builder gives in a moon

The most of the recognition token Game Builder gives in one moon, across the whole village, as thanks for fixes. The recognition each person received decides their share of the moon's pool, so what Game Builder gives counts in that share. Past it, thanks wait for the next moon. 0 means none at all.

| Fact | Value |
| --- | --- |
| Key | `feedback.thanks_gratitude_moon_cap` |
| Type | integer, a whole number |
| Default | `200` |
| Range | 0 to 100000 |
| Counted in | Gratitude |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## The Mint

8 dials. 7 for the whole village, 1 for the founder or an admin.

### Voice needed before a member can claim

How much voice someone gathers before their chip turns claimable. What this really sets is how much attention your governance spends: every claim becomes a real proposal in your Hypha space, so a low number fills that space with small ones and a high number leaves people waiting a year for a loop that never visibly closes. At the seeded rates, 100 is ten confirmed quests, or two seasons holding a role, or a mix of both. A good way to pick it: decide how many claim proposals your circle can genuinely consider in one Claims Week, then set this so about that many members qualify.

| Fact | Value |
| --- | --- |
| Key | `economy.voice_claim_threshold` |
| Type | integer, a whole number |
| Default | `100` |
| Range | 1 to 100000000 |
| Counted in | voice |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Earned equity needed before a member can claim

How much earned equity someone gathers before they can carry it across to Hypha. Each claim becomes one proposal in your Hypha space and takes the member's whole balance, and claims open only in Claims Week, so each member raises at most one equity proposal a window. The default of 1 means any equity a member has earned can be claimed. Raise it if your circle would sooner consider fewer, larger claims. Nothing pays earned equity until your village turns on a rule that pays it.

| Fact | Value |
| --- | --- |
| Key | `economy.equity_claim_threshold` |
| Type | integer, a whole number |
| Default | `1` |
| Range | 1 to 100000000 |
| Counted in | equity |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Voice for cash, as a share of the work rate

How much Voice one unit of cash earns, as a percent of what one unit of paid work earns. It applies to cash from the investor path and to a co-founder's crowdpool cash alike; goods and other help earn no Voice from it. The Voice issues when the cash's own units issue, and waits with them while the village's legal switch for cash holds them. Only a member who has signed the membership agreement earns Voice, so a member who has not signed keeps it waiting until they do. At the default of 10, cash earns a tenth of what the same value of work earns. Set it to 0 and cash earns no Voice.

| Fact | Value |
| --- | --- |
| Key | `voice.cash_pct` |
| Type | percentage, a percentage |
| Default | `10` |
| Range | 0 to 100 |
| Counted in | % of the work rate |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How many days Claims Week stays open

Claims open for one window each season, so a whole season of contribution formalises in one governance pass instead of a drip of separate proposals. Outside the window a member's chip reads how much they have gathered and when it next opens. Worth lining the window up so it CLOSES just before your governance actually meets: if it shuts six weeks before anyone votes, claims simply sit and wait.

| Fact | Value |
| --- | --- |
| Key | `economy.claims_week_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 90 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### When each Claims Week begins

Four dates a year, one per season, as MM-DD separated by commas. The default follows the solstices and equinoxes, which is the sun's rhythm and a different clock from the cycle the settlement keeps: a season turn and a cycle boundary fall on different days, and the window opens at midnight in the village timezone. Leave it blank to keep claims open all year, which suits a village that would rather not batch.

| Fact | Value |
| --- | --- |
| Key | `economy.claims_week_starts` |
| Type | text, free text, one line |
| Default | `03-21,06-21,09-23,12-21` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Your Hypha space

The DHO slug that voice claims are raised into, from app.hypha.earth. Until this is set, voice gathers correctly and cannot be claimed, and members are told exactly that. Nobody is shown a button that would fail. Set it ONLY to a space your village controls: a claim is a proposal to move real value, and an intent aimed somewhere else is value leaving through a door you did not open.

| Fact | Value |
| --- | --- |
| Key | `economy.hypha_space` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How much Voice wanes each cycle

How much of each member's Voice wanes at the close of each cycle. Voice that wanes is posted to the village's waning account, so nothing is destroyed and the books still balance. Nobody takes it: it simply does not keep, the way standing does not keep if you stop showing up. Set it to 0 and Voice never wanes. At the default of 1 percent, somebody holding 5 Voice loses 0.05 in a moon and earns it back many times over by holding a role or finishing one quest. An amount too small to reach your token's smallest unit wanes nothing at all, and the settlement counts how many members that was true of. Members who are in the middle of leaving are left alone until their exit is settled. Works with: 'Which Voice wanes' below, and the role and quest payouts under The Mint, because what wanes and what is earned settle against each other over time.

| Fact | Value |
| --- | --- |
| Key | `economy.voice_decay_pct` |
| Type | percentage, a percentage |
| Default | `1` |
| Range | 0 to 100 |
| Counted in | % a cycle |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Which Voice wanes

Which of a member's Voice the waning rate is measured against. One answer is offered today and it is the only honest one: all of it. A member's balance already IS the Voice they have never spent, because the two ways Voice leaves a member here are a claim toward Hypha and the settlement of an exit, and each of those takes it out of the balance the moment it happens. So there is no second pot of unspent Voice for the books to point at, and an option promising one would measure the same number twice and call it a choice. The dial is here so that a village which later gains another way to spend Voice can be given a real second setting without renaming the one it already holds.

| Fact | Value |
| --- | --- |
| Key | `economy.voice_decay_basis` |
| Type | choice, one of a fixed list |
| Default | `all` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

What it may be set to:

- `all` All of a member's Voice. The whole balance wanes at the rate above. This is the ruling as it stands: waning is uniform, over Voice that was bought and Voice that was earned alike.

## Progression

36 dials. 36 for the whole village.

### How long a member has for their season review

A member's season review is due in the last this-many days of the season: it opens this many days before the season's last day and is due on that day. 7 is the last week, so a season ending 20 March asks for it from 13 to 20 March (the lead's rule, 8 Dec 2026). The moon popover shows the window.

| Fact | Value |
| --- | --- |
| Key | `season.review_window_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 30 |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How often every role reopens

A season can end with every role vacated and offered again. Reopening on a rhythm is how a village keeps roles from calcifying, because correcting a bad fit stops needing a confrontation and becomes a date everyone already knew about. A role can opt out on its own card, and a term can always end sooner.

| Fact | Value |
| --- | --- |
| Key | `org.reassignment_cadence` |
| Type | choice, one of a fixed list |
| Default | `season_turn` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `season_turn` Every season turn. Recommended while a village is young: three months is short enough to learn fast and change what is not working.
- `pattern_change` When the season's shape changes. A founding season can run across several turns without reopening every role each time.
- `annual` Once a year. One reopening a year, whatever the seasons did.
- `never` Never. Roles end only on their own term date, or when somebody steps down.

### Most changes one outside batch can propose

How many roles one batch from an outside service can put into a single draft. A village's first import is often its whole structure arriving at once, so the limit starts high. Nothing publishes on a batch's say-so: a steward still reads every line and accepts it before any of it becomes the chart. Lower it once the village is built and imports settle into small changes. A draft somebody builds by hand is never held to it.

| Fact | Value |
| --- | --- |
| Key | `org.proposal_change_limit` |
| Type | integer, a whole number |
| Default | `500` |
| Range | 1 to 10000 |
| Counted in | changes |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A role starts only after: confidentiality

When on, an adopted role does not start until its holder has aligned with the village's confidentiality agreement as it reads now. Write the agreement's words first (Admin, content, the confidentiality section): with no words written, nobody can align, and roles wait.

| Fact | Value |
| --- | --- |
| Key | `org.start_after_confidentiality` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A role starts only after: membership

When on, an adopted role does not start until its holder has aligned with the village's membership letter. Somebody who aligned when they applied is not asked again. No payment is ever part of it.

| Fact | Value |
| --- | --- |
| Key | `org.start_after_membership` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A paid role starts only after its terms

When on, a role whose terms carry pay, an allowance or a bonus does not start until its holder has aligned with those terms, the agreed rate included. Roles with no money in their terms are not asked.

| Fact | Value |
| --- | --- |
| Key | `org.start_after_paid_terms` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The style for portraits drawn for members

How a portrait drawn for a member should look, in a few sentences: the medium, the light, the palette and anything to leave out. A portrait provider puts these words before its own. Only the first 1500 characters are used. Leave it empty and a provider draws in its own neutral style. Members who upload their own picture are not affected.

| Fact | Value |
| --- | --- |
| Key | `characters.forge_style` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Visitor

Multiplies the base Gratitude sending allowance for members at the Visitor stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.visitor` |
| Type | decimal, a number, fractions allowed |
| Default | `0` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Guest

Multiplies the base Gratitude sending allowance for members at the Guest stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.guest` |
| Type | decimal, a number, fractions allowed |
| Default | `1` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Immersant

Multiplies the base Gratitude sending allowance for members at the Immersant stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.immersant` |
| Type | decimal, a number, fractions allowed |
| Default | `1` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Participant

Multiplies the base Gratitude sending allowance for members at the Participant stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.participant` |
| Type | decimal, a number, fractions allowed |
| Default | `1` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Member

Multiplies the base Gratitude sending allowance for members at the Member stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.member` |
| Type | decimal, a number, fractions allowed |
| Default | `2` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Contributor

Multiplies the base Gratitude sending allowance for members at the Contributor stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.contributor` |
| Type | decimal, a number, fractions allowed |
| Default | `2` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Quest Seeker

Multiplies the base Gratitude sending allowance for members at the Quest Seeker stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.quest-seeker` |
| Type | decimal, a number, fractions allowed |
| Default | `2` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Initiate

Multiplies the base Gratitude sending allowance for members at the Initiate stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.initiate` |
| Type | decimal, a number, fractions allowed |
| Default | `2` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Co-Creator

Multiplies the base Gratitude sending allowance for members at the Co-Creator stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.co-creator` |
| Type | decimal, a number, fractions allowed |
| Default | `3` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Role Holder

Multiplies the base Gratitude sending allowance for members at the Role Holder stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.role-holder` |
| Type | decimal, a number, fractions allowed |
| Default | `3` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Guide

Multiplies the base Gratitude sending allowance for members at the Guide stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.guide` |
| Type | decimal, a number, fractions allowed |
| Default | `4` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Sending-budget multiplier: Sage

Multiplies the base Gratitude sending allowance for members at the Sage stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.

| Fact | Value |
| --- | --- |
| Key | `progression.multiplier.sage` |
| Type | decimal, a number, fractions allowed |
| Default | `5` |
| Range | 0 to 100 |
| Counted in | x base budget |
| Who may change it | the whole village |
| A change takes effect | at the next cycle close |
| What it costs to change | a routine vote |

### Consented quests to reach Quest Seeker

How many consented quests advance a member to the Quest Seeker stage. Raising it never demotes anyone retroactively on its own: stages are recomputed from live counts.

| Fact | Value |
| --- | --- |
| Key | `progression.quests_for.quest-seeker` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 1000 |
| Counted in | consented quests |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Stage that unlocks: forum.post

Which rung of the ladder grants "forum.post" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.forum.post` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: proposal.open

Which rung of the ladder grants "proposal.open" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.proposal.open` |
| Type | choice, one of a fixed list |
| Default | `co-creator` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: map.viewPeople

Which rung of the ladder grants "map.viewPeople" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.map.viewPeople` |
| Type | choice, one of a fixed list |
| Default | `guest` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: terms.read

Which rung of the ladder grants "terms.read" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.terms.read` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: map.contact

Which rung of the ladder grants "map.contact" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.map.contact` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: stay.member_rate

Which rung of the ladder grants "stay.member_rate" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.stay.member_rate` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: message.send

Which rung of the ladder grants "message.send" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.message.send` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: exchange.buy

Which rung of the ladder grants "exchange.buy" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.exchange.buy` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: exchange.swap

Which rung of the ladder grants "exchange.swap" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.exchange.swap` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: mechanics.propose

Which rung of the ladder grants "mechanics.propose" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.mechanics.propose` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: event.rsvp

Which rung of the ladder grants "event.rsvp" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.event.rsvp` |
| Type | choice, one of a fixed list |
| Default | `guest` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: ballot.vote

Which rung of the ladder grants "ballot.vote" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.ballot.vote` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: member.vouch

Which rung of the ladder grants "member.vouch" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.member.vouch` |
| Type | choice, one of a fixed list |
| Default | `contributor` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: map.photograph

Which rung of the ladder grants "map.photograph" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.map.photograph` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: session.template

Which rung of the ladder grants "session.template" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.session.template` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

### Stage that unlocks: companion.use

Which rung of the ladder grants "companion.use" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.

| Fact | Value |
| --- | --- |
| Key | `progression.unlock.companion.use` |
| Type | choice, one of a fixed list |
| Default | `member` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `visitor` Visitor.
- `guest` Guest.
- `immersant` Immersant.
- `participant` Participant.
- `member` Member.
- `contributor` Contributor.
- `quest-seeker` Quest Seeker.
- `initiate` Initiate.
- `co-creator` Co-Creator.
- `role-holder` Role Holder.
- `guide` Guide.
- `sage` Sage.
- `none` Never by stage (role or badge only).

## Quests

3 dials. 3 for the whole village.

### Require submitted work before consent

When on, value can only be released for work that was actually filed. Turning this off lets an admin credit a quest nobody submitted, which breaks the promise that credit follows shown work.

| Fact | Value |
| --- | --- |
| Key | `quest.require_submission_before_consent` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Let quests ask a minimum age

Off, no quest asks anybody's age, and families are welcome on every one. On, a quest's editor can ask 16 or 18 of everyone who joins it, and a member says their age band once, never a birth date. Turning it off again lifts every minimum at once and keeps each quest's choice for the next time it is on.

| Fact | Value |
| --- | --- |
| Key | `quest.minimum_ages` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Founder may self-consent below this many members

Consent normally needs a second person to witness the work: nobody may consent to their own claim. A founder building alone has nobody to ask, so while the village has FEWER than this many members and has not yet started its Game, an admin or founder may consent to their own claims. Once the village reaches this size or its launch vote carries, the witness rule applies to everyone, admins included. 0 means self-consent is never allowed, even for a founder alone.

| Fact | Value |
| --- | --- |
| Key | `quest.self_consent_until_members` |
| Type | integer, a whole number |
| Default | `6` |
| Range | 0 to 1000 |
| Counted in | members |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Tokens

4 dials. 1 for the whole village, 3 for the founder or an admin.

### Equity token contract address on Base

The ERC-20 address for the project's equity token. The platform only ever READS this balance to display it: minting, pricing and governance all happen on Hypha. Leave blank until the token is deployed and nothing is shown.

| Fact | Value |
| --- | --- |
| Key | `tokens.equity_address` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Governance token contract address on Base

The ERC-20 address for the governance-weight token. Read-only here, exactly like the equity token.

| Fact | Value |
| --- | --- |
| Key | `tokens.voice_address` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Show the economics section

Displays token balances and Gratitude flows on member profiles. Turn off while the tokens are still being designed so members are not shown empty charts.

| Fact | Value |
| --- | --- |
| Key | `tokens.show_economics_section` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Base RPC endpoint

Where balances are read from. A public endpoint is fine to start; a dedicated one is more reliable under load. If this fails, the platform shows nothing, never a wrong number. Saved under Admin, Integrations, where it is sealed, because a dedicated endpoint carries its key in the address. The host variable BASE_RPC_URL works too.

| Fact | Value |
| --- | --- |
| Key | `tokens.base_rpc_url` |
| Type | text, free text, one line |
| Default | `https://mainnet.base.org` |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |
| Shown to the public | Listed. Its value stays off the public rules page because it can carry a provider key. |
| Where it is set | Admin, Integrations, sealed, as the `base_rpc_url` integration secret. This dial takes only its default now. |

## Hypha

8 dials. 8 for the founder or an admin.

### Your Hypha DHO address

The one place this platform sends people for governance, proposals, treasury and membership on Hypha. Every module derives its deep links from this single value; leaving it blank hides every Hypha button, so nobody meets a dead link.

| Fact | Value |
| --- | --- |
| Key | `hypha.org_url` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Hypha space id (on-chain)

The numeric id of your DAO's space on Hypha's Base contracts. Every on-chain proposal your DAO creates is stamped with it. Found in your Hypha space's URL or from any of its proposals on Basescan. Fill this in and the governance webhook checks it: a delivery that names a different space is refused, even when its signature is good, because one hub watches Base for many villages off one listener and a routing mistake there arrives correctly signed. A delivery that names no space at all is recorded and an operator is told, and a passed one waits for a person to apply it, so an idle check is never read as a passing one. Left blank, nothing can be checked, so every passed vote waits for a person to apply it (after launch, any member can ask the village to decide it).

| Fact | Value |
| --- | --- |
| Key | `hypha.space_id` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### DAO treasury address on Base

The 0x address holding your DAO's treasury on Base. The Hypha Bridge module reads what this address holds of each confirmed token and shows it as a fact about the village. Leave it blank and only total supply is shown. Reading it never moves anything: the platform displays what Base says and links you out to Hypha to act.

| Fact | Value |
| --- | --- |
| Key | `hypha.treasury_address` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Founder Base account address

The 0x address that created your DAO and issued its first tokens on Base. The Hypha Bridge panel reads it to list every token this account holds, so you can confirm which contract is which: issue yourself even a tiny amount of each token on Hypha first, because an issuance is what puts the contract on chain.

| Fact | Value |
| --- | --- |
| Key | `hypha.founder_base_address` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Override: governance link

Only if your DHO's governance page is not at the org root. Blank derives from the DHO address.

| Fact | Value |
| --- | --- |
| Key | `hypha.link_governance` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Override: proposals link

Only if your DHO's proposals page is not at /agreements. Blank derives from the DHO address.

| Fact | Value |
| --- | --- |
| Key | `hypha.link_proposals` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Override: treasury link

Only if your DHO's treasury page is not at /treasury. Blank derives from the DHO address.

| Fact | Value |
| --- | --- |
| Key | `hypha.link_treasury` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Override: members link

Only if your DHO's members page is not at /members. Blank derives from the DHO address.

| Fact | Value |
| --- | --- |
| Key | `hypha.link_members` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Tools

2 dials. 2 for the whole village.

### Count tool opens

When on, opening a tool records an anonymous-friendly click row (member id attached only for signed-in members) so admins can see which tools the village actually uses. Turning it off records nothing, a village-level privacy choice.

| Fact | Value |
| --- | --- |
| Key | `tools.click_tracking` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days between automatic link checks

0 means manual-only: admins run 'Check links now' from the Tools tab. A cadence takes effect once the platform scheduler ships (v3 S16); setting it earlier is harmless and remembered.

| Fact | Value |
| --- | --- |
| Key | `tools.link_check_days` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 90 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Accounts & sessions

2 dials. 2 for the founder or an admin.

### Signed-in session length

How long a sign-in lasts before the member has to sign in again. Applies to sessions started AFTER a change: existing sessions keep the length they were minted with. Shorter is safer on shared devices; longer is kinder on personal phones.

| Fact | Value |
| --- | --- |
| Key | `auth.session_days` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 1 to 365 |
| Counted in | days |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most emails one member receives per day

Over this many notification emails in a rolling 24 hours, further ones stay in-app only (the notification itself is never lost; only the email is skipped). A ceiling on noisy days, not a quota: raise it for a large, busy village.

| Fact | Value |
| --- | --- |
| Key | `notify.daily_email_cap` |
| Type | integer, a whole number |
| Default | `20` |
| Range | 1 to 200 |
| Counted in | per day |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Email and reminders

15 dials. 11 for the whole village, 4 for the founder or an admin.

### Earliest hour a path email is sent

Path, welcome and joining emails wait for this hour in the reader's own time zone, or the village's when theirs is unknown. Gathering reminders follow the gathering's own clock and are not held.

| Fact | Value |
| --- | --- |
| Key | `comms.quiet_start_hour` |
| Type | integer, a whole number |
| Default | `8` |
| Range | 0 to 23 |
| Counted in | o'clock |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Latest hour a path email is sent

From this hour in the reader's own time zone, a path, welcome or joining email waits for the next morning. Keep it later than the earliest hour.

| Fact | Value |
| --- | --- |
| Key | `comms.quiet_end_hour` |
| Type | integer, a whole number |
| Default | `20` |
| Range | 1 to 24 |
| Counted in | o'clock |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most automated emails one person receives per day

Counts path emails and letters to one person in a rolling 24 hours. Over it, the next one waits for the following window and is never dropped. Gathering reminders, notices and the emails a person asked for do not count.

| Fact | Value |
| --- | --- |
| Key | `comms.daily_cap` |
| Type | integer, a whole number |
| Default | `2` |
| Range | 1 to 20 |
| Counted in | per day |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### When gathering reminders go out

Minutes before a gathering starts, separated by commas. The default sends one a day before and one two hours before. Leave it empty to send none, unless a gathering sets its own.

| Fact | Value |
| --- | --- |
| Key | `comms.event_reminder_minutes` |
| Type | text, free text, one line |
| Default | `1440,120` |
| Range | no bounds are set |
| Counted in | minutes before |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### When a host is asked for the recap

Minutes after a gathering ends before its host is asked to write the recap. Nobody is asked when nobody said yes, or when the recap has already gone.

| Fact | Value |
| --- | --- |
| Key | `comms.host_nudge_minutes` |
| Type | integer, a whole number |
| Default | `60` |
| Range | 0 to 1440 |
| Counted in | minutes |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How long a recap can still be sent

Days after a gathering in which its host can still send the recap to the people who said yes.

| Fact | Value |
| --- | --- |
| Key | `comms.recap_window_days` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 30 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Guests may say they are coming

When on, somebody with no account can say yes to a free public gathering and confirm by email. Each gathering can turn this on or off for itself. Guests need the comms module open to everyone.

| Fact | Value |
| --- | --- |
| Key | `comms.guests_default` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### When a voted time stops moving

Hours before a gathering in which its time no longer follows the vote. A one-off vote closes this long before its earliest time, and a weekly series never moves an evening this close.

| Fact | Value |
| --- | --- |
| Key | `comms.time_poll_freeze_hours` |
| Type | integer, a whole number |
| Default | `48` |
| Range | 0 to 336 |
| Counted in | hours |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How long a time must lead before the gathering moves

Minutes a time must lead the vote before the gathering moves to it. Zero follows the vote live, so the time that is winning is the time on the calendar.

| Fact | Value |
| --- | --- |
| Key | `comms.time_poll_settle_minutes` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 1440 |
| Counted in | minutes |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most letters the village sends in a day

How many letters can go out in one day. A letter also waits ten minutes after the one before it.

| Fact | Value |
| --- | --- |
| Key | `comms.letters_per_day` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 20 |
| Counted in | per day |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How long the record of each email is kept

Months the record of a sent email, its words included, is kept before it is deleted. Whoever runs the village's email reads those words. The words of essential mail are never kept, and the provider's delivery reports are cleared after 30 days whatever this says.

| Fact | Value |
| --- | --- |
| Key | `comms.retention_months` |
| Type | integer, a whole number |
| Default | `18` |
| Range | 1 to 120 |
| Counted in | months |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Emails sent per second

How fast queued emails go out. Keep it at or under what your email provider allows on your plan, or sends are refused and retried later.

| Fact | Value |
| --- | --- |
| Key | `comms.send_rate_per_second` |
| Type | integer, a whole number |
| Default | `2` |
| Range | 1 to 50 |
| Counted in | per second |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How long a notification email may wait

A notification email still unsent this many minutes after it was written is dropped, because a late notice surprises more than a missed one. The notification itself stays in the app.

| Fact | Value |
| --- | --- |
| Key | `comms.notice_expiry_minutes` |
| Type | integer, a whole number |
| Default | `120` |
| Range | 5 to 2880 |
| Counted in | minutes |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Count when emails are opened

Off by default. Some mail apps open every email by themselves, so an open count misleads, and counting needs a hidden image in every email.

| Fact | Value |
| --- | --- |
| Key | `comms.open_tracking` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Count which links are clicked

Off by default. When on, links in automated emails pass through the email provider first so a journey can see what people did next. Links in the emails a person asked for are never rewritten.

| Fact | Value |
| --- | --- |
| Key | `comms.click_tracking` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Abuse guards

11 dials. 11 for the founder or an admin.

### Registrations per IP per hour

How many account registrations one IP address may attempt per hour. Also bounds how fast an outsider can probe which email addresses belong to members. An onboarding gathering behind one shared connection counts as one IP, so keep this comfortably above the size of a signup circle.

| Fact | Value |
| --- | --- |
| Key | `abuse.register_per_ip_hourly` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 1 to 1000 |
| Counted in | per hour |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Failed logins per IP per 15 minutes

How many FAILED sign-in attempts one IP address may make per 15 minutes. Successful sign-ins never count. The per-account limit below is the real brute-force bound; this one only caps bulk abuse from a single address, so it can stay loose.

| Fact | Value |
| --- | --- |
| Key | `abuse.login_ip_per_quarter_hour` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 1 to 1000 |
| Counted in | per 15 min |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Failed logins per account per 15 minutes

How many FAILED sign-in attempts any one account may receive per 15 minutes, from all addresses combined: the bound an attacker with many IPs cannot dodge. Successful sign-ins never count. Anyone who knows an address can briefly lock that account out by failing on purpose, so do not set this too low.

| Fact | Value |
| --- | --- |
| Key | `abuse.login_account_per_quarter_hour` |
| Type | integer, a whole number |
| Default | `10` |
| Range | 1 to 100 |
| Counted in | per 15 min |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Password-reset requests per IP per hour

How many 'forgot password' requests one IP address may make per hour. Each one can send an email, so this bounds using the village as a mail cannon. A separate per-address limit always applies as well, so one member cannot be mail-bombed from many addresses.

| Fact | Value |
| --- | --- |
| Key | `abuse.password_reset_per_ip_hourly` |
| Type | integer, a whole number |
| Default | `10` |
| Range | 1 to 200 |
| Counted in | per hour |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Investor-packet requests per IP per hour

How many investor document requests one IP address may make per hour. Each request stores a lead and emails the packet to the address given, so unthrottled it doubles as a spam cannon. Several genuine investors behind one corporate network share a bucket, so keep this above 1.

| Fact | Value |
| --- | --- |
| Key | `abuse.investor_docs_per_ip_hourly` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 100 |
| Counted in | per hour |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most of the guide's day one account may use

Each way of asking the guide has its own number of calls a day on the village's key, shared by everyone. This is the most of that one signed-in account may use in a day, so one person asking all day cannot use it up for everybody. Admin tools keep the whole day, and a member who brings their own key pays their own way. 0 means signed-in accounts get no calls on the village's key at all.

| Fact | Value |
| --- | --- |
| Key | `assistant.account_day_share_percent` |
| Type | integer, a whole number |
| Default | `25` |
| Range | 0 to 100 |
| Counted in | % of the day |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Fewest guide calls one account may use in a day

A floor under the share above, for a way of asking whose whole day is small: one account may always use at least this many calls a day, while the share is above 0. It is never more than that way's whole day. 0 means no floor.

| Fact | Value |
| --- | --- |
| Key | `assistant.account_day_share_floor` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 0 to 1000 |
| Counted in | calls a day |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Guide calls a day for visitors with no account

The visitor guide and the application's voice drafts answer people with no account. Together, those people may use this many of the public guide's calls a day, and the rest stay for people who are signed in, so a few visitors cannot use up the day. It is never more than the public guide's whole day. 0 means visitors with no account get no guide calls.

| Fact | Value |
| --- | --- |
| Key | `assistant.anonymous_day_calls` |
| Type | integer, a whole number |
| Default | `150` |
| Range | 0 to 10000 |
| Counted in | calls a day |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Guide calls a day for one address with no account

How many of the visitors' calls above one internet address may use in a day. A household or an office behind one connection counts as one address, so keep it above one conversation's worth. 0 means visitors with no account get no guide calls.

| Fact | Value |
| --- | --- |
| Key | `assistant.anonymous_address_day_calls` |
| Type | integer, a whole number |
| Default | `40` |
| Range | 0 to 10000 |
| Counted in | calls a day |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Model drafts from a document per account per hour

How many times one account may ask a model to draft from a document in an hour, on the village's key. A member who brings their own key is not counted. 0 means no model drafts on the village's key; the words-only draft always works.

| Fact | Value |
| --- | --- |
| Key | `documents.model_drafts_per_hour` |
| Type | integer, a whole number |
| Default | `6` |
| Range | 0 to 1000 |
| Counted in | per hour |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Model drafts from a document per account per day

How many times one account may ask a model to draft from a document in a day, on the village's key. A member who brings their own key is not counted. 0 means no model drafts on the village's key; the words-only draft always works.

| Fact | Value |
| --- | --- |
| Key | `documents.model_drafts_per_day` |
| Type | integer, a whole number |
| Default | `12` |
| Range | 0 to 1000 |
| Counted in | per day |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Data lifecycle

3 dials. 3 for the founder or an admin.

### Keep handled form submissions for

Form submissions carry personal details (names, emails, phone numbers). Once a submission has been handled (any status other than new), it is deleted this many days after it arrived. Unhandled submissions are never swept: an unread message is a commitment, not clutter. 0 keeps everything forever.

| Fact | Value |
| --- | --- |
| Key | `retention.submissions_days` |
| Type | integer, a whole number |
| Default | `365` |
| Range | 0 to 3650 |
| Counted in | days |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Keep read notifications for

Read notifications older than this are deleted by the daily sweep. Unread ones stay: they have not done their job yet. 0 keeps everything forever.

| Fact | Value |
| --- | --- |
| Key | `retention.notifications_days` |
| Type | integer, a whole number |
| Default | `90` |
| Range | 0 to 3650 |
| Counted in | days |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Leave an unreferenced upload alone for

The uploads volume holds files from five doors: proposal attachments, brand images, village fonts, investor documents and members' photographs. Admin > Uploaded Files lists the ones no row in the database points at, and this is how long a file is left alone before it can appear on that list. The window protects a picture you have just replaced: swapping an image mints a new address by design, so the old file goes unreferenced the moment the new one lands while every browser and every email already sent still points at it. Nothing is ever removed without somebody pressing the button.

| Fact | Value |
| --- | --- |
| Key | `uploads.orphan_grace_days` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 1 to 3650 |
| Counted in | days |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Automation

1 dial. 1 for the founder or an admin.

### Draft call syntheses in the background at half price

Recordings that have a transcript and no synthesis are sent to the model in one batch instead of one call at a time. Every token in a batch costs half. Results usually arrive within an hour and can take up to a day, so this suits the recordings nobody is waiting on. The Synthesize button in Admin is unaffected: it still answers straight away at full price, because a person is watching it. Off keeps every synthesis something a person asks for.

| Fact | Value |
| --- | --- |
| Key | `assistant.synthesis_batch` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Village map

12 dials. 9 for the whole village, 3 for the founder or an admin.

### Show the map's structure to visitors

When the map module is public, anonymous visitors see circles, role titles and holder counts, never names or faces. Off hides the map from visitors entirely, even at public lifecycle.

| Fact | Value |
| --- | --- |
| Key | `map.public_structure` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Show the coordination concierge

The 'what do you want to do?' bar that routes a member to the right circle, role or quest. Deterministic matching always runs first; the assistant is only consulted for ambiguous asks, and only when an API key is configured.

| Fact | Value |
| --- | --- |
| Key | `map.concierge_enabled` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Contact requests a member may send per day

The relay's outbound brake. 0 disables the contact relay entirely.

| Fact | Value |
| --- | --- |
| Key | `map.contact_daily_cap` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 0 to 50 |
| Counted in | messages |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Contact requests one person receives per day

Protects busy role holders. Once someone's day is full, would-be senders are pointed at the circle's open quests instead.

| Fact | Value |
| --- | --- |
| Key | `map.contact_recipient_daily_cap` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 20 |
| Counted in | messages |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Show open quests on the map

Open quests orbit their circle as small satellites, capped for legibility.

| Fact | Value |
| --- | --- |
| Key | `map.show_quests` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Highlight openings

Openings pulse gently as an open call. Off renders them as plain grey rings.

| Fact | Value |
| --- | --- |
| Key | `map.vacant_highlight` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Keep contact message bodies for

Relay message bodies are personal correspondence: the daily sweep clears bodies older than this while keeping the contact event itself (who reached whom, when). 0 keeps bodies forever.

| Fact | Value |
| --- | --- |
| Key | `map.contact_retention_days` |
| Type | integer, a whole number |
| Default | `180` |
| Range | 0 to 3650 |
| Counted in | days |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Largest photograph a member may upload

Measured on the file that arrives. The browser shrinks a picture to WebP before it is sent, so a phone photo usually lands far under this; the ceiling is what stops an untouched original from spending the whole volume. At 1 the pipeline still accepts a prepared phone photo. At 25 one picture can cost 25 MB of the uploads volume, and /health reports what the photographs are using.

| Fact | Value |
| --- | --- |
| Key | `map.photo_max_mb` |
| Type | integer, a whole number |
| Default | `8` |
| Range | 1 to 25 |
| Counted in | MB |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Photographs one place may hold

Counts the pictures currently on a place, so a takedown frees a slot. 0 means no place accepts a photograph and the upload control is gone from every gallery. At 500 one place can hold five hundred pictures and its gallery pages through them.

| Fact | Value |
| --- | --- |
| Key | `map.photos_per_place` |
| Type | integer, a whole number |
| Default | `60` |
| Range | 0 to 500 |
| Counted in | photos |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Photographs one member may add per day

Counted across every place over the last 24 hours. 0 closes contribution for everyone, whatever their stage or role. At 200 one member can add two hundred pictures in a day.

| Fact | Value |
| --- | --- |
| Key | `map.photos_per_member_daily` |
| Type | integer, a whole number |
| Default | `12` |
| Range | 0 to 200 |
| Counted in | photos |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Reports that hide a photograph on their own

Distinct members flagging one picture. Once this many have, it leaves the gallery and waits for a curator, who can put it back. 0 means the village's reports never hide anything by themselves and a curator acts on every one. A person asking for a photograph OF THEMSELVES to come down is a different act and never waits for this number: one is always enough.

| Fact | Value |
| --- | --- |
| Key | `map.photo_report_hide_threshold` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 0 to 50 |
| Counted in | reports |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Keep the record of a removed photograph for

A photograph taken down loses its file immediately. What stays is the record of the takedown, so a curator can still see what they decided and which report it answered. The daily sweep forgets that record after this many days. 0 keeps it forever.

| Fact | Value |
| --- | --- |
| Key | `map.photo_tombstone_days` |
| Type | integer, a whole number |
| Default | `180` |
| Range | 0 to 3650 |
| Counted in | days |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## The village's people

59 dials. 47 for the whole village, 12 for the founder or an admin.

### Show who holds each role to visitors

On, anyone can read the first names of the people holding each role on the Team, Roles and Circles pages, and a visitor reads members by first name elsewhere. Off, a visitor who is not signed in reads no member's name, handle, address or portrait on any page: the pulse, the decisions, profiles and role cards included. Signed-in members whose role or badge grants map.viewPeople still read who holds each role, and a visitor still sees every circle, every role, and how many of them are filled. This is the secret society setting. It moves names only: the shape of the village stays public at both settings.

| Fact | Value |
| --- | --- |
| Key | `org.public_people` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Ask visitors for their name and email before the portal

On, a visitor who is not signed in meets one calm screen before the roles, the game, the quests, the circles and the map: their name and email, a WhatsApp number and a website or social link if they want, a box to tick for updates, and a check that they are a person. Their device is remembered for 90 days. The public pages stay open to everyone, and signed-in members never see the screen. Admin, Portal visitors lists everyone who entered, with a CSV. Off, everything that was public stays public.

| Fact | Value |
| --- | --- |
| Key | `entrance.required` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Keep the investor page for the investors you accept

On, the investor page shows a reader only a short welcome and an interest form: a name and an email, and optional questions about how they invest. Its summary, terms, questions and packet stay hidden, and the server refuses them too. Each form arrives in Admin, Form Submissions, as Investor Interest. Accepting one opens the whole page for that person, by their account or by the address they confirmed at the entrance. Declining keeps it closed. Off, the investor page is open to everyone.

| Fact | Value |
| --- | --- |
| Key | `investors.gate` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: Turnstile site key

The public half of a Cloudflare Turnstile widget, which checks that a visitor at the portal entrance is a person. It works only together with its secret, typed under Admin, Integrations. Blank, or without the secret, the entrance uses its simpler check: a hidden field, a minimum time on the form and a limit per connection.

| Fact | Value |
| --- | --- |
| Key | `entrance.turnstile_site_key` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: Brevo list

The number of the Brevo list that portal visitors join when they answer Yes to keeping in touch. It works only together with the Brevo key, typed under Admin, Integrations. 0 means nobody is sent to Brevo, and the visitors stay on the Portal visitors list in Admin. Joining the list sends no email by itself; a welcome goes out only if the list has one set up inside Brevo.

| Fact | Value |
| --- | --- |
| Key | `entrance.brevo_list_id` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 100000000 |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: who to write to about what is kept

The email address the entrance's privacy line names, for a visitor who wants to see what is kept about them or have it deleted. Leave it blank to name the village's contact address.

| Fact | Value |
| --- | --- |
| Key | `entrance.privacy_contact` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: background video

A video that plays, muted and looping, behind the entrance card. An address that starts with https://, or a file of this site such as /uploads/gate.mp4; mp4 plays in every browser. Leave it blank for the plain background. Visitors who ask their device for less motion see the still image below instead.

| Fact | Value |
| --- | --- |
| Key | `entrance.background_video` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: background video on phones

A smaller copy of the background video for screens 768 pixels wide or less, so a phone downloads less. Leave it blank to use the main video on phones too.

| Fact | Value |
| --- | --- |
| Key | `entrance.background_video_mobile` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: background still image

The still image shown while the background video loads, and in its place for visitors who ask for less motion. An address that starts with https://, or a file of this site. Leave it blank for none.

| Fact | Value |
| --- | --- |
| Key | `entrance.background_poster` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: minutes to look around before the code

While the village can send email, entering the portal sends a 6-digit code to the visitor's address, and they go straight in. They can look around for this many minutes, or until they open the number of pages below, whichever comes first. The next page they open asks for the code. The step never covers a page they are reading.

| Fact | Value |
| --- | --- |
| Key | `entrance.look_minutes` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 60 |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: pages to look at before the code

How many pages a visitor can open after entering, before the next one asks for the 6-digit code we sent them. Works together with the minutes above: whichever runs out first.

| Fact | Value |
| --- | --- |
| Key | `entrance.look_pages` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 50 |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Portal entrance: keep the pages visitors opened for

How many days the list of pages each portal visitor opened is kept, shown under Admin, Portal visitors. Older page views are deleted once a day. The visitor's name and email are kept until somebody asks for them to be forgotten; this setting covers only the pages.

| Fact | Value |
| --- | --- |
| Key | `entrance.views_keep_days` |
| Type | integer, a whole number |
| Default | `365` |
| Range | 1 to 3650 |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Ask the circle to consent after the conversations

Off, the circle is asked to consent the moment an applicant confirms their address. On, the circle is only told an application arrived, and the consent round opens once every conversation a role names has been scored, so the circle weighs the whole picture. Roles that name no interviewers are asked at once either way. Nobody's score is shown to the circle's ask or to the applicant.

| Fact | Value |
| --- | --- |
| Key | `org.consent_after_interviews` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A factual AI note on each application, for the people reviewing

On, the people reviewing an application see a short factual note beside it: what the applicant wrote against the role card's requirements, each marked stated, not stated or unclear, what is missing, questions to ask in the conversation, and the same facts for everyone proposing for that role, in the order they arrived. It never votes, scores, ranks or recommends, and it reads only the application's own words, never a photo, a link, a voice or anybody's vote. Applicants never see it. Off, no note is written and none is shown.

| Fact | Value |
| --- | --- |
| Key | `gate.ai_note` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a structural vote, at a higher bar |

### The words of the letters tick on the role proposal form

The role proposal form and Start a conversation carry one tick, unticked until the applicant ticks it, that says yes to the village's letters. These are its words. A tick records a yes to letters for that address once the address is confirmed, with these words and when; no tick records nothing and never stops a proposal going. Left as it is, the form shows the platform's words in the reader's language. Words you write here are shown as you wrote them, in every language.

| Fact | Value |
| --- | --- |
| Key | `proposals.letters_tick` |
| Type | text, free text, one line |
| Default | `Yes, send me news and invitations from the village, like open calls and gatherings. I can stop any time.` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The role that sends first replies to applicants

The role whose holders are reminded to send each applicant a first reply within 3 business days, and are told when an application has not moved for ten days. Paste the role id from the org chart. Leave it empty and the admins are told instead. Reminders only: nothing here adopts or declines anybody.

| Fact | Value |
| --- | --- |
| Key | `org.onboarding_role` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The role that decides applicants beside the welcoming role

The role whose holders decide each applicant together with the people holding the role that sends first replies: they read the application in full, move it through its steps, and adopt or decline it, until the village is handed the power to place people in roles, when its vote decides. The desk's settings and links, letter drafts, role cards and the first reply stay with the role that sends first replies. Paste the role id from the org chart. Leave it empty and nobody decides through this setting.

| Fact | Value |
| --- | --- |
| Key | `org.community_role` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The role that follows up with an applicant's references

When a shortlisted applicant sends their references, each one is given to this role first: its holders read how to reach the reference and write their follow-up notes. The team can then give any reference to another role or member, whoever is most aligned with that person. Usually the role that holds human relations and operations. Paste the role id from the org chart. Leave it empty and each reference waits for the team to pick who follows up.

| Fact | Value |
| --- | --- |
| Key | `org.reference_followup_role` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The role that makes the final call on an applicant

The role whose holders read everything gathered for an applicant (the reference follow-ups and every conversation's scorecard), hold the final conversation and then make the call. The adoption or decline itself goes through the usual doors, so this role should also carry the power to place people in roles. Paste the role id from the org chart. Leave it empty and the holders of that power make the final call.

| Fact | Value |
| --- | --- |
| Key | `org.final_call_role` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Short role names on an applicant's booking buttons

What an applicant's booking button calls each role, one role per line as role-id = Label (for example ops-role = Ops). The button then reads Book with Ops, and never names a person. A role with no line here reads its full name. Paste each role id from the org chart.

| Fact | Value |
| --- | --- |
| Key | `org.role_short_labels` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The standard questions for a reference's follow-up

The questions that open in the notes box of whoever follows a reference up, the same for everyone, one per line. The notes stay with the team; the applicant only ever sees whether each reference was reached.

| Fact | Value |
| --- | --- |
| Key | `org.reference_questions` |
| Type | text, free text, one line |
| Default | `How do you know them, and for how long? What are they great at? Where might they need support? Would you work with them again? Why? Anything else we should know?` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days before an applicant is reminded to book a conversation

A conversation still open this many days after the applicant could first book it sends them one gentle reminder, with its link. Once per conversation. A reminder never moves the application.

| Fact | Value |
| --- | --- |
| Key | `org.nudge_book_days` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 60 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days before the team is reminded of a step that waits

A conversation not yet written up, or a reference not yet followed up, this many days on gives the role up next one heads-up on the bell. Once per step. It never moves the application.

| Fact | Value |
| --- | --- |
| Key | `org.nudge_step_days` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 60 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days the step with the anchor circle usually takes

How long the step with the anchor circle usually takes, from the day a proposal is sent to it, counter-offer included. The applicant's letter and their page say "usually takes up to" this many days. It only sets those words: it moves nothing and closes nothing.

| Fact | Value |
| --- | --- |
| Key | `org.agreement_step_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 60 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days after arrival when the team is warned a proposal will close

An application nobody has decided this many days after it arrived warns the people who place roles, once, before it closes on its own at the days set below. With a role's application deadline, the days count from when its review window opens. It never moves the application.

| Fact | Value |
| --- | --- |
| Key | `org.close_warning_days` |
| Type | integer, a whole number |
| Default | `75` |
| Range | 1 to 365 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The all-hands meeting's day

The weekday of the village's all-hands meeting, in English (Monday, Tuesday and so on). A newly accepted applicant starts on this day: the first one after their proposal is accepted that falls on or after the next season begins, unless Ops directed a start now. The start letter invites them to the meeting that day.

| Fact | Value |
| --- | --- |
| Key | `org.all_hands_day` |
| Type | text, free text, one line |
| Default | `Monday` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The all-hands meeting's time

The meeting's start time, as 24-hour clock time in the zone below (for example 12:00). The start letter says it with the zone.

| Fact | Value |
| --- | --- |
| Key | `org.all_hands_time` |
| Type | text, free text, one line |
| Default | `12:00` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The all-hands meeting's time zone

The time zone the meeting's time is in, as its standard name (for example America/Costa_Rica). The letter says it as Costa Rica time.

| Fact | Value |
| --- | --- |
| Key | `org.all_hands_timezone` |
| Type | text, free text, one line |
| Default | `America/Costa_Rica` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The all-hands meeting's video link

The video call a new member joins for the all-hands. Leave it empty and the start letter names the meeting without a link.

| Fact | Value |
| --- | --- |
| Key | `org.all_hands_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days before an undecided proposal closes

An application nobody has decided this many days after it arrived is closed, and the applicant gets one letter saying so (the lead, 27 Nov 2026: yes close in 90 days). When a role it applies for sets the day applications close, the days count from when its review window opens, a week after that day. It is the only step in an application that happens without a person. An application that was adopted, declined or withdrawn is never touched.

| Fact | Value |
| --- | --- |
| Key | `org.application_close_days` |
| Type | integer, a whole number |
| Default | `90` |
| Range | 30 to 365 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Longest reply in days a proposer was ever promised (a floor for the moon cycles)

Nobody is told a number of days any more (the lead, 24 Nov 2026): every proposer, an applicant included, is told they will hear back within the moon cycles set below. This number is kept so a village that once promised a long wait is never made to promise a shorter one: the moon cycles said are never fewer than these days, rounded up to whole cycles (45 days reads as two). The default 7 sits inside one cycle and changes nothing. The reminder to the role that sends first replies runs on its own clock (3 business days) and is not changed by this.

| Fact | Value |
| --- | --- |
| Key | `org.applicant_reply_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 60 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Moon cycles we tell a proposer they will hear back within

What a person is told once they have sent an application, a venture, a partnership or a quest idea: on the thank-you page, in the confirmation and update letters, in the application's steps and on its status page, that they will hear back within this many moon cycles. Nothing before they send promises a reply. It is a promise to the person, so set what the people who reply can keep. It never reads fewer cycles than the days above, rounded up.

| Fact | Value |
| --- | --- |
| Key | `org.reply_window_moons` |
| Type | integer, a whole number |
| Default | `1` |
| Range | 1 to 6 |
| Counted in | moons |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The role that answers partner proposals

The role whose holders receive each proposal sent through Become a partner, by email: someone who already runs a project or business and would like to work with the village. Usually the role that holds partnerships. Paste the role id from the org chart. Leave it empty and partner proposals go to the business inbox in the email settings.

| Fact | Value |
| --- | --- |
| Key | `org.partnerships_role` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Voice clips an applicant may record beside their answers

On the public role application, each written answer has a small record button so the applicant can say that answer out loud, and record again to add another clip. This is how many such clips one application may carry in all, beside the main voice note. Each runs up to 5 minutes. They are kept only when the applicant ticks that the people who decide may listen, and go 90 days after the decision. 0 turns the clip buttons off.

| Fact | Value |
| --- | --- |
| Key | `org.voice_clips_max` |
| Type | integer, a whole number |
| Default | `24` |
| Range | 0 to 48 |
| Counted in | clips |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Longest voice clip outside the role proposal

How long one voice clip may run on a page other than the public role application, where every clip runs up to 5 minutes because a person from the team listens to each one. No other page records voice clips yet, so today this changes nothing.

| Fact | Value |
| --- | --- |
| Key | `org.voice_clip_seconds` |
| Type | integer, a whole number |
| Default | `180` |
| Range | 10 to 180 |
| Counted in | seconds |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Spoken recordings one member may have written down in an hour

Every text box has a voice button. Where the village writes recordings down (Integrations, voice transcription), a signed-in member's recording goes to the transcription service and the words come back to the box; nothing is kept. This is how many recordings one member may have written down in an hour. 0 turns the service off for members, and the voice button uses the browser's own speech service instead.

| Fact | Value |
| --- | --- |
| Key | `org.voice_dictation_per_hour` |
| Type | integer, a whole number |
| Default | `20` |
| Range | 0 to 200 |
| Counted in | recordings |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Spoken recordings one member may have written down in a day

The same as the hourly count, over a day. Each recording is at most 5 minutes. 0 turns the service off for members.

| Fact | Value |
| --- | --- |
| Key | `org.voice_dictation_per_person_day` |
| Type | integer, a whole number |
| Default | `40` |
| Range | 0 to 1000 |
| Counted in | recordings |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Spoken recordings written down for all members in a day

A ceiling for the whole village in a day, counted apart from applicants' recordings, so members' dictation never uses up an application's. With the server's own transcription this costs nothing per use; with a paid service it caps the bill. 0 turns the service off for members.

| Fact | Value |
| --- | --- |
| Key | `org.voice_dictation_per_day` |
| Type | integer, a whole number |
| Default | `200` |
| Range | 0 to 5000 |
| Counted in | recordings |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Review each proposal before the conversations

On, an application waits for our review once its address confirms: a holder of the power to place people in roles invites the applicant to the conversations, in the order the role names them, or sends the not-invited letter, which thanks them and points to open ways to stay close. The first conversation opens only with the invitation, and the circle is asked to consent once the conversations are written up. Off, the first conversation opens as the address confirms. An application keeps the setting it confirmed under.

| Fact | Value |
| --- | --- |
| Key | `org.review_before_conversations` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The team that signs letters to applicants

The sign-off on the letters an applicant or a person asking to join reads, such as "The Human Operations team". A team, never a person's name. Leave it empty and the letters are signed by the village's own team.

| Fact | Value |
| --- | --- |
| Key | `org.letter_team` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The way to stay close, named in the not-invited letter

The name of the village's open way in for someone not invited to a role, such as its supporters' circle. The not-invited letter and the status page point to it first, then to quests and events. Leave it empty and they point to quests and events only.

| Fact | Value |
| --- | --- |
| Key | `org.stay_close_name` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where the way to stay close is

A page of this site, such as /resident, or an https address. Used only when the way to stay close has a name.

| Fact | Value |
| --- | --- |
| Key | `org.stay_close_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A gathering to invite people to

The gathering the not-invited and declined letters invite people to, said after "Join", such as "our weekly Wednesday potluck". Leave it empty and the letters say "Come to one of our events".

| Fact | Value |
| --- | --- |
| Key | `org.letter_gathering` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where the letters point for events

An https address the not-invited and declined letters give for events, such as the village's own events page on another site. Leave it empty and they point to this site's events page while it is public.

| Fact | Value |
| --- | --- |
| Key | `org.letter_events_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Roles accepted from a sync start unlisted

On, a role that arrives from a sync and is accepted starts unlisted: holders, stewards and admins see it, and no visitor or member browsing the village does. A steward lists it once its card is ready. Off, an accepted role is listed at once.

| Fact | Value |
| --- | --- |
| Key | `org.sync_starts_unlisted` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The track a role without one reads as

What a role whose card names no track reads as: contractor, volunteer, employee or ai. A village whose roles are all moon-to-moon contracts, paid for the tasks delivered and invoiced at the End of Moon, writes contractor. Leave it empty and a role with no track shows none, as before. A role's own track always wins.

| Fact | Value |
| --- | --- |
| Key | `org.default_track` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A role needs a complete card before anyone can apply

On, a role whose card is not complete shows "Being written" in place of Apply, and the open form leaves it out. A card is complete when its aim, what it decides on, what it answers for, commitment, track, reward type, term, a village goal, selection criteria and interviewing roles are written, and, for a paid role, a pay range is on offer. Off, Apply shows on every open role as before.

| Fact | Value |
| --- | --- |
| Key | `org.apply_needs_complete_card` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The role that holds first conversations

The role whose holders hold the first conversation with somebody who applies for a role. The card names it as the first step, and its booking link is where the first conversation is booked. Leave it empty and the card names no first step. Paste the role id from the org chart.

| Fact | Value |
| --- | --- |
| Key | `org.first_conversation_role` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The circle that consents paid roles

The circle whose consent a paid role needs before anybody is seated in it. The card names it when the role is paid. Leave it empty and the card names no consenting circle. Paste the circle id from the org chart.

| Fact | Value |
| --- | --- |
| Key | `org.paid_consent_circle` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Show the CCOS term on circle and role card headings

Each heading on a circle card, and on each role in full on a player's card, is plain words, like "What we look after" or "What I can decide on my own". On, hovering or tapping a heading also shows the matching heading in the CCOS Circle Charter or Role Card, like "CCOS: Domains", for a village that writes its charters and roles with it. Off keeps the plain headings and shows no term.

| Fact | Value |
| --- | --- |
| Key | `org.ccos_terms` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How we see conflict, before the conflict steps

The paragraph above the conflict steps on /roles and /governance, under How we evolve through conflict: how this village sees conflict, in its own words. Empty, the steps show with no paragraph above them.

| Fact | Value |
| --- | --- |
| Key | `org.conflict_intro` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | `Conflict helps us evolve. As a culture, we meet it as an opportunity for growth, so everyone in it can take something good from it. Together we seek to understand what each conflict teaches us, so that every one helps us grow stronger.` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Feature the founding team on the Roles page

On, the top of the Roles and Circles page is a quiet "Join the founding team" section: the paid founding roles the village is hiring for, each with its full card and one Apply act. The roles are the ones written in "The founding team's roles". Off, the page opens on the roles and circles as before.

| Fact | Value |
| --- | --- |
| Key | `org.founding_team` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The founding team's roles

The roles the founding team section features, in the order they show: paste each role id from the org chart, separated by commas or new lines. A role that is unlisted, ended or held as an example is left out of the section. Empty, the section shows nothing.

| Fact | Value |
| --- | --- |
| Key | `org.founding_team_roles` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Show pay ranges on role cards

Off, no role card shows a pay range or an amount to visitors or members, whatever a role's terms hold: a card shows how pay works (its shares) instead. On, an open listed role whose terms name a pay range shows that range on its card to everyone. People who hold the power to read terms still read the full terms either way. A role card can choose for itself in the role editor, under Who sees the listed price: everyone, or only the people who edit the card. That choice holds on the card, the founding team and the application form.

| Fact | Value |
| --- | --- |
| Key | `org.show_pay_ranges` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Show each reward share as its own amount

Off, a role card with a listed price shows it as one figure for the full role. On, the card names each share of that figure as its own amount, worked out from the role's shares, such as up to $4,000 in cash and $6,000 in equity a month. A role card can choose for itself in the role editor, under How the listed price reads. Who sees the figure at all is still decided by Show pay ranges on role cards and the card's own choice.

| Fact | Value |
| --- | --- |
| Key | `org.pay_split_amounts` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Beyond the role: the prompt about growing through the work

Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: What do you want to grow in yourself through this work?

| Fact | Value |
| --- | --- |
| Key | `org.beyond_prompt_grow` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Beyond the role: the prompt about showing up for the team

Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: How would you like to show up for the people beside you, and for how we grow together?

| Fact | Value |
| --- | --- |
| Key | `org.beyond_prompt_team` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Beyond the role: the prompt about the land and the community

Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: What do you hope your work makes possible for the land and the community around us?

| Fact | Value |
| --- | --- |
| Key | `org.beyond_prompt_land` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Beyond the role: the prompt about a gift beyond the role

Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: Is there a gift, craft or idea you'd love to bring beyond this role? A side project, a practice, something you'd start.

| Fact | Value |
| --- | --- |
| Key | `org.beyond_prompt_gift` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Companions

3 dials. 3 for the whole village.

### How your guide speaks

A few sentences on how the village guide should sound: plain or formal, brief or warm, the words it uses and the ones it avoids. The guide reads them before it answers someone shaping a proposal or a role card. They change its tone and wording only; the platform's own rules always hold. Only the first 1000 characters are used. Leave it empty and the guide keeps its platform voice: warm, encouraging, concrete, unhurried.

| Fact | Value |
| --- | --- |
| Key | `guide.voice` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Questions one companion may ask a day

The most questions each companion brings a member in one village day. Drafts are never held back by this, because a draft that wants to move money should always be seen. A member may lower it for any of their companions. More than 3 is not offered: that ceiling waits on a founder's ruling. A question over the limit waits for the next morning.

| Fact | Value |
| --- | --- |
| Key | `companions.max_questions_per_day` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 0 to 3 |
| Counted in | questions |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Roles that have a companion

Which roles give their holders a companion that speaks for the role. Write all for every role, leave it empty for none, or paste role ids from the org chart separated by commas. The personal companion is always there for every member, whatever this says.

| Fact | Value |
| --- | --- |
| Key | `companions.role_ids` |
| Type | text, free text, one line |
| Default | `all` |
| Range | no bounds are set |
| Holds | role ids from the org chart, shown by the roles' names |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## The founding team

30 dials. 30 for the whole village.

### When a moon counts as far from what was agreed

At the End of Moon review, each member's invoice shows what was agreed (their pay and their moon goals) beside what they delivered (goals done, and every task done, including tasks outside their roles). When the two are this far apart, the review flags it for the Treasurer: goal progress below 100 minus this percent, or this percent or more of the tasks done outside the member's roles. At the default of 25, that is goal progress under 75%, or a quarter of the work outside their roles, about one week in a four-week moon. The flag changes no pay. The Treasurer may propose a different amount with a reason, the member can reply, and nothing pays until the Treasurer confirms. Works with: the Treasurer's role, which holds the power to pay.

| Fact | Value |
| --- | --- |
| Key | `moon_review.far_off_pct` |
| Type | integer, a whole number |
| Default | `25` |
| Range | 5 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How compensation works, on every role card

The shape of the pay every role card shows under "How compensation works", as shares of the whole, never an amount: write each share's name and percent, separated by commas, like Cash 60, Equity 40, Credits 0. The shares add up to 100 or less, and a share at 0 still shows, as 0%. A role whose card writes its own shares shows those instead. Empty, cards show no pay shape.

| Fact | Value |
| --- | --- |
| Key | `org.pay_shape` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The at-risk line under the pay shape

One line under the shares on every role card, in the village's words, saying which part of the pay depends on what the village raises or earns. No amounts. Empty, no line.

| Fact | Value |
| --- | --- |
| Key | `org.pay_shape_at_risk` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The note under the pay shape

The last line under the pay shape on every role card. When a card lists a price, its footnote already says the first moon starts lower and that equity and credit terms are subject to legal review, and this note is added after it, so write only what the footnote does not say. No amounts. A role's card may write its own. A note that starts with * puts a matching * after the card's total compensation line, so it reads as that line's fine print. Empty, no note.

| Fact | Value |
| --- | --- |
| Key | `org.pay_shape_note` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Ways to get to know us before applying

The first step of the application lists these, one per line, and the applicant ticks the ones they have done. The step never stops anyone applying. Up to 24 lines.

| Fact | Value |
| --- | --- |
| Key | `org.founding_know_us` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | `Join a community call Visit the land Share a meal with us` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The note while a way to get to know us is not ticked

Shown on the first step of the application whenever a way is not ticked yet. It encourages, and the applicant can always continue.

| Fact | Value |
| --- | --- |
| Key | `org.founding_know_us_note` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | `We encourage you to do these, but if you haven't, you can still apply, especially if you've been invited to, or if you live far away and the next call is more than a week away, or if you feel you're an incredibly strong candidate.` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The last community call recording

Step 1 of the application offers "Watch the last recording" with this link, as the easiest first step. A page of this site or an https address. Empty: not offered.

| Fact | Value |
| --- | --- |
| Key | `org.founding_recording_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where to join the next community call

Step 1 offers "Join the next call". The next public event titled community call or webinar is linked first, with its date; this link stands in when there is none. Empty: not offered.

| Fact | Value |
| --- | --- |
| Key | `org.founding_call_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where to book a land tour

Step 1 offers "Book a land tour". The next public event titled land tour is linked first; this booking link stands in when there is none. Empty: not offered.

| Fact | Value |
| --- | --- |
| Key | `org.founding_tour_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where to find the next potluck

Step 1 offers "Come to the next potluck". The next public event titled potluck is linked first, with its date and place; this link stands in when there is none. Empty: not offered.

| Fact | Value |
| --- | --- |
| Key | `org.founding_potluck_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Land tours and potlucks are running

Off, the application's first step and the steward page's first steps show only the webinar or community call: every way, link or step that names a land tour, a visit to the land, a potluck or a shared meal is hidden. On, they all show again, as written. Nothing is deleted either way.

| Fact | Value |
| --- | --- |
| Key | `org.tours_resumed` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where someone completely new explores first

Where the Steward path lives, carried with the application's links. The application's first step no longer offers it (the lead, 24 Nov 2026: it sent an applicant back to the page they had just read). A page of this site or an https address; empty means /steward.

| Fact | Value |
| --- | --- |
| Key | `org.founding_steward_path_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where to sign up for the newsletter

The roles opening after the founding team invite people to hear first about new ones: join a community call and sign up for the newsletter here. A page of this site or an https address. Empty: the newsletter is not mentioned.

| Fact | Value |
| --- | --- |
| Key | `org.newsletter_link` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### What the first cycle looks like

Shown on the Your first day step of the application: how long the first cycle is, when it runs, and that either side may end it there after the first full moon cycle.

| Fact | Value |
| --- | --- |
| Key | `org.founding_first_cycle` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | `Your first cycle is one month. At its end, either side may choose to stop there, with thanks.` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The first conversations after joining

Shown on the Your first day step: the first conversations a new team member has once they are chosen, one per line. Leave it empty and none are listed.

| Fact | Value |
| --- | --- |
| Key | `org.founding_first_conversations` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A note when the proposal changes

Shown under the application's title while it is set, for example: We updated this application on 14 November. Your saved answers are still here. Empty, no note.

| Fact | Value |
| --- | --- |
| Key | `org.founding_updated_note` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Lines every role card shows under what the village needs

One per line, drawn as bullets above each role's own lines: where the village is, the circle every role answers to. A line written Label: words shows its label in bold. Empty, no lines.

| Fact | Value |
| --- | --- |
| Key | `org.role_card_shared` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The sessions every role attends

One per line, drawn first under Rhythm on every role card, before the role's own rhythm. Write each as Weekly: Monday team meeting, or Each moon: new moon recap and intentions, and the lines group by what comes before the colon. Empty, no lines.

| Fact | Value |
| --- | --- |
| Key | `org.role_card_rhythm` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### When a role's first review happens

Read after First review on every role card, for example: at the first new moon celebration. Empty: each card says its own number of days.

| Fact | Value |
| --- | --- |
| Key | `org.role_card_first_review` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Nationality line on every open role

Shown under Nationality on every open role card, coming soon and venture cards too. Put a | between two lines, for example: Citizens of this country (preferred) | Other nationalities (possible). Empty, no Nationality row.

| Fact | Value |
| --- | --- |
| Key | `org.role_card_nationality` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The first steps once someone is selected

One per line, shown in the Once you're selected tab of every role card. A role that writes its own steps shows those in their place. Empty, no tab on a card without its own.

| Fact | Value |
| --- | --- |
| Key | `org.role_card_onboarding` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Tooltips for your own words on the role cards

One per line, written as word: what it means, for example consent: a decision passes when nobody has a reasoned objection. The first time a role card says the word, it carries your words as a tooltip. Your line replaces the platform's tip for consent, steward, Founding Seeder, Digital Companion or your anchor circle's name, and a new word gets a tip too. Empty, the platform's tips, and the anchor circle's own purpose.

| Fact | Value |
| --- | --- |
| Key | `org.role_card_word_tips` |
| Type | longtext, free text, several lines, shown to members as plain words |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Other ways to join: the resident path tile

The first tile under Other ways to join on the Roles page. It goes to the way to stay close, or to the resident page while that is empty.

| Fact | Value |
| --- | --- |
| Key | `org.other_ways_seeder_title` |
| Type | text, free text, one line |
| Default | `Become a Founding Seeder` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Other ways to join: the line under the resident path tile

One short line under the resident path tile.

| Fact | Value |
| --- | --- |
| Key | `org.other_ways_seeder_line` |
| Type | text, free text, one line |
| Default | `Live here one day? Start on the resident path.` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Other ways to join: the gifts tile

The tile under Other ways to join that goes to the work-with-us page, for volunteering and work-trade.

| Fact | Value |
| --- | --- |
| Key | `org.other_ways_gifts_title` |
| Type | text, free text, one line |
| Default | `Offer your gifts` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Other ways to join: the line under the gifts tile

One short line under the gifts tile.

| Fact | Value |
| --- | --- |
| Key | `org.other_ways_gifts_line` |
| Type | text, free text, one line |
| Default | `Volunteer or work-trade: tell us what you would like to give.` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Decline letter: offer next steps

When on, the letter that says no to an application also offers the waitlist for other roles, open quests and the resident path, as links.

| Fact | Value |
| --- | --- |
| Key | `org.decline_next_steps_on` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Decline letter: the line above the next steps

One short line that introduces the three ways to stay close.

| Fact | Value |
| --- | --- |
| Key | `org.decline_next_steps_intro` |
| Type | text, free text, one line |
| Default | `If you would like to stay close, here are three ways in.` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Decline letter: the waitlist line

The line above the link to the Roles page, where a coming-soon role says Notify me.

| Fact | Value |
| --- | --- |
| Key | `org.decline_next_steps_waitlist` |
| Type | text, free text, one line |
| Default | `Other roles are coming soon. Ask to hear when one opens:` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Decline letter: the quests line

The line above the link to the Quests page.

| Fact | Value |
| --- | --- |
| Key | `org.decline_next_steps_quests` |
| Type | text, free text, one line |
| Default | `Quests anyone can take today:` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Events

3 dials. 3 for the whole village.

### Let members RSVP

Members can say they are coming, and a gathering with a capacity counts them against it. Off leaves the calendar readable and takes no answers, which suits a village that handles attendance elsewhere.

| Fact | Value |
| --- | --- |
| Key | `events.rsvp_enabled` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Show gatherings this far ahead

How far into the future the calendar looks. Anything starting beyond this is stored and stays hidden until it comes into range.

| Fact | Value |
| --- | --- |
| Key | `events.upcoming_days` |
| Type | integer, a whole number |
| Default | `90` |
| Range | 1 to 730 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Keep finished gatherings listed for

A gathering that has ended stays on the calendar this long. Dropping one the moment it starts tells somebody standing at the door that nothing is happening.

| Fact | Value |
| --- | --- |
| Key | `events.past_visible_days` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 0 to 365 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Forum

1 dial. 1 for the whole village.

### Soft reports that auto-hide a post

When this many DIFFERENT members soft-report the same thread or reply, it hides automatically pending moderation, so the community can act before a moderator wakes up. Hard reports always go straight to the queue without hiding.

| Fact | Value |
| --- | --- |
| Key | `forum.report_hide_threshold` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 2 to 10 |
| Counted in | reports |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Messages

2 dials. 2 for the whole village.

### Messages one member may send per minute

The send limit, counted per member across every conversation they are in. High enough that a fast typer in a live conversation never feels it, low enough that a stolen token cannot spray the village. Members who hit it are told to slow down and can send again the next minute.

| Fact | Value |
| --- | --- |
| Key | `messaging.sends_per_minute` |
| Type | integer, a whole number |
| Default | `20` |
| Range | 1 to 120 |
| Counted in | messages |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Largest group conversation

How many people one group thread may hold, the creator included. Every message notifies everyone in the thread who has not muted it, so this number is also the size of the loudest single send anyone can make.

| Fact | Value |
| --- | --- |
| Key | `messaging.max_members` |
| Type | integer, a whole number |
| Default | `50` |
| Range | 2 to 500 |
| Counted in | people |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Feed

3 dials. 3 for the whole village.

### Which forum category the feed shows

The feed is a LENS over one forum category plus the village's system events. It is not a second content store. Point it at the category where everyday village life gets posted.

| Fact | Value |
| --- | --- |
| Key | `feed.category_slug` |
| Type | text, free text, one line |
| Default | `village-life` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Weave the village's own milestones into the feed

On, the feed mixes what the village DID (quests consented, seasons turning, people arriving) in among what people wrote. Off, it is only posts. A young village usually wants this on, because a feed with three posts and no events reads as abandoned.

| Fact | Value |
| --- | --- |
| Key | `feed.show_system_events` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How much of a long post the feed shows

Posts longer than this are cut off in the feed with the rest behind the post itself. Nothing is deleted; this only decides how much of a long piece takes over the page.

| Fact | Value |
| --- | --- |
| Key | `feed.max_post_length` |
| Type | integer, a whole number |
| Default | `600` |
| Range | 120 to 4000 |
| Counted in | characters |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Stays

10 dials. 10 for the whole village.

### Guests can request stays

When off, only members can request a stay; visitors see the catalog but must join (or write in) first.

| Fact | Value |
| --- | --- |
| Key | `stay.guest_booking_enabled` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### New stays autopay by default

Whether a newly activated stay burns one credit per night automatically. A guest can have autopay turned off per-stay by an admin (e.g. billing disputes).

| Fact | Value |
| --- | --- |
| Key | `stay.autopay_default` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Hour nightly credits post (UTC)

The scheduler posts each active stay's nightly credit once per day at (or after) this hour, UTC. Catch-up is automatic and idempotent if the server slept through a night.

| Fact | Value |
| --- | --- |
| Key | `stay.autopay_post_hour` |
| Type | integer, a whole number |
| Default | `10` |
| Range | 0 to 23 |
| Counted in | h UTC |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Low-balance warning threshold

Notify a guest when their remaining credits cover this many nights or fewer at their current rate.

| Fact | Value |
| --- | --- |
| Key | `stay.low_balance_warn_nights` |
| Type | integer, a whole number |
| Default | `2` |
| Range | 0 to 30 |
| Counted in | nights |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Grace nights below zero

How many nights a stay may keep posting after the balance hits zero before autopay refuses and admins are alerted. The debt is real and visible: a negative balance, not a hidden tab.

| Fact | Value |
| --- | --- |
| Key | `stay.grace_nights` |
| Type | integer, a whole number |
| Default | `2` |
| Range | 0 to 14 |
| Counted in | nights |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most nights purchasable at once

Ceiling on a single credit purchase, counted in nights at the room's posted rate.

| Fact | Value |
| --- | --- |
| Key | `stay.max_purchase_nights` |
| Type | integer, a whole number |
| Default | `60` |
| Range | 1 to 365 |
| Counted in | nights |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Credit expiry (0 = never)

Days until unspent stay credits expire. 0 means they never expire. Expiry is a policy contract shipped ahead of enforcement: v1 does not yet sweep expired credits.

| Fact | Value |
| --- | --- |
| Key | `stay.credit_expiry_days` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 3650 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Members can gift credits to each other

Off by default: credits are personal. Turning this on lets a member transfer credits to another member (a future surface; the token stays non-transferable until then).

| Fact | Value |
| --- | --- |
| Key | `stay.credits_transferable` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Work-exchange quest tag

Quests carrying this tag appear on the Stay page as ways to EARN credits. The reward itself lives on each quest (stay-credit reward field).

| Fact | Value |
| --- | --- |
| Key | `stay.work_exchange_tag` |
| Type | text, free text, one line |
| Default | `work-exchange` |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Stay requests per member per day

How many stay requests one member may open in 24 hours. A cap on requests, not on stays: stewards still decide every activation.

| Fact | Value |
| --- | --- |
| Key | `stay.request_daily_cap` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 1 to 100 |
| Counted in | per day |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Exchange

5 dials. 5 for the whole village.

### Largest single price change

How far one posted price may move from the previous one, in percent. Big moves happen in bounded steps, each with its own note, so the price history stays a story, not a cliff. 0 removes the bound.

| Fact | Value |
| --- | --- |
| Key | `exchange.price_change_max_pct` |
| Type | integer, a whole number |
| Default | `20` |
| Range | 0 to 1000 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The village's share of each swap

In basis points, so half a percent is expressible (50 = 0.50%). This is a POLICY dial, not the safety mechanism: a swap can never profit the member even at 0, because the amount they hand over always rounds up. At 0 the confirm card reads 'the village keeps nothing on this swap'.

| Fact | Value |
| --- | --- |
| Key | `exchange.swap_spread_bps` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 2000 |
| Counted in | bps |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Abandoned card checkouts are released after

A card purchase reserves an order the moment checkout opens, before the member has paid. If they close the tab, that order stays pending forever, and a pending order blocks BOTH turning the exchange off and letting that member leave the village. This is how long to wait before releasing one. Keep it comfortably above 24 hours: a Stripe checkout session stays payable that long, and releasing an order someone is still paying for would strand their money. 0 disables the release.

| Fact | Value |
| --- | --- |
| Key | `exchange.order_expiry_hours` |
| Type | integer, a whole number |
| Default | `48` |
| Range | 0 to 720 |
| Counted in | hours |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Card-bought tokens settle before they can be swapped

Tokens bought with a card are frozen from swapping for this many days, long enough that a chargeback still finds them in the wallet instead of already converted. 0 disables the hold.

| Fact | Value |
| --- | --- |
| Key | `exchange.swap_fiat_hold_days` |
| Type | integer, a whole number |
| Default | `45` |
| Range | 0 to 180 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Most a member can receive in one swap

A ceiling on any single swap, whatever the caps allow across the cycle.

| Fact | Value |
| --- | --- |
| Key | `exchange.swap_max_receive_per_order` |
| Type | integer, a whole number |
| Default | `500` |
| Range | 1 to 1000000 |
| Counted in | tokens |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Library

9 dials. 9 for the whole village.

### Intake award, % of appraisal

What a donor earns, as a share of the item's appraised replacement value. Never above 100: the mint's front door pays at most what the shelf gained.

| Fact | Value |
| --- | --- |
| Key | `library.intake_award_pct` |
| Type | integer, a whole number |
| Default | `75` |
| Range | 0 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Intake credits per member per cycle

The most one member can earn from donations in one lunation. Intake is a mint; this is its per-person throttle. 0 disables the cap.

| Fact | Value |
| --- | --- |
| Key | `library.intake_member_cycle_cap` |
| Type | integer, a whole number |
| Default | `500` |
| Range | 0 to 100000 |
| Counted in | credits |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Dual sign-off above (appraisal)

An item appraised above this needs a SECOND steward's approval before any credits mint. 0 turns the second signature off.

| Fact | Value |
| --- | --- |
| Key | `library.intake_dual_signoff_over` |
| Type | integer, a whole number |
| Default | `200` |
| Range | 0 to 100000 |
| Counted in | credits |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Borrowing escrow, % of value

The deposit locked while an item is out, as a share of its appraised value. Returned at settle, minus wear and damage.

| Fact | Value |
| --- | --- |
| Key | `library.escrow_pct` |
| Type | integer, a whole number |
| Default | `25` |
| Range | 0 to 200 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Usage fee per loan, % of value

The default wear fee a normal return pays into the library pool, and what a dispute resolves to after its deadline (computed wear, zero damage).

| Fact | Value |
| --- | --- |
| Key | `library.usage_fee_pct` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 0 to 100 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Loan length

Days from pickup to due date.

| Fact | Value |
| --- | --- |
| Key | `library.loan_days_default` |
| Type | integer, a whole number |
| Default | `14` |
| Range | 1 to 365 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Dispute deadline

How long a disputed return may sit before stewards settle it with the default outcome (computed wear, zero damage). A policy contract surfaced in the admin panel; v1 does not auto-settle.

| Fact | Value |
| --- | --- |
| Key | `library.dispute_deadline_days` |
| Type | integer, a whole number |
| Default | `14` |
| Range | 1 to 90 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Intake stall alarm

An item awaiting its second sign-off longer than this many days appears in the stewards' daily digest: the donor already handed it over and is owed credits.

| Fact | Value |
| --- | --- |
| Key | `library.intake_stall_days` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 1 to 60 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Library reservations per member per day

How many items one member may reserve in 24 hours. Bounds how fast one person can lock shelf items and escrow credits.

| Fact | Value |
| --- | --- |
| Key | `library.reserve_daily_cap` |
| Type | integer, a whole number |
| Default | `10` |
| Range | 1 to 100 |
| Counted in | per day |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Payments

4 dials. 4 for the whole village.

### Largest single purchase (USD)

Per-order ceiling across ALL fiat modules: stays, exchange, and anything after them. 0 disables the check.

| Fact | Value |
| --- | --- |
| Key | `payments.purchase_limit_per_order_usd` |
| Type | integer, a whole number |
| Default | `1000` |
| Range | 0 to 100000 |
| Counted in | USD |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### 30-day purchase limit per member (USD)

Rolling 30-day ceiling on one member's total fiat purchases, summed across every module. 0 disables the check.

| Fact | Value |
| --- | --- |
| Key | `payments.purchase_limit_30d_usd` |
| Type | integer, a whole number |
| Default | `3000` |
| Range | 0 to 1000000 |
| Counted in | USD |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Annual purchase limit per member (USD)

Rolling 365-day ceiling on one member's total fiat purchases, summed across every module. 0 disables the check.

| Fact | Value |
| --- | --- |
| Key | `payments.purchase_limit_annual_usd` |
| Type | integer, a whole number |
| Default | `10000` |
| Range | 0 to 10000000 |
| Counted in | USD |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Largest checkout donation

The ceiling on a single choose-your-amount donation checkout. Anything above it gets a personal conversation instead of a card form.

| Fact | Value |
| --- | --- |
| Key | `payments.donation_max_usd` |
| Type | integer, a whole number |
| Default | `50000` |
| Range | 1 to 1000000 |
| Counted in | USD |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Health

1 dial. 1 for the whole village.

### Alert when a metric moves this much

After a lunation closes, any tracked metric that moved more than this against the previous lunation is flagged to the stewards, in either direction, without judging which is good. 0 turns alerts off.

| Fact | Value |
| --- | --- |
| Key | `health.alert_change_pct` |
| Type | integer, a whole number |
| Default | `40` |
| Range | 0 to 500 |
| Counted in | % |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Badges

1 dial. 1 for the whole village.

### Featured badges per member

How many badges a member may pin to their byline (forum posts, map chips). 0 turns featured chips off everywhere.

| Fact | Value |
| --- | --- |
| Key | `badges.max_featured` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 0 to 10 |
| Counted in | badges |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Platform

18 dials. 1 for the whole village, 17 for the founder or an admin.

### Share bug reports and ideas with the platform team

A copy of each bug report and idea submitted here reaches the platform team who maintain this software, so fixes and features can ship to every village. Content only, never who said it. Turn it off to keep feedback entirely local. Your admins see all of it in Admin → Feedback either way, and the submission form discloses which is happening. Sharing also needs a hub address in the FEEDBACK_HUB_URL setting on the server. Without one this dial changes nothing, feedback stays local, and the form says so.

| Fact | Value |
| --- | --- |
| Key | `platform.feedback_relay` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Turn accepted reports into work orders

On, a report the desk accepts becomes a work order for the builders, and the judge reads new reports and suggests a lane for each. Off, reports still arrive, the desk still accepts, asks and declines, and reporters still hear back in their notifications. Nothing is judged and nothing is built.

| Fact | Value |
| --- | --- |
| Key | `feedback.fix_desk` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Who accepts a small, clear fix

A green report is a small fix the words and the page pin down: a typo, a broken link, spacing on one page. Hold keeps every report from someone who is not a founder waiting for a person to accept it. Auto lets a green report accept itself. A founder's own report never waits for this dial.

| Fact | Value |
| --- | --- |
| Key | `feedback.green_lane` |
| Type | choice, one of a fixed list |
| Default | `hold` |
| Range | one of the choices below |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `hold` A person accepts each one. Every report from someone who is not a founder waits at the desk.
- `auto` Green reports accept themselves. A report the judge calls green becomes a work order with no wait.

### Work orders a day

The most reports that may become work orders in any 24 hours, however they were accepted. Past it, a report waits at the desk until fewer than this many became work orders in the last 24 hours. 0 means none at all.

| Fact | Value |
| --- | --- |
| Key | `feedback.fix_desk_day_orders` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 0 to 100 |
| Counted in | per day |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Builders may see a report's picture

On, while work orders are on too, a builder holding the desk's key may open the picture sent with a report, and the form tells each person so before they send. It applies only to reports sent while it is on: a picture sent under the old promise is never shown to a builder. The picture never goes into an issue, a commit or a pull request.

| Fact | Value |
| --- | --- |
| Key | `feedback.builders_see_pictures` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Cooling-off before a key lands with nobody to co-sign

After launch, saving a key that touches money, email or the hosting waits for a second admin. A village with only one admin waits this many hours instead, and the steward and founder role holders are told and can decline it in that time.

| Fact | Value |
| --- | --- |
| Key | `platform.cosign_cooling_hours` |
| Type | integer, a whole number |
| Default | `48` |
| Range | 1 to 336 |
| Counted in | hours |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How long a key waits for its co-sign

After launch, a key that needs a second admin's co-sign waits this many hours. Unsigned by then, it is dropped and its value wiped, and the admin who asked can save it again.

| Fact | Value |
| --- | --- |
| Key | `platform.cosign_expiry_hours` |
| Type | integer, a whole number |
| Default | `72` |
| Range | 1 to 720 |
| Counted in | hours |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The guide's helper in Admin

Lets admins ask the village guide for help inside Admin: finding a page or setting, explaining a control, and proposing a settings change that an admin applies with a click. It reads settings, help text, the shape of the org chart, and the proposals the admin asking may open, with the team's comments on them while the guide's dock is on. It never reads a voice recording, a score, a person's contact details, terms or pay, and it never ranks or chooses people for roles. It turns on by itself once the village connects an AI key: its own Anthropic key, or Sera when the org memory connection is set up. Turn this off to keep it off.

| Fact | Value |
| --- | --- |
| Key | `platform.admin_helper` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The guide's dock in Admin

Shows the village guide as one dock beside every Admin screen and on the road to launch, in place of the helper panel and the launch guide. The dock opens wide to talk a change through and closes back to the side, takes speech, offers next steps, and can send a change it drafted to the review page for a person to accept. Left on automatic, it is on once the village has added its own AI key and off until then: add the key under Integrations (in The Spring) and she appears. Choose On or Off to decide it yourself. While it is on, the guide in Admin also answers on a key the platform lends when the village has no key of its own, inside the platform's daily limit. Off keeps the helper panel and the launch guide as they are.

| Fact | Value |
| --- | --- |
| Key | `platform.admin_guide_dock` |
| Type | choice, one of a fixed list |
| Default | `auto` |
| Range | one of the choices below |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `auto` Automatic: on once the village has its own AI key.
- `true` On.
- `false` Off.

### The garden in Admin

Draws Admin as the garden: the grounds are home, and every admin page opens inside its place. Off, Admin looks and works exactly as it does today. It changes how Admin is drawn for admins and nothing about who may do what.

| Fact | Value |
| --- | --- |
| Key | `platform.admin_garden` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### The guide prepares money settings

On unless your village turns it off. On, and with the guide's dock on, the guide can prepare a change to a village-wide money setting, and nothing changes until a person saves it. A setting that names where value goes or who holds it is set by a person alone, and so are pay, payments and anything about one person. Off, the guide still says what it would do about money, and prepares no money setting. This does nothing while the guide's dock is off.

| Fact | Value |
| --- | --- |
| Key | `platform.admin_guide_money` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Addresses that hear about crashes

Email addresses that hear about crashes. An admin or founder's address also gets the notice in the app; an address with no account gets the email only. Blank tells every admin and founder. Separate addresses with commas, at most 10. A member's address is skipped, and a list with no address left to reach tells every admin and founder.

| Fact | Value |
| --- | --- |
| Key | `ops.crash_alert_recipients` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |
| Shown to the public | Listed, and open to proposals. Its value stays off the public rules page because it can carry a provider key; admins still see it. |
| Shown to the public | Members only. A signed-out visitor does not see it on the rules page, in the change history or in the village's news; every member sees it in full and may propose a change. |

### Visitors who must hit a crash before it emails

A browser crash with no frame from this village's own code emails the crash alert list once this many different visitors hit it within the window below. A crash in our own code emails the first time. Every crash is still recorded on Village Health and counted in the daily crash digest.

| Fact | Value |
| --- | --- |
| Key | `ops.crash_spread_visitors` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 50 |
| Counted in | visitors |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Window for counting visitors who hit a crash

How far back the visitors above are counted, in minutes.

| Fact | Value |
| --- | --- |
| Key | `ops.crash_spread_minutes` |
| Type | integer, a whole number |
| Default | `60` |
| Range | 5 to 1440 |
| Counted in | minutes |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Hours between emails about the same crash

One email per crash in this many hours at most, saying how many times it has happened so far. The crashes in between are counted on Village Health.

| Fact | Value |
| --- | --- |
| Key | `ops.crash_email_every_hours` |
| Type | integer, a whole number |
| Default | `24` |
| Range | 1 to 168 |
| Counted in | hours |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days browser crash reports are kept

Browser crash reports older than this are deleted each day, and a crash nobody has reported since is forgotten with them. They hold no names and no addresses; this keeps the record short.

| Fact | Value |
| --- | --- |
| Key | `ops.crash_keep_days` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 1 to 365 |
| Counted in | days |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Let admins change the app's words in place

On, an admin who may write the village's page words can switch on Edit words, tap any words in the app and change them. A change shows at once for the person who made it and goes live for everyone at the daily publish. Words on sign-in, payment, agreement, leaving and voting screens can never be changed this way. Off hides the switch and refuses every change; words already live keep showing.

| Fact | Value |
| --- | --- |
| Key | `words.edit_in_place` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Hour the changed words go live

The hour of the day, in the village's own time zone, when every waiting change to the app's words goes live for everyone. 0 is midnight and 23 is eleven at night. A founder can also publish at once.

| Fact | Value |
| --- | --- |
| Key | `words.publish_hour` |
| Type | integer, a whole number |
| Default | `4` |
| Range | 0 to 23 |
| Who may change it | the founder or an admin |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Calendar

4 dials. 4 for the whole village.

### The solar event that opens the village year

The year's first moon begins at the first new moon after this event. Twelve or thirteen moons follow, as the sky gives them, until the first new moon after the next one. Villages in the south often choose the June solstice.

| Fact | Value |
| --- | --- |
| Key | `calendar.year_anchor` |
| Type | choice, one of a fixed list |
| Default | `december_solstice` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `december_solstice` December solstice.
- `march_equinox` March equinox.
- `june_solstice` June solstice.
- `september_equinox` September equinox.

### Hemisphere

Which way the seasons turn. Sets which solstice is the longest day and which the shortest, and rotates the example moon names by six months for a village south of the equator.

| Fact | Value |
| --- | --- |
| Key | `calendar.hemisphere` |
| Type | choice, one of a fixed list |
| Default | `north` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |
| Depends on where you are | Yes. The default is where the platform starts, not an answer: a village says which is true of it, and saying so is recorded even when the answer matches the default. |

What it may be set to:

- `north` Northern.
- `south` Southern.

### Mark the cross-quarter days

Also put the four midpoints between the solstices and equinoxes on the calendar. Off by default; the quarter days themselves are always shown.

| Fact | Value |
| --- | --- |
| Key | `calendar.cross_quarters` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Your village's own seasons

The seasons your village names, each with the day it starts, as Name: MM-DD separated by commas. For example: Planting: 03-01, Harvest: 09-01. A season runs until the next one starts and wraps round the new year, and a name can come back later in the year. Live sessions stamp the season they open in. Leave it blank and the room uses spring, summer, autumn and winter by your hemisphere, or names no season when your land sits in the tropics.

| Fact | Value |
| --- | --- |
| Key | `calendar.seasons` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Counted in | list |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Introductions

4 dials. 4 for the whole village.

### Introductions one person receives per day

Protects busy people, the map relay's per-recipient brake extended to introductions: the relay's received count and the day's surfaced introductions share one day. A match over the cap is held for the sweep, never dropped.

| Fact | Value |
| --- | --- |
| Key | `introductions.recipient_daily_cap` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 20 |
| Counted in | introductions |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Match score floor

Nothing scoring under this is ever shown. Few good introductions beat many okay ones; raise it when matches feel thin, lower it for a small village where any bridge helps.

| Fact | Value |
| --- | --- |
| Key | `introductions.match_floor` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 20 |
| Counted in | points |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days an introduction stays open

How long both people have to say yes. One gentle reminder after three days; past the window the proposal expires and both intents return to the pool.

| Fact | Value |
| --- | --- |
| Key | `introductions.opportunity_days` |
| Type | integer, a whole number |
| Default | `10` |
| Range | 3 to 60 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Keep match reasoning for

The sweep blanks an introduction's reasoning sentences, and the words of expired intents, once they are older than this. The record that an introduction happened stays. 0 keeps everything forever.

| Fact | Value |
| --- | --- |
| Key | `introductions.retention_days` |
| Type | integer, a whole number |
| Default | `90` |
| Range | 0 to 3650 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Exit

10 dials. 10 for the whole village.

### Share of credits a leaver keeps

The share of each credit token a departing member keeps when their balance is settled. At 100, where this starts, they keep all of it, by the founder's ruling that members keep their tokens, and a member still holding any stays on as a former member when their exit resolves. At 0 the whole balance moves to the account named in 'Where the rest of a settled balance goes'. At 40 they keep forty percent of every credit token they hold and the village receives the other sixty. This counts by KIND and never by token name, so a village that mints its own credits gets the same answer as one running the platform's. The share is worked out in the token's smallest unit and rounded DOWN, so what a leaver keeps plus what the village receives is exactly what they held, to the last unit. Works with: 'Where the rest of a settled balance goes' and 'Days of cooling before a balance settles'. The settle act records the shares it actually applied onto the exit, so a dial moved afterwards never rewrites what happened.

| Fact | Value |
| --- | --- |
| Key | `exit.keep_pct.credit` |
| Type | percentage, a percentage |
| Default | `100` |
| Range | 0 to 100 |
| Counted in | % kept |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Share of Voice a leaver keeps

The share of a departing member's Voice that 'What happens to Voice at a departure' is applied to. At 100, where this starts, that is the whole holding, and with keep chosen there, which is where that dial starts, the member keeps all of it. At 0 the whole holding settles to the account named in 'Where the rest of a settled balance goes'. Above 0, the shape of what happens to that share is the other dial's answer: forfeit sends it with everything else, keep leaves it where it is, convert turns it into credits at the rate below. Voice that was earned and Voice that was bought are treated alike, because the ledger holds one balance for both. At forfeit the whole holding moves whatever share you set here.

| Fact | Value |
| --- | --- |
| Key | `exit.keep_pct.voice` |
| Type | percentage, a percentage |
| Default | `100` |
| Range | 0 to 100 |
| Counted in | % kept |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Share of recognition a leaver keeps

Here so all four kinds of token are visible in one place. Any value above 0 is refused when you save it, and the refusal says why: recognition is a record of what happened between two people, it stays on the village's books whoever leaves, and a share of it is nothing a leaver can hold. Leave it at 0.

| Fact | Value |
| --- | --- |
| Key | `exit.keep_pct.recognition` |
| Type | percentage, a percentage |
| Default | `0` |
| Range | 0 to 100 |
| Counted in | % kept |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Share of equity a leaver keeps

The share of each equity token this ledger holds, Earned Equity among them, that a departing member keeps when their balance is settled. At 100, where this starts, they keep all of it, by the founder's ruling that members keep their tokens, and a member still holding any stays on as a former member when their exit resolves. At 0 the whole balance moves to the account named in 'Where the rest of a settled balance goes'. The village's equity on Base under Hypha is outside this dial: this ledger holds no rows of it, so there is nothing of it here to settle.

| Fact | Value |
| --- | --- |
| Key | `exit.keep_pct.equity` |
| Type | percentage, a percentage |
| Default | `100` |
| Range | 0 to 100 |
| Counted in | % kept |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Where the rest of a settled balance goes

The account that receives whatever a departing member does not keep. Exit settlement is where it goes today: a holding account nothing spends, so the village can decide later without deciding now. The treasury is an ordinary vault the village spends from. The last two choices change what a number several pages already print MEANS, and each of them says so on itself. The settle act sends every remainder to the account chosen here, one posting per token, and records on the exit which account received it.

| Fact | Value |
| --- | --- |
| Key | `exit.remainder_account` |
| Type | choice, one of a fixed list |
| Default | `settlement` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `settlement` Held in exit settlement, where it goes today. Nothing spends it. It is a holding account, and the village decides what becomes of it later.
- `treasury` Into the village treasury, which the village can spend. An ordinary vault. The treasury has to be funded before it can spend anything, by design, and this funds it.
- `cycle-pool` Back into the pool that pays at each cycle close. Choosing this makes the supply figures on the Mint panel and in the token document read as 'outstanding' instead of 'released to date'. That is a real change to what those numbers mean. Choose it only if you mean it.
- `burn` Back to the faucet that issued it, so the supply shrinks. Choosing this makes the supply figures on the Mint panel and in the token document read as 'outstanding' instead of 'released to date'. That is a real change to what those numbers mean. Choose it only if you mean it. A token with no faucet has nowhere to go back to, and saving this refuses and names that token.

### Days of cooling before a balance settles

How long after a member opens their exit before an admin may settle their balance. At 0, which is today, the sweep is available the moment the exit is open. Above 0 the settle act refuses until that many days have passed and the refusal names the date. This may never exceed the notice period your published exit policy prints, and saving a longer one is refused with both numbers in the sentence, because that page is the highest-stakes copy on the site. The exits table has carried the notice date since the module shipped and no guard ever read it; this is the dial that gives it meaning. The settle act counts from the day the exit opened, and it never holds a balance past the notice date that member's own exit already carries, so a policy edited afterwards cannot extend a hold somebody was told would end.

| Fact | Value |
| --- | --- |
| Key | `exit.cooling_days` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 365 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### What happens to Voice at a departure

Voice is the one holding that is also standing in the village, so it gets its own answer. Keep is where this starts, by the founder's ruling of 2026-10-23: the member keeps the share set under 'Share of Voice a leaver keeps', and while they hold any of it their exit resolves with the account kept, as a former member. Forfeit sends the share with everything else, which is what a departure did before that ruling. Convert needs a rate under it and a share of Voice the leaver keeps, because only that share converts, so convert with a rate of 0 or a share of 0 is refused. Works with: 'Share of Voice a leaver keeps' and 'Credits per Voice when converting'.

| Fact | Value |
| --- | --- |
| Key | `exit.voice_on_exit` |
| Type | choice, one of a fixed list |
| Default | `keep` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `forfeit` It goes with everything else. The share settles to the account above, which is what a departure did before the ruling of 2026-10-23.
- `keep` The member keeps it. Where this starts. The Voice stays in their account, and the account stays on as a former member while it holds anything of value.
- `convert` It becomes credits. Posted as one pair, so a half-finished conversion cannot leave somebody holding neither. The credits come out of the treasury, which has to hold enough of them or the conversion is refused whole. Set the rate below it.

### Credits per Voice when converting

How many credits one Voice becomes when 'What happens to Voice at a departure' is set to convert. A rate of 0 with convert chosen is refused when you save it, because a conversion that pays nothing is a forfeit wearing another word. This is read in the convert case alone, so it sits at 0 while the other dial says forfeit. The credits are worked out in the smallest unit of both tokens and rounded DOWN, and a rate too small to pay a single unit converts nothing and says so.

| Fact | Value |
| --- | --- |
| Key | `exit.voice_convert_rate` |
| Type | decimal, a number, fractions allowed |
| Default | `0` |
| Range | 0 to 1000 |
| Counted in | credits per Voice |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Value above which a departure needs the village to agree

Measured in the token the village already prices things in, the one chosen under 'Which token the pool pays'. 0 means never, which is today: no departure asks anybody. Above 0, a settlement worth more than this would go to the village before it moved. The ballot subject that would carry such a vote belongs to governance and is not built, so this reads 0 in every village until it is, and the test run says as much in plain words.

| Fact | Value |
| --- | --- |
| Key | `exit.vote_over` |
| Type | integer, a whole number |
| Default | `0` |
| Range | 0 to 100000000 |
| Counted in | in the pool token |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A leaver may sell kept credits back to the village

Whether a departing member can sell the credits they keep back at the price the exchange posts. Off is today, and off is the whole of what the code can do: the exchange buys in one direction only, the send path allows credit-kind tokens between members alone, and no path anywhere pays fiat or treasury value out to a member. Turning this on records what the village intends and opens nothing on its own.

| Fact | Value |
| --- | --- |
| Key | `exit.sellback_enabled` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Needs

5 dials. 5 for the whole village.

### Share of its members' needs this village aims to meet

What the village is reaching for, taken over every need it has adopted and every member it is designing for. This figure is DESCRIPTIVE. It sizes nothing, budgets nothing and gates nothing: no pool, no allowance, no payout and no launch check reads it, and none is meant to. It is here so a village can say the number out loud, see it on the test run, and be told when what it has built falls short of it. Ten percent is a good neighbour. A hundred percent is a whole world and needs a whole economy behind it. 0 means nobody has said yet, and the test run says exactly that. This is one of four figures a village is meant to settle before it launches and then leave alone; no code freezes it today, so that is a discipline the village keeps and not a lock the platform applies.

| Fact | Value |
| --- | --- |
| Key | `needs.totality_target_pct` |
| Type | percentage, a percentage |
| Default | `0` |
| Range | 0 to 100 |
| Counted in | % of needs |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Rung a need aims for when nobody said otherwise

The depth a need starts at when the village adopts it without choosing one. The ladder runs Deprived, Unmet, Alive, Satisfied, Thriving, lowest first, and most villages aim at Satisfied across the board and reach for Thriving on two or three. Every need can be moved on its own afterwards; this is only where it starts. The scope editor reads this: a need adopted without a rung is written at whatever this says, and a need adopted WITH one keeps the rung that was named.

| Fact | Value |
| --- | --- |
| Key | `needs.default_depth_target` |
| Type | choice, one of a fixed list |
| Default | `satisfied` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `deprived` Deprived.
- `unmet` Unmet.
- `alive` Alive.
- `satisfied` Satisfied.
- `thriving` Thriving.

### Share of members a need aims to reach when nobody said otherwise

How much of the village a need is meant to cover when it is adopted without a figure. 100 means everybody, which is where the platform starts and what the scope editor writes until this moves. Lower it where the village is being honest that a need is met for some and unmet for others. Whole percents only, because the scope table refuses a fraction by name. Every need can be moved on its own afterwards.

| Fact | Value |
| --- | --- |
| Key | `needs.default_breadth_pct` |
| Type | integer, a whole number |
| Default | `100` |
| Range | 0 to 100 |
| Counted in | % of members |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Smallest count of members that may be shown

The smallest number of answers on one need that may appear as a count anywhere in the village. Below it the counts are withheld, and a need the village never adopted is left off the list entirely, so one member's answer cannot put a need only they named in front of everybody. 3 is where the platform starts, and the member's own needs card prints this number into the sentence that says when a count appears. What the floor does is keep a small count out of casual reading. It cannot stop inference: anyone who already knows how the other members answered on a need can subtract those answers from the total and learn the rest, so at a floor of 3, knowing two answers is enough to learn the third. Raise it where members know enough of each other's answers for that to matter.

| Fact | Value |
| --- | --- |
| Key | `needs.aggregate_floor` |
| Type | integer, a whole number |
| Default | `3` |
| Range | 1 to 1000 |
| Counted in | members |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Whether naming the village's needs target is asked before launch

Whether the launch checklist asks a village to name its needs and its target before the launch vote opens. Recommended puts it on the list beside the items a member will feel the absence of, and the vote still opens. There is deliberately no blocking choice: a village that has not named a needs target may still start its Game, and a platform that held the launch over an unanswered target would be the platform deciding what the village needs. What the village is for is a separate question, and it does block: the governing purpose statement is its own row on the launch checklist, and the vote waits for it. Nothing reads this dial until the launch check names it.

| Fact | Value |
| --- | --- |
| Key | `needs.launch_requirement` |
| Type | choice, one of a fixed list |
| Default | `recommended` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `recommended` Ask for it, and let the vote open anyway.
- `none` Do not ask.

## Journal

4 dials. 4 for the whole village.

### Members who must answer before a pulse average shows

How many different members must answer a pulse question in a week before anybody sees that week's average for it. The default is 1, by ruling: a small team still sees its own pulse, and the privacy the village keeps lives in how feedback is written and delivered. Raise it when members know enough of each other's answers that a small average would point at a person. A floor keeps a small count out of casual reading and cannot stop subtraction: somebody who knows how all but one person answered can still read the last answer off the average. Only numbers are ever shown. The words a member writes in the pulse stay in their own journal.

| Fact | Value |
| --- | --- |
| Key | `journal.pulse_floor` |
| Type | integer, a whole number |
| Default | `1` |
| Range | 1 to 1000 |
| Counted in | members |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Every member has a task board unless a steward turns one off

When on, every member has a task board on their profile unless a steward turns theirs off, and a member linked to Organisational Memory has their tasks brought in. When off, a board stays off until a steward turns it on for that member, which is how boards worked before.

| Fact | Value |
| --- | --- |
| Key | `memberTasks.listDefault` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Tasks from Organisational Memory arrive as offers

When on, a new task from Organisational Memory waits under Offered to you until the member accepts it, hands it on, or says later. Only accepting puts it on their list. When off, new tasks go straight onto the list, which is how boards worked before. Tasks already on a board are never changed.

| Fact | Value |
| --- | --- |
| Key | `memberTasks.libraryOffers` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days an offered task waits

How many days a task offered to a member waits for their answer. After that it leaves their board, goes back to its role, and is added to that circle's agenda items so a person can take it up there. It is never moved onto another person.

| Fact | Value |
| --- | --- |
| Key | `memberTasks.offerReturnDays` |
| Type | integer, a whole number |
| Default | `14` |
| Range | 1 to 90 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Hidden map

11 dials. 11 for the whole village.

### Vouched pins that open the whole map

How many of a member's own planting pins must be vouched for by somebody else before they see every pin on the hidden map. Until then they see only their own. Once a member's map has opened it stays open, so raising this later only asks more of members who have not opened yet. Zero opens the map to every member who can see the module.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.unlock_pins` |
| Type | integer, a whole number |
| Default | `7` |
| Range | 0 to 100 |
| Counted in | pins |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Vouches one pin needs before it counts

How many different members must vouch that a pin is real before it counts toward its owner opening the map. A vouch comes from a member whose own map has opened, or from a keeper of the hidden map while nobody has opened yet.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.vouches_per_pin` |
| Type | integer, a whole number |
| Default | `1` |
| Range | 1 to 10 |
| Counted in | vouches |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How exactly a new pin is shown beyond the open members

The starting choice when a member logs a pin. It decides the finest place anybody outside the open members is ever shown: a downloaded copy at a coarser setting, and the dots a member sees before their map opens when that is switched on. Members whose map has opened always see the exact place. The member can change it on each pin.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.default_precision` |
| Type | choice, one of a fixed list |
| Default | `region` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `region` Region, about 50 km. The safest. A dot says which part of the country, and nothing nearer.
- `km` About 1 km. Close enough to find the area, too coarse to find the spot.
- `exact` Exact. Only for places that are safe to be found.

### Show dots to members whose map has not opened

When on, a member who has not opened the map yet sees every other pin as a plain dot, no finer than about 1 km and never finer than the pin's own setting, with no words, photos or stage. When off, they see their own pins and nothing else about anybody's.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.teaser` |
| Type | boolean, on or off |
| Default | `false` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### What the hidden map is drawn on

The picture under the pins. Tiles load on each member's own phone from the provider named here, with its credit always on screen, and nothing is stored on the village's server. The provider can see which squares of the world a phone asked for, which is why the zoom below is capped. A grid draws no picture at all and sends nothing anywhere.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.basemap` |
| Type | choice, one of a fixed list |
| Default | `none` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `none` A grid of latitude and longitude. Nothing leaves the phone. No coastline, roads or names.
- `osm` OpenStreetMap. Roads, places and names, drawn by volunteers. Free for light use with the credit shown.
- `esri-imagery` Satellite imagery from Esri. Photographs from above. Free to view with the credit shown.

### Closest the picture under the pins will zoom

The deepest zoom at which tiles are asked for. At 13 one tile covers about 5 km, so the provider learns only which 5 km square a member looked at. Pins are still drawn exactly where they are for members who may see them.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.basemap_max_zoom` |
| Type | integer, a whole number |
| Default | `13` |
| Range | 2 to 18 |
| Counted in | zoom |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days the record of who looked is kept

Every read of the shared map, every vouch and every copy taken is recorded with who and when, and never where. Rows older than this are deleted.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.access_log_days` |
| Type | integer, a whole number |
| Default | `90` |
| Range | 7 to 3650 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Hours a second member has to approve a copy of the map

A copy of the hidden map takes two members: one asks, a different one who may approve says yes. After this many hours an unanswered ask expires, and an approved copy the asker has not downloaded expires too.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.export_hours` |
| Type | integer, a whole number |
| Default | `24` |
| Range | 1 to 168 |
| Counted in | hours |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Days between paid return visits to the same pin

When the village names a quest for return visits, a member's visit to the same pin opens a new claim at most this often, so one tree is visited for its story and never farmed.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.visit_pay_days` |
| Type | integer, a whole number |
| Default | `30` |
| Range | 0 to 365 |
| Counted in | days |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Vouched plantings paid per member each week

When the village names a planting quest, how many of one member's vouched plantings open a claim in any seven days. A paid planting also needs a photo and two members vouching for it, whatever the vouches setting above says. More plantings wait and open in a later week. 0 pays none.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.paid_plantings_per_week` |
| Type | integer, a whole number |
| Default | `5` |
| Range | 0 to 100 |
| Counted in | plantings |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### Largest photo a member may add to a pin

The largest single photo, before it is shrunk and every hidden detail in it is removed.

| Fact | Value |
| --- | --- |
| Key | `hiddenmap.photo_max_mb` |
| Type | integer, a whole number |
| Default | `12` |
| Range | 1 to 40 |
| Counted in | MB |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Connector

2 dials. 2 for the whole village.

### Our agent may make the changes we approve in the chat

When on, the village connector, acting for the person who connected it, may write a role's words, draft the wording of its terms, seat and unseat a person, and change the village's own wording, each time a person has approved it in the chat. Every seating names who approved it and quotes the approval, and every admin and founder is told. Pay, money, erasure, secrets, agent accounts and powers stay a person's act. It is on by default because it opens nothing by itself: the list of paths the agent may use is still edited only by a person, and every write still needs the approval note from the person in the chat. Off, the connector does only what it did before.

| Fact | Value |
| --- | --- |
| Key | `agents.lead_approved_writes` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### A person's agent may send the letters they approve to applicants and to people who sent a form

When on, a person's own agent may send letters to the applicants that person names, close an application with the person's own letter, or answer somebody who sent a form. It shows every letter whole first and acts only on the person's yes, quoted from the chat, and only where the person could do it themselves. It works only once the Anchor has recorded its approval of AI agents and the person has given their agent this permission. Off, no agent sends a letter to an applicant or to somebody who sent a form.

| Fact | Value |
| --- | --- |
| Key | `agents.send_applicant_letters` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Live Sessions

2 dials. 2 for the whole village.

### The place line read at drop in

One line the facilitator reads out as a live session begins, to honour the land and the place the village meets on. Write it in your village's own words, the way you would say it aloud: whose land this is, what grows here, what the place asks of the people on it. Each session keeps the line it opened with. Leave it blank and the room offers a short neutral sentence instead.

| Fact | Value |
| --- | --- |
| Key | `sessions.place_line` |
| Type | text, free text, one line |
| Default | blank |
| Range | no bounds are set |
| Counted in | line |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

### How long a live session runs unless its opener says otherwise

The length a new live session starts with when whoever opens it names none. The room compares its agenda against this, and warns when the items ask for more time than the session has left. The opener can always choose another length between 10 and 480 minutes for one session.

| Fact | Value |
| --- | --- |
| Key | `sessions.default_minutes` |
| Type | integer, a whole number |
| Default | `60` |
| Range | 10 to 480 |
| Counted in | minutes |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## Language

2 dials. 2 for the whole village.

### Default language

The language a visitor sees when their browser asks for none this village offers. A member who picks a language keeps it, and a browser set to a language on offer gets that one first.

| Fact | Value |
| --- | --- |
| Key | `village.default_locale` |
| Type | choice, one of a fixed list |
| Default | `en` |
| Range | one of the choices below |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

What it may be set to:

- `en` English.
- `es` Español.

### Offer Español

Whether visitors and members can read this village in Español. Off removes it from the language picker; anyone who had chosen it reads the village's default language instead.

| Fact | Value |
| --- | --- |
| Key | `village.offer_locale.es` |
| Type | boolean, on or off |
| Default | `true` |
| Range | on or off |
| Who may change it | the whole village |
| A change takes effect | as soon as it is saved |
| What it costs to change | a routine vote |

## What this file is made from

The generator reads these and fails loudly if any of them moves:

- `shared/agreements.ts`
- `shared/applyLimits.ts`
- `shared/ballotSubjects.ts`
- `shared/capabilities.ts`
- `shared/changeRequestLimits.ts`
- `shared/changeSetCap.ts`
- `shared/choiceValue.ts`
- `shared/closingPolicies.ts`
- `shared/conflictAgreement.ts`
- `shared/conflictIntro.ts`
- `shared/crashAlerts.ts`
- `shared/gameConfig.ts`
- `shared/gameVariables.ts`
- `shared/governanceEngine.ts`
- `shared/governingPurpose.ts`
- `shared/i18nLocales.ts`
- `shared/mintCapWords.ts`
- `shared/moonSettlement.ts`
- `shared/needs.ts`
- `shared/proposalAskedRoles.ts`
- `shared/rolePrerequisites.ts`
- `shared/villageMoon.ts`
- `shared/villageSeasons.ts`

The registry is transpiled and IMPORTED to read it, which is what makes the generated dials visible. The multiplier, quest-threshold and unlock dials under Progression are built at module load from the village's own stage ladder, so a reader of the array literal alone would print a document that looked complete and was missing a fifth of the registry.

The generator refuses to guess. A dial with no description, a choice with no choices, a type or a ring the document has no words for, a new field on `VariableDef`, a default the registry's own validator rejects, or a new import into the registry: each one stops the build and names itself. A shorter document that still renders is the failure this whole mechanism exists to prevent.
