# Module design: hypha

Provenance: platform

**The Hypha Bridge lets a village choose what its space on Hypha does for it: hold its tokens, record
or decide its rule changes, know whose account is whose, carry a seal on the books, and show short
signals. It also reads the village's contracts, supply and treasury from Base. One part moves value,
and only the village's own: the token bridge, which lets a member take a village credit token to
their wallet on Hypha and bring it home. Nothing here signs anything on a chain
or holds a key, unless a village chooses automatic delivery, which ships off.**

Module id: `hypha`. Tier: included. Data class: member-pii (the bridge records whose wallet is
whose). Ships OFF.

## What was already here before this module

Most of the Hypha surface predates this module and it keeps working with the module off. That is
the point of the module being off by default: hundreds of forks inherit the shipped loop
untouched.

- `shared/hypha.ts` holds the read-only deep links. One variable (`hypha.org_url`) is the root
  and four named links derive from it, each individually overridable. A blank root hides every
  Hypha surface, so a dead governance button is impossible by construction. Every surface this
  module adds inherits that discipline.
- `server/lib/hypha-bridge.ts` is the ACT half: the page on Hypha where an agreement is written, and a title
  of at most 50 characters carrying a `[gm:<id>]` marker. Hypha's page reads nothing from its address.
- `server/lib/base-reads.ts` is the chain-read layer: `decimals()` read per contract and never
  assumed, raw uint256 kept raw with string math at the edge, an SSRF guard on the admin-typed
  RPC URL with a deliberate loopback exemption for a local node, and the rule that runs through
  everything here, **null on RPC failure, never zero**.
- `POST /api/admin/hypha/candidates` lists the contracts the founder's Base account holds. It replaced an exact-name `find-token` route, which is retired.

## The read-only boundary, and what would change it

Ring 0 says chain-governed tokens live on that chain, and that this platform reads them,
displays them, and links you out to them. It never mints, moves, or prices them. Two mechanisms
enforce it rather than one comment asserting it: `server/lib/ledger.ts` refuses to move a token
whose `governance` is `hypha`, and `weightTokenProblem` refuses one for voting weight. A boot
invariant fails loud if a ledger row for such a token ever exists.

The founder's ruling on future writes (R58b) was that the platform may eventually write directly
to Hypha and the architecture should not fight that. This module takes that as a shaping
instruction and not as permission:

- Nothing here writes to Hypha, and nothing here is built so that a write could only be added by
  turning the module inside out. The chain access sits behind one client factory
  (`baseChainClient` in `server/lib/base-reads.ts`); a write adapter would sit beside the read
  functions and take the same guarded client.
- **Enabling writes is a Ring 0 amendment and a founder act, not a code change.** The law it
  touches is the economy invariant that Hypha-governed tokens are read-only display, written in
  `CLAUDE.md` under Non-negotiable invariants, enforced in `server/lib/ledger.ts` (`validateLeg`)
  and `server/lib/governanceWeights.ts`. Whoever does it later amends the constitution first and
  the two enforcements second.
- There is deliberately **no test whose only job is to forbid writes forever**. The existing
  ledger and weight tests already refuse the movement paths that matter today, and a test written
  to freeze a founder's future decision is a lane overruling the person who gets to make it.

## The token bridge

Added in `drizzle/0479_hypha_bridge.sql`. Village tokens always work inside the village, with this
module on or off. While it is on, a village may also let some of them cross to Hypha.

**The read-only boundary stands.** A token that crosses keeps `governance = 'platform'`, and the
ledger still refuses every Hypha-governed token. Turning a token's `governance` to `hypha` instead
would stop the village at its next boot, because a boot check refuses any ledger row of such a token.

**A token is in one place at a time.**

| step | who decides | what happens here |
|---|---|---|
| Move | the member | the amount goes from their balance to `sys:hypha-bridge`, in one transaction with the row |
| List | a holder of `token.mint` | up to fifty waiting moves go on one list, with the file Hypha's airdrop form takes |
| Vote | the stewards, on Hypha | nothing. Check says first whether the proposal is exactly the list |
| Arrive | nobody: the verifier reads it | a mint that matches a line, address and amount, confirms that line |
| Come home | the member, on Hypha | they send the token to the space's treasury, and the verifier gives it back, once they have said the wallet is theirs |

`sys:hypha-bridge` is no faucet, so it can never go below zero and more can never come home than
went out. A member may cancel until their move is on a list, and not while the token is stopped, once Base
shows that their wallet was given any of it since the village last read, in the newest block too, or while an open
proposal there can still bring it to them, which is then named (`lookForMade`).
While Base answers and has not said everything, the cancel asks them to try again in a few minutes. Only a Base that
says nothing at all keeps nobody's tokens from them. A line returns to the queue only when Base says its proposal can
never pass, or when a steward closes a list nobody published, and in both cases only while no open proposal
touches this token and names that line's wallet, whatever kind of call it makes and whenever it was opened
(`carrierOf`). A finished list is looked at again: a proposal that would bring its lines once more, made new or paid
out of the treasury, stays named on the token, and is told to the admins, until it is withdrawn or has run out.

**The check goes by what still waits.** Once a line has arrived, the file holds only the others, and a proposal that
makes the arrived one again differs, and says which line it is. An open proposal from before the list that could
bring one of its lines is named beside the answer.

**Other spaces' proposals hold nobody up.** Hypha numbers proposals across every space. Each number is read once and
kept in memory, a walk too long for one run goes on at the next (`readBook` in `bridgeChain.ts`), and a list whose
proposal has ended but which still waits after four hours is told to the admins.

**The verifier** (`server/lib/hypha/bridgeVerify.ts`, job `hypha-bridge`, every five minutes) reads
settled blocks only and moves `scan_block` on in the same transaction as what it wrote.
**What it read has to add up first.** `scan_supply` and `scan_treasury` hold how many of the token there were at
that block and how many of them the treasury held, and every change to either since has to be among the events
Base gave. If one is missing nothing is counted and the same blocks are read again. After an hour of that the
token stops. A long gap is read over several runs and written down once, at its end. It stops a
token, both ways, when something was made on Hypha that no list asked for, or when more is held there
than went. Nothing from that stretch of blocks goes home. A person starts it again with a reason,
and only once the sum holds. Arrivals that cannot all be covered wait for a steward. So does one the ledger
would not take: each is paid by itself, the rest of the stretch goes on, and the admins are told. Fewer held
there than went is no fault: people may destroy their own.

