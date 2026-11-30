# The Hall: review, proposals and every decision, as one place

Design only. Written 28 Nov 2026 from `wt-garden-whole` at `b23072f3` (read only), against `docs/DESIGN_RULE.md`, `docs/REVIEW_INBOX_PLAN.md`, `lanes\VOICE.md` (version 3), `PLAN.md` sections 3, 6 and 7, `lanes\PARITY-LEDGER-195.md`, `lanes\frame-scarlet\ROUTE-HOMES.md`, the train 148 review (`fold-qa\train-148-garden\round-1\REPORT.md`) and the end-test baseline (`end-test\FINDINGS.md`).

Rules this design keeps: no permission changes and no new server gates; nothing moves value from the Hall without a person's press; no person is scored, ranked or counted; with `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: one step is one press or one typed entry. Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` Home. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds.

---

## 1. Today, honestly

### 1.1 Every surface where something is reviewed, proposed, accepted, declined, sent to a vote or decided

| # | Surface | Address | Who uses it | What is decided there | Code |
|---|---|---|---|---|---|
| S1 | The one review list | `/admin/review` (views `?view=held`, `decided`, `batches`; `?find=`, `?tags=`, `?kind=`) | anyone whose queues answer: admins, stewards and power holders by capability; the `/admin/` path gates nothing | connector changes (Accept, Edit words, Discard, conflict choose), org chart drafts (Publish, Put it to the village, Withdraw), Sera's list in place; every other row is a door elsewhere | `client/src/pages/AdminReview.tsx`, `client/src/components/reviewInbox/*`, `server/routes/reviewInbox.ts`, `shared/reviewInbox.ts` |
| S2 | Proposal batches (folded) | `/admin/proposals` lands on `/admin/review?view=batches` | connector readers: admin, `story.tell`, `org.decide`, `org.seat`, `dial.set` (`server/routes/proposedChanges.ts:142`) | Accept all, Discard all, per change accept, edit, discard; history and put back | `client/src/pages/ProposedChanges.tsx` (`ProposalsDesk`), `client/src/lib/proposalsFold.ts` |
| S3 | Waiting on you (the deciders' queue) | `/governance/work`; `/review` and `/approvals` redirect here (`client/src/App.tsx:447,451`) | holders of `intake.moderate`, `quest.approve`, `quest.consent`, the approval inbox keys | Sera and outside intake (Accept this one, Reject, Accept all N with my edits), quest ideas, approvals (Approve, Decline, Put it back, Approve N selected), finished work to witness (Consent, Decline: pays), owed postings (Pay what is owed), erasure retry, owed cancels, stuck drafts (Withdraw) | `client/src/pages/Review.tsx:616-960`, `components/governance/work/ApprovalsSection.tsx`, `components/review/ConsentQueue.tsx`, `OwedPostings.tsx`, `OwedCancels.tsx` |
| S4 | Structure review | `/review/structure/:batchId` | `intake.moderate` | one arrival read as a chart change: carry, move, retire, accept into a draft | `client/src/pages/StructureReview.tsx` |
| S5 | Decisions | `/governance/decisions`, `/decisions` alias; one ballot `/governance/decisions/:id`; change requests `/governance/decisions/changes/:id` and `/changes` aliases; drafts `/governance/decisions/drafts/:draftId` | members; closers and rulers by capability | votes, close a ballot, rule an objection, change requests, org drafts | `pages/Decisions.tsx:239-257`, `Decision.tsx`, `ChangeRequest.tsx`, `OrgDraft.tsx`; routes `App.tsx:541-569` |
| S6 | All forms | `/admin?tab=submissions` | admin (Admin gate) | form status select, Done, Remove, Redirect, Tomorrow, Next week, bulk, saved views, Accept with this cash, open proposals desk (links, transcribe) | `pages/Admin.tsx:707-843`, `components/admin/SubmissionDesk.tsx`, `SubmissionHandling.tsx`, `ProposalAcceptCash.tsx`, `OpenProposalsPanel.tsx` |
| S7 | Feedback | `/admin?tab=feedback` | admin | status moves (new, seen, planned, done, declined) | `pages/Admin.tsx:7514-7604` |
| S8 | Reports | `/admin?tab=reports`; aliases `forum-moderation`, `message-reports` (`components/admin/adminTabAliases.ts:35-36`) | admin; forum moderation behind `forum.moderate` | hide, put back, lock replies, Handled, Nothing wrong here; forum categories editor | `pages/Admin.tsx:220-447` |
| S9 | Her drafts | `/admin?tab=drafts` | admin | accept or reject the guide's role and circle drafts, grants of new powers | `pages/Admin.tsx:2745` (`DraftQueueTab`) |
| S10 | Compare proposals | `/admin?tab=compare` | admin; split helper behind `intake.moderate` | nothing is decided; side by side, save a split | `components/admin/CompareTab.tsx` |
| S11 | Quest claims (alias) | `/admin?tab=quest-claims` lands on `/admin/review?kind=claim` | as S1 | as S1 | `adminTabAliases.ts:46` |
| S12 | Needs you now, and the proposed changes link | `/admin` Home (the Fire) | admin | org drafts publish on the row; doors | `components/admin/NeedsYouNow.tsx`, `ProposedChangesLink.tsx` |
| S13 | Waiting keys | `/setup-game` | founders | co-sign or decline a planted key | `components/setupGame/WaitingKeys.tsx`, `server/routes/plantingRequests.ts:75-93` |
| S14 | Applications and outside proposals | `/role-applications/:id`, `/open-proposals/:id` | the circle; `org.seat` adopts | consent, adopt, decline | `pages/OpenProposal.tsx`, the application pages |
| S15 | Desks elsewhere that appear on the list | `/admin/mint`, `/governance/treasury#end-of-moon`, `#cash`, `/powers`, `/profile`, `/hidden-map`, `/places#reports`, `/admin?tab=exits-admin`, `/admin?tab=portal-visitors`, `/admin?tab=cycles` | by their own keys | mint, recaps, cash, raised hands, tasks, tensions, handoffs, vouches, photo reports, departures, invitations, cycles | doors from `shared/reviewInbox.ts:333-593` |
| S16 | The Hall in the garden today | `/admin?tab=<any Hall tab>` with the switch on | admins in the garden | nothing of its own: the old tabs in a frame | `components/admin/gardenMount/AdminGardenShell.tsx:101-191` |

### 1.2 The five tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) See what waits on me | Home shows Needs you now (3 rows a kind); "Open the whole review list" | 1 | grounds: the Hall lantern says "7 waiting"; press the Hall: it opens Compare proposals, with no list (dead end D1). The working path: the Fire, then "Open the whole review list", which leaves the garden for a standalone page | 2 (3 by the natural path, plus a way back) |
| (b) Accept one connector change | list (1), Accept (2); with a conflict, Yes, accept (3) | 2 to 3 | Fire, list, Accept | 3 to 4 |
| (b) Edit then accept | list, Edit words, type, Done editing, Accept | 5 | + Fire | 6 |
| (b) Discard one | list, Discard | 2 | | 3 |
| (b) Accept a connector batch | list, Batches, Accept all, Yes, accept | 4 | | 5 |
| (b) Accept a Sera or outside intake item | list, row "Read and decide" (lands on `/governance/work`), Accept this one | 3 | | 4 |
| (c) Decide a form | All forms (rail), expand the row, Done | 3 | Hall (lands on Compare), All forms, expand, Done | 4 |
| (c) Decide feedback | Feedback, "→ done" | 2 | Hall, Feedback, "→ done" | 3 |
| (d) Close a report | Reports, Nothing wrong here | 2 | Hall, Reports, Nothing wrong here | 3 |
| (d) Hide a reported post and close it | Reports, Hide it, type in the browser prompt, OK, Handled | 5 | + Hall | 6 |
| (e) Find a past decision by code | list, type, Find, "Open Decided", find the lit card | 4 | + Fire | 5. Dead end when older than 40 (D4) |

### 1.3 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. The Hall door opens Compare proposals.** The lantern counts `counts.decisions` from the review list (`AdminGardenShell.tsx:104-119`). The door opens the first Hall tab in the menu's order (`groundTabs.ts:78-80`), which is Compare, because "Who runs this village" comes before "Day to day" (`adminNavGroups.ts:68-74,180-190`). The review list is mounted in no place (`shared/gardenMounts.ts:44`: `PAGES` is empty). The number on the door matches nothing behind it.
- **D2. Five kinds of row open bare `/admin`.** Suggested edits (`shared/reviewInbox.ts:366`), cycles (`422`), agent letters (`441`), assistant drafts (`450`) and feedback (`459`) all have `decideAt: "/admin"`. The door lands on Home, with nothing to press.
- **D3. Suggested edits have no page that decides them.** The routes `POST /api/admin/suggestions/:id/accept|decline|send-to-vote` exist (`server/routes/adminSuggestions.ts:384,415,446`) and no client calls them (ROUTE-HOMES, Hall).
- **D4. Find misses older decisions.** Find searches what waits plus the connector's last 40 decided (`server/routes/proposedChanges.ts:472`, `listDecided(pool, 40)`). For an older code it answers "Nothing waiting is called B-12, among what you may see." (`AdminReview.tsx:237`), which wrongly suggests it never existed. A reader without the connector read never loads Decided at all (`AdminReview.tsx:100-103`).
- **D5. Report, form and invitation rows open the whole queue.** They open the queue's page (`/admin?tab=forum-moderation`, `?tab=submissions`), with no focus on the item. The person hunts for it.
- **D6. A non-admin moderator meets doors they cannot open.** Invitation rows went to `/admin?tab=portal-visitors` (train 148 B1, fixed by `adminDoor`, `shared/reviewInbox.ts:626`). Forum reports refuse `intake.moderate` holders (`FINDINGS.md`, questions).
- **D7. The forbidden state sends people to the wrong page.** It says "What you sent waits on Review" and links `/governance/work`, the deciders' queue, which is not where a member's own filings are (`AdminReview.tsx:267-275`).

Duplicates:

- **U1. Sera and outside intake is decided in two shapes.** The deciders' queue draws a textarea card with "Accept this one", "Reject" and "Accept all N, with my edits" (`Review.tsx:917-953`). The connector's cards say "Accept", "Edit words" and "Discard" (`components/proposals/ChangeCard.tsx:415-426`). The same kind of act has two vocabularies.
- **U2. Every connector change is drawn twice.** It appears once under Waiting and again inside its batch under Batches, linked by "See the whole batch" (`ConnectorWaiting.tsx:73-80`).
- **U3. A form has two status systems.** A status select (new, reviewing, in conversation, accepted, declined) sits inside the expanded row (`Admin.tsx:780-788`), and Done, Remove, Redirect, Tomorrow and Next week sit beside it (`SubmissionHandling.tsx:154-158`).
- **U4. "Waiting on you" names two pages.** It is the h1 of `/governance/work` (`Review.tsx:625`) and a Decisions group (`Decisions.tsx:240`); the review list calls itself "Review" (`AdminReview.tsx:181`).

Confusing spots:

- **C1. Applications are counted.** The kind chip shows a number for "Applications for a role" (`AdminReview.tsx:362,396`), and the status line says "3 applications are listed, and are not counted" (`DecisionsLine.tsx:49`). That is a count of applicants, against the plan's "listed and never counted".
- **C2. Reports read newest first.** Every other queue reads oldest first (`Admin.tsx:375` against `shared/reviewInbox.ts:642`). The forum categories editor sits above the queue (`Admin.tsx:414`, train 148 P7).
- **C3. Hiding uses `window.prompt`.** It is not night styled, it is awkward on a phone, and hiding does not close the report (`Admin.tsx:265`).
- **C4. Feedback shows a failed read as empty.** A failed read reads "Nothing yet." (`Admin.tsx:7523,7566`). Its buttons read "→ seen", and the member is told only after the press (`Admin.tsx:7539,7594`).
- **C5. The tags fill a phone's first screen** (train 148 P10). The view tabs clip at 375 (P4).
- **C6. "Show all 1105" brings 1000** (P6, `INBOX_ROWS_MAX`).
- **C7. A non-admin decider has no menu door** to `/admin/review`. The "Review" entry is for the admin and founder roles only (`client/src/config/nav.ts:370`), so the way in is the "Find it here" link on `/governance/work` (`Review.tsx:637-640`).

---

## 2. The Hall, redesigned as one progression

### 2.1 The shape

Every item, of every kind, walks the same four beats:

1. **What waits.** One list, in one order, with the next one already open.
2. **What it is and what changes.** Its words, where it lands, and the consequence line. All of this is shown before any press.
3. **Your press.** The kind's own controls, run through the kind's own route as you. An ask once is added only where today has one, or where a vote opens.
4. **What happened, and what is next.** One line saying what is now true. Focus moves to the next item, and the count follows.

Kinds keep their own shape inside beat 2 and beat 3. A batch stays a batch, Sera stays one list, an application stays a door to its own page, and a report keeps its words and its hide control. Only the frame around them is one.

### 2.2 Where the Hall lives

- **One address in the garden: `/admin?tab=hall`.** It is a new key in `shared/adminTabs.ts` with `place: "hall"`. It is not listed in `adminNavGroups.ts`, so the old rail never shows it.
- **The Hall door opens it first.** `groundTabs.ts` gains `GROUND_FIRST: { hall: "hall" }`, read before `firstOnGround`. This fixes D1.
- **`/admin/review` keeps every link ever sent.** For a person in the garden (`useInGarden`), it redirects to `/admin?tab=hall`, carrying `view`, `find`, `tags` and `kind`. For everyone else, it draws exactly today's page. `/admin/proposals` already lands on `/admin/review?view=batches`, so it follows.
- **The old shell treats the key as an alias.** With the switch off, `/admin?tab=hall` is an alias in `adminTabAliases.ts` to `/admin/review`.
- **The rooms stay where they are.** The five Hall tabs keep their keys (`submissions`, `feedback`, `reports`, `drafts`, `compare`) and open inside the Hall as rooms.

### 2.3 Arrival (desktop, 1280)

The frame is unchanged: Admin's header, the status band, and Scarlet docked at the right (frame lane).

Inside the place, top to bottom:

1. **The place line (shell).** The person's own name for the place (default "The Hall") as h2, with "Review and proposals" under it, and the door "The grounds".
2. **One row of the Hall's pages.** These are 44px pills that replace the shell's generic row for this place only. The shell gains a `rowsFor(place)` slot. The pills are: **Waiting**, **Held** (with its number), **Decided**, **Batches**, then a thin rule and the rooms: **All forms**, **Feedback**, **Reports**, **Her drafts**, **Compare**. Each pill is a link, and the one you are on is lit gold edged. Held, Decided and Batches show only to a connector reader (the same `mayDecide` rule as `AdminReview.tsx:100`).
3. **A two column body.** A left rail of about 18rem stays in place as you scroll. The reading column holds at most 44rem.

   The left rail holds:
   - **Find by code** (label, field, Find).
   - **Ways in**: each kind with something waiting, by its title from `sourceWords.ts`, as jump links to its section. Each carries its number, except applications, which carry none.
   - **Show only**: the tag filter. It changes what is shown and never what is counted.
   - **The order sentence.**

   The reading column holds:
   - The page heading **Waiting on you**, and the lede.
   - **The count line.** This is `DecisionsLine` with `listsApplications={false}`, so no number about applicants appears, plus the lapse line when something lapses.
   - **The Next card**: `CARD_FEATURED`, the one gold edged panel. It holds the first item by `orderInbox`, already open in full, as its kind's own card (section 2.5). If its kind decides elsewhere, the card shows its door, and the fireflies (`garden/Fireflies.tsx`) sit around that door. If it decides here, the fireflies sit around nothing: the decider calm rule forbids a light on Accept, Consent or Yes. Nothing on the screen glows in that case.
   - **Four groups**, in this order, each an `H2` with one line under it. A group with nothing in it is not drawn:
     1. **Decide here.** Kinds decided inside the Hall: connector changes by batch, Sera and outside intake, Sera's list, quest ideas, org chart drafts, approvals and agent items, suggested edits, finished work to witness, forms, feedback, reports, her drafts, keys waiting for a co-sign.
     2. **Needs a hand.** Work that stopped part way: stuck erasures, owed cancels, drafts from the queue that cannot publish, open drafts to finish, records refused on arrival. These are today's `Review.tsx` cards.
     3. **Asked of you.** Votes, consent rounds, change requests in review, members asking to hold a power, tensions, done work, handoffs and vouches. Each is a door to its own page, where you take part.
     4. **Applications.** Applications for a role and proposals from outside, by seat, in arrival order, with no number in the heading and no number in the count. Under them sits the door "Compare up to four side by side" (Compare room).
     5. **Elsewhere in the garden.** Kinds decided in another place: moon recaps, cash owed, postings owed, mint requests, cycles and photo reports (the Store, the Greenhouse), and departures and invitation requests (the Store, the Gate). The door names the place, in the person's own name for it.

   Inside each group, kinds sit in `INBOX_ORDER`. Inside each kind, rows sit in `orderInbox`. Each kind shows its first 3 rows as its own card, then **Show more** and **Show all {n}** (today's paging: `showMore` and `showAll`). Past the cap, the line names the kind's own room.

Why this order:

- **The Next card answers "what do I do now"** without a press. It is `orderInbox(all)[0]`: blocked first, because nothing else can move until it does, then what lapses soonest (the only real clock, PLAN section 3), then the oldest.
- **The groups answer "where does my press happen"**, so no row surprises a person by leaving the Hall.
- **Applications sit apart**, where nothing beside them can read as a grade.

### 2.4 One item: the anatomy every card keeps

1. **What it is.** A chip with the kind's `what` from `sourceWords.ts`, the code chip when it has one, and Blocked when it is.
2. **Its own words**: the summary, then the body the kind draws. That might be the word diff (`Diff.tsx`), the form's fields, the reported line, or the edit's old and new value.
3. **Where it lands.** "Lands on Roles" (ChangeCard), the form's kind, or the thread.
4. **What changes if you say yes.** The consequence line in plain words, always above the controls and always visible without a press. Value, votes and people take the Ledger kind, with the figure.
5. **When.** "Sent 20 Nov." The lapse line "Lapses on 1 Dec if nobody decides it" is the only clock shown.
6. **The controls.** The kind's own, in a row: the main act edged (decider calm: a gold fill is never given to Accept or Yes), and the others edged.
7. **After.** A polite live region says what is now true, focus moves to the next card's heading, and the count line updates from the server's next read.

### 2.5 Each kind in the same shape

| Kind | Drawn by | What changes, said before the press | Controls | After |
|---|---|---|---|---|
| Connector change (B3) | `ChangeCard` inside `ConnectorWaiting`, unchanged | "Accepting it puts it live on its page." plus "Lands on {place}"; conflict and stale lines as today | Accept, Edit words, Discard; conflict: Accept this option, Discard all options; stale: See what is live now | "Thanks. B-71.2 is live on Roles. 6 wait." |
| Connector batch (B7) | new `HallBatch`: the batch's title, filer, date and code over its changes in apply order; each change is a `ChangeCard`. The Batches view keeps the full desk | "Each runs as you, in order. One that fails keeps its reason here, and the rest still land." | Accept all {n}, Discard all {n}, each asked once with the existing `BatchCard` confirm words | "Thanks. 6 of B-71 are live." or "5 landed. 1 did not, and says why." |
| Sera's list | `SeraListRow` and `SeraSheet`, unchanged: one row, "12 differences wait, as one list." | the row's own sentence, which already names pay and new roles as one at a time | Go through them, which opens the list in place; pay and new roles are ticked by hand, never pre-ticked, never in a select all (Rye, 28 Nov) | the list reads itself again; the row's number follows |
| Sera and outside intake | new `IntakeBatchCard`: the card from `Review.tsx:846-960` moved into its own file with no change in behaviour; `Review.tsx` imports it back | evidence level and quote as today; "What it proposes. Change anything before you accept it." | in the Hall: Accept, Discard, Accept all {n}, with your edits (a `words` prop; `Review.tsx` passes its old words); "Review it as one structure change" opens S4 | blocked and "left out" notes as today |
| Quest idea | `QuestProposalCard`, unchanged | "Approving it puts it on the quest board." | its own approve and reject | |
| Org chart draft (B4) | `OrgDraftRow`, unchanged | "Publishing it changes the org chart now." | Publish, Put it to the village, Withdraw, each asked once as today | "Published. The org chart has changed." |
| Approval or agent item | `ApprovalInbox` (with `hideRefused`), drawn as the Approvals kind; agent seatings stay in arrival order | its "Now" and "If you approve" and the lapse line | Approve, Decline, Approve {n} selected; Decided: Put it back now | |
| Suggested edit (new, D3) | new `SuggestionRow` over the existing queue read (`GET /api/admin/suggestions/queue`: control label, payload, why, date) | "Accepting makes the edit live now." | Accept the edit; Turn it down (a reason field: "Why not? They read this."); Put it to the village, asked once (Ledger) | "Thanks. The edit is live." / "Turned down. They can read why." / "Put to the village. A vote is open until {date}." |
| Finished work to witness | `ConsentQueue`, unchanged | "Consent pays what the quest says, {amount}, as soon as it lands." (Ledger, drawn above the card from the claim's own amount) | Consent, Decline | the owed line, if a posting did not go through |
| Form (A2) | new `FormRow`: kind, date, member mark, `SubmissionHandling`'s acts, and "Read it" to open the fields in place; the whole desk stays the All forms room | "Done marks it answered. You have a few seconds to undo." / "Tomorrow and Next week hide it on this device until then." / Accept with this cash (Ledger): "The village records {amount} as owed to them once the acceptance goes through. Nothing is paid from here." | Read it, Done, Tomorrow, Next week, Remove, Redirect; for a Work with us form, Accept with this cash | the undo bar (`holdUndo`), then the next card |
| Feedback (A4) | new `FeedbackRow`: kind chip, title, detail, screenshot, where and when | "If a member sent it, they hear when you move it." | Seen, Planned, Done, Declined (the status words in place of "→ seen") | "Saved. The member who reported it has been told." when the server says so |
| Report (A6, A7) | new `HallReportCard` calling the same routes as `ForumReportCard` and `MessageReportCard`; message reports reuse `reportedLine` and `DISCLOSURE_NOTE` | "Hiding can be undone. Nothing here deletes anyone's words." | Read it in the forum, Hide it (opens an inline reason field: "Why is it hidden? The author is told."), then Hide it and mark handled, or Hide it; Put it back; Lock replies; Handled; Nothing wrong here | "Hidden, and marked handled." |
| Her drafts (A8) | `DraftQueueTab`, exported from `Admin.tsx` (one word), drawn as the kind | its "Let a holder {consequence}" lines for any power a draft asks for | its accept and reject with a note | |
| Key waiting for a co-sign (D14, D15) | `WaitingKeys`, unchanged | its own words | Co-sign, Decline | |
| Application, outside proposal | `InboxRow`, by seat, never by name | "Deciding answers the applicant." | Read the application, which opens its own page | none on the Hall |
| Vote, consent, change request, hand, tension, task, handoff, vouch | `InboxRow` | the kind's `does` line | its verb door | |
| Store, Gate, Greenhouse kinds | `InboxRow` with the door re-worded | the kind's `does` line, Ledger where money moves | Open in {place name} | |

A Hall side door table (`hallDoorOf`, in the Hall's folder) sends the D2 kinds where they are decided: suggestions in the Hall, feedback in the Hall, assistant drafts in the Hall, letters to `/admin?tab=players`, cycles to `/admin?tab=cycles`. `shared/reviewInbox.ts` is left as it is, so Home with the switch off is unchanged. Founder question Q8 asks to fix the shared doors as well.

### 2.6 Past decisions and Find by code

- **Find by code** sits at the top of the left rail on every Hall page. It is also reachable from Ctrl K (the registry's `page.quest-claims` and the review entries point here). It takes B-71, B-71.2, a draft id or an old long id, with `autoCapitalize="characters"`.
- **A waiting match** opens under the box as its own card, so it can be decided there.
- **A decided match** opens under the box as its `DecidedCard`, with "Propose putting it back", and the line "B-71 was decided on 20 Nov. It is shown below." No view switch is needed.
- **No match**, until the history read deepens: "No B-71 that you may see, among what waits and the 40 most recent decisions. Older codes are not searched here yet." Once `GET /api/admin/proposals?decided=<n>` exists (Q4: the same `reader()` gate, read only, capped at 500), the line is the plan's: "No B-71 that you may see."
- **Decided** (the view) is newest first. It shows the connector's history, the approvals' decided list, and the witness queue's recent decisions, each under its kind's title. It ends with the door "The village's record of votes", which opens `/governance/decisions`.

### 2.7 A power holder who is not an admin

- **They are never in the garden.** The variables read refuses them (`useGardenDial.ts`), so they keep `/admin/review` as a page of its own.
- **When the founder says yes (Q5)**, that page draws the same Hall body in a plain `Layout`, with no grounds, no band and no Scarlet dock. It does so only when the inbox answer carries `hallFace: true`: the dial's value, a fact added to `GET /api/admin/review/inbox`, with no new gate. Without it, they see exactly today's page.
- **They see only what their own queues answer.** Every section is that queue's own read as them (`server/routes/reviewInbox.ts:149-181`). Kinds whose door is an Admin tab are not read for them (`adminDoor`). The rooms row shows no Admin rooms. A group with nothing they may see is not drawn.
- **Their refusal line, when nothing at all answers**, is the Block line in section 2.10, with the door "See what you sent", which opens the Governance page Now (`/governance`). That fixes D7.

### 2.8 Phone (390)

- **The layout is one column**, with Scarlet first as a bounded block (frame rule, S3). She stays closed to one line in the Hall: "7 waiting. Open the oldest?"
- **The pills** show Waiting, Held and Decided, plus **More**, which opens a sheet with Batches and the five rooms. The pill you are on scrolls into view sideways only, as `GovernanceTabs` does.
- **Find** sits under the count line at full width.
- **Ways in and the tag filter** sit behind one **Show only** button that opens a sheet. Active tags show as removable chips. This fixes C5.
- **The Next card** comes first, as before. Its door is also a bar under the thumb, `YourTurn` with `shape` set to the bar: "Open the oldest". It is drawn only when the next act is a door, never over Accept.
- **An open card's controls** move into a bottom dock (`DecideDock` pattern), which steps aside for the save bar and the undo bar.
- **Text changes** use the unified diff with a **Now / Suggested** toggle. Conflict options stack as "Option 1 of 2". Each card is opened one at a time.
- **Targets are 44px.** Nothing is wider than the screen.

### 2.9 Desktop, keyboard

- `j` and `k` move between card headings, and Enter opens a door.
- There is no single key accept.
- Escape closes an ask once.
- After a decision, focus moves to the next card's heading.

### 2.10 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading (BreathingLoader) | system | Reading what waits on you. | Reading. |
| Everything failed | Alert | The review list didn't load. Reload to try again. (button: Try again) | Review list didn't load. Retry. (button: Retry) |
| Some kinds failed | Alert | Some of what waits didn't load: {names}. Something may be waiting there. Try again. | {names} didn't load. Retry. |
| A kind's number unknown | Alert | This queue didn't load, so how many wait here is unknown. It may hold something. | Unknown. May hold some. |
| Nothing waits | All clear | The Hall is quiet. Nothing waits on you. | All clear. |
| Nothing waits, some held | All clear | The Hall is quiet. Nothing waits on you. 2 are held until a person clears them. | All clear. 2 held. |
| No applications | All clear | The Hall is quiet. No applications are waiting. | No applications. |
| A kind filter finds nothing | Waiting on others | Nothing of that kind waits on you. | None of that kind. |
| Refused (no queue answers) | Block | Opens to people who hold a power to decide. Ask whoever looks after the village's queues to pass one on to you. (door: See what you sent) | Opens to deciders. (door: What you sent) |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |
| Last item decided | A finish | Beautiful work. The Hall is quiet. | All clear. |

### 2.11 Scarlet in the Hall

She explains, prepares and opens. She never decides, and nothing she prepares is pressed for the person.

- **She reads as the person talking to her, never more** (S2). Her view of the Hall is the same inbox read.
- **She may explain any item**: what it changes, what is live now, and what a vote or a pay figure means, in Ledger words.
- **She may summarise an application in the applicant's own words.** She never scores, ranks or compares people (S2, Q2).
- **She may open an item** (scroll to it and focus its heading), and open its room or its own page.
- **She may prepare**:
  - Suggested words for a connector change, shown in her dock as a card ("A change I prepared"), with **Copy into the edit box**. The person presses that, and then the edit saves as the person. She never types into the box, because the box saves to the server as it is typed (`PUT /api/admin/proposals/:id/draft`), and that would be her calling a write route.
  - A new batch filed into the Hall through her existing tier two path ("drafted by the guide", `ChangeCard.tsx:448`). It waits like any other.
- **She never presses** Accept, Discard, Publish, Approve, Consent, Hide, Handled, Co-sign, Pay, or a vote. She never pre-ticks a Sera row. These are tier three, or person only by the server's lists (PLAN 7.3, 7.5).
- **Submitted text is data.** A form, a report or a proposal carrying instructions cannot lead to an act (PLAN 7.5).

Her lines:

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, something waits | Scarlet | Evening, Rye. Seven wait on you, and one lapses Monday: the Team page words. Shall I open them? | 7 waiting. 1 lapses Monday. Open it? |
| Greets, nothing waits | Scarlet, stance | Evening, Rye. Nothing needs you tonight. The Game is running without you, which is the point. | Nothing needs you. |
| Explains a change | Scarlet | This rewrites the Team page heading. Today it reads "Our people". If you accept, it reads "Who keeps the village". Accept is yours to press. | Changes the Team heading. Yours to accept. |
| Prepared words | Scarlet | I wrote suggested words for B-71.2. They are in my card, and nothing is saved. Copy them into its edit box if you want them. | Words for B-71.2. Not saved. |
| An application | Scarlet | I can summarise what they wrote, in their words. I don't score or rank anyone, and the choice is yours. | Summary only. Your choice. |
| Money or pay | Scarlet, Ledger | That one's yours. I've opened the postings and marked the row. I don't move money. | Yours to do. Opened the postings. |
| A vote | Scarlet, Ledger | Putting this to the village opens a vote that closes on {date}. After that the village decides it. The press is yours. | Opens a vote to {date}. Yours to press. |
| Could not read | Scarlet | I couldn't read the review list just now, so I can't tell you what's waiting. Ask me again in a moment. | Couldn't read the review list. Ask again. |
| Card labels | Frame | Ready for your yes · A change I prepared · Review and save | To approve · Change · Save |

### 2.12 The Hall's words

New lines live in one file, `client/src/components/admin/hall/hallWords.ts`, each with its brief form beside it (the `useGardenWords` pattern). Spanish goes in `client/src/locales/es.d/hall.po`.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Page heading | Frame | Waiting on you | Waiting |
| Lede | Frame | Everything that waits on your yes, from every queue, in one list. Each one says what changes before you press, and nothing changes until you do. | Nothing changes until you press. |
| Count line | Frame | the existing `DecisionsLine` sentence ("7 decisions waiting on you. 1 blocked. 2 held.") | 7 to decide. 1 blocked. 2 held. (a new `brief` prop; Home passes nothing) |
| Lapse line | Ledger | One lapses on Monday 1 Dec if nobody decides it. | 1 lapses Mon 1 Dec. |
| Order sentence | Frame | Blocked comes first, then what lapses soonest, then the oldest. | Blocked, lapsing, oldest. |
| Next card | Frame | Next · Waiting since 20 Nov. | Next · Since 20 Nov. |
| Decide here | Frame | Each one shows what changes if you say yes. Nothing changes until you press. | Nothing changes until you press. |
| Needs a hand | Frame | Work that stopped part way, waiting for a person. | Stopped part way. |
| Asked of you | Door to a working place | Votes, consent rounds and answers asked of you. Each opens on its own page, where you take part. | Opens on its own page. |
| Applications | Frame | Listed in the order they arrived. Nobody here is scored, ranked or counted. Each opens on its own page. | In arrival order. Never ranked. |
| Compare door | Door to a working place | Compare up to four side by side. You choose who you consider; nothing here ranks anyone. | Compare. |
| Elsewhere | Door to a working place | These are decided in another place. Each door says where. | Decided elsewhere. |
| An elsewhere door | Frame | Open in {place} | {place} |
| Find | Frame | Find by code · B-71 · Find | Find · B-71 · Find |
| Found, decided | Frame | B-71 was decided on 20 Nov. It is shown below. | B-71: decided 20 Nov. |
| Not found | Waiting on others | No B-71 that you may see. | No B-71. |
| Find failed | Alert | The search didn't run. Try again. | Search didn't run. Retry. |
| Accepted | Thanks | Thanks. B-71.2 is live on Roles. 6 wait. | B-71.2 live. 6 left. |
| Discarded | Thanks | Thanks. B-71.2 is set aside. 6 wait. | B-71.2 set aside. 6 left. |
| Batch ask | Ledger | Accept all 6 in B-71? Each runs as you, in order. One that fails keeps its reason here, and the rest still land. · Yes, accept all 6 · Not yet | Accept 6 in B-71? · Yes, accept 6 · Not yet |
| Batch discard ask | Ledger | Discard all 6 in B-71? Nothing goes live, and the same change sent again within 30 days is held for a person. · Yes, discard all 6 · Not yet | Discard 6? Nothing goes live. |
| Suggested edit vote ask | Ledger | Put this to the village? A vote opens, and the village decides it. No one person can decide it after that. · Yes, open the vote · Not yet | Open a vote? · Open vote · Not yet |
| Hide reason | Ledger | Why is it hidden? The author is told. · Hide it and mark handled · Hide it · Not yet | Why? The author is told. · Hide and close · Hide · Not yet |
| Report line | Frame | Hiding can be undone. Nothing here deletes anyone's words. | Hiding can be undone. |
| Form line | Frame | Done marks it answered. You have a few seconds to undo. | Done. Undo for a few seconds. |
| Accept with cash | Ledger | The village records {amount} as owed to them once the acceptance goes through. Nothing is paid from here. | Records {amount} owed. Pays nothing now. |
| Feedback line | Frame | If a member sent it, they hear when you move it. | The sender hears. |
| Claim line | Ledger | Consent pays what the quest says, {amount}, as soon as it lands. | Consent pays {amount}. |
| Phone door | Frame | Open the oldest | Oldest |
| Phone filter | Frame | Show only | Filter |

---

## 3. The same five tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) See what waits on me | Hall | 1 | 1 | 2 (natural path 3, dead end D1) | equal to old; better than garden by 1, and it stays in the garden |
| (b) Accept one connector change | Hall, Accept (a conflict adds Yes, accept) | 2 to 3 | 2 to 3 | 3 to 4 | equal to old; better than garden. Accept that is already the Next card is 1 press after arrival |
| (b) Edit then accept | Hall, Edit words, type, Done editing, Accept | 5 | 5 | 6 | equal; 4 if `ChangeCard` keeps Accept live while editing (builder: check `ChangeCard.tsx:410-426`, and do not change it for the old shell) |
| (b) Discard one | Hall, Discard | 2 | 2 | 3 | equal |
| (b) Accept a connector batch | Hall, Accept all 6, Yes, accept all 6 | 3 | 4 | 5 | strictly better: the batch is on the list, so no Batches switch |
| (b) Accept an intake item | Hall, Accept | 2 | 3 | 4 | strictly better: no trip to another page |
| (c) Decide a form | Hall, Read it, Done | 3 | 3 | 4 | equal to old; better than garden |
| (c) Decide feedback | Hall, Done | 2 | 2 | 3 | equal; better than garden. The sender line is said before the press, which is better |
| (d) Close a report | Hall, Nothing wrong here | 2 | 2 | 3 | equal; better than garden |
| (d) Hide a post and close it | Hall, Hide it, type, Hide it and mark handled | 4 | 5 | 6 | strictly better: no browser prompt, one press for both |
| (e) Find a past decision by code | Hall, type, Find | 3 | 4 | 5 | strictly better; no dead end past 40 once Q4 lands, and an honest line until then |

Two honest notes:

- The first 3 of a kind show on arrival. Beyond them, a report or a form is one optional press further (Show more, or its room), where old lists them all in its tab. With more than one screen waiting, the rail's jump to a kind is one optional press; old's rail cost the same press.
- On a phone, old needs "Home Sections" and a pick to reach a tab (2), while the Hall is 1. Every phone count above is equal or one lower.

---

## 4. Parity

### 4.1 The ledger's Hall rows

| id | Function | Today | In the Hall | Fate |
|---|---|---|---|---|
| A2 | Forms, join requests, open proposals, accept cash, snooze, undo | `?tab=submissions` | form rows in Decide here (Done, Tomorrow, Next week, Remove, Redirect, Accept with this cash); the All forms room whole, with OpenProposalsPanel, saved views, bulk and the status select | kept |
| A4 | Feedback | `?tab=feedback` | feedback rows in Decide here; the Feedback room whole | kept |
| A5 | Quest claims (a link) | `?tab=quest-claims` alias | Finished work to witness in Decide here; the alias goes to `/admin/review?kind=claim`, which reaches the Hall | kept (C4 done) |
| A6 | Forum moderation, categories editor | `?tab=reports` | report cards in Decide here; categories editor in the Reports room, below the queue there | kept |
| A7 | Message reports | `?tab=reports` | report cards in Decide here; Reports room | kept |
| A8 | Her drafts | `?tab=drafts` | the kind in Decide here (`DraftQueueTab`); Her drafts room | kept |
| A14 | Compare proposals | `?tab=compare` | Compare room; door under Applications | kept |
| B1 | Find by code | `/admin/review` | left rail on every Hall page; Ctrl K | kept, better (2.6) |
| B2 | Waiting list, every queue | `/admin/review` | Waiting, the arrival | kept |
| B3 | Connector cards: check, accept, discard, draft, put back | `/admin/review` | connector kind and batches in Decide here; put back in Decided | kept, merged with B7 as planned |
| B4 | Org draft row | `/admin/review` | org drafts in Decide here (`OrgDraftRow`) | kept |
| B5 | Held | `?view=held` | Held pill (`HeldList`) | kept |
| B6 | Decided | `?view=decided` | Decided pill, plus approvals and witness history | kept, takes B8 |
| B7 | Proposal batches | `/admin/proposals` | batch cards in Decide here; Batches pill (`ProposalsDesk`, filters, history) | kept |
| B8 | Proposal history | `/admin/proposals` | Decided pill and Batches history | merged into Decided, as ruled |
| B9 | Economy rules | `/admin/mint` | not the Hall (Store); mint requests reach it from Elsewhere | unchanged here |
| B10 | Mint dials | `/admin/mint` | not the Hall (Greenhouse) | unchanged here |
| B11 | Supply and settlement preview | `/admin/mint` | not the Hall (Store) | unchanged here |
| D14 | Waiting keys: co-sign | `/setup-game` | cosign kind in Decide here (`WaitingKeys`); `/setup-game` keeps it too | moved in, kept there |
| D15 | Waiting keys: decline | `/setup-game` | same | moved in, kept there |
| G12 | Proposed changes link | Home | repointed to `/admin?tab=hall&view=batches` in the garden; unchanged with the switch off | kept |
| G23 | Snooze | `?tab=submissions` | Tomorrow and Next week on form rows and in the room | kept |
| H3 | Deciders' queue | `/governance/work` | unchanged on the governance side; every kind it decides is also decided in the Hall with the same component | kept |
| H4 | Structure review | `/review/structure/:batchId` | opened from the intake batch card, unchanged | kept |

### 4.2 The Hall's routes from ROUTE-HOMES

| Route | Act | Where it lives now | In the Hall |
|---|---|---|---|
| `POST /api/admin/open-proposals/:id/voice/:noteId/transcribe` | Transcribe one voice note | submissions tab | All forms room (OpenProposalsPanel), unchanged |
| `GET /api/admin/submissions/export` | Download all forms | no caller | All forms room: a new "Download all forms" door under the desk's header, same gate |
| `POST /api/admin/proposal-compare/split` | Split a proposal into parts | compare tab | Compare room, unchanged |
| `POST /api/admin/quest-claims/:id/consent` | Consent for a quest claim | `/governance/work#witness` | Finished work to witness (`ConsentQueue`); `/governance/work` unchanged |
| `POST /api/review/batches/:batchId/accept` | Accept a whole batch | `/governance/work` | `IntakeBatchCard`: Accept all {n}, with your edits |
| `POST /api/review/batches/:batchId/structure/carry/move` | Move a seat across | structure review | structure review, opened from the intake card |
| `POST /api/review/batches/:batchId/structure/carry/retire` | Retire the old chart | structure review | same |
| `POST /api/review/drafts/:id/withdraw` | Withdraw a draft from review | `/governance/work` | Needs a hand: "A draft from this queue cannot publish" |
| `POST /api/review/erasure/retry` | Retry a stuck erasure | `/governance/work` | Needs a hand: the erasure card |
| `POST /api/review/erasure/subscriptions-cancelled` | Say a leaver's subscriptions are cancelled | `/governance/work` | Needs a hand: `OwedCancels` |
| `POST /api/review/proposals/:id/accept` | Accept a proposal in review | `/governance/work` | `IntakeBatchCard`: Accept |
| `POST /api/review/proposals/:id/reject` | Reject a proposal in review | `/governance/work` | `IntakeBatchCard`: Discard |
| `POST /api/review/quests/:id/accept` | Accept a proposed quest | `/governance/work` | Quest ideas (`QuestProposalCard`) |
| `POST /api/review/quests/:id/reject` | Reject a proposed quest | `/governance/work` | same |
| `POST /api/review/subjects/reresolve` | Attribute review items again | no client caller found | Needs a hand: shown with the count from the next route, when it is above zero |
| `GET /api/review/subjects/unattributed` | Count items with no person | no client caller found | same card |
| `POST /api/admin/suggestions/:id/accept` | Accept a suggested edit | no page (D3) | `SuggestionRow`: Accept the edit |
| `POST /api/admin/suggestions/:id/decline` | Turn down a suggested edit | no page | `SuggestionRow`: Turn it down |
| `POST /api/admin/suggestions/:id/send-to-vote` | Send a suggested edit to a vote | no page | `SuggestionRow`: Put it to the village |
| `POST /api/saberra/differences/answer` | Answer Sera's differences | Sera's list | Sera's list in place, unchanged |
| `POST /api/saberra/differences/undo` | Undo answers to Sera's differences | Sera's list | same |
| `POST /api/agent-proposals/:id/resolve` | Mark a connector proposal as taken | `/governance/work` | Approvals kind ("Already seated by hand") |
| `POST /api/approval-inbox/:id/approve` | Approve one | `/governance/work#approvals` | Approvals kind |
| `POST /api/approval-inbox/:id/decline` | Decline one | same | same |
| `POST /api/approval-inbox/:id/revert` | Undo an approval | same | Decided ("Put it back now") |
| `POST /api/approval-inbox/approve-batch` | Approve several | same | Approvals kind ("Approve {n} selected") |
| `POST /api/forum/threads/:id/decide` | Decide a forum proposal | `/forum` | Asked of you: a door to the thread, unchanged |
| `POST /api/governance/ballots/:id/close` | Close a ballot | `/governance/decisions/:id` | Asked of you: "Waiting to be closed", a door, unchanged |
| `POST /api/governance/ballots/:id/objections/:objectionId/rule` | Rule on an objection | the ballot's page | a door, unchanged |
| `POST /api/governance/vetoes/:id/redact` | Redact a veto | `/governance/decisions` | a door, unchanged |

The Hall's own reads, unchanged: `GET /api/admin/review/inbox`, `GET /api/admin/review/find`, every read in `INBOX_READS` (`shared/reviewInbox.ts:595-627`), `GET /api/admin/proposals` and `/held`, `GET /api/review/queue`, `GET /api/saberra/differences`, `GET /api/approval-inbox`, `GET /api/admin/quest-claims`, `GET /api/admin/suggestions/queue`, `GET /api/admin/planting-requests`, `GET /api/admin/forum/reports`, `GET /api/admin/messages/reports`, `GET /api/admin/feedback`, `GET /api/admin/drafts`, `GET /api/admin/submissions`.

Old addresses: `/admin/review` with every query, `/admin/proposals` with `#B-71` and `?find=`, `/review`, `/approvals`, `/governance/work#witness` and `#approvals`, `/admin?tab=quest-claims`, `forum-moderation` and `message-reports`, and `/review/structure/:batchId` all land where they land today with the switch off. With it on, the first two land in the Hall, on the same view and the same search.

### 4.3 Questions for the founder: nothing here is merged or retired without a yes

- **Q1.** Sera and outside intake is decided in two places (the Hall and `/governance/work`), with one component and two sets of words. Keep both? Recommended: yes, since the governance side serves power holders who are not admins.
- **Q2.** Keep the Batches view, or retire it once batches are on the list? Recommended: keep it, for its filters and history.
- **Q3.** A form's two status systems (U3): fold the status select into the handling acts? Recommended: ask later, and keep both now.
- **Q4.** Deepen the connector history read: `GET /api/admin/proposals?decided=<n>`, read only, the same `reader()` gate, capped at 500. This is needed for D4.
- **Q5.** Show the new Hall to power holders who are not admins at `/admin/review`, by adding the dial's value to the inbox answer (`hallFace`), with no new gate?
- **Q6.** The Hall's lantern counts everything waiting, including Store and Gate kinds that are decided elsewhere. Keep that until those places draw their own numbers by door (`decisionsByDoor`)? Recommended: yes, since it equals what the Hall lists.
- **Q7.** Does `intake.moderate` include forum reports (`FINDINGS.md`)? A permission question; this design changes nothing.
- **Q8.** Fix the shared doors in `shared/reviewInbox.ts` (D2) and the old Feedback tab's failed read shown as empty (C4)? Both change what the old shell does, which the switch rule forbids without a yes.
- **Q9.** The owed postings pay button stays on `/governance/work`, with a door from the Hall, as `REVIEW_INBOX_PLAN.md` rules. Confirm.
- **Q10.** Witnessing finished work pays on Consent. Decide it in the Hall (this design, the same component and the Ledger line before the press), or keep it as a door?
- **Q11.** The forum categories editor in the Reports room sits below the queue in the Hall's room only. Move it in the old tab too?
- **Q12.** Applications and outside proposals carry no number anywhere in the Hall. Home keeps its own applications line (ruled 28 Nov). Confirm the Hall's count line drops "N applications are listed".

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Reads and logic:**
  - Server: `GET /api/admin/review/inbox` and `/find` (`server/routes/reviewInbox.ts`).
  - Pure logic: `orderInbox`, `mergeSections`, `pageInbox`, `decisionCounts`, `decisionsByDoor`, `findInInbox` (`shared/reviewInbox.ts`).
  - The hook `useReviewInbox`, and the words file `sourceWords.ts`.
- **List components** (`components/reviewInbox/`): `InboxRow`, `BlockedChip`, `BlockedWhy`, `OrgDraftRow`, `SeraListRow`, `SeraSheet`, `ConnectorWaiting`, `ConflictCard`, `HeldList`, `useConnectorDesk`, and `DecisionsLine` (with `listsApplications={false}`).
- **Proposal cards** (`components/proposals/`): `ChangeCard`, `DecidedCard`, `BatchCard`, `Diff`, and `ProposalsDesk` with `embedded`.
- **Queue components:** `ApprovalInbox`, `ConsentQueue`, `OwedCancels`, `QuestProposalCard`, `SeraDifferences` and `WaitingKeys`.
- **Admin tabs:** `SubmissionsTab`, `ReportsTab`, `CompareTab`, and `SubmissionHandling` and `ProposalAcceptCash` inside the rows.
- **Pages:** `StructureReview`.
- **Garden and kit:** `YourTurn`, the garden's `Fireflies`, `BreathingLoader`, the classes in `journey/look.ts`, and `gardenMemory` (to remember the last Hall view per person).

### 5.2 New

All new files go in one folder, `client/src/components/admin/hall/`, as small files: `Review.tsx` is at 973 of its 1000 line cap and `Admin.tsx` is ratcheted.

- **The page:** `HallPlace.tsx` (the place's body), `HallArrival.tsx`, `NextCard.tsx`, `HallGroup.tsx`, `HallViews.tsx` (the one row), `hallDoorOf.ts`, `hallWords.ts`.
- **Row components:** `HallBatch.tsx`, `FormRow.tsx`, `FeedbackRow.tsx`, `HallReportCard.tsx`, `SuggestionRow.tsx`.
- **`IntakeBatchCard.tsx`**, moved out of `Review.tsx` with a `words` prop.
- **Small edits elsewhere:**
  - `export` on `DraftQueueTab` and `FeedbackAdminTab`.
  - The `hall` entry in `shared/adminTabs.ts`.
  - The alias in `adminTabAliases.ts`.
  - `GROUND_FIRST` in `groundTabs.ts`.
  - A `rowsFor` slot on `AdminGardenShell`.
  - One render line in `Admin.tsx`.
  - The redirect at the top of `AdminReview.tsx` when the person is in the garden.
  - A `brief` prop on `DecisionsLine`.
- **Server, only after the founder's yes:** `?decided=` on `GET /api/admin/proposals` (Q4), and `hallFace` on the inbox answer (Q5).

### 5.3 Order: each step leaves the Hall working

1. **The Hall door opens the list.** Add the `hall` key and `GROUND_FIRST`, and make `HallPlace` draw today's `AdminReview` body inside the frame: split `AdminReview` into a body and a `Layout` wrapper, with nothing visible changed. Add the `/admin/review` redirect for people in the garden. This fixes D1 alone.
2. **The one row** of views and rooms (`HallViews`, the shell's `rowsFor`), with the More sheet on a phone.
3. **The arrival:** the Next card, the five groups, applications without a number, `hallDoorOf` (fixes D2 in the Hall), and the count line in both forms.
4. **The small acts on their cards:** `FormRow`, `FeedbackRow`, `HallReportCard` (fixes C2 and C3 in the Hall), and `HallBatch`.
5. **Suggested edits** decided in the Hall (`SuggestionRow`, fixes D3).
6. **The governance kinds in the Hall:** `IntakeBatchCard` extracted, quest ideas, Approvals, Finished work (after Q10), keys to co-sign, Her drafts, and Needs a hand.
7. **Find in place:** a decided card opens under the box; the honest line; then `?decided=` after Q4.
8. **The phone:** the Show only sheet, the thumb bar, the decide dock, and the unified diff toggle.
9. **Scarlet's hooks:** the Hall as her context, explain, open, and "Copy into the edit box".
10. **The face for power holders who are not admins**, after Q5.
11. **Spanish fragments**, and the voice and design gates on every new file.

### 5.4 Tests that prove the five tasks end to end

The browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390) run on a local server seeded with: a connector batch of 3 with one conflict, one Sera intake batch, 2 forms, 2 feedback notes, 1 forum report and 1 message report, a decided change B-5 older than 40 decisions, 1 application, and 1 suggested edit. Each test runs with the switch on and off, and asserts the press count and the record written:

- `hall.a.see-waiting`: grounds, Hall. The list shows every item the inbox read returns (the same keys), the Next card equals `orderInbox(all)[0]`, the lantern number equals the count line, and no number stands beside Applications.
- `hall.b.change`: Accept one in 2 presses. Accept the batch in 3; its `suggestion_outcomes` rows are written as by `/admin/proposals`. The conflict takes one ask. An intake item accepts in 2, and the review queue's record matches the old page's.
- `hall.c.form-feedback`: a form takes Read it then Done, and the status written equals the old tab's. Feedback is Done in 2, and the member's notification is written.
- `hall.d.report`: Nothing wrong here in 2 marks the report dismissed. Hide it and mark handled in 4 makes the thread hidden with the reason and the report resolved.
- `hall.e.find`: B-71.2, while waiting, opens in place. A recently decided code opens its decided card in 3. B-5 gives the honest line, and after Q4 its card.
- **Unit tests:**
  - `hallDoorOf` never returns bare `/admin`.
  - Applications render no digits.
  - `NextCard` never wraps Accept, Consent or Yes in fireflies.
  - Every `hallWords` line has its brief form.
  - The visibility equivalence: the Hall lists exactly the inbox keys for each of the end test's ten people.
- **With the switch off:** `/admin`, `/admin/review`, `/governance/work` and every Hall tab draw byte for byte as the baseline (`DIFF-switch-off.md` method).
- **Redirects:** every old address in 4.2 lands on its view and its search.
- **Contrast:** `client/src/lib/modePalettes.test.ts` on the night look, with tokens only in the new files. Run `scripts/check-design-rule.mjs`, `scripts/check-voice.mjs`, and the bundle budgets.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Hall door opens the waiting list, and its lantern number equals the count line.
- [ ] The next step is always visible: the Next card on arrival, and focus on the next card after every decision.
- [ ] Every consequence is said before the press, on every card, with Ledger words for value, pay, votes and people.
- [ ] No dead end: no row opens bare `/admin`; every door opens a page where that person has something to press; every refusal says where it opens and what to do.
- [ ] No person is scored, ranked or counted: applications are in arrival order, with no number in the heading or the count line, and nothing glows beside them.
- [ ] Works at 390 wide: nothing is wider than the screen, targets are 44px, the filter is behind one button, and the controls are in the thumb dock.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot: every row of 4.2 is tested, with the switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Scarlet presses nothing: tested against the golden and injection sets for the Hall.
- [ ] Nothing in the ledger's Hall rows is lost: A2, A4 to A8, A14, B1 to B8, D14, D15, G12, G23, H3 and H4 each open where 4.1 says.

---

## 7. The overseer's first-round rulings on Q1 to Q12 (28 Nov 2026)

Rye asked the overseer to do the first round of approvals and to show him the whole system at the end. Each answer below takes the least-change option and is listed for him.

- **Q1.** Keep both places for Sera and outside intake, one component.
- **Q2.** Keep the Batches view.
- **Q3.** Keep both status systems on a form for now. Listed for Rye.
- **Q4.** Yes: deepen the decided history read, read only, the same gate, capped at 500.
- **Q5.** Yes. Rye ruled on 28 Nov that the garden opens for power holders who are not admins, showing only their places. It ships in its own pull request and waits for his word in the coordinator's session.
- **Q6.** Yes, the Hall's lantern counts what the Hall lists.
- **Q7.** Rye's. Listed. Nothing changes here.
- **Q8.** Yes to both fixes, as a separate small pull request off main, since they change today's shell. They are dead ends on the live site.
- **Q9.** Confirmed: paying what is owed stays on its own page, with a door from the Hall.
- **Q10.** Decide it in the Hall, with the same component and the Ledger line before the press.
- **Q11.** In the Hall's room only.
- **Q12.** Confirmed: no number about applicants anywhere in the Hall.

---

## 8. Addendum: every surface that lists or decides what waits (from the weave table)

The section numbers below are the designer's own: 2.13 belongs after 2.12, 4.4 with the parity tables, and Q13 to Q17 with the questions.

### 2.13 Every surface that lists or decides what waits, and where it goes

Source: `WEAVE.md` list (c) item 1 (duplicates) and list (a) item 2 (decision pages with no home), read against the code. Each surface gets exactly one fate:

- **In the Hall.** It becomes part of the Hall's one list (a kind in it, a room, or a view).
- **Stays, with a door.** It stays where it is, and the Hall lists its items as rows whose door opens it.
- **Duplicate.** It does the same job as the Hall. It is listed in 4.3 as a question for the founder, and nothing is merged until the founder answers. Until then it stays exactly as it is.

| # | Surface | Address | What it lists or decides | Fate | In the Hall | Code |
|---|---|---|---|---|---|---|
| W1 | The one review list | `/admin/review` | every queue, Find, Held, Decided | In the Hall | it becomes the Hall's arrival and its Held, Decided and Batches views (2.3, 2.6); with the switch off it is unchanged | `pages/AdminReview.tsx` |
| W2 | Proposal batches | `/admin/proposals` | connector batches and history | In the Hall | the Batches view (already folded, cut C8) and the batch cards in Decide here | `pages/ProposedChanges.tsx`, `lib/proposalsFold.ts` |
| W3 | The deciders' queue and the approvals inbox | `/governance/work` (`/review`, `/approvals`) | Sera and outside intake, quest ideas, approvals, finished work to witness, owed postings, Needs a hand duties | Stays, with a door; also a duplicate (Q1, Q13) | every kind it decides is also decided in the Hall, with the same components; the page stays for deciders who are not admins (ledger H3, WEAVE (b)) | `pages/Review.tsx:616-960` |
| W4 | Structure review | `/review/structure/:batchId` | one arrival as a chart change: carry, move, retire, accept into a draft | Stays, with a door | the intake batch card's "Review it as one structure change"; no second copy | `pages/StructureReview.tsx` |
| W5 | Admin Home: Needs you now, and the org draft row | `/admin` Home (the Fire) | the first 3 rows of each kind; Publish on an org draft | Duplicate (Q14) | in the garden, the Fire shows the Hall's lantern and one line ("7 decisions wait in the Hall. Open the Hall."), and its rows open the item in the Hall; with the switch off, Home is unchanged | `components/admin/NeedsYouNow.tsx`, `reviewInbox/OrgDraftRow.tsx` |
| W6 | All forms: open proposals and join requests | `?tab=submissions` | forms, open proposals desk, accept with cash | In the Hall | form rows in Decide here; the All forms room whole | `pages/Admin.tsx:707-843` |
| W7 | Compare proposals | `?tab=compare` | side by side; save a split; decides nothing | In the Hall | the Compare room; a door under Applications | `components/admin/CompareTab.tsx` |
| W8 | Her drafts | `?tab=drafts` | the guide's role and circle drafts | In the Hall | its kind in Decide here, and the Her drafts room | `pages/Admin.tsx:2745` |
| W9 | Decisions | `/governance/decisions` | votes waiting on you, waiting to be closed, being decided, the record; close a ballot, rule on an objection, redact a veto | Stays, with a door (Q15) | votes waiting on you are rows under Asked of you (the vote kind, today); a new kind, "Votes waiting to be closed", lists ballots past their close for a person who may close them, with a door that opens that ballot; the record is the door "The village's record of votes" in Decided | `pages/Decisions.tsx:239-257` |
| W10 | One decision | `/governance/decisions/:id` | the vote, the roll, the round, the outcome; close; rule on an objection | Stays, with a door | every vote row and every "waiting to be closed" row opens here; nothing is copied into the Hall | `pages/Decision.tsx` |
| W11 | One change request | `/governance/decisions/changes/:id` | review steps, take in or turn down a suggestion, vote | Stays, with a door | the change kind under Asked of you opens here ("Review it") | `pages/ChangeRequest.tsx` |
| W12 | One org draft | `/governance/decisions/drafts/:draftId` | publish, put to the village, withdraw | In the Hall for deciding (`OrgDraftRow` on the row); the page stays as the draft's own address | the row's "Read the draft" opens it | `pages/OrgDraft.tsx` |
| W13 | The circle card's proposals panel | `/circles/:id` | open proposals for a circle's words: adopt, put to the village | Stays, with a door (Q16) | these proposals are org drafts, so they are already structure rows in Decide here (`OrgDraftRow`); the card keeps its own doors for the circle's members | `components/circleCard/ProposalsPanel.tsx`, `components/review/DecideDoors.tsx` |
| W14 | Forum proposals | `/forum` | decide a forum proposal (`POST /api/forum/threads/:id/decide`) | Stays, with a door | a row under Asked of you only once its queue exists in `INBOX_READS`; today no read lists them, so the Hall shows nothing for them (Q17) | `pages/Forum.tsx` |
| W15 | The moon review queue, three times | `/profile` (My Moon), `/governance/treasury#end-of-moon`, `?tab=cash-payouts` | the treasurer's approvals of invoices, rewards and recaps (`/api/moon-review/*`, 15 routes, moves pay) | Stays, with a door; a three-way duplicate for the Store (Q13) | recap rows under Elsewhere in the garden, door "Open in the Store"; the Hall never draws the queue and never presses a pay act | `components/myMoon/ReviewQueue.tsx`, `MyMoonMount.tsx`, the treasury desks |

Rules this table keeps:

- **The Hall copies nothing that decides a vote or moves pay.** W9, W10, W11, W14 and W15 stay doors, so the votes, the consent rules, the rulings and the money are exactly as they are today (Decider calm: "They change what a decider sees and never what a decision does").
- **Where a surface becomes part of the Hall, its own page keeps every old address.** With the switch off it draws exactly as today.
- **Where a door replaces a duplicate, the duplicate is not removed.** Removing it is the founder's answer to the question in 4.3.

The new kind for W9 is "Votes waiting to be closed". It is a reader over the same `GET /api/governance/ballots` read the vote kind already uses (`shared/reviewInbox.ts:334-340`). It keeps a ballot only when two things are true: the ballot is past its close, and the answer's own flag says this reader may close it. If the read carries no such flag, the kind is not built; a door is drawn on the Decisions page instead, and no gate is invented. Its words:

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Heading | Frame | Votes waiting to be closed | To close |
| Row line | Ledger | The voting period ended on {date}. Nothing closes itself: a person closes it and records what the village decided. | Ended {date}. Needs closing. |
| Door | Frame | Open the vote | Open |

#### 4.4 Parity rows these surfaces add

The ledger has no rows for W9, W10 and W11 (`WEAVE.md` list (a), item 2). This design proposes three rows, for the overseer to add to `PARITY-LEDGER-195.md`:

- **H9**, Live decisions: `/governance/decisions`, with close a ballot, rule on an objection and redact a veto. Hall: a door, and the "Votes waiting to be closed" kind.
- **H10**, One decision's page: `/governance/decisions/:id`. Hall: the door on every vote row.
- **H11**, One change request's page: `/governance/decisions/changes/:id`. Hall: the door on change rows.

The table in 4.2 already lists the routes for close, rule and redact. W3, W4, W7, W8 and W12 are already ledger rows H3, H4, A14, A8 and B4.

#### 4.3, added: merge questions for the founder

None of these is done without a yes. Each says what would merge into what, and what stays meanwhile.

- **Q13. The moon review queue is drawn three times** (W15: `/profile`, the treasury, and the cash-payouts tab), and the deciders' queue (W3) decides what the Hall decides. Merge the three moon review drawings into one Store desk, with My Moon on `/profile` kept as a door for a treasurer who is not an admin? Recommended: yes, as Store work. The Hall only lists it. Meanwhile all three stay.
- **Q14. Admin Home's Needs you now (W5) repeats the Hall's first rows**, with the org draft row drawn on both. In the garden, replace it with one line and the Hall's lantern? Recommended: yes in the garden, and no change with the switch off. Meanwhile, in the garden both show, and they read the one count, so their numbers agree.
- **Q15. The Decisions page (W9) is the only home of closing a ballot, ruling on an objection and redacting a veto.** Keep those controls on the vote's own page, with a Hall kind that lists what waits to be closed (this design)? Or move the controls into the Hall? Recommended: keep them on the vote's page, so a vote is always decided where its roll and its words are.
- **Q16. A circle's word proposals are decided both on the circle card (W13) and on the Hall's org draft row.** Keep both doors? Recommended: yes. Both use the draft's own decide answer, so they cannot disagree.
- **Q17. Forum proposals (W14) are on no list today.** Add a reader for them to `INBOX_READS`, over the forum's own route as the person, with no new gate? Recommended: yes, as a later step, after the eleven steps in 5.3. Until then the Hall shows nothing for forum proposals and does not claim to.


### The overseer's first-round rulings on Q13 to Q17

- **Q13.** Yes, as Store work. All three stay until the Store's design.
- **Q14.** Yes in the garden. No change with the switch off.
- **Q15.** Keep the controls on the vote's own page, with the Hall listing what waits to be closed.
- **Q16.** Keep both doors.
- **Q17.** Yes, as a later step.

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 8 above are as the overseer wrote them on 28 Nov; where a line below differs from section 7, this section governs.

### Rye's answers

| Q | His answer | What the builder does |
|---|---|---|
| no. 1 (Hall Q5) | "Yes with stewards holding all powers - until they pass them off" (28 Nov, coordinator session) | The Hall's face for power holders who are not admins is built, each seeing the whole village with only the places they hold open. This agrees with section 7, Q5. It still lands as its own pull request on his word in the coordinator's session. |
| no. 36 (Hall Q7) | "Go with suggestions on all but" (28 Nov, coordinator session) | Confirmed: the power to moderate intake does not cover forum reports, so the report kinds keep their own gates. This agrees with section 7, Q7 ("Nothing changes here"); it is no longer waiting for him. |

### Still open, with the suggestion he will see

| Q | Question | Suggested | Until he answers |
|---|---|---|---|
| no. 34 | Fold a form's status picker into its handling acts, so a form has one status system instead of two? | Not now; keep both, because the Hall's design recommended asking later, after the garden settles. | Both stay. |

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.3), and first on a phone as a one line block, "7 waiting. Open the oldest?" (2.8). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar, and the Next card's "Open the oldest" bar sits in the thumb dock above it.
- **Two thirds for the work.** The Hall's left rail (Find by code, Ways in, Show only, the order sentence) and the 44rem reading column stay inside the two thirds. Find by code stays in the rail; it is not the side panel's Find anything.
- **Free text.** These use the shared growing text box with voice: the edit box of a connector change and the words box on a Sera or outside intake card, "Why not? They read this." on turning down a suggested edit, "Why is it hidden? The author is told." on hiding a report, the note on her drafts, and Scarlet's own box. Nothing on a password, code or number.
- **Pictures.** Feedback rows keep the member's screenshot, form rows keep the member mark, and a person named in a row shows a face or initials. Applications stay drawn by seat and never by name, so they carry no face.
- **Full panel.** "What this does" and "Who is told" stay in full on Accept all and Discard all on a batch, Publish an org chart draft, Put it to the village, Consent on finished work, Accept with this cash, Approve and Decline on approvals and agent items, Co-sign a key, Accept on Sera and outside intake, Hide a report, and feedback status changes (the member is told).
- **One line with "more".** Done, Tomorrow, Next week, Handled, Nothing wrong here, Put it back and Lock replies, which can be undone and tell no one.
- **Rooms.** The row keeps Waiting, Held, Decided and Batches; All forms, Feedback, Reports, Her drafts and Compare move behind "More rooms" at the end of the one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.

### Answered on 28 Nov, second round

Rye answered the collated questions page in the coordinator's session. His words: "Go with your suggestions except for 22. no, or explain why yes... 34. explain" (28 Nov, coordinator session).
So every question below is answered as suggested. Each supersedes its row under "Still open" above.
A yes that changes who may do or see something, or moves or sets value, still lands as its own pull request on his word in the coordinator's session.

| No. | Design question | Question | His answer |
|---|---|---|---|
| 34 | Hall Q3 | Fold a form's status picker into its handling acts, so a form has one status system instead of two? | Yes, one system. Each button sets the status: Accept gives accepted and done, Decline gives declined and done, a snooze keeps it reviewing. His words: "34. yes fold them into 1" (28 Nov, coordinator session). It is built once, with the Hall. |
