# Power sources: who holds a power, through what, and until when

<!-- describes: shared/capabilities.ts server/lib/holdersNow.ts server/lib/roleGrants.ts server/lib/seatGrants.ts server/lib/holderDoor.ts server/lib/capabilityHolding.ts server/lib/stewardship.ts server/routes/stewardHandover.ts server/lib/powerSnapshot.ts server/lib/powerSnapshotDiff.ts server/repos/powerSnapshot.ts scripts/power-snapshot.ts -->

**Status: design, and a proof tool. Nothing in this document changes what anybody may do.** The
tool it describes (`scripts/power-snapshot.ts`) only reads. Every change proposed here lands later,
one step at a time, each step with the before-and-after proof in section 6 and the lead's yes on
the questions in section 7.

## The rulings this designs for

The lead, 28 Nov 2026, directly: "As a default stewards hold every power - when creating a new
steward we can scope what powers they have at that moment and they hold them until they pass
them off."

The lead, 28 Nov 2026, relayed: "Yes for the powers list - as well as attaching powers to ROLE
(most will be attached to roles), some will be attached to badges, or titles (admin, founder,
steward) so that if someone gets a badge or title they keep that power until taken away. If
someone has it from a role it can end when they are no longer in that role for a season." And:
"foundational and extreme care in how we migrate and improve how this list is functioning".

So **steward is a title**, beside admin and founder. A power reaches a person through a
**source**, and the source sets how long it lasts:

| Source | Lasts |
|---|---|
| a role (a power group, or an org seat linked to one) | until the holding lapses: its term, or the season turning |
| a title (admin, founder, steward) | until somebody takes it away, or the holder passes the power on |
| a badge | until somebody takes it away |
| a direct grant to one person | until its end date, or until taken away |
| the village (by vote) | stays the village's until a vote moves it |

The same day's other rulings bind every choice below: the treasurer holds `role.pay` at once, and so
does any founder; admins keep what they have today; a power the village holds stays the village's;
agents never gain a power from a title or a badge; nothing that moves value gets looser for agents.

---

## 1. What exists today

### 1.1 The planes the one gate reads

`capabilityDecision` (`shared/capabilities.ts`) is the one gate, and `capabilityCtx`
(`server/index.ts`) builds its context. A person holds a power through:

| Plane | Where it is stored | How long it lasts today | History kept |
|---|---|---|---|
| Account role `admin` or `founder` | `users.role` | until the role is changed (`PUT /api/admin/users/:id/role`) | an audit line |
| A power group | `roles.capabilities` (the list) and `role_holders` (who, `term_ends_at`, `season_id`) | until the term (0171, `holdingHasLapsed`); a null term never lapses | `granted_by` and `granted_at` until the row is deleted; `role_holder_terms` (0176) for ballot and launch seatings only |
| An org seat linked to a power group | `org_role_power_groups` (0322) and `org_role_assignments` | until its term or the season turning (`isLapsed`, `org.reassignment_cadence`), derived on read in `server/lib/seatGrants.ts` | the seating row |
| A badge | `badges.capabilities` and `denies`, `badge_awards` (`awarded_by`, `expires_at`) | until removed or `expires_at`; a seasonal badge sleeps while its season is not running (0050) | the award row until deleted; `badge_events` for the earned engine only |
| A stage | `STAGE_UNLOCKS`, with the village's rung in `progression.unlock.*` | while the member stands at the rung | `stage_events` |
| A greater key | `CARRIES` (`member.superVouch` carries `member.vouch`) | as long as the greater key | none of its own |
| The village | `capability_holding` (0098), one row per power naming a holding role | until a vote moves it | `moved_by_*` on the row, overwritten on a re-point |

Two masks sit over all of them: an agent account gets nothing from a role or a badge, and seven money
and approval keys read as village-held for it (`AGENT_NEVER_KEYS`, `server/index.ts`). A warning
badge's deny beats a role, a badge and a stage on a key `DENIABLE` marks.