**What waits is always finished.** What was made by mistake comes back to the treasury, and some arrivals are sent
back to whoever they came from. Then more waits than the treasury stands behind, and while it does nothing comes home
by itself and nothing is given out (`short` on the token, in the panel). Three things settle it, and none of them pays
anybody. Starting a stopped token again settles the extra that came back from the wallet it was made for. A payment
from the treasury settles what waits from that address, as far as it goes. And a steward closes any other with a
reason (`closeArrival`): never more than is missing, two stewards where giving it out would take two, and not while an
arrival of their own waits beside it. The admins are told, and so is the member whose wallet it came from.

**Every reason travels with its code.** Why a token stopped (`hypha_links.state_reason`, one `{error, code, values}`
for each thing found), what differs in a proposal, why a move or a home cannot be chosen and why an arrival waits are
all said with `refusalWords`, and the page words them in the reader's language on their way in (`ask` in
`client/src/components/hypha/bridgeApi.ts`).

**A chain that does not answer changes nothing**, and no answer is never shown as zero.

**What may cross:** credit tokens that members can send, with no expiry. A contract is linked only when it is
Hypha's ordinary token, has no supply, is transferable, has auto-minting and mutual credit off, is not for sale
and belongs to the space named. Which kind it is is asked of the chain (`server/lib/hypha/tokenKind.ts`):
`hypha.token_factory_address` names the contract that makes ordinary tokens and no other kind, and it has to say
that it made this one. Hypha's ownership and decaying tokens say that they can be sent, and could not come home
whole. The address tokens come home to is read from the chain and never typed. Once the Game has started, a token is
linked only to the space in `hypha.space_id`, which only the village's vote changes. Every admin is told of each link.

**Off, and paused.** `hypha.bridge_mode` (off, shadow, live) and `hypha.bridge_paused` close doors
outward only. With the module off a member can still see what they have on Hypha, cancel and bring it
home, and the job keeps running. The module cannot be switched off while a move is between the two
places. A member cannot leave, or change wallet, while one of theirs is.

**Whoever holds some always sees the way home.** The card asks Base about every wallet the member ever linked and
shows what is in each, with the address to send it to. That holds after they unlink, with the module off, and for
a token that lives on Hypha only, where what comes home waits until they send it on. A stopped token is the one
exception: the card says it is stopped and tells nobody to send it anywhere. An arrival nobody claimed is shown
to the stewards under its token as waiting for them.

**Nobody gives an arrival to themselves** while another steward could do it (`alone` in `bridge.ts`). In a village
with one steward that person may, and the audit line says they were alone. **Above `ledger.admin_mint_cosign_over` it
takes two**, the line a grant by hand has, counted over everything that came from one address. The first steward's
word stands on the arrival and pays nothing until a second one, who is not the member it goes to, names the same
member. Where nobody else could be the second, one is enough and the audit line says so. The member and every admin
are told each time. Who a request names is looked up once, and only the id on that member's own row is used after that.

**Limits of this version.** Mint rules cannot pay a token created here, so it is issued by hand.
Closing a list rests on the steward's word for a proposal that is in no block yet: if that proposal then passes,
its mint is on no list and the token stops. An erasure waits for a move for every reason a cancel does, and the sweep
comes back for it. An arrival from a member's earlier wallet is theirs for good; one from
an address nobody linked always needs a steward.

## Where a token lives

Added in `drizzle/0480_hypha_token_homes.sql`. Each token that crosses has a home
(`hypha_links.home`), and the dial `hypha.tokens_home` says where a new one starts. It ships as
`both`: while this module is on, Hypha is where a new token is made, and the form that makes one still
offers the village alone. Nothing crosses before somebody makes it on Hypha, links it and sets the
bridge live, and a token that already exists keeps the home it has. Code: `server/lib/hypha/homes.ts`
(what the doors ask) and `homeMoves.ts` (choosing, and sending on).

| home | what it means |
|---|---|
| `village` | nothing new leaves. What is on Hypha already can still come home |
| `both` | the bridge as above. It works here, and a member moves some across when they want to. The default of the column, so a link made before 0480 is unchanged |
| `hypha` | issued here by every rule the village has, and used on Hypha. The `hypha-bridge` job sends on each member's whole free balance as an ordinary move, and a member with a wallet there neither sends nor spends it here |

**Choosing.** The panel first shows how many people hold the token, how much would go, how much would
wait for a wallet, and which rooms and gatherings are still priced in it. Starting `hypha` needs the
token's name typed. A token that is not linked yet only keeps the choice, and linking it starts
nothing. Going back to `both` or `village` is always open, with the module off too, and moves nothing.

**Told first.** Starting `hypha` sends nothing that day. It sets `hypha_links.home_starts_at`,
`hypha.home_notice_days` ahead (3 as shipped, 0 allowed), and tells everybody who holds the token, in
the bell and by email. Until that day it works here as before. The `hypha-bridge` job tells whoever came
to hold it since, and never sends on a balance whose owner has no such notice. Pressing it again does not
move the day. Going back to another home and choosing `hypha` again asks for the name again and gives new
days. A row with no day on it never starts by itself.

**A new wallet waits the same days.** Nothing goes by itself to a wallet linked less than `hypha.home_notice_days`
ago, whoever linked it, so its owner, who is told, can say it is not theirs. Only their own press sends sooner. The day
is fixed when the wallet is linked (`hypha_wallets.goes_from`): a dial moved later can put it back and never forward.

**And nothing goes to a wallet only a steward has named.** Its member says it is theirs first (`spoken_at`): they asked
for it, signed in with it, pressed that it is, or moved some of their own there. Until then it works here as before.

**And only for whoever can go through it.** A member with no wallet linked, or a new one, goes on sending and
spending the token here as before (`livesOnlyOnHypha(slug, userId)`, `goesFrom`). Who has a wallet is kept in memory
beside the homes and read again after each change and by the job.

**The doors here close only while the one to Hypha is open**: the module on for members, the bridge
live, and the token linked and its day come. With any of those off it works here as it always did. A pause
or a stopped token is temporary and does not open it again.

**Nothing circles.** Tokens that come home, and a move the member took back, leave a row in
`hypha_holds`. The job passes that member and token by until they, or a steward, send it on. Somebody
who is leaving is passed by too: the leaving rules settle what they hold.

**Every door that takes a member's tokens**, read off the callers of `postTransfer`, and what it does
for a token that lives on Hypha:

