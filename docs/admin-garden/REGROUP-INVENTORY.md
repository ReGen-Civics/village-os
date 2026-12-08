# REGROUP INVENTORY: the Fire, the Hall and the Gate

What it is: a read-only inventory of everything that touches the Fire, the Hall or the Gate in the Village OS Admin Garden, with the new home each item gets under Rye's ruling of 29 Nov 2026. It is the contract for steps 1 to 7 of the regrouping. Nothing in it is cut: every row has a new home, or sits in the questions section until Rye answers.

- Commit read: `d6dea2af` (branch `wt/scarlet-panel-size`; its parent is main `e796ba6f`, so the one extra commit is Scarlet's panel size and touches none of this). Date: 29 Nov 2026.
- Method: read from code only, nothing run. Every "Presses today" figure is a reading of the code (counted from the grounds: place 1, view or tab +1, row +1, the act's button +1, a confirm +1), not a measured walk. "More rooms" is the fold behind a place's own views where its old tabs and outside pages wait (`gardenMount/AdminGardenShell.tsx`), so an old tab costs +1 for that fold.
- Rulings applied: Fire and Hall become one thing (the Fire, "where you decide"); the new Hall is "where you arrange"; the Gate is the outside only. Settled by Rye: (1) a member's erasure or exit request and a raised hand from someone already inside go to the Hall, an invitation sent to someone outside to the Gate; (2) the eleven paintings and names stay; (3) agents stay in the Macaw Nest, the Hall's Accounts are the organisation's accounts only; (4) the new Hall is seen by holders of the placing power and the people powers, and by a founder or admin through that title.
- A finding that shapes the whole table (reading): today's Gate already holds Players, Power groups, Org chart, Role discovery, Art library, The handover and Voting weights as old tabs (`shared/adminTabs.ts`, place `gate`), so the "new Hall" content is mostly moving OUT of today's Gate, and today's Hall holds only review work, forms, feedback, reports and the guide's drafts. There is no "Accounts" tab: the organisation's accounts are a panel inside the Tokens tab (Store). Investors are a Stage view. Residents and join requests are form types in the All forms tab.

Short names for files: `adminTabs` = `shared/adminTabs.ts`; `lanternOf` = `shared/gardenLanternOf.ts`; `outside` = `shared/gardenOutsidePages.ts`; `acts` = `shared/adminActs/<place>.ts`; `places` = `client/src/components/admin/<place>/place.ts`; `kit` = `client/src/components/admin/gardenMount/placeKit.ts`; `tabs` = `client/src/components/admin/gardenMount/groundTabs.ts`.

## 1. The table

New home words: FIRE = the Fire (where you decide), HALL = the new Hall (where you arrange), GATE = the Gate (where the outside knocks), STAY = stays where it is (listed so the contract is complete).

### 1a. Views declared today

| Kind | Name | Where it is now | New home | Presses today | Notes |
|---|---|---|---|---|---|
| view | Today | Fire, `places` fire; `/admin?place=fire&view=today` | FIRE: Today (first view, keeps tasks, tensions, handoffs, recaps) | 1 | Only view of the Fire. Row doors leave to the page where the thing is decided (`fire/fireDoorOf.ts`). |
| view | Waiting | Hall, `/admin?place=hall&view=waiting` (`hall/place.ts`, `hall/panel.tsx`) | FIRE: Waiting (woven into Today) | 1 (a lit Hall opens on its first waiting item, reading) | The review list drawn in place (`pages/AdminReview.tsx` AdminReviewBody), arranged in five groups (`hall/hallGroups.ts`: decide, needs, asked, applications, elsewhere). Carries the Hall count line and the rail (Find by code, ways in). |
| view | Held | `/admin?place=hall&view=held` | FIRE: the approvals desk (Held retired, 8 Dec 2026) | 2 | Held suggestions (hall.review.held, hall.changes.release-held, clear-held), pressed in the desk's connector group. |
| view | Decided | `/admin?place=hall&view=decided` | FIRE: Decided | 2 | hall.review.decided; hall.changes.put-back. |
| view | Batches | `/admin?place=hall&view=batches` | FIRE: Batches | 2 | Proposal batches (connector changes). |
| view | Approvals | `/admin?place=hall&view=approvals`; page `/governance/work` | FIRE: Approvals | 2 | Outside page drawn whole in the Hall (`hall/panel.tsx` PAGE_OF_VIEW). |
| view | Decisions | `/admin?place=hall&view=decisions`; page `/governance/decisions` | FIRE: Decisions | 2 | Needs the governance module on (`outside` row has `module: "governance"`). |
| view | A page (hidden) | `/admin?place=hall&view=page&page=<address>` | FIRE (hidden view `page`), plus HALL gets its own hidden `page` for drafts and structure reviews | n/a (address only) | Carries one decision, a change request, an org chart draft, a structure review. The split "drafted in the Hall, decided in the Fire" means both places need the hidden `page` view. |
| view | Coming in | Gate, `/admin?place=gate&view=coming-in` (`gate/ComingIn.tsx`) | GATE: Coming in (first view, becomes a kanban board) | 1 | Role applications by role and by stage, in arrival order, no counts of applicants anywhere (`comingInModel.ts`). Also the door for a non-admin holder of `intake.moderate` or the welcoming role (`shared/gardenOpensTo.ts`). |
| view | One application (hidden) | `/admin?place=gate&view=application&id=op-<id>` (`gate/ApplicationPath.tsx`, `NextAct.tsx`, `gateActs.ts`) | GATE: the hidden one-application path | 2 (reading: place, then a row) | Press acts on it: first reply, shortlist, ask references, add final, send to circle, adopt, decline, invite, not invited (`gateActs.ts`, each runs the existing route as the person). |
| view | Investors | Stage, `/admin?place=stage&view=investors` (`stage/InvestorsView.tsx`, `STAGE_VIEWS`) | GATE: Investors | 2; accept a person +1 to +2 (full panel above the press, reading: 5 in all) | Reads `GET /api/admin/submissions?type=investor-interest`, decides through the forms status route. Stage keeps the address (alias, never removed); the Stage plaque then says where it went. |

### 1b. Old tabs (`adminTabs.ts`) that sit in the three places or hold what the ruling moves

| Kind | Name | Where it is now | New home | Presses today | Notes |
|---|---|---|---|---|---|
| old tab | Home | Fire, `/admin?tab=home` (`HomeBase.tsx`; area "today") | FIRE (Today) for needs-you, applications waiting, all-clear, week, areas; device switches, tour, start page, gentle quests stay as the Fire's "Home" room | 3 (Fire, More rooms, Home) | `fire/place.ts` says Home has no `serves` yet. Home holds: needs you (fire.today.needs-you), role applications list (fire.today.role-applications, belongs to GATE Coming in), all-clear, week count, start page, device switches, short tour, gentle quests, the six areas, the inbox in one list. Link `?tab=home&helper=` also exists. |
| old tab | All forms | Hall, `/admin?tab=submissions` (`SubmissionDesk.tsx`, `SubmissionHandling.tsx`; GROUND_FIRST for hall) | Split by type: join request (`membership-request`), `resident`, `investor`, `investor-interest`, `visit-inquiry`, `membership-508`, `steward`, `partner`, `work-with-us`, `quest-proposal` to GATE "Asking to join"; `comms-change`, `power-application` (raised hand), `seat-claim`, `contact`, `prosperity`, `prosperity-packet` to FIRE or HALL: see questions | 5 (Hall, More rooms, All forms, row, answer) | Form types in `FORM_TYPES` (`submissionStatus.ts`). The whole tab keeps resolving. |
| old tab | Feedback | Hall, `/admin?tab=feedback` | FIRE (Hall review work) | 3 | hall.feedback.set-status; Fire door for kind feedback (`fireDoorOf.ts`). |
| old tab | Reports | Hall, `/admin?tab=reports` (also old keys `forum-moderation`, `message-reports` alias to it) | FIRE | 3 | hall.reports.forum (module forum), hall.reports.message (module messaging). |
| old tab | The guide's drafts | Hall, `/admin?tab=drafts` | FIRE | 3 | hall.drafts.accept, reject. Guide is Scarlet. Name of the tab stays. |
| old tab | Compare proposals | Hall, `/admin?tab=compare` (`CompareTab.tsx`; also lives under How the menu is used) | FIRE or GATE: see questions | 3 | Role applications and quest ideas side by side, up to four of one category. |
| old tab | Portal visitors | Gate, `/admin?tab=portal-visitors` (`PortalVisitorsTab.tsx`, `InvitationRequests.tsx`) | GATE: Asking to join (invitations sent, requests for an invitation) | 3 | Acts: invite (gate.visitors.invite), export, clear, sync to mailing list, promote and decline invitation requests (member.superVouch). Invite lantern kind `invite` decides here (`reviewInbox.ts` decideAt). |
| old tab | Players | Gate, `/admin?tab=players` (`PlayersTab.tsx`, one player's card `PlayerCard.tsx`) | HALL: Players (list), card is the same view with an id | 3 for the list, 4 for one player's card, 5 for an act (reading) | Many links built by the server: `/admin?tab=players` (29 uses: launch preflight, canvas, Sera, notices). Acts gate.players.* (stage, access, end sessions, remove, ops email, age band, task board). |
| old tab | Power groups | Gate, `/admin?tab=game-roles` (`GameRolesTab.tsx`, `PowerGroupDialogs.tsx`) | HALL: Powers | 3 | Called "Power groups" in the tab table. Linked from comms setup and conflict-door fields. |
| old tab | Org chart | Gate, `/admin?tab=org-chart` (`OrgChartTab.tsx`; GROUND_FIRST for gate but the Gate's first view wins, reading) | HALL: Structure | 3 | Circles, roles, seats, claims, listing, terms presets, onboarding path, relations (acts gate.org.*). `server/routes/org.ts` notifies `/admin?tab=org-chart`. Old key `?tab=org` goes to `/season#plan` (LEFT_ADMIN). |
| old tab | Role discovery | Gate, `/admin?tab=role-discover` | HALL: Structure (role editors) | 3 | gate.role-discover.mapping. |
| old tab | Art library | Gate, `/admin?tab=art-library` | HALL: Structure (role editors) | 3 | The painted animals and plants on role cards; ruling (2) says the eleven paintings and names stay. gate.role-art.choose. |
| old tab | The handover | Gate, `/admin?tab=handover` (`HandoverTab.tsx`) | HALL: Structure (handovers) | 3 | gate.handover.set-powers, pass-to-village, take-back. Also a Powers act in kind: see questions. |
| old tab | Voting weights | Gate, `/admin?tab=governance-weights` (`VotingWeightsPanel.tsx`) | HALL: Powers (or Structure): see questions | 3 | gate.weights.set, bulk. |
| old tab | Tokens (holds Accounts) | Store, `/admin?tab=tokens` (`TokensTab.tsx` mounts `OrgAccountsPanel.tsx`) | STAY in Store as a tab; HALL: Accounts draws the organisation's accounts panel (alias, not a move out of Store) | 3 to reach the tab, the panel sits lower on it | Ruling (3): the Hall's Accounts are the organisation's accounts only; agents' accounts stay in the Macaw Nest. |
| old tab | Exits (Departures) | Store, `/admin?tab=exits-admin` | HALL for a member's exit request (ruling 1); the settlement of money stays in the Store | 3 | Lantern kind `exit` (Store today) decides at this tab. See questions. |

### 1c. Pages beside Admin (`outside`) in the three places, and routes

| Kind | Name | Where it is now | New home | Presses today | Notes |
|---|---|---|---|---|---|
| route | Review (the old review page) | `/admin/review` (with `?view=waiting`, `held`, `decided`, `batches`, and `find`, `tags`, `kind`); in the garden `hallFromReview` rewrites it to the Hall view | FIRE views, same words; `hall` address kept as alias | 2 | `whenOff` of Hall is `/admin/review?view={view}`. The Fire needs its own `whenOff`. |
| route | Proposed changes | `/admin/proposals` (outside, Hall) | FIRE | 2 | Accept, discard, edit and put back (hall.changes.*). The connector's help text names this address. |
| route | Approvals | `/governance/work` | FIRE: Approvals | 2 | See view row. |
| route | Decisions | `/governance/decisions` | FIRE: Decisions | 2 | |
| route | One decision | `/governance/decisions/:id` (ledger I6) | FIRE | 3 (view, row) | Decided in the Fire. |
| route | A change request | `/governance/decisions/changes/:id` (ledger I7) | FIRE | 3 | |
| route | An org chart draft | `/governance/decisions/drafts/:draftId` (ledger I8) | DRAFTED in HALL (Structure), DECIDED in FIRE | 3 | hall.org-drafts.publish, withdraw, revert (holder org.decide). Publish is the decide act. |
| route | A structure review | `/review/structure/:batchId` | DRAFTED in HALL, DECIDED in FIRE | 3 | Lantern kind `structure`; `hall.structure.accept` path `/review`. |
| route | Forum proposals (door) | `/forum` (door only, ledger I23) | FIRE (door) | 2 | A door to a member page. |
| route | Role progress | `/admin/role-progress` (Gate, listed) | GATE: Coming in (or Structure): see questions | 3 | Seven mentions in server notices. |
| route | An application | `/open-proposals/:id`, `/open-proposals/:id/references` (Gate, not listed) | GATE: one application path | 3 | Lantern kind `open` decides here. |
| route | A role application | `/role-applications/:id` (Gate) | GATE: Coming in | 3 | Lantern kind `application` decides here (`reviewInbox.ts` line 333). |
| route | Powers | `/powers` (Gate, listed) | HALL: Powers | 3 | Where a raised hand is decided (lantern kind `hand` decides at `/powers`). Handing a power on or back is the handover and power groups. |
| route | Roles and waiting lists (door) | `/roles` (Gate, door, ledger I9) | HALL: Structure (door stays a door) | 2 | A member's page that carries a steward's control. |
| route | Role renewals (door) | `/season#plan` (Gate door, ledger I10) | HALL: Structure (door) | 2 | `?tab=org` also lands here. |
| route | How the village holds power (door) | `/map/circles` (Gate door, ledger I13) | HALL: Structure or Powers (door): "who holds what" | 2 | |
| route | Door requests (door) | `/rites` (module rites; Gate door, ledger I24) | GATE (someone outside asking for a door) or HALL: see questions | 2 | |
| route | Mail link to admin | `${origin}/admin` in submission emails and housing notices | alias only | n/a | See section 4. |

### 1d. Lantern kinds (`lanternOf`, the review list's own kinds)

"Now" is the place that lights for it today. "New" is the place that should light after the regrouping. Under the proposal the Fire is lit whenever any place is lit (`needs.ts`, `fireCount`) and keeps its own kinds.

| Kind | Name | Where it is now | New home | Presses today | Notes |
|---|---|---|---|---|---|
| lantern kind | task | Fire | FIRE | 1 | A person's own tasks. |
| lantern kind | tension | Fire | FIRE | 1 | |
| lantern kind | handoff | Fire | FIRE | 1 | |
| lantern kind | recap | Fire | FIRE | 1 | |
| lantern kind | connector | Hall | FIRE | 2 | Decided at the Batches view / proposals page. |
| lantern kind | quest | Hall | FIRE | 2 | Quest ideas from the review queue. |
| lantern kind | claim | Hall | FIRE | 2 | Finished work (the old quest-claims tab alias goes to `/admin/review?kind=claim`). |
| lantern kind | approval | Hall | FIRE | 2 | |
| lantern kind | agent | Hall | FIRE | 2 | Question Q10: agent requests stay decided in the Fire, agents' homes stay in the Nest (ruling 3). |
| lantern kind | sera | Hall | FIRE | 2 | Sera's differences row (`SERA_ROW_KEY`). |
| lantern kind | consent | Hall | FIRE | 2 | |
| lantern kind | structure | Hall | FIRE (decided); drafted in HALL | 2 | Cannot-publish drafts show as blocked (the "blocked" lantern, `blockedBySource`), which also lights the place. |
| lantern kind | vote | Hall | FIRE | 2 | |
| lantern kind | change | Hall | FIRE | 2 | |
| lantern kind | suggestion | Hall | FIRE | 2 | Fire door falls back to `/admin/review` (`fireDoorOf.ts`). |
| lantern kind | assistant | Hall | FIRE | 2 | Opens the drafts tab when its address is the bare `/admin`. |
| lantern kind | feedback | Hall | FIRE | 2 | |
| lantern kind | form (and `form:<type>`) | Hall; a place may light for one form type alone (`needs.ts` `claimedFormTypes`, no place declares one today) | Split by type: join request, resident, investor, visit, membership to GATE; the rest FIRE | 2 | Hall counts every form less the types another place claims. This is the lever for the split. |
| lantern kind | report | Hall | FIRE | 2 | |
| lantern kind | cosign | Hall | FIRE | 2 | A production key's co-sign (hall.keys.cosign, decline; path `/setup-game`). |
| lantern kind | intake | Gate | See questions (it is the review queue's outside and Sera intake cards, `GET /api/review/queue`) | 2 | The words "intake forms" in the ruling may mean this or the forms desk. |
| lantern kind | application (listed, not counted) | Gate | GATE | 1 | In `LISTED_NOT_COUNTED`: lights only by name, no count of applicants anywhere (Rye's rule). Keep. |
| lantern kind | open (listed, not counted) | Gate | GATE | 1 | A proposal from outside. Same rule. |
| lantern kind | invite | Gate (`lanternOf`) | GATE (stays; ruling 1) | 3 | Decides at `/admin?tab=portal-visitors`. |
| lantern kind | hand | Gate | HALL (ruling 1: a raised hand from someone inside) | 3 (Gate, More rooms, Powers) | Decides at `/powers`. |
| lantern kind | erasure | Gate | HALL (ruling 1) | 2 (reading) | `erasure_retry`, counts only, behind `intake.moderate`; decides at `/review`. Hall group "needs" already holds it (`hallGroups.ts` NEEDS). |
| lantern kind | exit | Store | HALL for the exit request (ruling 1), settlement stays Store | 3 | Open question what exactly splits: see Q7. |
| lantern kind | cash, owed, mint, cycle | Store | STAY | n/a | Money. |
| lantern kind | letter | Tower | STAY | n/a | |
| lantern kind | vouch, photo | Greenhouse | STAY (vouch: see Q8) | n/a | |

### 1e. Acts (the registry, `shared/adminActs/`) in the three places

Each row groups the acts of one family. Presses are "to the control, then the act" counted as above (reading).

| Kind | Name | Where it is now | New home | Presses today | Notes |
|---|---|---|---|---|---|
| act | Fire today family: needs-you, role-applications, all-clear, week, start-page, device-switches, tour, gentle-quests, areas, inbox (`fire.today.*`, tab home, power admin) | `acts/fire.ts` | FIRE; `role-applications` to GATE Coming in | 3 | Admin only today, so the Fire is closed to every non-admin (section 5). |
| act | Review: waiting, find by code, held, decided (`hall.review.*`) | `acts/hall.ts`, path `/admin/review`; waiting and find are `signed-in` | FIRE | 2 | `signed-in` acts never open a place. |
| act | Changes: accept, discard, edit, put-back, release-held, clear-held (`hall.changes.*`) | `acts/hall.ts`, power admin | FIRE | 3 to 4 | |
| act | Org drafts: publish, withdraw, revert (`hall.org-drafts.*`, holder org.decide) | `acts/hall.ts` | HALL drafts it, FIRE publishes | 3 to 4 | The only acts that straddle both. |
| act | Forms: set-status, handle, delete, undo (`hall.forms.*`; set-status needs intake.moderate) | `acts/hall.ts`, tab submissions | By type, see All forms | 5 | Folded to one status system 28 Nov (`formActs.ts`: accept, decline, tomorrow, next week, redirect, remove). |
| act | Join request: accept, decline (`hall.join.*`, intake.moderate) | `acts/hall.ts`, tab submissions | GATE: Asking to join | 5 | Answers go through `answerJoinRequest`; no confirm known. Accepting sends nothing (memory note: accepting a join request is silent). |
| act | Open proposals: settings (public link, term), new private link, revoke link, transcribe voice notes (`hall.open-proposals.*`) | `acts/hall.ts`, tab submissions, `OpenProposalsPanel.tsx` | GATE: Coming in (or Asking to join) | 5 | They are the Gate's applicant path living in the Hall's tab today. Moves with `open` kind. |
| act | Feedback: set status (`hall.feedback.set-status`) | `acts/hall.ts`, tab feedback | FIRE | 4 | |
| act | Reports: forum, message (`hall.reports.*`) | `acts/hall.ts`, tab reports | FIRE | 4 | |
| act | Drafts: accept, reject (`hall.drafts.*`, holder operator.config) | `acts/hall.ts`, tab drafts | FIRE | 4 | |
| act | Structure: accept from a sync (`hall.structure.accept`, path `/review`) | `acts/hall.ts` | FIRE decides; HALL drafts | 2 | |
| act | Keys: co-sign, decline a production key (`hall.keys.*`, path `/setup-game`) | `acts/hall.ts` | FIRE | 2 | Page belongs to the road to launch (Ceiba); the lantern is the Fire's. |
| act | Players: set stage, access, end sessions, remove, ops email, age band, task board (`gate.players.*`, holder operator.accounts or intake.moderate) | `acts/gate.ts`, tab players | HALL: Players | 4 to 5 | Remove and end sessions are weighty, with a confirm (+1, reading). |
| act | Visitors: invite, export, clear, sync (`gate.visitors.*`, intake.moderate) | `acts/gate.ts`, tab portal-visitors | GATE: Asking to join | 4 | Invite also passes for member.vouch. |
| act | Invitations: promote, decline a request (`gate.invitations.*`, member.superVouch) | `acts/gate.ts` | GATE: Asking to join | 4 | |
| act | Vouches: vouch, super-vouch (`gate.vouches.*`, path `/profile`, member.vouch, member.superVouch) | `acts/gate.ts` | GATE (admitting someone from outside) | 2 (member page) | A member page; this act alone opens the Gate for a holder of member.vouch today (section 5). |
| act | Power groups: set holder, admin access (`gate.power-groups.*`) | `acts/gate.ts`, tab game-roles | HALL: Powers | 4 | |
| act | Handover: set powers, pass to village, take back (`gate.handover.*`) | `acts/gate.ts`, tab handover | HALL: Structure and Powers | 4 | Handing a power back to the panel is a village vote (CLAUDE.md). |
| act | Org: circles, roles, seat, unseat, forget seating, confirm and decline claim, listing, relations, terms presets, onboarding path, role power groups (`gate.org.*`) | `acts/gate.ts`, tab org-chart | HALL: Structure | 4 | About 21 acts. |
| act | Role discovery mapping; role art; power affinity (`gate.role-discover.mapping`, `gate.role-art.choose`, `gate.power-affinity.set` on tab setup) | `acts/gate.ts` | HALL: Structure / Powers | 4 | Power affinity sits on the Setup tab (Library); only an alias into Powers is proposed. |
| act | Weights: set, bulk (`gate.weights.*`) | `acts/gate.ts`, tab governance-weights | HALL: Powers (see Q4) | 4 | |
| act | One-application acts (first reply, shortlist, ask references, add final, send to circle, adopt, decline, invite, not invited) | `gate/gateActs.ts` (not registry rows) | GATE (same) | 2 plus the act | Each says what it does and who is told before the press. |

## 2. No clear home: questions for Rye

Nothing here is proposed for deletion. Until answered, each stays where it is today and its address keeps resolving.

| No. | Item | Why it does not map cleanly |
|---|---|---|
| Q1 | Forms by type: which form types are "asking to join" (Gate) and which are the village's own business (Fire)? | One tab, All forms, holds join request, resident, investor, visit, 508 membership, steward, partner, work with us, quest proposal, comms change, contact, prosperity. The ruling names join requests, residents, investors; the others are not named. |
| Q2 | What are "intake forms"? | Two things carry the name: the review list's `intake` kind (outside intake and Sera cards) and the forms desk. Today `intake` lights the Gate. |
| Q3 | Compare proposals | It compares role applications and quest ideas: Gate (applications) or Fire (deciding)? |
| Q4 | Voting weights, Badges, Power affinity | Are they "Powers" in the Hall? Weights sit in today's Gate, Badges in the Greenhouse, Power affinity inside Setup. |
| Q5 | Role progress and Role renewals | Role progress is applicants' progress (Gate) and also a role's health (Structure). |
| Q6 | The Stage's Investors view | Moves to the Gate; does the Stage keep a pointer, or does it stay in both? The address stays either way. |
| Q7 | Exit requests (Store) | Ruling says a member's exit request goes to the Hall; the Store's `exit` kind also covers settling the money. Which part moves? |
| Q8 | `vouch` | A member vouching for someone: it is an admitting act of the Gate, but its lantern sits in the Greenhouse today. |
| Q9 | Door requests (`/rites`) | Is someone asking for a door an outside knock (Gate) or the village arranging (Hall)? |
| Q10 | Agent requests (`agent` kind) | Ruling 3 keeps agents in the Nest, but their pending requests are decided in the Hall today. Fire, or Nest? |
| Q11 | Org chart drafts "drafted in the Hall, decided in the Fire" | Both places need the hidden `page` view and `hall.org-drafts.publish` straddles both: is publish the Fire's act only? |
| Q12 | Who sees the Fire? | Every Fire act is admin-only today. With the Hall's review work in the Fire, do holders of the placing and people powers see the Fire, or only the new Hall (ruling 4 names only the Hall)? |
| Q13 | Home's device switches, tour, start page, connections strip | They are not decisions. The Fire keeps Home as a room; confirm. |

## 3. Presses today for common acts (reading, not measured)

| Act | Route | Presses |
|---|---|---|
| See what needs you | grounds, Fire | 1 |
| Decide the first waiting item | grounds, lit Hall (opens first item) or Waiting view, row, act (+ confirm) | 2 to 4 |
| Answer a form (accept) | Hall, More rooms, All forms, row, accept | 5 |
| Accept a join request | same as a form | 5 |
| Answer a resident request | same as a form | 5 |
| Accept an investor interest | Stage, Investors, row, accept, panel confirm | 5 |
| Invite a portal visitor | Gate, More rooms, Portal visitors, invite | 4 |
| Open a player's card | Gate, More rooms, Players, row | 4 |
| Change a player's stage | as above, act | 5 |
| Edit the org chart (add a role) | Gate, More rooms, Org chart, add, save | 5 |
| Hand a power to a power group | Gate, More rooms, Power groups, group, act | 5 |
| Decide a raised hand | Gate, More rooms, Powers page, row, act | 5 |
| Move an application along | Gate (Coming in), row opens one application, act (+ confirm for weighty) | 3 to 4 |

## 4. Addresses that must keep resolving

Step 1 must alias every one of these. A moved view keeps its old address working; none is removed.

### 4a. `place=` and `view=` pairs

| Address | Today's meaning |
|---|---|
| `/admin?place=fire` and `?place=fire&view=today` | Fire Today |
| `/admin?place=hall` (no view opens `waiting`) | Hall |
| `/admin?place=hall&view=waiting`, `held`, `decided`, `batches` (with `find`, `tags`, `kind`) | Hall review views |
| `/admin?place=hall&view=approvals` and `decisions` | pages `/governance/work`, `/governance/decisions` |
| `/admin?place=hall&view=page&page=<address>` | any outside page of the Hall |
| `/admin?place=gate` and `?place=gate&view=coming-in` | Gate Coming in (the non-admin door in `gardenOpensTo.ts`) |
| `/admin?place=gate&view=application&id=op-<id>` | one application |
| `/admin?place=stage&view=investors` | investors view |
| `/admin?place=store&view=...`, `nest`, others | untouched |
| `/admin?place=<place>` with an unknown view | falls to the place's first old tab (`Admin.tsx`) |

### 4b. Old tab addresses (`/admin?tab=<key>`)

`home`, `submissions`, `feedback`, `reports`, `drafts`, `compare`, `portal-visitors`, `players`, `game-roles`, `org-chart`, `role-discover`, `art-library`, `handover`, `governance-weights`, `tokens`, `exits-admin`. Their aliases in `adminTabAliases.ts` must also keep landing: `forum-moderation` and `message-reports` to `reports`; `org` to `/season#plan`; `quest-claims` to `/admin/review?kind=claim`. Extra parameters ride along (`?tab=reports&from=`, `?tab=home&helper=`, `?tab=comms-people&person=`). The `tabs` GROUND_FIRST entries (hall: submissions, gate: org-chart, fire: home) and `tabOfDoor` read a review row's `decideAt` of the form `/admin?tab=<key>`, so those keys must keep naming a tab.

### 4c. Paths

`/admin`, `/admin/review` (and `?view=`, `find`, `tags`, `kind`), `/admin/proposals`, `/admin/role-progress`, `/admin?tab=outside&page=<encoded path>` (every outside page above, via `gardenOutside/outsideAddress.ts`), `/governance/work`, `/governance/decisions`, `/governance/decisions/:id`, `/governance/decisions/changes/:id`, `/governance/decisions/drafts/:draftId`, `/review` and `/review/structure/:batchId`, `/open-proposals/:id` and `/references`, `/role-applications/:id`, `/powers`, `/roles`, `/season#plan`, `/map/circles`, `/rites`, `/forum`, `/setup-game`, `/profile`.

### 4d. Links sent in mail, notices and the guide (found by reading)

| Where built | Address sent |
|---|---|
| Submission email to the team (`server/index.ts` about lines 7747 and 18040, `server/routes/housing.ts` about 469) | `${origin}/admin` |
| `notifyAdmins` notices (`server/index.ts` 10259, `server/routes/commsMembers.ts` 115, `server/routes/powerHands.ts` 291) | `/admin?tab=submissions` |
| `server/routes/org.ts` about 769 | `/admin?tab=org-chart` |
| `server/lib/roleAccess.ts`, notices | `/admin?tab=org` (alias to `/season#plan`) |
| `server/lib/launchPreflight.ts`, `shared/launchRequirements.ts`, `server/lib/seraAgent.ts`, `server/lib/canvasObserved.ts`, `fire/fireDoorOf.ts`, `components/road/RollHere.tsx`, `PowerGroupDialogs.tsx`, `search/FindAnythingDialog.tsx` (`PLAYERS_PATH`) | `/admin?tab=players` |
| `components/admin/comms/CommsSetupWords.tsx`, `ConflictDoorFields.tsx` | `/admin?tab=game-roles` |
| `shared/reviewInbox.ts` `decideAt` values | `/admin?tab=portal-visitors`, `/admin?tab=exits-admin`, `/powers`, `/review`, `/open-proposals/:id`, `/role-applications/:id`, `/admin/review` |
| `fire/fireDoorOf.ts` BARE_ADMIN_DOOR | `/admin?tab=feedback`, `/admin?tab=drafts`, `/admin?tab=players`, `/admin/review` |
| Registry and search (`shared/adminSearch.ts`, acts with `tab` or `path`) | every tab key and path in section 1e. Act ids are frozen (`shared/adminActs/frozenIds.ts`), so renaming `gate.*` or `hall.*` ids to new place names would break the guide's links: keep ids, change only `place`. |
| Gate letters to applicants (`gate/gateActs.ts`, `shared/applicantStageLetters.ts`) | Not read for admin links in this pass; step 1 should grep letter bodies for `/admin`. |

The place key of an act is `place` in the registry; moving an act between places changes `placesFor` (section 5), never its id.

## 5. Who sees what today

From `shared/gardenPlacesFor.ts` (`placesFor`, `mayDoAct`), `server/routes/myCapabilities.ts` (`gardenFor`) and `shared/gardenOpensTo.ts`. Reading.

| Who | Fire | Hall | Gate |
|---|---|---|---|
| Admin | Yes | Yes | Yes |
| Founder, not admin | Closed (no Fire act asks for `founder`) | Opens through acts that name a holder power they pass | Same |
| Non-admin with powers | Closed: every `fire.*` act is power `admin` with no holder | Opens for a holder of `intake.moderate` (forms, join, open proposals, structure accept), `org.decide` (org drafts), `operator.config` (drafts); acts with power `admin` and a holder also open it for that holder | Opens for holders of `intake.moderate`, `operator.accounts`, `member.superVouch`, `org.seat`, `power.assign`, `org.declare`, `org.decide`, `story.tell`, `member.vouch` |
| Welcoming role's people (onboarding role), not admin | Closed | Not by this rule | Opens through `PLACE_OPENS_TO` (Gate, door `/admin?place=gate&view=coming-in`, powers `intake.moderate`) |
| Ordinary member, no power | No garden at all | No garden at all | No garden at all |
| Agent account | Never (`gardenFor` returns no places) | Never | Never |

Rules in play: an act with power `member`, `signed-in` or `anyone` never opens a place (`mayDoAct`). A place a person cannot open is drawn closed with a line naming who holds it, role first, people in brackets, and a gap when it is held only by default (`holdersOf`). For a non-admin the place opens only where an act has a page they can open without an admin sign-in (`doors` in `gardenFor`), unless `PLACE_OPENS_TO` names the place. Nothing here decides access to a route: every route keeps its own gate.

What follows for the regrouping (readings):
- Ruling 4 (new Hall seen by holders of the placing power and the people powers, and a founder or admin by title) needs a new `PLACE_OPENS_TO` row for `hall` and the right registry powers on the Players, Structure, Accounts and Powers acts. Moving the `gate.*` acts to `place: "hall"` moves their current visibility with them.
- The "placing power" is worded "the holders of the power to place people in roles" (`PLACING_POWER_WORDS`, `shared/applicantOnboarding.ts`); the capability key behind it is probably `org.seat` (reading). Confirm before wiring.
- The Gate would shrink to holders of `intake.moderate`, `member.superVouch`, `member.vouch` and the onboarding role.
- The Fire, once it holds the review work, needs a rule for non-admin deciders (Q12), or the Hall's present non-admin visitors (`intake.moderate`, `org.decide`, `operator.config`) lose their only door to review work.