`capability_holding` grants nothing by itself. It only takes away the admin short-circuit, so a
power the village holds is reached by its named holders and by the founder-steward who breaks the
glass. After launch `holderDoor` (`server/lib/holderDoor.ts`) also shuts the admin door on the pay
doors once anybody holds the steward's seat.

### 1.2 What "steward" means in code today (F1)

1. The reserved role `steward` (`STEWARD_ROLE_ID`, `server/lib/capabilityHolding.ts`), and with it any
   role carrying `steward.veto` (`rolesCarryingVeto`, `server/lib/stewardship.ts`). Filled only by the
   launch slate (`seatCatalystsAsStewards`) and the `role_seat` ballot; no admin route may seat it
   (`stewardSeatRefusal`, `server/lib/roleGrants.ts`). The launch writes every power in
   `HANDOVER_SET` onto its capability list, and its term ends with the season.
2. The Steward Circle power group (`steward-circle`, `server/seeds/roles-seed.json`), seated by an
   admin or a `proposal.decide` holder, with admin access on (0307).
3. Org seats whose titles end in "Steward", which nothing in code reads.
4. Founders, through the break-glass step and the pre-launch hand-over.

The ruling settles it: **the steward is the title**. Section 2.3 says where it lives and what
becomes of the four.

---

## 2. The model

### 2.1 Sources and durations

Every grant of a power to a person is one **source**:

| Kind | `ref` | `via` | `since` | `until` |
|---|---|---|---|---|
| `role` | the power group | | the holding's `granted_at` | the holding's term, or null |
| `seat` | the power group | the org seat | the seating's start | its term, or the season turning |
| `title` | `admin`, `founder` or `steward` | | when the title was given | null: until taken away, or passed on |
| `badge` | the badge | | the award | the award's `expires_at`, or null |
| `direct` | the grant's id | | when given | its end date, or null |

Two more are reported beside them and stored nowhere new: the **stage** a member stands at, and a
**greater key** that carries the power. The village's holding is reported per power, never as a
person's source.

**The admin and founder titles today** reach a power through the admin short-circuit, on every key
the village does not hold. The read reports that as a `title` source with no dates, and it never
counts as a named holder: it is the scaffolding every village starts on, and admins keep it exactly
as it is. A title's **named** powers are its `power_grants` rows (2.3), which is how the steward
title holds its scope and how a founder could hold `role.pay` by name (Q29).

**A person holding a power through two sources keeps it while either stands.** That is already the
gate's rule (it asks every plane), and the read keeps every source so a person can see both.

### 2.2 One read carries the source (requirement a)

One function answers both questions, "who holds X" and "why do I hold X", from one walk over the
planes. Its row is the shape `server/lib/powerSnapshot.ts` already produces, which is the point of
building the tool first; `byDefault` joins it with the default holder (2.6):

```
{ userId, capability, held, sources: [{ kind, ref, via, carriedBy, since, until, grantedBy }],
  deniedBy: [badge], byDefault: boolean, standing: holderDoor's door or null }
```

- **held** is `capabilityDecision` itself. The read never re-decides it.
- **sources** lists every plane that grants it on its own, so losing one shows as a source going
  while the power stays.
- **byDefault** is true when the person holds it only because nobody is named (2.6).
- `holdersOf(capability)` is the same rows indexed by power; `powersOf(userId)` is the same rows
  indexed by person. Two indexes over one walk, so they cannot disagree.

### 2.3 Where the steward title lives

**Option A, recommended: a title table beside the account role.** A new table, `person_titles`,
holds the steward title (and, in a later step, the admin and founder titles beside `users.role`,
which stays the authority for them until then). The powers a title brings are rows in a second new
table, `power_grants`, one per person and power, which is also where a direct grant lives.

**Option B: reuse the reserved `steward` role.** Holders stay `role_holders` rows, and the scope
becomes a new per-holding column.

Why A:

- **The durations differ, so the store should say which is which.** A role holding lapses with its
  term; a title lasts until taken away. On `role_holders` the only difference between the two would
  be a null term, which is also what an untermed ordinary holding looks like today.
- **The scope is per person.** `roles.capabilities` is per role, and every reader assumes so. A
  per-holding scope on `role_holders` would make every reader of that list wrong at once.
- **`role_holders` is rewritten whole.** `roleHoldersRepo.replaceAll` deletes and re-inserts the
  table (`withRoleHolderLock`), which is a hazard for a column only some writers know about.
- **The veto keeps its own rules unchanged.** Under A the reserved `steward` role keeps exactly one
  job: the seat that carries `steward.veto`, voted in, lapsing with its season, refused to badges and
  to every admin route. The title carries everything else.

What becomes of today's four meanings under A: the title is the steward; the `steward` role is the
**steward's seat** (the veto); the Steward Circle is a power group like any other, its name a name;
an org seat called "... Steward" is a role like any other; a founder is a founder, a title of its
own.

**The tables, sketched** (one expand-only migration, `0446_titles_and_direct_grants`, written later and
renumbered by the integrator; new tables only, so the previous release reads and writes as before):

```
person_titles   id, user_id, title ('steward'), given_at, given_by, given_by_ballot_id, reason,
                ended_at, ended_by, end_reason, live_slot NOT NULL
power_grants    id, user_id, capability, source_kind ('title' | 'direct'), title_id NULL,
                since, until NULL, given_by, given_by_ballot_id, reason,
                ended_at NULL, end_kind ('passed' | 'taken' | 'lapsed' | 'returned') NULL, ended_by, end_reason
power_events    id, at, act ('give' | 'pass' | 'lapse' | 'take' | 'return' | 'default'),
                user_id, capability NULL, source_kind, source_ref, to_kind NULL, to_ref NULL,
                actor_user_id NULL, ballot_id NULL, reason
```

`live_slot` is the house trap from CLAUDE.md: a MySQL unique key exempts NULLs, so "one live
steward title per person" cannot be a unique key over a nullable `ended_at`. `live_slot` holds
`<user>:<title>` while the title is live and the row's own id once it ends, NOT NULL, under a
unique key.

### 2.4 Scope at creation