| door | there |
|---|---|
| a send to a member, `/api/wallet/send` and the list on `/api/pay` | closed, in `sendRefusal` |
| a payment to a venture's account | closed, in `providerPayRefusal` through `sendRefusal` |
| a seat at a gathering, by any route, a waiting list and an agent's draft included | closed, in `chargeForPlace`. A place already paid for stands, and a refund still lands |
| what is handed over in a swap | closed, in `prepareSwap`. Receiving it in a swap or a purchase stays open, and it is sent on |
| a new price for a room or a gathering, and letting a guest in to a room priced in it | closed, in `priceRefusal` |
| nights of a stay already running in it | charged as agreed. The choice is refused until no such stay is left |
| redemption for money, a member's or a venture's | **open**. It is how the village pays what it owes, and closing it would leave somebody holding a claim they cannot use |
| a payment reversed, a clawback, a money-in repayment, the settlement when somebody leaves | open. They correct the books or follow rules already accepted |
| stay and library credits, usage credits, Voice, equity, Gratitude | never asked: these cannot cross |

Balances of ventures, circles and the treasury stay where they are, because they have no wallet, and
paying a member out of one works as before.

## The daily look

Job `hypha-watch`, once a day while anything is linked, whatever the module says. It reads each linked
contract and its space again at a settled block. Code: `server/lib/hypha/watch.ts`.

- **About a token**, it stops the token both ways: it can no longer be sent, a list of who may send it
  was switched on, it was archived, auto-minting or mutual credit was switched on, it was put up for sale, it is not
  Hypha's ordinary token, it answers to another address, its
  code was replaced, the address that may move anybody's tokens without asking them was changed, or an address that is
  none of the village's own delivery contracts may make it.
- **About a space**, it tells the admins and stops nothing: another treasury, a quorum or unity under
  51, fewer than two members, somebody in or out, a changed vote, a subscription that ends within a
  week or has ended, a token linked to a space that is not the one in `hypha.space_id`.

Each finding acts once. It stays on the page while it is true. Starting a stopped token again accepts
what was read, and only something new stops it after that. **Limit:** the contract can be asked about
one address at a time and holds no list of who may mint, so this look can miss one. The verifier still
matches every single mint to a line.

## Decisions on Hypha

Added in `drizzle/0481_hypha_decisions.sql`. A village decides in one of three places:

| choice | where the vote is held | what goes to Hypha |
|---|---|---|
| village (ships) | here | nothing |
| both | here | each rule change that carries is also recorded there as an agreement |
| hypha | rule changes are voted there | the change itself, as it always did |

**One truth.** The third choice is `governance.default_method = hypha`, the dial it always was.
`hypha.decisions_home` holds only the first two, and `decisionsHomeFrom` reads the third off the voting
method, so no two settings can disagree about where a vote is held. Both are vote rules: once the Game has
started only the village's own vote changes them. Handing decisions to Hypha is asked at the constitutional bar
(`takesDecisionsToHypha`, priced in `pricingOf`); coming home costs what the setting costs.

**What is always voted here.** `votedHere` in `server/lib/hypha/decisions.ts` is asked by the door that takes a
change to Hypha, by the door that opens a vote here, and by the path an outcome lands on. In a village that
decides in both places every change is voted here first. In one that decides on Hypha a constitutional change is
still voted here, and so is one a steward stopped. An outcome that arrives for such a change anyway is kept as
passed and waits for the village's own vote. Where nobody can vote here, because the Governance module is off, the
answer is `hypha.voteIsHereSwitchOn` and names what opens the vote. The setup card says what a village gives up with the third choice:
the space's members decide, by its own unity and quorum, and no steward here can stop what passes.

**What goes.** Changes to the Game's rules, and the governing purpose (`RECORDED_SUBJECTS`). It is a list of
what goes, so a kind of vote added later stays here. Starting the Game, handing a power over or back, how
votes are counted, agreements, payments and everything about a person are decided here whatever is chosen. A
change that could name a person is written on Hypha only as one more change.

**No names, and nothing a visitor may not read here.** `prepareRecord` takes every member's name, handle and
address out of the title, the reason and the full text whose digest goes with them, and the line that says who
asked goes whole. The reason is the proposer's own, which the Game Mechanics page shows to anybody. A change to
the governing purpose carries its new sentence and not the document it was voted on. The note on a record says a
steward read it and never which one.

**One set of words, and a code anybody here can check.** A change is taken to Hypha first and its words are handed
over after: `/api/game/mechanics/proposals/:id/handoff` gives the record's own title and text, refuses while there is
none (`hypha.takeItFirst`), and with the module off gives the document with nobody named. The digest at the end of a
record is made from the text the village keeps, names taken out, and that very text is served beside the decision: on
the decision's page to whoever reads its document there, in the Decisions part, and for a change voted on Hypha
through Copy the full text on Game Mechanics (`/document`).

**What waits.** With both, `hypha.decisions_confirm` says which carried changes wait until Hypha has passed
them too: none, the structural and constitutional ones (ships), or all. It is read when the vote here opens
and kept with it (`hypha_ballots`), so the voters get what they were told, whatever anybody's hand does to the module
or the dial while the vote runs. Once the Game has started a module lowered to preview changes nothing of it for later
votes either, and a person who switches the module off is asked to let such a vote close first. Only the village
choosing to decide in one place ends it. Waiting is one more condition on landing and replaces none: the change's own
instant, the steward's window and the brake are as they were. `applyDueGovernance` asks it of every due row,
so there is no path around it, and the admin's Apply refuses too. A change that only moves where decisions
live never waits, or a village whose space has stopped working could not vote its way back.

**While it waits, the village keeps the last word.** It has not landed, whatever its own instant was, and the
decision's page says so.

- Calling it off is a steward's veto and nothing else: the same door (`POST /api/governance/ballots/:id/veto`), the
  same sizes of decision, the same council majority, the same named record. It never reaches a decision locked because
  it is about the role itself or every steward said yes, nor one the village brought back over a veto. The
  decision's page offers it to a steward whose veto would reach (`mayStop` on the landing read), and the door that
  calls off an open vote refuses a carried one (`hypha.callOffIsAVeto`).
- Past those limits only another vote of the village ends it, in one of the two ways below.
- It lapses when a later decision that took effect changed one of the same settings (`letGo`, asked of every due row).
- It lapses when the village decides in one place again: its vote switched the module off, or moved
  `hypha.decisions_home` back. A hand that only lowers the module to preview ends nothing.

Each of these gives the proposal back to its proposer with its backers.

**When Hypha passes it, a whole notice window starts** (`releaseFromHypha`), and the stewards are told. It may have
waited for weeks.

**The way home.** A village that decides on Hypha can always vote here to decide here again, whatever has
become of its space, of Base or of this module. `bringsDecisionsHome` names that one vote: it moves
`governance.default_method` off Hypha and moves nothing but the dials saying where decisions live. The
open-ballot route asks it, the page offers the vote by the same rule, and the cooldown between two changes
of one dial does not hold it back. Every other change is still voted there until it lands.

**Who is believed.** `hypha.space_id` and the four contract addresses (`HYPHA_TRUST_DIALS` in
`server/lib/launchDoors.ts`) say whose vote confirms a decision and what a mint is, so they close to
admins when the Game starts and move by the village's vote, like the vote rules. Settle them before the
start. A village whose space is gone votes deciding home first and then changes the number.

Two keys are the other half of it (`TRUST_SLOTS` in `server/lib/plantingRequests.ts`): `base_rpc_url`, the node every
reading of Base comes from, and `governance_hub_secret`, which proves a delivery from the hub. Once the Game has
started each changes only with a second admin, or after the cooling-off where there is none, and clearing the node
counts as changing it. A new node must also name the same chain id and the same settled block as the one in use or
the public one, and be no more than an hour behind (`server/lib/hypha/baseNode.ts`), asked when it is typed and again as
it lands. **Limit:** that shows it follows the same chain. It cannot show that every later answer is true, which is
what the second person is for. `BASE_RPC_URL` on the host is the operator's and is not held by any of this.

**The road of one record** (`server/lib/hypha/decisions.ts`):

1. The vote carries, and the words for Hypha are written once: a title of at most 50 characters that ends in
   the record's code, and a text of at most 4000 that ends in the SHA-256 of the text kept here, names taken out.
2. A holder of `proposal.decide` publishes them as a Collective Agreement and names the proposal. Hypha's page
   address carries no number, so it may be found on Base instead. Base must say it is this space's, opened
   after the record, and makes exactly one call, `acceptAgreement(this space, this proposal)`, on
   `hypha.agreements_address`. One proposal records one decision.
3. **The chain carries no words.** A second person reads them on Hypha and says they match. Until then
   nothing Hypha says moves the decision. Where nobody else could, one person does both and the record says so.
4. The job `hypha-decisions` reads settled blocks every five minutes. Passed: the change is let go. Turned
   down by votes that were counted: it never takes effect, and the proposal goes back to its proposer with its
   backers. Taken back by whoever published it, or closed with too few votes: that is no answer. The record lets
   go of that proposal, the stewards are told, and it can be published again.

Hypha settles nothing by itself: a proposal whose time has passed stays open until somebody asks it to finish.
The record says so, and a change that waits on one is closed after `governance.landing_expiry_cycles`, like any
carried change that never lands. Only a vote still running there puts that off, by the end Base gave when the
proposal was named (`ends_at`), so a Base that stops answering puts it off no longer than that. A chain that does
not answer changes nothing else.

**A vote held on Hypha** goes through `landHyphaOutcome` (`server/lib/hypha/outcomeLanding.ts`), the same path
the governance callback takes, with its brake and its limit to dials and minting rules. While a record of the
village's own is open for a change, a delivery from outside leaves that change alone. Where there is none, a delivery
is held for a person (`surelyThisOne`) when the change has a number linked to it, unless the proposal's own title on
Hypha names this change and the numbers agree. The proposer links that number and nobody here checks it. A marker sent
on its own may be that same link, sent back, so it does not count. No number is linked that another change or record has.

With the module off nothing new is recorded, and an agreement already there still gets its answer. A person who
switches the module off is asked to settle what waits first. The village's own vote is never held back by it
(`finishesWhileOff` in `shared/modules.ts`), whatever Base says, and moves of tokens on their way still finish.

## Whose Hypha account is whose

Part of the module since migration 0482. Dial `hypha.people`, off by default, and on by itself while
tokens or decisions reach Hypha, which new tokens do as shipped (`peoplePart()` in `server/lib/hypha/people.ts` derives it and says why).

- **Asking.** A member gives their wallet address, and their Hypha profile if they want, on their profile
  (`HyphaProfileCard`). A steward with `token.mint` looks at the person's own Hypha screen, then confirms or sends it
  back with a reason. One ask at a time. An address that is somebody else's here, or the village's own, gets one and
  the same answer, so the door never tells a member whose wallet an address is.
- **Signing in.** Connect with Hypha appears once `hypha.oauth_issuer`, `hypha.oauth_client_id`,
  `hypha.oauth_resource` and `FRONTEND_URL` are all there. Authorization code with PKCE (S256) and `resource`, bound
  to one browser and used once; the ES256 token is checked against the issuer's own keys; one call, `people/me`, says
  which wallet is theirs. Nothing is stored but the address, the account's id, its profile name and the proof
  `hypha-signin`. The id never leaves the server except in the member's own download. Hypha has to register the
  village as a **public client** with the return address the People part shows. Once the Game has started the three
  dials change only by the village's vote, like the space's number and the contracts (`HYPHA_TRUST_DIALS`).
- **A sign-in never replaces a wallet.** Where the member has one linked and Hypha names another, nothing changes
  until they unlink the first themselves. Each sign-in that links one leaves them a notice.
- **From a steward.** A holder of `token.mint` may also type the address of a member who has none, twice. They fill an
  empty place and nothing more: a wallet somebody has is changed or unlinked by that member alone, on their profile,
  where changing it is a new ask that a steward confirms. Nobody records or confirms their own while another steward
  could, and where there is only one the audit line says so.
- **Until the member has said it is theirs**, nothing goes to a wallet a steward typed by itself, and what comes home
  from it waits for a steward. Their profile asks them (`POST /api/hypha/people/mine`). Every admin is told who typed a
  wallet for whom.
- **An address tokens already came home from** is linked to nobody while those wait, and then only to whoever they were
  given to. Hypha's own sign-in is the exception.
- **A wrong link has a way out** while nothing has crossed through the wallet: another steward than the one who made it
  takes it away (`freeWallet`), or the person it belongs to signs in with Hypha. One that Hypha confirmed stays.
- **The member is always told** when a wallet is linked to them or unlinked, whoever did it.
- **Either way** the wallet rules are the bridge's own (`recordWallet`): an address belongs to one member for good, and
  nothing changes while a move is on its way. Unlinking and taking an ask back stay open with the module off.
- **Two ways to find it.** The card stands on the profile, and Profile settings has a door to it under Connected tools
  and agents (`HyphaSettingsDoor`), drawn by the same rule as the card.
- **The space beside the village.** The People part reads the space's members from Base and lists who is in both,
  only there, and only here. A silent Base is no list at all, never an empty one.

**Launch on Hypha** (`server/lib/hypha/launch.ts`) is the way from nothing to a working space, in the order that costs
the least: make the space, save its address (the village asks Hypha for its number), set voting to 51 and 51 while
one vote still passes it, entry by invitation, people, the subscription, a token. Each step is read from Base or from
this village, and an unread step says so.