Making a steward writes one `person_titles` row and one `power_grants` row per power the new steward
holds. The form opens with **every power ticked**, which is the ruling's default: every key in
`HANDOVER_SET` except `steward.veto` (the seat's alone) and except any key the village holds (it
stays the village's). The person making the steward may untick any of them, sees the list before
the press, and the write records who chose and when. After that moment the scope changes only by
the steward passing a power on (2.5) or by somebody taking the title away (2.8).

Who may make a steward is Q21 (section 7).

### 2.5 Passing a power on

A steward passes a power to a role, to a person (a direct grant), or to the village. One act:

1. ends the title's `power_grants` row for that power (`end_kind = 'passed'`), for every steward or
   for the one who passed it, by Q20's answer;
2. writes the receiving source through the door that already exists: a role's capability list
   (`PUT /api/admin/roles/:id/capabilities`, `power.assign`, holder-only), a new `power_grants` row of
   kind `direct`, or `capability_holding` through the hand-over (`POST
   /api/governance/powers/hand-to-village`, with its co-sign and cooling week);
3. writes a `power_events` row for each end and each give.

Passing on never leaves a gap, because the receiver is written in the same act. If the receiver
later lapses, 2.6 applies.

### 2.6 Nothing stuck: the default holder (requirement b)

A power has a **named holder** when somebody holds it through a role, a seat, a title's grant, a
badge or a direct grant, live, unmasked and undenied. When a power has none:

- **It falls to the stewards**, and the read says so: `byDefault: true`, "held by default". Every
  live steward holds it this way, whatever their scope at creation, because the ruling's default is
  "stewards hold every power" and a scope chooses what a steward holds by name.
- **A power the village holds stays the village's.** It never falls to the stewards; its door is the
  vote (`VOTE_PATH`, constitution 0.3).
- **`steward.veto` never falls by default.** Only the seat carries it.
- **Only a power that can be handed on falls to the default** (`HANDOVER_SET`). Personal acts and
  deployment plumbing (`TRANSFERABLE` false) never had a holder to miss.
- **A key a stage opens** has holders whenever anybody stands at its rung, and falls to the default
  only when nobody does.
- **With no steward**, before launch it falls to the admin pass, as every power does today; after
  launch it is the village's by vote (constitution 0.3).

**Before a season ends** the read lists every power whose every named source ends before the
season's end ("after 31 Dec nobody named holds this"), so a village sees what will fall to the
default before it does.

**The "held by nobody" states today (F3), and where each lands under this rule:**

| Today | Under the default |
|---|---|
| a village-held power whose holding role is empty or deleted | the village's, by vote, and the read says so |
| a group whose power was removed after it was handed over (`PUT /api/admin/roles/:id/capabilities` never checks the holding) | the village's, by vote; the step that builds the read adds the check |
| `qa.live_view`, seeded empty with admins excluded | held by default by the stewards, or named by the QA seat |
| `records.confidential` for anybody not aligned | unchanged: the alignment is a condition on every source, so the read says "needs the agreement" |
| a power whose only holder's term ran out | held by default by the stewards |

So the Gate's **Q22** (a server refusal for any act that leaves a power held by nobody) needs no
new refusal once the default exists: the act still shows the consequence first (2.8), and the
power has a holder or a vote path afterwards. Recommended answer to Q22: no new refusal; the
default and the preview replace it.

### 2.7 Term lapse, the steward's seat and the launch slate

- **Role and seat sources** keep today's rule: a holding lapses on its term, and a seat also on the
  season turning by the village's cadence. "If someone has it from a role it can end when they are
  no longer in that role for a season" is that rule.
- **The steward's seat** (the reserved `steward` role) keeps `steward.veto`, its vote-only filling,
  its season term and its `role_unseat` path, all unchanged. The break-glass still needs a founder
  seated there.
- **Its other 33 keys move to the title.** Today the launch writes all of `HANDOVER_SET` onto the
  seat's list, so those powers lapse with the seat at the season's end. Under the title they last
  until taken away or passed on. That is a change of duration for every launch-seated steward, and it
  is Q19.
- **The launch slate** gives each accepted founder both: the seat (the veto, the term) and the title,
  with the scope the launch proposal chose (default every power). The launch selection that crosses
  to `capability_holding` is unchanged.

### 2.8 Taking a title or badge away (requirement c)

Before the act, the person taking it away reads, from the one read:

- the powers whose **only** live source for that person is this title or badge ("they keep these
  through Treasury"), and
- the powers that would then have **no named holder** in the village, and where each would go: held
  by default by the stewards, or the village's by vote.

The act carries a confirmation of exactly that list, so a list that changed between the look and the
press is refused and shown again. `leftEmptyByRemoval` (`server/lib/roleGrants.ts`) is the working
model; it becomes a projection of the one read.

### 2.9 Agents never gain (requirement d)

- **Writes:** making a steward, giving a direct grant, and awarding a badge that carries powers each
  refuse an agent account by name.
- **Reads:** the one read masks an agent on every source (title, badge, role, seat, direct), as
  `capabilityCtx` already does for roles and badges, and keeps `AGENT_NEVER_KEYS`.
- **The counter gets the same mask** (step 3, built first). `liveHoldersOfCapability` used to count
  an agent's direct role rows and badges while the gate refused them; the proof tool showed it on a
  seeded village (an agent seated in Treasury counted as a `role.pay` holder). Counting is not
  acting, so nothing moved value through it, but the doors that list or notify holders read that
  count. `liveHoldersNow` and `leftEmptyByRemovalNow` (`server/lib/holdersNow.ts`) now leave every
  agent account out of the role and badge planes before the rule counts.
- Nothing here loosens a money key for an agent. The default holder (2.6) is the stewards, and an
  agent is never a steward.

### 2.10 History (requirement e)

Every give, pass, lapse, taking away and return writes one `power_events` row: who acted (account or
ballot), when, why, the person, the power, the source, and where a passed power went.

- A **lapse** is derived on read and nothing writes when a term runs out, so the term watch
  (`runTermWatch`, `server/lib/stewardship.ts`) writes the lapse row when it first sees one.
- The existing records stay and are read beside it: `role_holder_terms`, the `health_events` audit
  lines, `capability_holding.moved_by_*`.

**What is missing today (F4):** no table records grants and removals over time. `role_holders` keeps
`granted_by` and `granted_at` until a removal deletes the row; `role_holder_terms` is written only by
the ballot close, the launch, and an appointment that follows an ended place
(`server/lib/appointToGroup.ts`), and no route reads it; the audit lines are readable only as the
newest 200 admin events (`GET /api/admin/audit`); a re-pointed village holding keeps its first date. `power_events` is the Gate's
**Q23**, and the recommended answer is yes.

### 2.11 A role's card lists its powers (requirement f)

The card is derived, never typed. For each key on the role's list it shows:

- the key's words (`CAPABILITY_LABELS`, and `CAPABILITY_CONSEQUENCE` in `shared/draftKinds.ts`);
- the acts that need it, from the registry of acts (`shared/adminActs`): every act whose `power`,
  `holder` or `also` names the key, grouped by the act's `place`;
- how long it lasts for whoever holds the role (the role's term rule).

A key no act names still shows its words, and a test fails when a key has no words. Showing the same
card publicly is the Gate's **Q25**; recommended yes, with the powers in words and no people.

---

## 3. Readers that disagree today (requirement g)

Every place that answers "who holds a power", and how each moves onto the one read. F2 from the
Gate's design (section 1.5) is folded in.

| Reader | Where | What it answers today | Onto the one read |
|---|---|---|---|
| The gate | `capabilityDecision`, `capabilityCtx` | the answer, through the first step that decides | unchanged; the read calls it for `held` |
| The holder counter | `liveHoldersNow` (`server/lib/holdersNow.ts`) over `liveHoldersOfCapability` (`server/lib/roleGrants.ts`) | counts roles, seats and badges, leaves out admins and stages, and **counts agents** | becomes `holdersOf(cap)` filtered to named sources; gains the agent mask |
| The holder's door | `holderDoor`, `holderStanding` (`server/lib/holderDoor.ts`) | holder, or the admin door before launch or with no steward seated | reads `holdersOf`; a founder's title grant counts as a holder (Q29) |
| The hand-over and the admin door after launch | `stewardHandover.ts` (`HAND_OVER_WORDS.notSteward`, `adminDoorRefusal`) | a steward is anybody holding a role with the veto; before launch, a founder | a steward is a title holder; the seat's veto stays the seat's |
| Sera's "who sets pay" and "who decides" | `doorHolders`, `doorFrom` (`server/lib/seraDoors.ts`) | "the stewards" are holders of role id `steward` only; reads role holdings and `capability_holding` | reads `holdersOf`, with title holders as "the stewards" |
| The members' powers page | `villagePowerRows` (`server/lib/villagePowers.ts`, `GET /api/village/powers`) | names only the holding role's people once the village holds a power; ignores badges, denies and stage | reads `holdersOf`, every source with its end |
| A person's own powers | `GET /api/me/capabilities` (`server/routes/myCapabilities.ts`) | tells an admin they hold all 59, including village-held keys, `records.confidential` without the agreement and `qa.live_view` | reads `powersOf(me)` |
| The explainer | `GET /api/admin/members/:id/capabilities` (`server/routes/capabilityExplainer.ts`) | every key for one member, and the first step that decided | reads `powersOf(id)`, every source |
| The player card | `server/repos/playerCard.ts`, `server/lib/playerCardData.ts` | powers from `capability_holding` alone, so every card reads "No powers held" while nothing is handed over | reads `powersOf(id)` |
| Admin access | `userIsAdmin`, `isAdmin` (`server/index.ts`), `server/lib/groupAdmin.ts` | the account role, a live admin group, or a holder of the route's power | unchanged as a door; it is access, and the read reports it beside the powers |
| The removal warning | `leftEmptyByRemovalNow` (`server/lib/holdersNow.ts`) | which village-held powers one removal would leave with nobody | a projection of the read (2.8) |
| The approval inbox | `APPROVAL_INBOX_READERS` (`shared/approvalInbox.ts`) through `liveHoldersOf` | who reviews | follows the counter |
| The veto's census | `stewardsSeated`, `holdsStewardSeat`, `vacancyState` (`server/lib/stewardship.ts`) | holders of roles carrying the veto | unchanged: it is the seat's census |
| The garden | `client/src/components/admin/garden` (the garden lane) | opens places by the viewer's powers | reads `powersOf(me)` and the acts' places |
| The seat vote's roles | `rolesCarryingCapability` (`server/lib/roleGrants.ts`) | which roles carry a power | unchanged |
| A role's cash pay, two doors | the pay route `PUT /api/org/roles/:id/pay` (`server/routes/valuation.ts`) asks `holderDoor` for `role.pay`; the role save `PUT /api/admin/org/roles/:id` and the role create `POST /api/admin/org/roles` (`server/routes/org.ts`) write `cashMinor` through `checkedRoleValue` behind `isAdmin(req)` alone | the role save lets through an admin, a founder, a member of an admin-access group (the Steward Circle, the Founders Circle) and an `org.decide` holder (`server/lib/operatorRoutes.ts`), none of them asked for `role.pay`; a treasurer who is none of those can set pay only through the pay route | one door for pay, by Q29 |

Other disagreements F2 lists, each closed by the same move:

- **A power group's stage floor** is checked only at seating, never while holding, though the tab
  says each group's floor still applies. The read can report a holding below its floor; taking the
  power away for it is the Gate's **Q24** (recommended: report first, decide after a season of
  seeing it).
- **A removal that leaves a seat's powers in place** (D9): a direct holding removed while an org seat
  still grants the same group. The read shows both sources, so the act says so before the press.
- **Three counts of "every power"**: the Handover shows 35, `/powers` all 59, the steward checklist 34
  plus the everyday floors. All three read the one read's list.
- **Caches**: roles and holders in process, the seat snapshot up to a second old (30 for jobs), and the
  client's `mayAsk` for the whole session. The read uses the same caches the gate uses, so it is never
  fresher than the gate and never staler.

---

## 4. Agents, money and the order of authority

Nothing in this design changes the gate's order. A title's grant is read by the gate's role step, a
direct grant by the same step, and the default holder by the same step for a steward. The admin
short-circuit, the break-glass, the deny step, `BADGE_GRANTABLE` and `ALIGNMENT_BOUND` are untouched.
`AGENT_NEVER_KEYS` stays, and the mask covers every new source.

---

## 5. Migrating, step by step

Each step is its own pull request, with its own snapshot proof, and each leaves the village working.
The lead approved this plan on 28 Nov 2026 ("go with your suggestions on all"). The order below is
the order of building; each step names what it changes and what its proof shows.

1. **The agent mask on the holder count** (#1934). Changes nobody's power. The proof: no gained
   or lost power; the only differences are agent accounts' `counted` flags and the holder-door
   standing that reads them.
2. **The new tables, read by every reader at once** (`0446_titles_and_direct_grants`). Create
   `person_titles`, `power_grants` and `power_events`, and add the live grant rows to the gate's
   context (the role plane, `capabilityCtx`), to the holder count (`liveHoldersNow`,
   `leftEmptyByRemovalNow`) and to the snapshot, all through one rule
   (`grantMayCarry`, `server/lib/powerSources.ts`). The one read's two questions are
   `holdersOf` and `powersOf` (`server/lib/powerSnapshotDiff.ts`). Nothing writes the tables
   yet. The proof: the migration applied to a seeded village, and the strict diff is empty.
3. **The steward title, made with a scope.** `POST /api/governance/stewards`
   (`server/routes/stewardTitles.ts`, registered as `hall.handover.make-steward`): a founder,
   before the Game starts, makes a steward and chooses the powers they hold from that moment,
   every power by default; after the start the door answers that a village vote makes a steward
   (Q21). The `role_seat` vote that seats somebody in the Steward seat, and the launch slate, give
   the title beside the seat. One transaction writes the title, its powers and their history;
   member erasure ends them and takes their words. The proof names exactly the powers the new
   steward gains, and its way back (ending the rows) gives a strictly equal snapshot.
   **Still to come in this step**, each its own pull request: passing a power on as one co-signed
   act that leaves every steward (Q20); the backfill for stewards already seated, and then the
   seat's list shrinking to the veto (Q19), keeping on the seat any key the village holds through
   it (`capability_holding` naming `steward`) so its holding role can still act; the scope chosen
   on the launch proposal; and the page that makes a steward.
4. **The readers** in section 3 move onto the one read, one per pull request. The proof for
   each: the diff is empty, and the permission matrix is identical unless that pull request
   names a route.
5. **Role pay, one door** (Q29): the founder title carries `role.pay` by name
   (`ACCOUNT_TITLE_POWERS`, `server/lib/powerSources.ts`), read by the gate, the holder count and
   the snapshot, and the role save and role create ask the pay route's own door (`holderDoor` for
   `role.pay`) first when the body carries a pay field (`server/routes/org.ts`). The permission
   matrix probes the role save with a pay field, and one row moves: an admin-access group and a
   power holder who does not hold `role.pay` meet 403 where they met the handler's 404.
6. **The default holder** (2.6). The proof names every power that becomes "held by default" and
   every steward who gains it that way.
7. **Agent powers becomes a power, `agent.powers`** (the lead, 28 Nov 2026, directly; the overseer's
   agents design, P1 and P3). It starts after step 3a. Its parts:
   - **Seeded so nobody gains or loses on the day.** The first landing seeds every holder as
     today, and the proof tool's diff is empty.
   - **Who holds it from the start:** the org's Ops roles and Tech lead roles, by role; founders
     before launch; stewards by title.
   - **No badge may carry it** (`BADGE_GRANTABLE` false).
   - **Giving it or taking it away** is a tier 2 village vote ("Not the highest village vote, I
     suggest tier 2, but also the roles that are responsible for the org"), and also an act of
     those responsible roles.
   - **Every agent account names the one person it answers to.**
   - **The held stop** (item 22, approved): a stopped agent account gets no new key and no sign-in
     until a person lifts it, recorded with who stopped it, why and who lifted it.

   The mint of an agent's admin key then asks the one gate for `agent.powers` in place of the
   admin check. That is a permission change, and its matrix lines go in its pull request.

**The way back, for every step.** The tables are expand-only and stay. A reader moved onto the read
moves back by reverting its pull request; the previous release never reads the new tables, so a
snapshot taken on it over a migrated database matches the one taken before. A backfill is undone by
ending the rows it wrote, which the `power_events` rows name. After any way back, a snapshot must
match the one taken before the step exactly (`diff --strict`).

---

## 6. The proof tool

`scripts/power-snapshot.ts`, with the walk in `server/lib/powerSnapshot.ts`, its reads in
`server/repos/powerSnapshot.ts`, and the snapshot's shape and the comparison in
`server/lib/powerSnapshotDiff.ts`, which loads nothing that reads a database. Built now, and it
changes no behaviour.

```
npx tsx scripts/power-snapshot.ts snapshot --out before.json [--season <id>]
# apply the change
npx tsx scripts/power-snapshot.ts snapshot --out after.json
npx tsx scripts/power-snapshot.ts diff before.json after.json --expect named.json
# roll back
npx tsx scripts/power-snapshot.ts snapshot --out back.json
npx tsx scripts/power-snapshot.ts diff before.json back.json --strict
```

- `snapshot` reads the database `DATABASE_URL` names, inside `runReadOnly`, so the pool refuses any
  write. It writes, for every person: each power, whether the gate holds it, every source with its
  dates, the warning badges that deny it, whether the holder counter counts them, and their door
  (`holderStanding`). It also writes the power groups' lists, the village's holdings, the stage rungs,
  the context (launch, Game start, the season, the cadence, the badges module, the sleeping badges,
  the steward's seat), and every place the counter and the gate disagree.
- `diff` exits 0 when nobody gained or lost a power; with `--expect` (`{ "gained": [{ "userId",
  "capability" }], "lost": [...] }`), when the gained and lost powers are exactly the named ones; with
  `--strict`, when nothing at all differs. It exits 1 otherwise, and 2 when it could not run.
- **What it cannot see**, written into every snapshot: the stage ladder (a member's stage is computed
  in `server/index.ts`, so only the village's rungs are recorded); the confidentiality agreement
  (`records.confidential` is answered as if aligned, and marked); and the season, which it picks by
  `seasonState`'s rule (a twin, `runningSeasonOf`, to be removed when the read moves that rule out of
  `server/index.ts`). A diff reports a context that moved, so a season turning between two snapshots
  cannot pass as a clean proof. A source's start date is not compared, so a row put back with a new
  date reads as the same source.
- Its test, `server/powerSnapshot.db.test.ts`, seeds a scratch village, snapshots it, makes one
  named change, holds the diff to it, rolls back and requires an empty strict diff, and runs the
  command line both ways.

Point it at a scratch or staging copy first. Reading a production database is the operator's act.

---

## 7. Questions for the lead

Numbered as in the Gate design's own question list where they match, so each is answered once.

- **Q19. When the steward title takes over, do the launch-seated stewards' powers stop ending with
  the season?** Today the launch writes every hand-on power onto the steward's seat, so they lapse
  with the seat at the season's end. As a title they last until taken away or passed on. Recommended:
  yes for the 33, no for the veto: the veto stays on the seat, voted in each season.
- **Q20. When a steward passes a power on, does it leave every steward or only the one who passed
  it?** And when its new holder later lapses, does it come back to the stewards as "held by
  default"? Recommended: it leaves every steward, as one act with the existing co-sign when two can
  sign, and it comes back by default when nobody named holds it.
- **Q21. Who may make a new steward?** Recommended: the launch vote (the slate, as today) and a
  village vote after launch, each choosing the scope; never an admin alone, since the title brings
  money powers. Before launch, a founder may name stewards-to-be for the slate, as today.
- **Q29. Should role pay have one door, `role.pay`, with founders holding it by name?** Your 28 Nov
  answer: "Immediately the treasurer has the power to set role pay (or any founders)." Two things in
  code today miss it:
  - after launch with a steward seated, the pay route refuses a founder who holds no role carrying
    `role.pay`, because the founder title reaches it only through the admin short-circuit
    (`holderDoor`);
  - the org chart's role save and role create write a role's cash pay behind `isAdmin(req)` alone, so
    any admin, any member of an admin-access group and any `org.decide` holder can set pay there, and
    a treasurer who is none of those cannot.

  Recommended: yes to both halves. The founder title carries `role.pay` as a named grant that lasts
  until taken away, and the role save and role create refuse a pay field from anybody the pay route
  would refuse (the same `holderDoor` for `role.pay`), with every other field of the save unchanged.
  Nothing changes in this round.

The Gate's **Q22** (a refusal for leaving a power held by nobody), **Q23** (a grant history), **Q24**
(re-checking a group's stage floor while holding) and **Q25** (powers on the public role card) also
touch this design. Recommended answers, with the reasons in sections 2.6, 2.10, 3 and 2.11: no new
refusal; yes; report first; yes.