## Automatic delivery

Added in `drizzle/0484_hypha_operator.sql`, and off. `hypha.delivery` is `people` (a vote on each list)
until a village chooses `automatic`. Then a contract of the village's own makes the waiting moves, one at
a time. The contract, what it can and cannot do, and the steps are in `ops/hypha/README.md`. **It has had
no outside review**, and the module says so wherever it can be switched on.

**This is the one place the village signs anything.** The key (`hypha_operator_key`) is made by the server,
sealed, and shown to nobody. What it can do is bounded on the chain by limits it cannot change: each move's
number once, a cap in any period, a pause any one steward can press.

**What has to hold first.** The setting is refused until a token is armed. Arming needs the code at the
address to be the code we publish, deployed by the bytes we publish (the same code with another
constructor's storage is refused), made for that token and that key, allowed to mint by the space's vote,
a cap above zero, not paused, and the typed words `no outside review`. All but the deployment are read
again before every run.

**One move has one transaction number, for good.** The move is taken, the number is taken and the signed
bytes are written down in one database transaction, before anything is sent. They are sent again until the
number is used; a higher fee signs the same number again. A move comes back to waiting only when a settled
block shows the number used and the contract says, at that same block, that the move was not made. It is
then for a list, never for the contract a second time.

**What one token does never holds up another.** One key signs for every token, so a number nobody uses holds
them all. When a token is stopped with a signed move in no block yet, its number goes to an empty transaction
from the key to itself, and that is for good. A move the contract will not take is written down in
`hypha_operator_refusals`, stays for a steward's list, and is asked about again after the moves that were never
refused.

**It pays more only for a reason:** the chain asks for more than was offered, or the node said the price is too
low. It never offers more than the key holds. When the newest signature is refused, the earlier ones of the same
number are sent too. What is missing is told to the admins as an amount.

**Where the chain knows more than the books, it signs nothing.** The key's count on Base is above the last number
written here, or a contract has made a number that was never sent from here: the database was put back
to an earlier copy, or somebody else has the key. Whoever meets it first, a run or a person switching a token on,
switches every token off and the admins are told. A token is switched on again by its typed words, and only once its
own reading has passed every block that holds something not written here. What another token has read is no proof for
it. Moves written here never count against it, so a token can be switched on while another is being delivered.

**A number that is already spent does not stop anybody else.** In a block the token has read, it was matched to
something else there, so that one move waits for a steward's list, or its member cancels it, and every token stays on.
In a newer block it is news, and every token goes off. Once a stopped token is started again, the numbers the reading
saw spent are not given to new moves. One that is more than 100,000 ahead is left where it is, because going past it
would use up all the numbers between.

**The key waits for its moves.** It is neither replaced nor cleared while a move it signed is unsettled, at the
module's own door, on the Integrations card, and when a co-signed key lands.

**What a member reads follows.** Where the contract delivers a token, their card names no list and no vote, and a
move the contract refused says that it waits for a steward.

**The verifier matches by number.** The contract's `MoveMinted` names the move, so its mint is that move and
no other. A mint with no number never counts for a move the contract has, and a number nobody gave out, or
one with another wallet or amount, stops the token.

The pause, the mode and the module close it like every other way out. What was signed before is still
followed. Code: `server/lib/hypha/operator.ts`, `operatorChain.ts`, `operatorMatch.ts`,
`server/repos/hyphaOperator.ts`, `server/routes/hyphaOperator.ts`, job `hypha-operator`.

## The sealed books

Added in `drizzle/0483_hypha_books_signals.sql`. Dial `hypha.seal`, off. While it is on, job `hypha-seal`
(hourly) writes down each moon **a person or a vote has closed** and closes it with one code. It closes no
moon and moves no value. Code: `shared/hyphaSeal.ts` (how a seal is made and checked, the same in the
server, a browser and an outsider's script) and `server/lib/hypha/seal.ts`.

- **Which rows.** Every ledger row from before the moon's end that no earlier seal holds. A row that
  reached the ledger late is in the next seal with its own date. A row is sealed once, a moon without
  rows is sealed too, and each seal names the one before it.
- **What is in a row.** The day, from, to, token, amount, and two codes. One holds the row's id, its second,
  its source and its description together, so a change to any of them is noticed. The other holds the posting
  key and what it refers to. Inside a day the order of the rows says nothing.
- **Names.** A member's account is a code, **a new one on every row**, and the salts that make them are not in the
  file, so it never says which rows are one person's. The village's own accounts are plain. An account that carries
  an id, such as a circle's, is a code too.
- **How many.** A member's code also holds which of their lines in that moon it is, and out of how many, so their
  own browser misses a line that is kept back.
- **Checking.** The panel compares every seal with its file, with the seal before it and with the ledger
  as it stands now, and names each row that changed or is gone. The job does the same after each new
  seal and tells the admins.
- **A member's own check** is on the wallet page, and their browser does it. It reads each line against the seal and
  against **the ledger's row as it stands today**, and says good only when every line of theirs is there and the
  same. The other account on a row and its posting key are compared by the server, which sends only the answer. It
  names what it did not look at: moons older than the newest 24, moons with no line of theirs, rows no seal holds
  yet, and seals that no agreement on Hypha is known to carry. A later seal that one carries covers the earlier
  ones, and the browser follows the headers from one to the other.

**On to Hypha.** While decisions live in both places, each new seal prepares a record of its own beside the
village's decisions (kind `note`), with the line in its text, and the stewards put it there by the same road.
Once Hypha has passed it, the seal says which agreement carries it. Otherwise a steward copies the line into
an agreement and says which one.

**What it proves.** A seal that stands in an agreement on Hypha shows the rows in the file are the rows the
village had that day. It does not show that a row was right when it was written, that nothing was left out
before it was sealed, or who a code is. A seal nobody put anywhere proves only that the village agrees with
itself. Amounts and days are plain, so somebody who already knows of one payment can find that one row. It leads
them to no other row of the same person.

**Somebody who leaves.** Their rows in `hypha_seal_codes` are deleted and the key salts on their lines are
emptied. The file never held either, so it does not change by one letter and its seal still holds. Nobody
can work out which codes were theirs from an id, and what a member saved for themselves before leaving still
checks. Their rows are still compared with the ledger, all but the posting key, and have to stand on an account of
somebody who left. What can no longer be noticed is a row being put on another departed account. Where their
name was in the words of somebody else's thanks, those words are rewritten, so that row's own code can no longer be
compared (`row_salt` is emptied). The other member's check says so, and still compares the day, token and amount.
The village's own database still pairs each line with its ledger row, and that row carries a member id that
names nobody once the account is emptied.

**With the module off** nothing new is sealed, and every file and check stays open.

## Signals

Dial `hypha.signals`, off, and one dial for each kind: a decision passed (on), a season opened, a moon
closed, a quest opened (off). Job `hypha-signals` posts them every five minutes to the space's Signals
board with the space's own key (slot `hypha_space_key`). Code: `server/lib/hypha/signals.ts`.

- **Never a name and never a figure.** A title that holds either is left out, and the signal says only what
  kind of thing happened. It is looked at when it is written down and again as it goes. Only decisions
  about the village's own rules are sent, once nobody can veto them any more.
- **A decision is named only while a visitor could read it here**, which is the village's own setting for
  governance. While governance is for members, or off, the signal says that a decision passed and no more.
- **Nothing from before.** What already happened when a kind is switched on is never sent.
- **Once.** Our own id goes with each signal, and Hypha answers a repeat with the one it has.
- **It gives up out loud.** After about four days of trying, or at once when Hypha will never take it, the
  admins are told and the panel offers to try again. A refused key stops the run and tells them too.
- **The key goes to `hypha.earth` and nowhere else**, whatever address is typed in `hypha.org_url`.

A preview of the module posts nothing, because the board may be open to anybody.

## Who runs the Base listener

The founder's ruling (R58a): if a village pays to be hosted, the hub runs the Base listener; if
it does not, the village runs its own. So the listener's location follows the hosting
relationship. It is not a toggle, because a village that flipped it would either be asking the
hub for unpaid work or turning off a listener nobody replaced, and both are silent failures.

`server/lib/hypha/listener.ts` derives the posture from what the village holds:

| posture | how it is derived | who pays for chain access |
|---|---|---|
| `hub` | `governance.hub_url` is set and the `governance_hub_secret` is configured | the hub, as part of hosting |
| `self` | no hub secret, and the Base RPC endpoint (the `base_rpc_url` secret, or `BASE_RPC_URL`) is a dedicated one | the village |
| `none` | neither | nobody, and outcomes are a human step |

The credential is the relationship. The hub issues its shared secret to villages it carries, so a
village that is not hosted does not hold one, and a fork cannot grant itself the hosted posture by
editing a field in a repository it owns. This is the same plane the module library already uses to
make a tier mechanical instead of decorative.

**Why the posture is worth naming at all.** The bridge header records that the hub runs one
Alchemy listener on Base for every fork. That single listener is a single point of failure for
every fork's governance outcomes, and until this module a fork had no way to know it was leaning
on it.

### A reference self-hosted listener ships now (bridges lane, 2026-08-31)

Standing up a self-hosted listener process used to be entirely the village's own operational
work, and that was honest about what this module reads and reports but left a real gap: writing
a Base log listener from scratch is a development project, not something a non-technical steward
can do. `server/lib/hypha/selfHostedListener.ts` is that infrastructure, built once: a dedicated
RPC poller with a confirmation-depth reorg guard, idempotent delivery keyed on
`${txHash}:${logIndex}`, retry with a bounded dead-letter path, and delivery through
`guardedFetchJson` - the same pinned, SSRF-guarded dialer every other admin-typed outbound call
in this codebase uses. Run it with `npx tsx server/lib/hypha/selfHostedListener.ts` as its own
long-running process; configuration is environment variables only (see the file's own header for
the full list and where each value comes from).

**Most villages no longer need it.** With the module on, the village reads Base itself ("Decisions on Hypha"
above) and asks two people whether the words match, which no listener can do. Run this process only to feed the
governance callback without the module.

**It asks the chain whose proposal it was.** One contract holds every space's proposals, and the events that end
one name the proposal and never the space. So it will not start without the village's space number and the
position of the proposal's number in the event, it reads the space of each outcome from that contract, it
delivers only this village's, and when the chain does not answer it asks again. The events are the operator's to
set: on Hypha's proposals contract the number is topic 1, `ProposalExecuted` means passed, and
`ProposalRejected`, `ProposalExpired` and `ProposalWithdrawn` mean it did not, of which this watches one.

It is a poller, not a websocket subscription; it holds no wallet key and sends no transaction,
only reads logs and calls this village's own webhook; and its reorg handling is "wait N
confirmations," not a rollback. Full scope, including what it does not handle, is in the file's
own header comment.

## Discovery proposes, the founder confirms

`server/lib/hypha/discovery.ts` lists every token the founder's Base account holds, with name,
symbol and address, marks the ones whose name matches a hint, and picks nothing.

The shipped lookup matched on a token's exact on-chain name and returned the single match. Two
things make that the wrong shape. A founder's account holds airdropped tokens nobody asked for,
and a scam token's whole trick is to carry the real token's exact name, so an exact-name test is
precisely the test an impersonating contract is built to pass.

Confirming a candidate (`POST /api/admin/hypha/bind`) reads `name()`, `symbol()` and `decimals()`
off the contract itself and stores them with the moment they were read and the admin who
confirmed. A contract that will not answer is refused with nothing stored. That is the check a
name match cannot perform for itself.

Pointing the platform at a contract stays a **separate** write through the audited variables
route (`tokens.equity_address`, `tokens.voice_address`). Two human acts, one audit trail each.
Folding them together would move a contract pointer change outside the trail every other variable
change gets.

**Discovery can only see what the account holds.** Creating a token on Hypha does not by itself
put a balance anywhere. `HYPHA_FIRST_STEPS` carries the four steps a founder does in Hypha first
and the admin panel renders them.

## The token names come from the chain

Base is already declared the source of truth for a village's token names and `tokenNameClash`
enforces that rule, and until this module nothing had ever asked a contract what it was called.
The names on screen came from a founder typing them into a variable, so the guard defended a claim
it could not check.

`readTokenIdentity` in `server/lib/base-reads.ts` reads all three fields with no cache, because a
binding happens once and correctness there matters more than a round trip. The decimals cache in
that file serves the hot balance path, and reusing it would let a stale entry decide what a new
binding is scaled by. `hypha_token_bindings` stores the answer with `read_at`, so a displayed name
carries the date the chain said it.

## The village, not only the member

`onchain_balances` is keyed per user, so every chain figure the platform held was one person's
holding. `hypha_village_reads` holds facts about the village: total supply per bound token, and
what the treasury address (`hypha.treasury_address`) holds of it.

Same null-never-zero discipline, no exceptions. On a successful read the row is upserted. On any
failure nothing is written and the caller gets the last known figure marked stale with the moment
it was true, or nothing at all when the chain has never answered. A zero total supply reads as a
statement that the DAO issued nothing, which is a claim about the village's whole cap table.

## The marker, the agreement id, and the orphans

No event on the chain carries a title, so the `[gm:<id>]` marker never comes home by itself. What does is
the proposal's number.

`server/lib/hypha/outcomes.ts` keys on that number (the **agreement id**), which
`mechanics_proposals.hypha_proposal_id` stores at link time. The marker stays as the fallback for a delivery from
a sender that read the words on Hypha.

When both resolve and disagree, the agreement id names the change, the disagreement is reported, and nothing is
applied: a person looks first. The only ways it happens are a mispasted link or two proposals sharing an id.

When neither matches, the delivery is recorded in `hypha_outcomes` with `matched_by = 'none'` and
appears in the admin panel's orphan list. It used to be answered and forgotten, so a village
learned a decision had gone missing when somebody asked why nothing had applied. A steward answers
an orphan by hand with a note; nothing here resolves one automatically.

Outcome logging happens only while the module is non-off. With the module off the callback behaves
exactly as it always has.

## Does the outcome really come from your space

`hypha.space_id` shipped with a description promising it would let the platform verify that
on-chain outcomes claiming to be yours really came from your space. Nothing read the field. The
governance webhook authenticated on a shared header secret alone, so a founder who filled the
field in believed they had added chain-level provenance and had added nothing.

**The decision was to make it true rather than to delete the claim**, because the check is real,
cheap and defends against the likeliest failure. The signature proves the sender holds this
village's secret; it cannot prove the outcome is this village's. One hub watches Base for many
forks off one listener, so a routing mistake there arrives correctly signed.

`checkSpace` returns one of four verdicts and `/api/webhooks/mechanics-governance` acts on each:

- `unconfigured` (the village recorded no space id): nothing is checked and nothing is claimed.
- `match`: accepted.
- `mismatch`: **refused with a 403**, and reported.
- `unstated` (the village recorded one, the delivery named none): accepted, and reported. A check
  that cannot run must never read as a check that passed, and refusing instead would take a
  working integration down the first time a sender dropped an optional field.

The check is **not** module-gated, because `hypha.space_id` is platform configuration every
village can see whether or not this module is on, and its description now states this behaviour.

## Moving a village's governance to Hypha

**The answer is: finish here, then switch.** Nothing in flight moves, nothing in flight is
cancelled, and the change takes effect on the next decision opened.

That is what the snapshot law already makes true, and this module's job was to name it, prove it
and show it:

- A ballot freezes its method, dials, electorate and weights inside the transaction that opens it
  (`server/lib/ballots.ts`), and every later read is of the frozen columns.
  `governance.default_method` is read once, at open, and never again. An already-open ballot
  cannot notice the flip.
- Applying a passed proposal keys on the proposal's own status, never on the village's current
  method. A proposal that passed an on-site ballot still applies after the flip.
- The flip's live effect is on the next open: opening an on-site ballot is refused once the
  method is `hypha`, with a sentence saying so, except for what is always voted here.
- A change at Hypha when the village moves home takes the village's own vote: with a record it goes
  back to its proposer, and without one a late outcome waits for that vote.

`switchoverPreflight` in `server/lib/hypha/switchover.ts` turns that into a sentence a founder
reads, naming how many decisions are running and what each group will do. `server/hypha.test.ts`
proves it by walking a real ballot across a real flip instead of by asserting the rule.

## Other DAO stacks

The founder's ruling (R58d) was to make the module open so other DAO stacks can integrate, with
each one being its own module because this one is specifically Hypha.

The seam is `server/lib/base-reads.ts`. Everything above `baseChainClient` is general: an
SSRF-checked dialer with the loopback exemption, a decimals cache, string-math formatting, and the
null-never-zero rule. `baseChainClient`, `readTokenIdentity` and `readVillageMetric` know nothing
about Hypha. A second stack writes a sibling module and builds on those, so it never reaches for
`createPublicClient` itself, which is the part that would actually go wrong.

It is deliberately not an adapter interface with one implementation. There is no second stack yet,
and a speculative abstraction shaped around a single case is a worse starting point for the second
case than plain functions are.

## Commercials

**Free to every village.** No pricing record, no licence key, no entitlement gate. That is the
v1.0 shape the founder set (R58c): modules earn `$ReGen` from the builders' pool and cost a village
nothing. A `pricing` block would be refused at `included` anyway, and the absence is the statement.

Note on usage metering, which now exists: `shared/modulePool.ts` still decides pool ELIGIBILITY from
the registry alone and still learns nothing about villages. The counting lives beside it.
`drizzle/0101_module_usage.sql` holds the tables, `server/lib/moduleUsage.ts` holds the unit, and
`shared/moduleProvenance.ts` holds the report a village publishes. `module_events` records lifecycle,
config and listing acceptances only; `integration_health` records whether an integration's last call
worked and carries no call count. Neither of those is the meter.

## Tables

`drizzle/0096_hypha_module.sql`

- `hypha_token_bindings` (PK `token_slug`): the contract, the chain's own name, symbol and
  decimals, `read_at`, and who confirmed it. `confirmed_by_user_id` is NOT NULL because a binding
  nobody confirmed must not exist.
- `hypha_village_reads` (PK `token_slug, metric, subject_address`): village-level figures as
  `DECIMAL(65,0)` with the decimals they are scaled by.

`drizzle/0097_hypha_outcomes.sql`

- `hypha_outcomes`: every delivery, matched or not, with a NOT NULL `delivery_key` unique index so
  a retry repairs instead of duplicating. Nothing here applies anything or changes a proposal's
  status; the existing verify path still owns all of that.

`drizzle/0479_hypha_bridge.sql`

- `hypha_links` (PK `token_slug`): the contract, chain, space and treasury of a token that crosses,
  whether members may move it, and `scan_block`.
- `hypha_wallets`: whose address is whose, when that member said so, and from which day balances may go to it by
  themselves. An address belongs to one member for good.
- `hypha_moves`: every crossing, both ways, with a NOT NULL unique `source_key`.
- `hypha_batches`: the lists, at most one open for each token.

`drizzle/0480_hypha_token_homes.sql`

- `hypha_links` gains `home`, and `home_starts_at` in `drizzle/0485_hypha_home_notice.sql`.
- `hypha_holds` (PK `user_id, token_slug`): whose tokens stay here although the token lives on Hypha, and why.
- `hypha_watch` (PK `subject`): what the daily look read last, what a person accepted, and what it found.

`drizzle/0482_hypha_people.sql`

- `hypha_link_requests`: what a member asked for and what a steward answered. A withdrawn one is deleted.
- `hypha_connects`: a sign-in to Hypha on its way, as two hashes, for ten minutes. Used once.
- `hypha_wallets` gains `hypha_id` and `profile_slug`, both nullable.

`drizzle/0483_hypha_books_signals.sql`

- `hypha_seals`, `hypha_seal_rows`, `hypha_seal_codes`: each sealed moon, its frozen lines with a unique
  `ledger_id`, and which code a member has in it.
- `hypha_signals`: the outbox, with a NOT NULL unique `source_key` that is the id Hypha is given.

`drizzle/0484_hypha_operator.sql`

- `hypha_operator_contracts`: the contract a token is delivered through, and who armed it. Never deleted.
- `hypha_operator_lanes`, `hypha_operator_sends`, `hypha_operator_tries`: the next transaction number, one
  number for each move, and every signed form of it. The signed bytes are emptied once it is settled.
- `hypha_operator_refusals`: the waiting moves the contract would not take, and when it last said so.

An erased member's addresses are deleted, and a finished move no longer says whose it was. Later arrivals from
them belong to nobody here until a steward says whose they are. **What stays followable:** a finished move keeps its
transaction on Base, because without it the same mint or arrival could be counted twice, and the ledger's own row
still names the move, because the ledger is never edited. So somebody who holds the village's database can still
follow a departed member's id to those public transactions. The member is told so before they link an account.

`drizzle/0481_hypha_decisions.sql`

- `hypha_decisions`: one row for each decision recorded or voted on Hypha, unique on what it records and on the
  proposal that carries it, with the exact words, the full text they were made from, and who named and read it.
- `hypha_ballots`: whether what a vote decides waits for Hypha, written in the transaction that opens it.

An erased member's id comes off the records they worked on. The records stay.

## Routes

`/api/hypha` mounts whole behind `requireModule("hypha")`. The admin routes sit under
`/api/admin/hypha` **per route**, because that prefix already carries `/candidates`, which stays ungated for
this module and which every village reaches from the Hypha Bridge panel today. Mounting the
prefix wholesale would answer 404 for a working founder surface on the deploy that added this
module.

| route | what it does |
|---|---|
| `GET /api/hypha` | links, listener posture, confirmed tokens with chain names and village figures |
| `POST /api/admin/hypha/candidates` | the pick-list. Proposes, never picks |
| `POST /api/admin/hypha/bind` | confirm a binding, reading name/symbol/decimals from chain |
| `DELETE /api/admin/hypha/bindings/:slug` | unbind. Nothing on Base changes |
| `GET /api/admin/hypha/parts` | every part's choice, and what it still waits for; answers with the module off |
| `GET /api/admin/hypha/status` | bindings, posture, switchover preflight, orphans |
| `POST /api/admin/hypha/refresh` | pull the village figures again now |
| `POST /api/admin/hypha/outcomes/:id/resolve` | a steward answers an orphan, with a note |
| `/api/admin/hypha/decisions/*` | decisions on Hypha, in `server/routes/hyphaDecisions.ts`, answering with the module off so that what waits can finish. Writes need `proposal.decide` |
| `/api/hypha/bridge/*`, `/api/admin/hypha/bridge/*` | the token bridge, in `server/routes/hyphaBridge.ts`, registered above the module's gate so tokens can come home with the module off. Writes need `token.mint` |
| `/api/admin/hypha/homes*`, `/api/admin/hypha/watch/run`, `/api/hypha/bridge/tokens/:slug/send-on` | where each token lives, and the daily look, in `server/routes/hyphaHomes.ts`, above the gate for the same reason. Writes need `token.mint` |
| `/api/hypha/people/*`, `/api/admin/hypha/people/*`, `/api/admin/hypha/launch*` | whose account is whose, and the launch list, in `server/routes/hyphaPeople.ts`, above the gate for the same reason. Writes need `token.mint` |
| `/api/hypha/books/me*`, `/api/admin/hypha/books*`, `/api/admin/hypha/signals*` | the sealed books and the signals, in `server/routes/hyphaBooks.ts`, above the gate so that what is sealed can be checked with the module off. Writes need `token.mint` |

**An agent opens none of these doors** but four reads: the public page, `/parts`, `/launch` and `/signals`. Whose
wallet is whose, whether the words match and every move of a token are a person's to say, and wallets and books a
person's to read, whatever a village puts on its agents' list (`isHyphaPersonsPath` in `shared/agentAdmin.ts`, which
closes a route added later until somebody names it). The dials of this module are a person's to turn as well.

## The parts, the setup screen and readiness

The module's page asks one question, "What should Hypha do for this village?", and answers it part
by part: tokens, decisions, people, books, signals and automatic delivery. A new token starts in both
places, and with it members may link their Hypha accounts. Every other part starts at its quiet choice,
so switching the module on moves nothing and closes nothing. `GET /api/admin/hypha/parts` says what was
chosen for each and what it still waits for (`server/lib/hypha/parts.ts`, settings and the village's
own tables only, never Base). The screen is `client/src/components/admin/HyphaModulePanel.tsx`; it
fetches a part's own screen when that part is opened. What this page was before the parts (the
account fields, the lookup, the confirmed contracts, the outcome log) is under Readings.

Setup is `required`. Readiness is a custom reader in `server/lib/modules.ts` over the same answer
(`hyphaReadiness` in `shared/hyphaParts.ts`): ready when one part somebody chose has what a person
fills in beforehand, which is the space's address, its number or its key. Linking a token or opening
the bridge happens once the module is on, so neither holds it back. A part that is on by itself is
nobody's choice and makes nothing ready. A village that set an address and confirmed a token contract
for the readings stays ready, as before.

**Hand this to your Claude** (`shared/hyphaHandoff.ts`) copies an instruction for an assistant a
steward has connected to Hypha as themselves. It names Hypha's own tool and fields for four kinds of
draft: airdrop, issue-new-token, token-burning and collective-agreement. Nothing is sent from here,
and the check before the vote is unchanged.

## Secrets

`basescan_api_key` goes through `server/lib/secrets.ts`, write-only and masked to last4. The Base
RPC URL is an admin-typed game variable and every dial to it goes through the SSRF guard in
`base-reads.ts`. Discovery's two outbound calls go through `guardedFetchJson`, which pins the
vetted address and re-validates every redirect hop. `hypha_space_key` (Admin, Integrations, "Hypha signals")
has no host variable and is sent as a bearer key through `guardedFetch`, which drops it on a redirect elsewhere.
