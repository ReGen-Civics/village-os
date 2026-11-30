# The Fire: today, as one place

Design only. Written 28 Nov 2026 from `wt-garden-built` at `f48d5b26` (read only), against `docs/DESIGN_RULE.md`, `lanes\VOICE.md` (version 3), `PLAN.md` sections 3, 6, 7 and 10, `WEAVE.md`, `lanes\PARITY-LEDGER-195.md`, `lanes\frame-scarlet\WALK-LIST.md` and `ROUTE-HOMES.md`, the end test (`end-test\FINDINGS.md`, `FINDINGS-garden-a79324b.md`, `TASKS-b23072f.md`), and the four finished designs (`HALL.md`, `GATE.md`, `GREENHOUSE.md`, `TOWER.md`) with their overseer's rulings.

Rules this design keeps: no permission changes and no new server gates; a read a person cannot make today is never made for them by the Fire; nothing moves value from the Fire, and the Fire decides nothing itself (every press opens the thing where it is decided); no person is scored, ranked or counted; lanterns are two-state and mean only "needs you"; with `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: one step is one press or one typed entry. Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` with the start page left on Home. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds.

Names used below for the end test's seeded people (`end-test\FINDINGS.md`): Ada (founder), Bea (second founder), Cal (admin, not a founder), Dee (steward with the Steward Circle's default admin access), Eli (holds `intake.moderate`, no admin access), Fay (Treasury seat: `cash.pay`, `role.pay`, no admin access), Gus (member), Hal (guest), and the signed-out browser.

---

## 1. Today, honestly

### 1.1 Every surface that tells an admin or a holder what needs them or what happened

| # | Surface | Address | Who sees it | Read that feeds it | Code |
|---|---|---|---|---|---|
| F1 | Home's card: a mark ("Waiting", "Needs you", "All clear") and the one count line | `/admin?tab=home` (the start page unless the device switched it) | anyone `hasAdminAccess` lets into Admin | `GET /api/admin/review/inbox` (once for all of Home), and `GET /api/admin/launch` for `blockingOpen` | `components/admin/HomeBase.tsx:47-54` (`needsFrom`), `:76`, `:91-95`, `:145-158`; `reviewInbox/DecisionsLine.tsx` |
| F2 | The glance sentence under "Today", and "All clear for today." | Home | as F1 | the one count plus `GET /api/admin/integrations` | `todayGlance.ts:113-130` (`glanceSentence`); `HomeBase.tsx:133-134`; `AdminFeel.tsx:72-75` (`AllClear`) |
| F3 | "Since your last look" and "Updated 9:40" | Home | as F1 | the one count against the last look kept in this browser (`admin.lastGlance`, with whose it was) | `todayGlance.ts:13,133-161`; `HomeBase.tsx:120-125,136-137` |
| F4 | "This week on this device: 4 handled." | Home | as F1 | a counter in this browser, bumped by the `admin:handled` event | `AdminFeel.tsx:77-86`; `adminFeelState.ts:58-76`; fired only from `SubmissionHandling.tsx` (Done, Remove, Redirect on a form) |
| F5 | "Role applications waiting": the sentence "3 role applications are waiting." and one row each | Home, and again above the Inbox area | as F1 | two reads of its own: `GET /api/admin/open-proposals` and `GET /api/governance/role-applications`; a refused or failed read is an empty list | `RoleApplicationsList.tsx`; `roleApplicationsWaiting.ts:69-104,109-119` |
| F6 | "See how roles are going" | Home | as F1 | none (a door to `/admin/role-progress`) | `HomeBase.tsx:166-175` |
| F7 | Needs you now: each kind by its title and number in brackets, its first 3 rows, "See all {n}", "Open the whole review list", the org chart draft row with Publish | Home | as F1 | the same one inbox read, handed in | `NeedsYouNow.tsx:34,46-135`; `reviewInbox/InboxRow.tsx`, `OrgDraftRow.tsx` |
| F8 | The six areas, and the Inbox area's own list ("All, Requests, Feedback, Sera tasks") | Home | as F1 | the Inbox area reads four more routes itself: `/api/admin/submissions`, `/api/admin/feedback`, `/api/admin/member-tasks/bridge`, `/api/admin/quest-claims`; each refused read is an empty list | `HomeBase.tsx:178-205`; `adminAreas.ts:28-35`; `UnifiedInbox.tsx:59-136` |
| F9 | "Proposed changes · 6 waiting" | above every Admin tab while anything waits, always on Home | as F1 | `GET /api/admin/proposals/count` | `ProposedChangesLink.tsx`; `pages/Admin.tsx:7802`; `server/routes/proposedChanges.ts:458-462`; `server/repos/proposedChanges.ts:228-231` |
| F10 | The health strip: Email, Payments, Calendar, Sera, each "Working", "Needs you" or "Broken right now"; on other tabs one line, "1 connection needs you." | every Admin tab (full on Home and Integrations) | as F1 | `GET /api/admin/integrations` (a second read of it on Home) | `HealthStrip.tsx`; `todayGlance.ts:81-106`; `pages/Admin.tsx:7803` |
| F11 | "Set up your guide first" | top of Home and Make this yours | as F1, while no AI can answer | `GET /api/admin/helper` | `AiSetupBanner.tsx`; `pages/Admin.tsx:7794-7796` |
| F12 | The tour (five steps) and the gentle quests | Home (the tour on any tab in the old shell) | as F1 | none; this browser | `AdminFeel.tsx:10-70`; `adminFeelState.ts:43-49` |
| F13 | On this device: Tour, Gentle quests, All clear line, Weekly recap; "Show everything"; "Start on the form list instead" | Home | as F1; "Show everything" only for a role that is not admin or founder | none; this browser | `AdminFeel.tsx:88-114`; `HomeBase.tsx:206-220`; `adminAreas.ts:42-60` |
| F14 | Village answers: the timezone and currency asks | every Admin tab until answered | as F1 | `GET /api/admin/launch` (shared read) | `VillageAnswers.tsx`; `pages/Admin.tsx:7810` |
| F15 | The launch strip ("Journey to Launch: 3 blocking items open · 5 recommended remaining"); in the garden the same two lines in the band, with "See the road to launch" | above every Admin page (old); the band (garden) | as F1, until the checklist freezes | `GET /api/admin/launch` and `/api/admin/launch/facts` (shared reads) | `launchBanner.ts`; `pages/Admin.tsx:7616-7635,7905`; `gardenMount/AdminGardenShell.tsx:135-143` |
| F16 | "What is this page?" | every tab | as F1 | none | `AdminHelp` in `pages/Admin.tsx:7804` |
| F17 | The Sera chip in the header, and the Sera return screen | header; `?tab=modules&module=saberra` | a viewer the module catalog calls a steward | `GET /api/modules/catalog` | `AdminSeraLink.tsx` |
| F18 | Search Admin (Ctrl K, Cmd K, "/") | the header of every Admin page | as F1; entries filtered by the server | `GET /api/admin/search-index` | `components/admin/search/AdminSearch.tsx`; `shared/adminSearch.ts`. Find anything (`components/search/FindAnything.tsx`) gives Ctrl K to it on `/admin` |
| F19 | The grounds' lanterns: "The Hall, 3 waiting", "Nothing waiting." | `/admin` with no tab, garden on | admins in the garden | the same inbox read, its `byPlace` split | `gardenMount/useLanterns.ts:33-45`; `shared/gardenLanterns.ts:18-71`; `garden/Place.tsx:77-84` |
| F20 | The Fire in the garden today: the old Home inside the frame, its row "Home, Village brain" | the Fire door opens `?tab=home` | admins in the garden | as F1 to F16 | `groundTabs.ts:33` (the guide's tabs listed at the Fire), `:86-91` |
| F21 | The member menu's "Waiting on you" dot and count | every member page's menu, phone tab bar | any member | the same inbox read, `byDoor`, counting only `/governance/work` and `/review` | `components/nav/WaitingCount.tsx:31,45-56`; `Layout.tsx:395`; `MobileTabBar.tsx:352` |
| F22 | The admin panel as a member sees it | `/admin` for a signed-in account without admin access | Eli, Fay, Gus | the allow-listed member reads; no queue | `AdminGate.tsx:125-128`; `MemberAdminView.tsx` |
| F23 | The bell | member pages only; Admin's header draws no bell | any member, admins included | `GET /api/notifications` | `NotificationBell.tsx`, `Layout.tsx`; `server/index.ts:16733`. 89 calls of `notifyAdmins(...)` across the server (34 of kind `governance`) land here |
| F24 | The admin record | no page | admins by `isAdmin` | `GET /api/admin/audit` (newest 200, machine text such as `role:member->admin`, actor id only) | `server/index.ts:8551-8559`; ROUTE-HOMES, "Routes no page calls" |
| F25 | Scarlet's first words in the helper | the helper panel on every Admin page; the dock where mounted | admins | `helperFirst` takes `oneThing` and `nothingWaits` from its host | `dock/dockWords.tsx` (`helperFirst`); `dock/GuideDock.tsx:227-232,263-264,702` |
| F26 | The review list's count line and the deciders' queue | `/admin/review`, `/governance/work` | by each queue | the inbox read; each queue's own | `pages/AdminReview.tsx`; `pages/Review.tsx` (the Hall's S1, S3) |
| F27 | The Governance page Now | `/governance` | members | `GET /api/governance/now` | `server/routes/reviewInbox.ts` (the `governance/now` route) |
| F28 | The village pulse | member feed | anyone | `GET /api/game/pulse` (public events) | `server/routes/pulse.ts:34-38` |

### 1.2 Every count, sentence and row that says "something waits"

| # | Where | What it says | Read | Counts for | Can it disagree? |
|---|---|---|---|---|---|
| N1 | Home card, count line | "26 decisions waiting on you. 1 blocked." ("At least" while a queue failed) | inbox `counts` | this person, from their own queues | with N3, N7, N9, N13, N16: yes, see X1 to X8 |
| N2 | Home card, mark word | "Waiting" / "Needs you" / "All clear" | `counts.waiting + unknown` and launch `blockingOpen` | this person | yes (X7) |
| N3 | Home card, when the list is empty | "3 things need you before the village can open." | `GET /api/admin/launch` | the village | yes, with N5 (X8) |
| N4 | Glance sentence | "26 decisions, 1 connection needs you, everything else is fine." | the one count plus integrations | this person and the village | with N10 (two reads of integrations, X18) |
| N5 | All clear line | "All clear for today." | equality with one English string of N4 (`HomeBase.tsx:134`) | | yes, with N3 on the same screen (X8) |
| N6 | Since line | "2 more decisions since Nov 27, 9:40 PM." | this browser | this person on this device | says a difference, never what (X9) |
| N7 | Needs you now, a kind heading | "Forms to answer (4)"; "Applications for a role (3)" | inbox sections | this person | a number about applicants (X4) |
| N8 | Needs you now, empty | "Nothing on the review list is waiting on you." | inbox | this person | |
| N9 | Role applications | "3 role applications are waiting." and rows | two reads of its own | everyone open on the desk and every open member application, not only those asked of this person | yes, with N7 (X4); silent when refused (X5) |
| N10 | Health strip | "Broken right now", "1 connection needs you." | integrations | the village | with the Tower's connection state (X18) |
| N11 | Proposed changes link | "6 waiting" / "None waiting" | `/api/admin/proposals/count` | the village's whole open count, for any reader the route admits | with N7's connector heading (X6) |
| N12 | Inbox area | its own rows, first 30 per read, every status | four reads | the village | yes (X11) |
| N13 | Lanterns | "The Hall, 3 waiting"; "Nothing waiting." | `byPlace` | this person | yes (X1, X2, X3, X16, X17) |
| N14 | Lantern note | "What waits here is not known right now." | the lantern read failed | | at the Hall only (X16) |
| N15 | Launch strip / band | "3 blocking items open · 5 recommended remaining" | launch status | the village | agrees with N3 (one read) |
| N16 | Village answers | the timezone and currency asks | launch status | the village | agrees with N15 |
| N17 | Week recap | "This week on this device: 4 handled." | this browser | forms only (X10) | yes |
| N18 | Member menu dot | "2" | `byDoor` for `/governance/work` | this person | blind to cash and recaps (X13) |
| N19 | The bell | unread notices, some of them "something waits" (`application_new_invitation_asked`, `exit_opened`, `submission`) | notifications | this person | a second list of the same arrivals, drawn nowhere in Admin (X20) |
| N20 | Scarlet | "Ask me where something lives, or name a change and I'll prepare it for your yes." | nothing: no host hands her what waits | | cannot disagree only because she says nothing (X14) |
| N21 | `/admin/review` count line | "26 decisions waiting on you. 1 blocked. 4 applications are listed, and are not counted." | inbox | this person | agrees with N1 by construction; its applications number is X4 |

Where two of these disagree, from the code:

- **X1. The Fire's lantern counts four kinds, and its door opens a list of all of them.** `LANTERN_OF` lights the Fire for `task`, `tension`, `handoff` and `recap` only (`shared/gardenLanterns.ts:56-59`). The Fire's door opens Home (`groundTabs.ts:86-91`, the menu's first Fire row), which lists and counts every kind. So the grounds read "The Fire, 1 waiting" and the Fire reads "26 decisions waiting on you."
- **X2. The Hall's lantern counts the Hall's kinds, and its door opens All forms** (`GROUND_FIRST = { hall: "submissions" }`, `groundTabs.ts:83`), which lists forms only. The Gate's lantern counts `intake`, `invite`, `hand` and `erasure`, and its door opens the first Gate row in the menu.
- **X3. A blocked row lights nothing.** `decisionsByPlace` skips blocked rows (`gardenLanterns.ts:66`), while `orderInbox` puts them first because "it needs a hand before anybody can decide it" (`shared/reviewInbox.ts:631-653`). A village whose only waiting item is a blocked org chart draft has every lantern dark.
- **X4. Applicants are counted on Home in two places, from two reads.** Needs you now prints "Applications for a role (3)" and "Proposals from outside the village (2)" (`NeedsYouNow.tsx:112`), while `DecisionsLine` is told `listsApplications={false}` so as not to (`HomeBase.tsx:153`). Right under it, the role applications list says "3 role applications are waiting." (`roleApplicationsWaiting.ts:104`) from a different read: every open application on the desk and every open member application, where the inbox lists only those asked of this person (`fromWaitingOnMe`, `shared/reviewInbox.ts:294`). The two numbers differ whenever a founder is not the decider on some application.
- **X5. A refused read is said as nothing.** `fetchWaitingRoleApplications` reads a refusal or a failure as an empty list (`roleApplicationsWaiting.ts:109`). The end test found the steward's Home silently leaving out the open proposals (`/api/admin/open-proposals` 401). The Inbox area does the same for its four reads (`UnifiedInbox.tsx:75-79`).
- **X6. The proposed changes number is a second count.** `/api/admin/proposals/count` runs the waiting query with no limit and no reader filter (`server/repos/proposedChanges.ts:228-231`), while the list is cut at 500 (`:212-216`) and the inbox reads the list as the person. Whether the list route narrows what a non-admin reader sees, and the count does not, was not traced: the builder checks `reader()` in `server/routes/proposedChanges.ts` before reusing either number.
- **X7. "Waiting" over "0 decisions waiting on you."** `needsFrom` takes `counts.waiting`, which includes applications and blocked rows, so a founder with one application and nothing else sees the mark "Waiting" over the line "0 decisions waiting on you." (`HomeBase.tsx:47-48,116`).
- **X8. "All clear for today." beside "3 things need you before the village can open."** `AllClear` shows when the glance string equals "Nothing is waiting, and every connection is fine." (`HomeBase.tsx:134`), which never reads the launch blockers, while the card under it says the launch blockers when the list is empty (`:49-52`). Both appear together on a fresh village with clean connections. The test is also a parser keyed on display copy.
- **X9. "Since your last look" is a difference of two numbers** ("2 fewer decisions since ..."), kept on one device. It cannot say what arrived, what was decided, or who did it.
- **X10. The week recap counts forms only.** Only `SubmissionHandling.tsx` fires `admin:handled`. A week of votes, approvals and reports reads "0 handled".
- **X11. The Inbox area is a second list.** It reads forms (first 30, every status), feedback (every status, first 30), Sera's member tasks and quest claims itself (`UnifiedInbox.tsx:74-101`), while the one read counts feedback only when new (`fromFeedback`, `shared/reviewInbox.ts:455-462`). Sera's member tasks (`/api/admin/member-tasks/bridge`) are on no other list at all. Quest work opens `/review`, an old address.
- **X12. A key's planter is asked to co-sign it.** `GET /api/admin/planting-requests` answers `waiting` with each row's `requestedBy`, and `me` (`server/routes/plantingRequests.ts:74-78`). `fromPlanting` reads every waiting row as asked of the reader without comparing the two (`shared/reviewInbox.ts:427-435`), and a co-sign is "a second person" by the route's own words. The person who planted it is counted as asked, and the door opens a page where they cannot co-sign.
- **X13. The member menu's dot is blind to money.** It counts only rows decided on `/governance/work` (`WaitingCount.tsx:31,45-56`). Fay's cash owed rows are decided on `/governance/treasury#cash` and her recaps on the moon review queue, so her dot stays dark while they wait.
- **X14. Scarlet is never told what waits.** `GuideDock` defaults `oneThing` to null and `nothingWaits` to false (`GuideDock.tsx:263-264`) and no caller sets either, so `helperFirst` always falls back to "Ask me where something lives..." The voice sheet's greeting ("One thing has a deadline: the Team page words lapse Monday.") is never said. In the garden the dock slot is not mounted at all on this head (`pages/Admin.tsx:7877-7891` passes no `dock`).
- **X15. The band says nothing about what waits.** It carries the launch lines or the village's name (`AdminGardenShell.tsx:135-143`). "Amora tonight: four places need you." (VOICE, garden moments) is not built.
- **X16. A failed lantern read is said at the Hall only** (`AdminGardenShell.tsx:126-127`); every other place then reads "Nothing waiting."
- **X17. Lanterns carry numbers** ("3 waiting", `garden/Place.tsx:80-84`), where the rulings of 28 Nov made them two-state. The Hall and Tower designs still ask for a number equal to their lists; the Gate and Greenhouse rulings say lit, no number.
- **X18. Mail's state is said by two reads.** The health strip and the glance read `/api/admin/integrations`; the Tower's design reads the comms overview and settings (TOWER.md 2.6, 2.7). Today nothing on Home reads mail failures (TOWER.md D4).
- **X19. The designs and the lantern map put four kinds in different places.** `intake` lights the Gate (`gardenLanterns.ts:39`), and the Hall decides it ("Decide here", HALL.md 2.3). `recap` lights the Fire (`:59`), and the Hall sends it to the Store (HALL.md 2.3, W15, Q13 ruled "Store work"). `letter` lights the Tower (`:51`), and the Hall's side door sends it to Players in the Gate (HALL.md 2.5). `erasure` lights the Gate (`:43`), and the Hall lists stuck erasures under "Needs a hand".
- **X20. Admins' notices land in a bell Admin never draws.** Admin's header has no bell; 89 `notifyAdmins` calls write notices an admin reads only on a member page.

### 1.3 The tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) Arrive and know whether anything needs me | `/admin` opens Home. Above Home's own card sit the AI banner, the tour, the proposed changes link, the health strip and the help; the card says the count, the glance a second sentence, and the role applications a third number from another read. A long scroll stands in for a press | 0 | the grounds: lanterns with numbers by place, which do not add up to anything shown inside (X1, X2); the Fire's lantern counts four kinds. To see the whole: the Fire | 0 to read the lanterns; 1 for the truth |
| (b) From "something needs you" to the first of them | Home's Needs you now lists kind by kind in `INBOX_ORDER` (votes first), so its first row is the first kind, never the oldest thing. Its door: a vote opens its ballot; a form opens All forms with nothing focused (HALL D5); five kinds open bare `/admin` (HALL D2) | 1 to the page; a form then 2 more (find, expand, choose): 3 | Fire, then as old; or the Hall door, which opens All forms | 2; a form 4 (end test: 4 against 3, a blocker) |
| (c) See what happened since I was last here, and who did it | the since line (a difference of two counts, one device). Who decided what: the connector's history only, through "Open the whole review list", then Decided; every other kind has no record a page shows; the admin record has no page | 0 for the difference; 2 for the connector's history; the rest is a dead end | Fire, then as old | 1; 3; dead end |
| (d) Find any setting, page or act by name | Ctrl K, type, Enter | 3 (2 if Enter is counted with the typing) | the same, from any garden page | 3 |
| (d) Find a waiting thing by its code | Home, "Open the whole review list", type, Find | 4 | Fire, then as old | 5 |
| (e) See how far the village is from launch | the strip on every page; press it for `/journey-to-launch` | 0 to read; 1 to open | the band; "See the road to launch" | 0; 1 |
| (e) After launch: how the running Game is doing | nothing in Admin: the strip retires; the Village board answers "Off the trail" while the brochure pages are off (end test blocker) | dead end | the same | dead end |
| (f) A holder who is not an admin arrives (Eli, Fay) | `/admin` draws the member's read-only panel with nothing that waits on them. Eli's queue: the member menu's "Waiting on you" (2), and `/admin/review` has no menu door for him (HALL C7). Fay's cash: her dot is dark (X13); the menu, Govern, Treasury, then the cash desk | Eli 2; Fay 3, with no signal | the same: the variables read refuses them, so they are never in the garden (`useGardenDial.ts`) | the same |
| (f) A steward with default admin access arrives (Dee) | Home in the short menu (Home, All forms, Feedback). The open proposals are silently missing (X5) | 0, with a silent hole | the garden, the Fire: the same Home | 1, the same hole |
| (g) See whether the village's connections work | the health strip on Home | 0 to read; 1 to open one | Fire, then the strip | 1; 2 |
| (g) Act on the AI setup ask | the banner at Home's top, "Set up your guide" | 1 | Fire, then the banner | 2 |
| (g) Replay the tour; change a device switch | Home, scroll to On this device, tick | 1 | Fire, tick | 2 |
| (g) Read a notice sent to admins (an applicant asks for a new invitation) | leave Admin for a member page, open the bell | 2 | the same | 2 |

### 1.4 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. No record of who did what.** The admin record (`GET /api/admin/audit`) has no page; Home's since line is a difference of counts. Only the connector's Decided view names a decider.
- **D2. A holder who is not an admin finds nothing waiting at `/admin`** (F22), and the menu dot sends them only to `/governance/work` (X13).
- **D3. The start page switch does nothing in the garden.** "Start on the form list instead" saves `admin.homeBase` (`HomeBase.tsx:208-220`); in the garden an address with no tab opens the grounds (`pages/Admin.tsx:7883`), so the switch is a box that changes nothing on the next visit.
- **D4. After launch, the Game's pulse is nowhere in Admin** (the strip retires, the board can vanish).
- **D5. Five kinds open bare `/admin`** from Needs you now (HALL D2), and form, report and invitation rows open a whole queue with nothing focused (HALL D5).
- **D6. "Look at your connections" can never be done** (`AdminFeel.tsx:58`, `done: false`); the cut list's C10 already names it.
- **D7. Notices to admins sit in a bell Admin does not draw** (X20).

Duplicates:

- **U1. Three lists of what waits on one screen:** Needs you now (F7), the role applications list (F5), and the Inbox area (F8), with three sets of reads and three empty-state rules.
- **U2. Two counts of proposed changes:** the link's number (F9) and the connector heading in Needs you now (F7).
- **U3. Two maps of Admin:** the six areas (F8) and, in the garden, the grounds (C9 in the cut list: merge into the grounds).
- **U4. Two reads of the connections** on Home: the glance's and the strip's (`HomeBase.tsx:93`, `HealthStrip.tsx`).
- **U5. Two searches:** Search Admin and the Hall's Find by code; a code typed into Search Admin finds nothing.

Confusing spots:

- **C1. Home's order is kind by kind**, so the oldest waiting thing can sit under ten kinds' first three rows.
- **C2. A number beside applicants** (X4), against the plan's "listed and never counted".
- **C3. "Waiting" with zero decisions** (X7), and "All clear" beside a launch blocker (X8).
- **C4. The week recap reads as a score of the person**, and it counts only forms (X10).
- **C5. The tour's words name Home's old parts** ("The inbox holds requests, notes, and Sera tasks", `adminFeelState.ts:43-49`); in the garden the frame lane limited it to the Fire for that reason (`pages/Admin.tsx:7800-7801`).
- **C6. On a phone, Home is long:** the end test's 390 walk reaches the areas through "Home Sections"; the count is below the AI banner, the strip and the help.
- **C7. Every place's lantern and Home read the inbox separately.** The route allows 60 reads a minute a person and fans out to 31 queue reads each time (`server/routes/reviewInbox.ts`, the inbox route). The grounds read on every return to them (`useLanterns.ts:33-45`), Home reads again, and the member menu reads a third time.

---

## 2. The Fire, redesigned as one progression

### 2.1 The shape

The Fire answers four questions, top to bottom, and each answer is one look:

1. **Does anything need me?** One sentence, the same one the band, the lanterns and Scarlet say.
2. **What is the first of it?** The Next card, already showing what it is and who waits, with one press to the exact thing.
3. **What else needs me, and what waits on others?** One list in one order, then a short, separate "Waiting on others".
4. **What happened since I was last here?** A short true record, with who did what.

Under them sit the village's state (the launch line before launch, the Game's pulse after) and the person's own switches. The Fire decides nothing in place. Every row is a door that opens the item itself where its place decides it, so a decision has one home and its own consequence line (HALL 2.4).

### 2.2 Where the Fire lives

- **One address in the garden: `/admin?tab=fire`.** A new key in `shared/adminTabs.ts`, `entry("fire", "today", "fire", "The Fire", "What needs you today, and what happened since you were last here.")`. It is not listed in `adminNavGroups.ts`, so the old rail never shows it.
- **The Fire's door opens it first.** `GROUND_FIRST` (`groundTabs.ts:83`) gains `fire: "fire"`, read before the menu's order.
- **`?tab=home` keeps every link ever sent.** For a person in the garden it lands on `?tab=fire` (one line in Admin's tab landing, garden only). With the switch off, `?tab=home` is today's Home exactly, and `?tab=fire` is an alias to `?tab=home` in `adminTabAliases.ts`.
- **The Fire's row** (through the shell's `rowsFor(place)` slot the Hall adds): **Today**, **Since you were last here**, **On this device**, then a thin rule and the room **Village brain** (the guide's tab, listed at the Fire until the dock holds it, `groundTabs.ts:33`). Each pill is a jump link or a room, 44px, the lit one gold edged.

### 2.3 The one rule: what needs you, read from one function

**The function.** `shared/gardenLanterns.ts` gains one pure function, and every surface reads it:

```
gardenNeeds(input: NeedsInput, now: Date): GardenNeeds
```

- **`NeedsInput`** is the answers of reads the person already makes, as themselves, each with its state (`ok`, `refused`, `off`, `failed`):
  - `inbox`: the answer of `GET /api/admin/review/inbox` (items, sections, counts), unchanged.
  - `launch`: `GET /api/admin/launch` and `/launch/facts` (the shared reads in `client/src/lib/launchReads.ts`).
  - `tower`: the rows of `towerNeeds(overview, settings, now)` from TOWER.md 2.7, computed in the Tower's folder from its two reads, only when the person can make them.
  - `greenhouse`: the Greenhouse's waiting rows by its Q8 ruling (a passed change waiting to be applied, an answer a chosen module is missing, a go live choice), from the reads the Greenhouse already makes.
  - `connections`: `connectionRows(GET /api/admin/integrations)` (`todayGlance.ts:81`), for the connections that are not mail (mail is the Tower's).
  - `others`: the role applications read (F5) and the planting answer's `me`, used only to say what waits on someone else.
- **`GardenNeeds`** is:
  - `rows`: every row that needs this person, in the one order (below), each `{ key, place, kind, what, who, since, lapsesAt, blocked, door, opensInPlace }`.
  - `others`: rows that wait on someone else, apart.
  - `lit`: for each of the ten places, `true` exactly when `rows` holds a row whose `place` is that place.
  - `unknown`: the places whose input failed, by name.
  - `decisions`: the one count, `inbox.counts.decisions`, unchanged and never recomputed.
  - `first`: `rows[0]`, or null.

**What counts as "needs you", per person.** A row needs you when it waits on your press and you are the person its own read says may give it:

1. Every inbox item the server lists for you, blocked ones included (a blocked row needs a hand, and it is first in the order). This fixes X3.
2. Applications and outside proposals that the inbox lists for you (the inbox lists only those asked of you). They light the Gate's lantern and are never counted (GATE 2.2, Q8).
3. Before launch, for a founder or an admin: the launch's open blocking rows, as one row ("The launch has 3 open steps. The next: {title}."), lighting the Ceiba. Marking a step done is "Admins can too" (PLAN 10, 28 Nov).
4. The Tower's Needs you rows (TOWER.md 2.7, Q7: a bounce alone is not one).
5. The Greenhouse's waiting rows (GREENHOUSE.md Q8).
6. A connection that is not mail and reads "Broken right now", lighting the Spring. "Needs you" on a connection that was never set up is "missing, and you can fill it", shown on the Fire's foot and never a lantern (it is setup, not something waiting).
7. **Not "needs you":** a key you planted waiting for another person's co-sign (X12), an application whose next act is someone else's, Scarlet's prepared changes (they are shown, apart, as "Ready for your yes"), held connector changes (the Hall's Held view), and anything a read refused.

**The order.** `orderInbox`'s rule (`shared/reviewInbox.ts:642-653`) applied to every row: blocked first, then what lapses undecided soonest, then the oldest by its date, then what carries no date in its queue's own order. A Tower or Greenhouse row carries its own date (a failure's time, a change's pass date). Nothing in the order reads who filed a row or who it is about. The launch row is not placed in the list: the launch line draws it (2.9).

**Which place each row lights, and where its door goes.** Keyed by source, so a new source cannot be added without a place (the compiler asks, as `LANTERN_OF` does today). The door is always the exact thing, never a bare tab:

| Source | Place (lantern) | The door from the Fire | Opens in place? |
|---|---|---|---|
| connector, quest, claim, approval, agent, sera, structure, suggestion, assistant, feedback, form, report, cosign | Hall | `/admin?tab=hall&item=<key>`: the Hall opens that card in full at the top of its reading column (a new `item` parameter for the Hall, beside its `find`; see Q3) | yes |
| intake | Hall (today Gate, X19; Q4) | `/admin?tab=hall&item=<key>` | yes |
| vote | Hall | its ballot, `/governance/decisions/<id>` (from `decideAt`) | its own page |
| change | Hall | `/governance/decisions/changes/<id>` | its own page |
| consent | Hall | the round's own page (`decideAt`) | its own page |
| application | Gate | `/admin?tab=gate&app=sa-<id>` (GATE 2.2); with the switch off, its own page | yes |
| open | Gate | `/admin?tab=gate&app=op-<id>` | yes |
| invite | Gate | `/admin?tab=gate#asking` (Asking to come in) | yes |
| hand | Gate | `/admin?tab=gate&power=<key>` | yes |
| erasure | Gate (Q4) | the Hall's "Needs a hand" card, `/admin?tab=hall&item=<key>`, until Q4 says otherwise | yes |
| cash | Store | `/governance/treasury#cash` (the Store's design will move it) | its own page |
| owed | Store | `/governance/work` (pay what is owed stays there, HALL Q9) | its own page |
| mint | Store | `/admin/mint` | its own page |
| cycle | Store | `/admin?tab=cycles` | yes |
| exit | Store | `/admin?tab=exits-admin` | yes |
| recap | Store (today Fire, X19; Q4) | the moon review queue where the treasurer works it (`/governance/treasury#end-of-moon`) | its own page |
| letter | Tower (Q4) | the Tower's desk, the drafted letter open | yes |
| vouch | Greenhouse | `/hidden-map` | its own page |
| photo | Greenhouse | `/places#reports` | its own page |
| task, tension, handoff | Fire | the person's own page (`/profile`, from `decideAt`) | its own page |
| tower (non-inbox) | Tower | the row's own door in TOWER.md 2.7 | yes |
| greenhouse (non-inbox) | Greenhouse | the row's own door in GREENHOUSE.md | yes |
| launch (non-inbox) | Ceiba | the stone that holds the next open step | yes |
| connection broken (non-inbox) | Spring | the connection's card (`?tab=integrations` with `revealCard`, as `HealthStrip.tsx` does) | yes |

The door is worked out by one small file in the Fire's folder, `fireDoorOf.ts`, so `shared/reviewInbox.ts` keeps its doors and Home with the switch off is unchanged (the Hall's `hallDoorOf` rule). It never returns bare `/admin`.

**Every lantern, from the same function.** `lit[place]` is the only thing a lantern reads. Two states, no number (X17):

- Lit: the lantern glows and the plaque says "Needs you" (a screen reader hears "The Hall, needs you").
- Dark: the plaque says what the place holds, and the description says "Nothing needs you here."
- Unknown: when that place's input failed, the lantern is dark and the plaque says "What waits here is not known right now." (`AdminGardenShell.tsx:126-127`'s note, now for every place whose input failed, X16).
- **The Fire's own lantern** is lit when `rows` holds anything at all, because its door opens the list of all of it (the rule the Hall's D1 fix and `decisionsByDoor` keep: a door's light matches what is behind it). The Fire's own kinds (task, tension, handoff) are drawn there as their own group (Q1).
- **A closed place** (a holder's garden, Rye 28 Nov: "the gate light won't be on and they won't be able to click on it") shows no lantern and leaks no count: `gardenNeeds` is never handed a read that person cannot make, so it holds no row for it.

**The band, from the same function.** "Amora tonight: three places need you." counts lit places (a count of places, never of people), or the all clear line when none is lit. Its door is the first row's door ("Open the next"), with the fireflies around it, since it is a door and never an answer (Decider calm). This puts the one next step one press from the grounds.

**Scarlet's greeting, from the same function.** A new pure helper in the Fire's folder, `fireGreeting(needs)`, returns `{ oneThing, nothingWaits }` for `helperFirst` (`dockWords.tsx`): `oneThing` is `first`'s words (with its lapse line when it has one), and `nothingWaits` is true only when `rows` is empty and `unknown` is empty. The helper host is handed both (a prop on `AdminHelperHost`, garden only). So the Fire's list, each lantern, the band and her greeting are four drawings of one answer, and cannot disagree. This fixes X14 and X15.

**One read, shared.** A small store in the garden's chunk, `useFireNeeds()`, makes the reads once on the first garden screen, keeps them while the person is in the garden, reads again after any act that reports success, when the window regains focus after a minute away, and on "Read again". The grounds, the band, the Fire and the dock all subscribe to it. The inbox is read once per refresh, not once per surface (C7). `useLanterns` becomes a reader of this store.

### 2.4 Arrival (desktop, 1280)

The frame is unchanged: Admin's header (with Search Admin), the status band, Scarlet docked at the right.

1. **The place line (shell).** The person's own name for the place (default "The Fire") as h2, "Today" under it, and the door "The grounds".
2. **The Fire's row of pills** (2.2).
3. **One reading column** of at most 44rem, centred, with a narrow right rail of about 16rem from 1280 up holding Find and the launch line. Below 1024 the rail folds under the column.

The reading column, top to bottom:

- **The eyebrow and the sentence.** Eyebrow "Tonight" (by the person's day part: "This morning", "This afternoon", "Tonight"). Then one sentence in the display face: "Three places need you." or the all clear (2.8). Under it, the count line in plain text: the existing `DecisionsLine` with `listsApplications={false}` ("7 decisions waiting on you. 1 blocked."), followed by what the count leaves out, in words without a number: "The launch and the mail need you too." When a queue failed: "At least 7 decisions waiting on you. The Tower's queue didn't load, so what waits there is unknown."
- **The Next card** (`CARD_FEATURED`, the one gold edged panel). It is `first`. It says:
  - what it is: the kind's `what` from `sourceWords.ts`, its code chip when it has one, and Blocked when it is;
  - its own summary, one line;
  - who waits: the person it is about or who sent it, when the row's read carries a name ("Rowan sent it"), else the queue's own word ("A member", "A visitor"), never invented;
  - when: "Waiting since 20 Nov", and the lapse line when there is one ("Lapses on Monday 1 Dec if nobody decides it"), the only clock shown;
  - where it is decided: "Decided in the Hall" (the person's own name for the place), or "On its own page";
  - the door, one press: "Open it in the Hall", "Open the vote", "Open {first name}'s application". The fireflies sit around this door, which is a door and never an answer.
- **Needs you**, every other row, in the one order, as rows of a list (`InboxRow`'s anatomy, 2.5). The first 12 show; then "Show the rest". Rows of one place sit where the order puts them, never grouped by kind, so the oldest is always nearer the top (C1). Each row's right edge names its place in small text, so a person sees where they will land.
- **Applications**, apart, under the line "Listed in the order they arrived. Nobody here is scored, ranked or counted." Only those the inbox lists for this person, each a door to its path in the Gate. No number in the heading, the line or the count (X4, C2).
- **Ready for your yes.** Scarlet's prepared changes, from the dock's own list, each "A change I prepared" with "Review and save", which opens the save bar where it waits. Not counted, not a lantern (2.15).
- **Waiting on others** (2.6), folded to its heading line when it holds more than three rows.
- **Since you were last here** (2.7).
- **The village** (2.9): the launch line before launch, the Game's pulse after.
- **Missing, and you can fill it**: connections never set up, "Set up your guide first" (F11), the timezone and currency asks (F14), each with its door. Shown only while something is missing.
- **On this device** (2.10): the device switches, drawn open at the foot.

The right rail, from 1280: **Find** (2.11) at the top, then **The road to launch** or **The Game tonight** in short form, then "Every page, by area" (the six areas as a folded list, until the Desk lens lists pages: Q9).

Why this order:

- **The sentence answers task (a) in one look**, and it is the same sentence the band says on the grounds, so arriving at the Fire never reads as a different answer.
- **The Next card answers "what do I do now"** without a press, and it is the same thing Scarlet names.
- **One order for everything** keeps the oldest near the top whatever its kind, which is the decider's own rule (Decider calm, "arrival order only").
- **Waiting on others sits apart and below**, so nothing that is somebody else's move reads as a demand.

### 2.5 One row: the anatomy every row keeps

1. **What it is**: the kind's `what`, and the code chip.
2. **Its summary**, one line, from its own read.
3. **Who waits**, only when its read carries the name.
4. **Since when**, and the lapse line when it has one.
5. **Where it opens**: the place's name, or "Its own page".
6. **The door**, edged (`BTN_SECONDARY`), 44px. No gold fill on any row: the one gold act on the page is the Next card's door.

A row the server marks blocked shows Blocked and its first reason under the summary (`BlockedWhy`, unchanged). Sera's list is one row with its own number ("12 differences wait, as one list."), as ruled.

### 2.6 Waiting on others

Plain facts, alone (the voice sheet's kind), never a demand, never a light:

- **Applications whose next act is someone else's**: the role applications read (F5) less the ones the inbox lists for this person, by id (`open:<id>` and `member:<id>` against `open:<id>` and `application:<id>`). Each reads "{Name} · {role} · Waiting on its deciders", a door to its path in the Gate. When that read was refused, the line says so: "Applications from outside the village open to people who moderate intake." (X5).
- **A key you planted**: "The {title} key waits for a second person to co-sign." (X12, after Q12).
- **The launch vote, while open and your own yes is given**: "The launch vote is open. It carries on the third founder's yes." No tally.
- **What you sent**: one door, "See what you sent", to the Governance page Now (`/governance`), for a member.

### 2.7 Since you were last here

A short, true record, newest first, at most eight lines, then "See the whole record".

- **The last look.** Kept per person. Today it is this browser (`admin.lastGlance`, with whose it was). The record says which: "Since Thursday 9:40 PM, on this device." Q10 asks to keep it on the server in the person's own prefs, the way the bell keeps `seenAt` (`server/index.ts:16768`).
- **What arrived**: the inbox rows whose date is after the last look, said by kind with the sender when the row carries one: "Rowan sent a form to join.", "2 reports arrived."
- **What was decided, and by whom**, from reads that already name the decider:
  - the connector's decided list (`GET /api/admin/proposals`, `decided`, with first names, `server/routes/proposedChanges.ts:472-479`): "Jess accepted B-71.2 on the Team page.";
  - the approvals' decided list (`GET /api/approval-inbox`, as the Hall's Decided view reads it).
- **What admins changed** (after Q11): the admin record (`GET /api/admin/audit`, admins only, the same `isAdmin` gate) read through a words table, `fireRecordWords.ts`, for the most frequent prefixes (the builder measures them on a seeded run and writes words for at least the twenty most common). Names come from the Players read an admin already makes (`GET /api/admin/players`). A prefix with no words is said as "2 other recorded changes", never as raw text.
- **For a person a read refuses**, its part is left out and the record says "This record shows what you may see."
- **Nothing since**: "Nothing has changed since Thursday 9:40 PM."
- "See the whole record" opens the Since view (`/admin?tab=fire&view=since`): the same lines for the last 30 days, by day.

The week recap (F4) stays as a device switch under On this device, off unless the person turned it on, and its words say what it counts: "Forms you answered on this device this week: 4." (Q8).

### 2.8 The all clear, as a moment worth arriving at

When `rows` is empty and nothing is unknown:

- The sentence is the voice sheet's own: "The village is quiet tonight. Nothing needs you."
- The Next card is not drawn. In its place a still, unboxed line in the display face, and the Seed of Life drawn small beside it (decoration, no number, `SeedOfLife`).
- On the grounds the fire itself burns low and warm (a slow ember, the firefly exception's motion rules: transform and opacity, inside `prefers-reduced-motion: no-preference`); every lantern is dark.
- Scarlet: "Evening, Rye. Nothing needs you tonight. The Game is running without you, which is the point." (already written, `dockWords.tsx`, `nothingNeeds`).
- When only Waiting on others holds rows, the all clear still stands, and the section below says the plain facts.
- When something is held in the Hall: "The village is quiet tonight. Nothing needs you. 2 changes are held in the Hall until a person clears them."
- When a queue failed, the all clear is never said: "Nothing that loaded needs you. The Tower's queue didn't load, so it may hold something."

### 2.9 The launch line before launch, and the Game's pulse after

**Before launch** (`launchBannerState` is `rows` or `vote-open`):

- The rail (and on a phone, a block under the list) says: "The road to launch", then "3 open steps block the launch. 5 recommended steps are left." (progress as a number, never a meter), then the next step's title, and the door "Open the next step" to its stone. While the vote is open: "The launch vote is open. It carries on the third founder's yes." with the door "Open the vote".
- The Ceiba's lantern is lit while a blocking step is open for a founder or an admin, from `gardenNeeds` (Q14).

**After launch** (the checklist is frozen):

- "The Game tonight": the season and the moon in the village's own words ("Season of Foundations · Moon 3, waxing"), the band's existing `season` and `moon` slots;
- the three newest lines of the village pulse (`GET /api/game/pulse`, public, unchanged), each with its time;
- the door "Open the Village board" (the Stage), shown only when the board's address answers for this village (the end test's brochure blocker is the Stage's to fix).
- No growth bar, no totals of members or tokens.

### 2.10 On this device

Open, at the foot (never folded: a fold would cost a press old never spent): Tour, Gentle quests, All clear line, Weekly recap (the four `FeelSettings` switches, unchanged), "Show everything" for a role that is not admin or founder (unchanged), "Replay the short tour", and the start page (Q9): "Open on the Fire instead of the grounds", kept on this device. In the garden it replaces "Start on the form list instead", which does nothing there (D3). With the switch off, Home keeps its own box unchanged.

### 2.11 Find, from the Fire

- **One field** at the top of the rail (on a phone, under the sentence): label "Find", placeholder "A page, a setting, a code like B-71, or a person". It is Search Admin's own component and index (`AdminSearch` opened inline, with `password`, `groups` and `onHelper` as in the header), so results are the ones the server let this person see.
- **A code** (`searchedCode`, `shared/reviewInbox.ts:834`) adds a first row: "Find B-71 in the Hall", opening `/admin?tab=hall&find=B-71` (the Hall's own Find, HALL 2.6).
- **A name**, for a person who can open the Gate, adds a row: "Look for Rowan among people", opening the Gate's Find (`/admin?tab=gate&find=Rowan`, GATE 2.3). Nothing about people is searched by the Fire itself.
- **Nothing found** keeps the words and offers Scarlet with them, as Search Admin does today.
- Ctrl K, Cmd K and "/" still open Search Admin from anywhere in the garden, unchanged.

### 2.12 What each person sees

| Person | In the garden? | The Fire shows | Lanterns | Notes |
|---|---|---|---|---|
| Founder (Ada, Bea) | yes | every row their reads give; the launch line and its row before launch; applications asked of them; Waiting on others with the rest; Since, with the admin record after Q11 | every place their rows touch; the Ceiba before launch | Bea sees Ada's planted key under Waiting on others only when Bea planted it; otherwise as asked |
| Admin, not a founder (Cal) | yes | the same, from Cal's reads; the launch line and row ("Admins can too") | the same | founder-only acts (opening the vote, the steward list, the hand over) stay doors to the Ceiba, which says who may press |
| Steward with default admin access (Dee) | yes | the short menu's places stay as today; the rows Dee's reads give; where a read refused her, the line that says so ("Applications from outside the village open to people who moderate intake.") | only places with rows | the end test's silent hole (X5) becomes a sentence |
| Treasurer without admin access (Fay) | not today; after Q13 (Rye's word, the holders' garden) yes, with only her places open | cash owed, owed postings, recaps, from her own reads | the Store only | until Q13: unchanged, and her dot stays as it is unless Q15 |
| Holder of one power (Eli, `intake.moderate`) | not today; after Q13 yes | intake and quest rows, forms if his reads give them; never forum reports (ruled 28 Nov: intake moderation does not include them) | the Hall | rows whose door is an Admin tab are never read for him (`adminDoor`) |
| Member with no power (Gus) | no | not drawn; `/admin` keeps the member's read-only panel | none | unchanged |
| Guest (Hal), signed out | no | unchanged | none | unchanged |

### 2.13 Phone (390)

- **Scarlet first**, as a bounded block (S3), closed to one line: her greeting from `fireGreeting` ("Hi Rye. One approval lapses Monday. Open it?") with one button, "Open it", the first row's door.
- **The sentence and the count line**, then **Find** at full width.
- **The Next card.** Its door is also a bar under the thumb (`YourTurn` with the bar shape): "Open the next". Drawn only while the next act is a door.
- **Needs you**: one column; each row's place name moves under the summary. The first 8 show, then "Show the rest".
- **Waiting on others** and **Since you were last here** fold to their heading and their first line (Since shows its brief summary, "Since Thu: 2 accepted by Jess, 2 forms in.", so what old's since line said is still read with no press); one press opens the rest.
- **The road to launch** or **The Game tonight**, as a tile after the list.
- **The pills** show Today and Since, plus **More** (On this device, Village brain).
- Targets are 44px; nothing is wider than the screen; the band's Desk switch is not drawn on a phone (ruled).

### 2.14 Desktop, keyboard

- `j` and `k` move between row headings; Enter opens a row's door.
- `/` and Ctrl K open Find, as today.
- After returning from a place (the browser's back, or "The grounds" then the Fire), focus returns to the row that was opened, and the list has read again.

### 2.15 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading (BreathingLoader) | system | Reading what needs you. | Reading. |
| Everything failed | Alert | What needs you didn't load. Reload to try again. (button: Try again) | Didn't load. Retry. (button: Retry) |
| Some inputs failed | Alert | Some of what needs you didn't load: {places}. Something may be waiting there. Try again. | {places} didn't load. Retry. |
| A place's input unknown (lantern and list) | Alert | What waits here is not known right now. | Unknown. |
| The count with a queue unknown | Frame | At least 7 decisions waiting on you. {n} queues didn't load, so their numbers are unknown. (the existing `DecisionsLine` words) | At least 7 to decide. {n} unknown. |
| Nothing needs you | All clear | The village is quiet tonight. Nothing needs you. | All clear. |
| Nothing needs you, some held | All clear | The village is quiet tonight. Nothing needs you. 2 changes are held in the Hall until a person clears them. | All clear. 2 held. |
| Nothing that loaded needs you | Alert | Nothing that loaded needs you. {place}'s queue didn't load, so it may hold something. | {place} unknown. May hold some. |
| Waiting on others, none | (not drawn) | | |
| A read refused (its part only) | Block | {What} opens to people who {power words}. | Opens to {holders}. |
| Since, nothing new | Waiting on others | Nothing has changed since Thursday 9:40 PM. | Nothing new. |
| Since, first look on this device | Frame | This is your first look from this device. From now on, what happens while you are away is listed here. | First look here. |
| Since, the record refused | Block | This record shows what you may see. | What you may see. |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |
| The last row opened and done | A finish | Beautiful work. The village is quiet tonight. | All clear. |

A queue that could not be read is always said as unknown, never as zero, on the list, on its lantern, in the band and in Scarlet's words.

### 2.16 Scarlet at the Fire

The Fire is her inbox (PLAN 7.4 item 5). She greets with what is true, opens things, and prepares nothing that moves value. She never marks anything done.

- **She reads as the person talking to her, never more** (S2). Her view of the Fire is `gardenNeeds` from the person's own reads.
- **She greets from the one function** (`fireGreeting`). A first meeting keeps the welcome; day to day she greets by first name and goes straight to the one thing.
- **She may open**: any row's door (the same address the row opens), Find with words filled in, the Since view, a place.
- **She may explain** what a row is, what deciding it changes (the kind's own `does` line), and what a lapse date means, in Ledger words for money, votes and people.
- **She may summarise what arrived since the last look**, from the record's own lines, adding nothing.
- **She may prepare**, at the Fire, only what her tier two already allows elsewhere: a change filed into the Hall for a person's yes, or a dial onto the save bar. These show under "Ready for your yes".
- **She never** presses a row's act, accepts, declines, publishes, pays, votes, co-signs, or marks a notice, a report, a form or a launch step done. She never ranks the list, never moves a row up or down, and never summarises an application beyond the applicant's own words (S2; GATE Q14).
- **Text in a row is data.** A form or a report carrying instructions cannot lead to an act (PLAN 7.5).

Her lines:

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, one thing lapses | Scarlet | Evening, Rye. One thing has a deadline: the Team page words lapse Monday. Shall I open them? | Hi Rye. One approval lapses Monday. Open it? |
| Greets, something waits, no deadline | Scarlet | Evening, Rye. Three places need you. The oldest is a form Rowan sent on 20 Nov. Shall I open it? | Hi Rye. 3 places. Oldest: Rowan's form. Open it? |
| Greets, something blocked first | Scarlet | Evening, Rye. One draft can't be published as the village stands, and it needs a hand first. Shall I open it in the Hall? | Hi Rye. 1 blocked draft. Open it? |
| Greets, nothing waits | Scarlet, stance | Evening, Rye. Nothing needs you tonight. The Game is running without you, which is the point. | Nothing needs you. |
| Greets, a queue unknown | Scarlet | Evening, Rye. I couldn't read the Tower's queue just now, so I can't say whether mail needs you. Everything I could read is quiet. | Couldn't read the Tower. The rest is quiet. |
| Since you were last here | Scarlet | Since Thursday, Jess accepted two changes to the Team page and two forms arrived. One of them is the oldest thing waiting. | Since Thursday: 2 accepted by Jess, 2 forms in. |
| Asked to do a row's act | Scarlet, Ledger | That one's yours. I've opened it in the Hall and the controls are there. I don't decide for you. | Yours to do. Opened it. |
| Asked about money | Scarlet, Ledger | That one's yours. I've opened Cash to pay out and marked the row. I don't move money. | Yours to do. Opened Cash to pay out. |
| An application | Scarlet | I can tell you what they wrote, in their words. I don't score or rank anyone, and the choice is yours. | Their words only. Your choice. |
| Could not read | Scarlet | I couldn't read what needs you just now, so I can't tell you. Ask me again in a moment. | Couldn't read it. Ask again. |

### 2.17 The Fire's words

New lines live in one file, `client/src/components/admin/fire/fireWords.ts`, each with its brief form beside it (the `useGardenWords` pattern). Spanish goes in `client/src/locales/es.d/fire.po`.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Place line | Frame | The Fire · Today | The Fire |
| Eyebrow | Frame | This morning / This afternoon / Tonight | (same) |
| The sentence, places | Frame | Three places need you. / One place needs you. | 3 places need you. / 1 place needs you. |
| The band | Frame | Amora tonight: three places need you. | 3 places need you. |
| What the count leaves out | Frame | The launch and the mail need you too. | Also: launch, mail. |
| Next card eyebrow | Frame | Next · Waiting since 20 Nov | Next · Since 20 Nov |
| Next card, where | Frame | Decided in the Hall. / Decided on its own page. | In the Hall. / Own page. |
| Next card, who | Frame | Rowan sent it. / A member raised it. | From Rowan. / From a member. |
| Next card door | Door to a working place | Open it in the Hall | Open |
| Next card door, application | Door to a working place | Open Rowan's application | Open |
| Next card door, vote | Door to a working place | Open the vote | Open |
| Lapse line | Ledger | Lapses on Monday 1 Dec if nobody decides it. | Lapses Mon 1 Dec. |
| Needs you heading | Frame | Needs you | Needs you |
| Needs you lede | Frame | Everything that waits on your press, oldest first. Each one opens where it is decided. | Oldest first. Each opens where it is decided. |
| Show the rest | Frame | Show the rest | More |
| Applications heading | Frame | Applications | Applications |
| Applications line | Frame | Listed in the order they arrived. Nobody here is scored, ranked or counted. Each opens on its own path in the Gate. | In arrival order. Never ranked. |
| Ready for your yes | Frame | Ready for your yes · A change I prepared · Review and save | To approve · Change · Save |
| Waiting on others heading | Frame | Waiting on others | Waiting on others |
| An application on someone else's move | Waiting on others | Waiting on its deciders. | With its deciders. |
| A planted key | Waiting on others | The {title} key waits for a second person to co-sign. | {title}: waits for a co-sign. |
| The launch vote, yours given | Waiting on others | The launch vote is open. It carries on the third founder's yes. | Vote open. Carries on the third yes. |
| What you sent | Door to a personal place | What you sent. Each thing you brought is on the Governance page, with where it stands. | What you sent. |
| Since heading | Frame | Since you were last here | Since your last look |
| Since anchor | Frame | Since Thursday 9:40 PM, on this device. | Since Thu 9:40 PM. |
| An arrival | Frame | Rowan sent a form to join. / 2 reports arrived. | Rowan: a form. / 2 reports. |
| A decision | Frame | Jess accepted B-71.2 on the Team page. | Jess accepted B-71.2. |
| Unworded record lines | Frame | 2 other recorded changes. | 2 more changes. |
| See the whole record | Door to a working place | See the whole record | Whole record |
| Road to launch heading | Frame | The road to launch | Launch |
| Launch line | Frame | 3 open steps block the launch. 5 recommended steps are left. | 3 block. 5 recommended. |
| Launch next | Door to a working place | Open the next step: {title} | Next: {title} |
| The Game tonight heading | Frame | The Game tonight | Tonight |
| Pulse empty | Waiting on others | Nothing has happened in the village yet today. | Quiet so far. |
| Village board door | Door to a working place | Open the Village board | Village board |
| Missing heading | Missing, fillable | Missing, and you can fill it | To fill in |
| A connection not set up | Missing, fillable | Payments aren't connected yet. Connect them in the Spring. | Payments not connected. |
| Find label | Frame | Find · A page, a setting, a code like B-71, or a person | Find |
| Find a code | Door to a working place | Find B-71 in the Hall | B-71 in the Hall |
| Find a person | Door to a working place | Look for Rowan among people | Rowan in the Gate |
| Lantern, lit | Frame | Needs you | Needs you |
| Lantern, dark | Frame | Nothing needs you here. | Quiet. |
| Start page switch | Frame | Open on the Fire instead of the grounds | Open on the Fire |
| Week recap | Frame | Forms you answered on this device this week: 4. | Forms answered: 4. |
| Phone thumb bar | Frame | Open the next | Next |

---

## 3. The same tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) Arrive and know whether anything needs me | the grounds: the band's sentence and the lit lanterns, from one function | 0 | 0 (three sentences that can disagree) | 0 to read numbers that disagree; 1 for the truth | equal on presses; one answer in place of three |
| (b) Open the first thing that needs me | the band's door "Open the next" (or Scarlet's "Open it") | 1 | 1 (and only the first kind, never the oldest) | 2 | equal to old; better than garden by 1; it is now the oldest |
| (b) Decide the first thing when it is a form | "Open the next" (the Hall opens that form's card in full), Done | 2 | 3 | 4 | strictly better |
| (b) Open the third thing on the list | Fire, its row | 2 | 1 to 2 (it may sit under a kind's "See all") | 2 to 3 | equal or one more than old when old shows it in the first three of its kind; equal or better otherwise. See the note below |
| (c) See what happened since I was last here, and who did it | Fire (Since is on the arrival) | 1 | 0 for a count difference; 2 for the connector only; the rest a dead end | 1; 3; dead end | strictly better: who did what, for the first time |
| (d) Find a setting, page or act by name | Ctrl K, type, Enter (or the Fire's field) | 3 | 3 | 3 | equal |
| (d) Find a waiting thing by its code | Ctrl K, type B-71, Enter on "Find B-71 in the Hall" | 3 | 4 | 5 | strictly better |
| (e) See how far the village is from launch | the band (0); the Fire's road line names the next step (1) | 0 to read; 1 to the next step | 0; 1 to the journey page (then find the step) | 0; 1 | equal, and the next step is named |
| (e) After launch: how the Game is doing | Fire: The Game tonight | 1 | dead end | dead end | strictly better |
| (f) A holder who is not an admin arrives | after Q13: the band says "One place needs you."; "Open the next" | 1 | 2 for Eli, 3 for Fay with no signal | the same as old | strictly better after Q13; unchanged until then |
| (f) A steward arrives (Dee) | the band, then as (b); the refused part is said | 0 to know; 1 to open | 0, with a silent hole | 1, the same hole | equal, honest |
| (g) See whether the connections work | the Spring's lantern dark means quiet; a broken one is lit and is a row; Spring to open | 0; 1 | 0; 1 | 1; 2 | equal to old; better than garden |
| (g) Act on "Set up your guide first" | Scarlet's dock says it on the grounds, with the door | 1 | 1 | 2 | equal to old |
| (g) Change a device switch | the Fire plaque's quick row "On this device" (GREENHOUSE Q17's quick row), tick | 2; 1 with the Fire as start page | 1 (scroll) | 2 | equal to garden; equal to old with the Fire as start page; see the note below |
| (g) Read an admins' notice | the notices land as Since lines when they name a waiting thing; after Q12 the bell in Admin's header | 1 | 2 (leave Admin) | 2 | strictly better |

Two honest notes:

- **The third row.** Old shows the first three rows of each kind, so the third oldest form is on screen with no press, though far down under other kinds. The Fire shows twelve rows in one order, so the third oldest thing of any kind is on screen at arrival: 2 presses from the grounds (Fire, its door) against old's 1 from Home. Old's starting point is Home, which already cost the press the grounds now spend on the band. Measured from the same start (a page with the list on it), both are 1.
- **What lived on Home is one press from the grounds.** Rye ruled that a running admin opens on the grounds (S3, 27 Nov). So every part of Home a person reached with no press (the device switches, the third row of a kind) is one press away now, and this design does not hide that. The answers to (a) and (b) moved onto the grounds themselves (the band's sentence and its "Open the next" door, and Scarlet's greeting), so the two daily tasks cost no more. For the rest: the Fire plaque's quick row (GREENHOUSE Q17, ruled for every place) offers "Open the next", "Since you were last here" and "On this device"; On this device is drawn open, never folded, at the Fire's foot; and "Open on the Fire instead of the grounds" (Q9) gives back old's start exactly, after which every count above is equal or lower. Q16 asks the founder to accept this one press for Home's rarely used parts.

---

## 4. Parity

### 4.1 The ledger's Fire rows, and the Home rows the ledger puts elsewhere

| id | Function | Today | In the Fire | Fate |
|---|---|---|---|---|
| A1 | Home: needs-you list, glance, role applications, areas | `?tab=home` | the sentence, the count line, the Next card and Needs you (one list); applications listed apart; the areas folded in the rail (Q9) | kept |
| G5 | Tour card | Home, every tab in the old shell | "Replay the short tour" under On this device; the Tour switch; Scarlet's first walk replaces it when built (C10) | kept until C10 lands (Q7) |
| G6 | Gentle quests | Home | its switch under On this device; replaced by her first walk (C10); "Look at your connections" never completes (D6) | kept until C10 lands (Q7) |
| G7 | All-clear line | Home | the all clear moment (2.8), from `gardenNeeds`, never from a string; its switch stays | kept, fixed (X8) |
| G8 | Week recap | Home | its switch and line under On this device, with words that say it counts forms | kept (Q8) |
| G9 | Device switches | Home | On this device | kept |
| G10 | Simple view, show everything | Home | "Show everything" under On this device, unchanged | kept |
| G11 | Start-page switch | Home | "Open on the Fire instead of the grounds" in the garden; Home's box unchanged off | kept, fixed (D3, Q9) |
| G12 | Proposed changes link | every tab, always on Home | not drawn in the Fire: its rows are on the list; the Hall's Batches view is one press from any connector row; unchanged with the switch off | repointed by the Hall (Q17) |
| G13 | Health strip | every tab | a broken connection is a row and lights the Spring; a missing one is under Missing; the strip itself is the Spring's | moves to the Spring, as ruled; the Fire shows rows only |
| G19 | Village answers | every tab | the two asks under Missing, and in the Spring | moves to the Spring, as ruled; the Fire shows rows only |
| G20 | AI setup banner | Home, Make this yours | in Scarlet's dock on every garden screen; and under Missing at the Fire | kept, one prompt |
| G30 | Home needs sentence, role applications, role-progress door | Home | the sentence; applications listed apart, with no number (Q5); "See how roles are going" under Applications, opening `/admin/role-progress` | kept |
| G31 | Needs you now | Home | Needs you (one list) and the Next card | kept |
| G32 | Unified inbox | Home, Inbox area | merged into Needs you, as ruled (C9). Its one source on no other list, Sera's member tasks, joins the one read (Q6) | merged |
| G33 | Six-area picker | Home | folded in the rail until the Desk lens lists pages (Q9) | merged into the grounds, as ruled (C9) |
| G1 | Launch banner | above every page | the band (unchanged) and the Fire's road line | kept (the band's) |
| G3, G27 | Sera chip, Sera admin home | header, modules tab | unchanged | kept (Scarlet's) |
| G4 | Admin helper | header, Ctrl / | the dock, greeted by `fireGreeting` | kept |
| G14 | Admin help | every tab | unchanged on the Fire ("What is this page?") | kept (the frame's) |
| G21 | Admin search | header | unchanged, and inline at the Fire (2.11) | kept |
| A9 | Village brain | `?tab=brain` | a room in the Fire's row until the dock holds it | kept |

### 4.2 The Fire's units from WEAVE

WEAVE homes seven units in the Fire: the home tab, G7, G8, G11, G30, G31, G32. It found G12, G13 and G19 there too, which the ledger puts in the Hall and the Spring; WEAVE (b) recommends "the Fire shows a lantern only" for them. In this design the Fire shows each of them as a row when it needs a person and nothing otherwise, and their controls stay where the ledger puts them (4.1). WEAVE's duplicate list item 1 counts "Admin Home (Needs you now, the unified inbox and the org draft row)" among the nine surfaces that list what waits: in the garden, those three become the one list, whose rows open the Hall (HALL W5 and Q14, ruled "Yes in the garden").

### 4.3 The Fire's routes and acts

The Fire calls no write route. Every press opens a page where the act is the person's.

| Route | Who reads it today | In the Fire |
|---|---|---|
| `GET /api/admin/review/inbox` | anyone signed in; each queue by its own gate | the one read, through `useFireNeeds` |
| `GET /api/admin/launch`, `GET /api/admin/launch/facts` | their own gates (shared reads) | the road line and the launch row |
| `GET /api/admin/integrations` | its own gate | connection rows (one read; the strip's second read is not made at the Fire, U4) |
| `GET /api/admin/comms/overview`, `GET /api/admin/comms/settings` | `comms.manage` (`mayLook`) | the Tower's rows, only when the Tower makes them for this person |
| the Greenhouse's reads (GREENHOUSE.md 5.1) | their own gates | the Greenhouse's rows, only when the Greenhouse makes them |
| `GET /api/admin/open-proposals`, `GET /api/governance/role-applications` | `intake.moderate`; members | Waiting on others (applications on someone else's move), and the refusal line |
| `GET /api/admin/planting-requests` | admins and planting objectors | its `me` and `requestedBy`, for Waiting on others (after Q12) |
| `GET /api/admin/proposals` (its `decided`) | `reader()` | Since: decisions with names |
| `GET /api/approval-inbox` (decided) | its own gate | Since: decisions |
| `GET /api/admin/audit` | `isAdmin` | Since: the admin record, after Q11 |
| `GET /api/admin/players` | admin | names for the record, after Q11 |
| `GET /api/game/pulse` | anyone | The Game tonight |
| `GET /api/admin/search-index` | anyone signed in, filtered | Find |
| `GET /api/admin/review/find` | as the inbox | the Hall's Find, opened from Find |
| `GET /api/admin/helper` | admin | Missing ("Set up your guide first") |
| `POST /api/admin/helper/ask` (`guide.dock.ask`) | admin | Scarlet, unchanged |
| `GET /api/admin/proposals/count` | `reader()` | not read in the garden (G12); unchanged with the switch off |
| `GET /api/admin/submissions`, `/feedback`, `/member-tasks/bridge`, `/quest-claims` (the Inbox area's own reads) | their gates | not read at the Fire: their rows come through the one read (after Q6 for Sera's tasks) |
| `GET /api/notifications` (after Q12) | the person | the bell in Admin's header |
| `POST /api/admin/assistant/studio` | admin | ROUTE-HOMES homes it at tab home with no caller; the Fire does not wire it (Q19) |

The registry's Fire acts, each with where it opens now:

| Act | Ledger | In the Fire |
|---|---|---|
| `tab.home` | A1 | `?tab=home` lands on `?tab=fire` in the garden; unchanged off |
| `fire.today.needs-you` | A1, G30, G31 | the sentence, the Next card, Needs you |
| `fire.today.role-applications` | A1, G30 | Applications, apart |
| `fire.today.all-clear` | G7 | the all clear moment |
| `fire.today.week` | G8 | On this device, the week line |
| `fire.today.start-page` | G11 | On this device, "Open on the Fire instead of the grounds" |
| `fire.today.device-switches` | G9, G10 | On this device |
| `fire.today.tour` | G5 | On this device, "Replay the short tour" |
| `fire.today.gentle-quests` | G6 | On this device, its switch |
| `fire.today.areas` | A1, G33 | the rail, "Every page, by area" |
| `fire.today.inbox` | G32 | Needs you |
| new: `fire.today.since` | none (proposed G34, below) | Since you were last here, and the Since view |
| new: `fire.today.find` | G21 | Find at the Fire |
| new: `fire.today.village` | G1 | the road line, or The Game tonight |

`fire.today.inbox`'s help says "gathered into one list on Home"; in the garden its address becomes `?tab=fire#needs`. The registry lane is given the three new acts and the new addresses; their ids are new and frozen once added (`shared/adminActs/frozenIds.ts`).

Proposed ledger row for the overseer to add: **G34**, "Since you were last here: what arrived and what was decided, with who", Fire, new.

### 4.4 Every kind of row Home draws today, and where it goes

Every inbox source in `INBOX_SOURCES` (`shared/reviewInboxSources.ts:8-19`) is a row kind on Home's Needs you now today. Each appears in the Fire's one list with the place and door of 2.3's table. Home's other rows:

| Home row today | Read | In the Fire |
|---|---|---|
| Org chart draft, with Publish, Put it to the village, Withdraw on the row (`OrgDraftRow`) | inbox `structure` | a row whose door opens it in the Hall, where `OrgDraftRow` decides it (HALL 2.5); the act leaves the Fire's row, as HALL W5 and Q14 ruled for the garden |
| Role application row (F5) | its own two reads | asked of you: Applications; otherwise: Waiting on others |
| Inbox area: Requests (forms, first 30) | `/api/admin/submissions` | the `form` rows of the one read |
| Inbox area: Feedback (every status) | `/api/admin/feedback` | the `feedback` rows (new only, as the one count defines them); seen and planned feedback is in the Hall's Feedback room |
| Inbox area: Sera tasks | `/api/admin/member-tasks/bridge` | a new inbox source `seratask` (Q6), Hall, door the Sera board as today; until Q6, a door line under Needs you: "Sera's tasks are on the Sera board." |
| Inbox area: quest work to check | `/api/admin/quest-claims` | the `claim` rows, opening in the Hall (not `/review`) |
| Proposed changes link | count route | the `connector` rows |
| Health strip chips | integrations | connection rows and Missing |
| Village answers | launch | Missing |
| AI setup banner | helper | Missing, and the dock |
| Launch blocking sentence on the card | launch | the road line and the Ceiba's row |
| "See how roles are going" | none | under Applications |

Old addresses: `/admin` with no tab, `?tab=home`, `?tab=home&inbox=<view>` (the Inbox area's view), and every search entry of the Fire's acts land where they land today with the switch off. With it on, `?tab=home` and `&inbox=` land on `?tab=fire` (the view is dropped, since there is one list).

### 4.5 Questions for the founder: nothing here is merged, retired or newly read without a yes

- **Q1. What the Fire's own lantern means.** This design lights it whenever anything needs you, since its door opens the list of all of it. The other reading lights it only for the person's own tasks, tensions and handoffs (today's `LANTERN_OF`). Recommended: anything, so a door's light always matches what is behind it.
- **Q2. The Hall's lantern lights for the Hall's own kinds only**; a Store or Gate kind the Hall lists under "Elsewhere" lights its own place. This revises the Hall's Q6 ruling ("the Hall's lantern counts what the Hall lists"), which was given before lanterns became two-state. Recommended: yes.
- **Q3. An `item` address for the Hall** (`/admin?tab=hall&item=<inbox key>`): the Hall opens that card in full at the top. It is the Hall builder's, read only, no gate. Without it, "Open the next" lands on the Hall's Next card, which is the same item only when the Hall's order and the Fire's agree (they do for Hall kinds). Recommended: yes, in the Hall's step 3.
- **Q4. Four kinds whose place the designs and the lantern map disagree on** (X19): `intake` (Hall, where it is decided, against the Gate); `recap` (the Store, as Hall Q13 ruled, against the Fire); `letter` (the Tower, against the Players door the Hall's side door uses); `erasure` (the Gate, against the Hall's "Needs a hand"). Recommended: intake to the Hall, recap to the Store, letter to the Tower, erasure to the Hall while its card lives there. One line each in `LANTERN_OF`; the compiler holds every source to one place.
- **Q5. No number about applicants at the Fire.** The Fire lists applications with no number anywhere, and drops Needs you now's numbered kind headings for them. Home with the switch off keeps its applications line, as ruled on 28 Nov ("Home keeping its applications line"). Confirm both.
- **Q6. Sera's member tasks join the one read** as a new inbox source over `GET /api/admin/member-tasks/bridge`, read as the person, no new gate. It is the one source the Inbox area holds that no other list does. Recommended: yes, small, in the review lane's file.
- **Q7. The tour and gentle quests stay as switches** at the Fire until Scarlet's first walk replaces them (C10, ruled). Confirm.
- **Q8. The week recap** stays behind its switch, its words say it counts forms ("Forms you answered on this device this week: 4."), and the Fire's Since record does the job of saying what happened. Or retire it? Recommended: keep, reworded.
- **Q9. The start page in the garden** becomes "Open on the Fire instead of the grounds" (D3); and the six areas stay folded in the Fire's rail until the Desk lens lists pages (the end test's G26 question). Recommended: yes to both.
- **Q10. The last look on the server.** Keep "since you were last here" anchored in the person's own prefs (`prefs.fire.seenAt`, the way the bell keeps `seenAt`), written by a new `POST /api/admin/fire/seen` for the signed-in person only, so it follows them across devices. No gate beyond signed in; it writes only the person's own prefs. Recommended: yes, its own commit; until then the device, and the line says "on this device".
- **Q11. The admin record, read at the Fire.** Wire `GET /api/admin/audit` (admins only, unchanged gate) into Since, through a words table for the most common prefixes, with names from the Players read. A read-only door to a route that exists. Recommended: yes.
- **Q12. Two small fixes off main** that change what the old shell says: `fromPlanting` compares `requestedBy` with `me`, so a key's planter is not asked to co-sign it (X12); and Admin's header draws the existing bell (X20). Both change the old shell, so both need a yes. Recommended: yes to the first; the bell in the garden only.
- **Q13. The Fire for power holders who are not admins** rides the holders' garden (Rye, 28 Nov: "Yes with stewards holding all powers"; HALL Q5): their Fire is drawn from their own reads, their closed places show no lantern and leak no count. It lands with that pull request, on his word in the coordinator's session.
- **Q14. Launch steps as "needs you"** for a founder or an admin before launch, lighting the Ceiba (marking a step done is "Admins can too"). Confirm.
- **Q15. The member menu's dot** counts only `/governance/work` (X13). Count every door the holder can open from it, so a treasurer's cash rows light it? It changes a member page. Recommended: ask the menu lane; the Fire changes nothing there.
- **Q16. Home's rarely used parts are one press from the grounds** (3, second note): the device switches and any row past what the band and Scarlet name. This follows from the grounds being home (S3). The design keeps (a) and (b) at old's count by putting them on the grounds, and offers the Fire as a start page. Accept this, as the Gate's Q11 was accepted as a deliberate exception? Recommended: yes.
- **Q17. The proposed changes link (G12) is not drawn in the garden's Fire**, since its rows are on the list and its number is a second count (X6). Unchanged with the switch off. Confirm.
- **Q18. The Hall's and the Tower's checklists** each say a lantern number equals a list (HALL 6, TOWER 6). Under two-state lanterns they read "lit exactly when ...". Confirm the amendment, so every place's checklist reads the same.
- **Q19. `POST /api/admin/assistant/studio`** is homed at tab home with no caller (ROUTE-HOMES). The Fire does not wire it. Leave it for Scarlet's lane? Recommended: yes.

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Reads and logic:**
  - Server: `GET /api/admin/review/inbox` (`server/routes/reviewInbox.ts`), unchanged; its `byPlace` stays for any caller one release behind.
  - Pure logic: `orderInbox`, `mergeSections`, `decisionCounts`, `LISTED_NOT_COUNTED`, `searchedCode` (`shared/reviewInbox.ts`); `connectionRows` (`todayGlance.ts`); `launchBannerState` (`launchBanner.ts`); `roleApplicationRows` (`roleApplicationsWaiting.ts`).
  - Shared reads: `readLaunchStatus`, `readLaunchFacts` (`client/src/lib/launchReads.ts`), `readAnswer` and `inboxHeaders` (`reviewInbox/useReviewInbox.ts`).
  - The Tower's `towerNeeds` and the Greenhouse's waiting rows, as those places build them; the Fire imports their pure functions, never their pages.
- **Components:** `DecisionsLine` (with `listsApplications={false}`), `InboxRow`, `BlockedChip`, `BlockedWhy`, `sourceWords.ts`, `AdminSearch` (inline), `FeelSettings`, `replayTour`, `YourTurn`, the garden's `Fireflies`, `SeedOfLife`, `BreathingLoader`, `StatusBand` (its `season`, `moon` and `action` slots), `Place` (two-state, below), the classes in `journey/look.ts`, `gardenMemory`.
- **Scarlet:** `helperFirst` and `nothingNeeds` (`dock/dockWords.tsx`), which already take `oneThing` and `nothingWaits`.

### 5.2 New

All new files go in one folder, `client/src/components/admin/fire/`, as small files (`pages/Admin.tsx` is ratcheted at 7928 lines; `HomeBase.tsx` stays as it is for the old shell):

- **The page:** `FirePlace.tsx` (the place's body and its rail), `FireSentence.tsx` (eyebrow, sentence, count line), `NextRow.tsx` (the Next card), `NeedsList.tsx`, `ApplicationsApart.tsx`, `WaitingOnOthers.tsx`, `SinceRecord.tsx` and `SinceView.tsx`, `FireVillage.tsx` (the road line or The Game tonight), `MissingFillable.tsx`, `OnThisDevice.tsx` (wraps `FeelSettings`, the tour replay, the new start page box), `FireFind.tsx`, `FireViews.tsx` (the row of pills, and the phone's More sheet), `fireWords.ts`.
- **Pure:** `fireDoorOf.ts` (source to exact address, never bare `/admin`), `fireGreeting.ts`, `fireRecordWords.ts` (after Q11), `sinceRows.ts` (arrivals and decisions after a time, from the reads in hand).
- **The store:** `useFireNeeds.ts`, in the garden's chunk: makes the reads once, hands `NeedsInput` to `gardenNeeds`, refreshes as 2.3 says. `useLanterns.ts` reads from it.
- **Shared:** `gardenNeeds` and its types in `shared/gardenLanterns.ts`, beside `LANTERN_OF` (Q4's four lines changed there). It stays pure; the builder checks with the split gate that importing it from the garden chunk puts nothing into a member's chunk (the file's own header says it is imported by the server only today).
- **Small edits elsewhere:**
  - the `fire` entry in `shared/adminTabs.ts`;
  - `GROUND_FIRST.fire = "fire"` in `groundTabs.ts`;
  - the alias `fire` to `home` in `adminTabAliases.ts` (switch off), and `home` to `fire` for a person in the garden;
  - one render line in `pages/Admin.tsx` for `activeTab === "fire"`;
  - the shell: `lanternFor(place)` (the slot the Tower adds) fed by `gardenNeeds.lit`, the failed note for every place in `unknown`, and the band's sentence and "Open the next" door;
  - `garden/Place.tsx`: two states, "Needs you" in place of "{n} waiting" (Q18);
  - a `fireNeeds` prop on `AdminHelperHost`, garden only, passing `fireGreeting`'s answer to `GuideDock`.
- **Server, only after the founder's yes:** `POST /api/admin/fire/seen` and the prefs field (Q10); the `seratask` inbox source (Q6); `fromPlanting`'s compare (Q12, off main).

### 5.3 Order: each step leaves the Fire working

1. **The Fire door opens the Fire.** Add the key, `GROUND_FIRST`, and `FirePlace` drawing today's `HomeBase` inside it unchanged, with the `home` landing for a person in the garden. Nothing visible changes yet but the address. Before this step, the tasks of 1.3 are walked on the baseline with their press counts, kept as the "old" column of the proof.
2. **One function.** `gardenNeeds` over the inbox alone, `useFireNeeds`, and the lanterns read from it: two-state, every place's failed note, blocked rows lighting their place. This fixes X1 to X3, X16 and X17 on the grounds.
3. **The sentence, the Next card and the one list** in `FirePlace`, with `fireDoorOf` (and the Hall's `item` address after Q3). `HomeBase` leaves the Fire. Applications apart, with no number (X4, X7, X8).
4. **The band and Scarlet** from the same answer: the band's sentence and "Open the next"; `fireGreeting` into the helper host (X14, X15).
5. **Waiting on others**, with the refusal lines (X5) and, after Q12, the planted keys (X12).
6. **The village**: the road line and the launch row lighting the Ceiba (after Q14); The Game tonight after launch.
7. **Since you were last here**, from the arrivals and the decided lists; then the admin record after Q11; then the server's last look after Q10.
8. **The other places' inputs**: the Tower's rows, the Greenhouse's rows, connections lighting the Spring, as each place's builder lands its pure function.
9. **Find at the Fire**, On this device, Missing, and the start page box (D3).
10. **The phone**: Scarlet's one line, the thumb bar, the folds.
11. **Spanish fragments**, and the voice and design gates on every new file.

### 5.4 Tests that prove the tasks end to end

The browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390) run on the end test's local server, seeded with: one connector batch of 3; one org chart draft that is blocked; one Sera intake batch; 2 forms (one sent on 20 Nov); 1 feedback note; 1 forum report; 1 role application asked of Ada and 1 asked of nobody she is (a decider elsewhere); 1 outside proposal; a key Ada planted; one cash owed row; one approval that lapses in 2 days; an open launch blocking step; one connector change Bea accepted after Ada's last look. Each test runs with the switch on and off, and asserts the press count and the record written by the place the door opened.

**The agreement test, above all others: `fire.agree`.** For each of the end test's people (Ada, Bea, Cal, Dee, Eli, Fay, Gus, Hal, signed out, and Ada at 390), signed in as that person:

1. Read the grounds: which lanterns are lit, which carry the unknown note, the band's sentence and its door.
2. Read the Fire: the sentence, the count line, the Next card's key, every row's key and place, the applications, Waiting on others.
3. Read Scarlet's first words in the helper.
4. Read `GET /api/admin/review/inbox` (and the other inputs) directly as that person, and compute `gardenNeeds` in the test.

It then asserts, all of them, for each person:

- the set of lit lanterns equals the set of places that hold a Fire row, exactly; a dark lantern has no Fire row; a place with the unknown note is a place whose input failed;
- the band's number of places equals the number of lit lanterns, and its door opens the Next card's item;
- the Next card's key equals `gardenNeeds(...).first.key`, which equals `orderInbox` of the rows, blocked first;
- the count line's number equals the inbox's `counts.decisions`, and it equals `/admin/review`'s count line for the same person;
- Scarlet's greeting contains the Next card's words when anything waits; is the "Nothing needs you" line exactly when the Fire says the all clear; and never claims quiet while any place is unknown;
- no digit stands within any application row, the Applications heading or line, the lanterns or the band, except the band's count of places;
- every row's door is never bare `/admin`, and opening it lands on a page where that person has something to press (the end test's "control found" probe);
- for Gus, Hal and signed out: nothing new is drawn, and the reads made are the same as with the switch off;
- for Eli and Fay before Q13: unchanged from the baseline; after Q13, their lanterns are only on their open places, and closed places carry no lantern and no count.

Task tests:

- `fire.a.know`: grounds at 0 presses: the band's sentence and the lit lanterns agree (as above).
- `fire.b.first`: "Open the next" in 1 press opens the 20 Nov form's card in the Hall; Done in 2 writes the same status as the old All forms tab.
- `fire.c.since`: after Bea accepts a change, Ada's Fire says "Bea accepted ..." under Since in 1 press; with Q11, an admin record line with a name.
- `fire.d.find`: "mail settings" finds its control in 3; "B-71" offers "Find B-71 in the Hall" first.
- `fire.e.launch`: before launch the road line names the open step and its door opens that stone; after the seeded launch, The Game tonight shows the season, the moon and the pulse's newest lines.
- `fire.f.holders`: Dee's Fire says the refusal line where the open proposals were silently missing; Eli and Fay as above.
- `fire.g.unknown`: with one queue's route made to fail, that place's lantern carries the unknown note, the count line says "At least", the all clear is never drawn, and Scarlet says she could not read it.

Unit tests:

- `gardenNeeds`: every `InboxSource` has a place (compile time) and a door (`fireDoorOf` never returns bare `/admin`); blocked rows are rows; applications are rows that are never counted; a planted key of the reader's own is under `others` (after Q12); a failed input is in `unknown` and lights nothing.
- `fireGreeting`: `nothingWaits` only when rows and unknown are both empty.
- `sinceRows`: nothing before the last look; a look by another person on the device is no look.
- Every `fireWords` line has its brief form, and passes `scripts/check-voice.mjs`.
- With the switch off: `/admin`, `?tab=home` and every Home part draw byte for byte as the baseline (`DIFF-switch-off.md` method).
- Contrast: `client/src/lib/modePalettes.test.ts` on the night look, tokens only in the new files; `scripts/check-design-rule.mjs`; the bundle budgets and the split gate.

### 5.5 What goes to other lanes

- **The Hall's builder:** the `item` address (Q3); the Hall's lantern for its own kinds (Q2); `intake` and `erasure` in the Hall (Q4).
- **The frame and garden lanes:** two-state `Place`; `lanternFor` fed by `gardenNeeds`; the failed note for every place; the band's sentence and door; the Fire plaque's quick row (GREENHOUSE Q17); the dock's `fireNeeds` prop.
- **The Tower's and the Greenhouse's builders:** export their waiting rows as pure functions the Fire can call with reads already made.
- **The Store's design:** `recap`, `cash`, `owed`, `mint`, `cycle`, `exit` doors, which the Fire's table names as today's pages until the Store moves them.
- **The coordinator** (off main, small, after Q12): the planted key compare; the old Home's X7 and X8 (a mark word over zero, an all clear beside a launch blocker), which are untrue lines on the live site today.
- **The registry lane:** the three new acts and G34 (4.3); `fire.today.inbox`'s new address.
- **The end-test lane:** the seed of 5.4 and `fire.agree` as the Fire's proof.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Fire's door opens the Fire, and the band's "Open the next" opens the first thing that needs the person.
- [ ] One answer: the Fire's list, every lantern, the band and Scarlet's greeting are drawn from `gardenNeeds`, and `fire.agree` passes for every one of the end test's people.
- [ ] Lanterns are two-state and mean only "needs you": no number on any lantern; lit exactly when the place holds a row for this person; a failed read is said as unknown on that place.
- [ ] The next step is always visible: the Next card on arrival, and the same item named by the band and by Scarlet.
- [ ] Every row opens the exact thing in one press, never a bare tab, and lands where the person has something to press.
- [ ] Waiting on others is shown apart, plainly, and never as a demand or a light.
- [ ] Since you were last here is true: it lists what arrived and what was decided, with who, from reads that name them, and says what it cannot see.
- [ ] No person is scored, ranked or counted: applications are in arrival order, with no number anywhere in the Fire; the week recap says it counts forms and stays behind its switch.
- [ ] The all clear is never said while anything is unknown, and is never beside a launch blocker.
- [ ] No more presses than today for any task in 3, except the one press to Home's rarely used parts that the grounds being home costs (Q16), and that only if the founder accepts it.
- [ ] Works at 390 wide: Scarlet's one line first, the thumb bar, targets 44px, nothing wider than the screen.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot: `/admin`, `?tab=home`, `&inbox=`, and every Fire act's search entry, with the switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Scarlet presses nothing and marks nothing done: tested against the golden and injection sets for the Fire.
- [ ] No new gate, and no read anyone could not make today: every input is a route the person is let into today; the test asserts that every request the Fire makes for a person answers the same status for them with the switch off.
- [ ] Nothing in the ledger's Fire rows is lost: A1, G5 to G11, G30 to G33 open where 4.1 says, and G12, G13, G19, G20 are where the ledger puts them, with their rows at the Fire.

---

## 7. The overseer's first round (28 Nov)

Read against the four gates. Approved to build in the order of 5.3, with the rulings below, by the same rule as the other places. The Fire's one function, `gardenNeeds` in `shared/gardenLanterns.ts`, is the piece every other place depends on, so it is built first and owned by the frame lane, with each place's builder adding only its own kinds.

| Q | Ruling | For Rye at the end |
|---|---|---|
| Q1 | Anything that needs the person lights the Fire. A door's light always matches what is behind it. | |
| Q2 | Yes. Each place lights for its own kinds only. This amends the Hall's Q6, which was ruled before lanterns became two-state. | |
| Q3 | Yes, in the Hall's step 3. Read only, no gate. | |
| Q4 | As recommended: intake to the Hall, recap to the Store, letter to the Tower, erasure to the Hall while its card lives there. When the Gate's person sheet is built and the card moves, its line in the map moves with it. One source, one place, held by the test. | |
| Q5 | Confirmed, both halves. | |
| Q6 | Yes, small: a new inbox source read as the person, behind that route's own gate, with the test that a person without the door gets no row and that a read that fails says unknown, never zero. | |
| Q7 | Confirmed. | |
| Q8 | Keep it, reworded so it says what it counts. | |
| Q9 | Yes to both. | |
| Q10 | Yes, its own commit: it writes only the signed-in person's own setting. Until it lands the line says "on this device". | |
| Q11 | Yes, as a short record with a door. The searchable record has one home, the Spring's Record view (SPRING.md Q2); the Fire shows the newest lines in plain words and opens the Spring for more. Never two readers of the trail that can disagree. | |
| Q12 | The co-sign fix: yes, off main, small, through the coordinator. A person asked to co-sign their own key is a wrong ask on the live site. The bell: in the garden only. | Told as a live defect. |
| Q13 | Rides the holders' garden pull request, on his word in the coordinator's session. | His word in the coordinator's session. |
| Q14 | Confirmed, under his ruling that admins may mark launch steps. | |
| Q15 | The menu lane's. The Fire changes nothing there. | Asks: should the member menu's dot count every door a holder can open, so a treasurer's cash rows light it? |
| Q16 | Accepted as a deliberate exception, because the grounds being home is his ruling, and "Open on the Fire" gives the press back to anyone who wants it. The answer to "does anything need me" and the first item are on the grounds themselves, so the daily tasks cost no more. | Listed as a deliberate exception. |
| Q17 | Confirmed. Unchanged with the switch off. | |
| Q18 | Confirmed. Every place's checklist reads "lit exactly when". | |
| Q19 | Yes, leave it to Scarlet's lane. | |

### What the builder does first

Step 1 is the function and its test: for every person the end test seeds, the Fire's list, every lantern, the band's line and Scarlet's greeting agree. Nothing else is built on a second count. The untrue lines found on the live site ("All clear for today." above "3 things need you"; "Waiting" over "0 decisions waiting on you"; a refused read shown as empty) are the first cases in that test.

### What goes to other lanes

- **The frame lane:** `gardenNeeds` and the band's "Open the next".
- **The coordinator** (small fixes off main): Q12's co-sign fix; the all-clear line that can sit above waiting work; refused reads shown as empty on Home.
- **The Hall's builder:** Q2, Q3 and Q18's amendment. **The Tower's builder:** Q18's amendment.
- **The frame lane, Scarlet's slice:** she is never told what waits today, and in the garden her dock is not mounted with it; her greeting reads `gardenNeeds`.
- **The registry lane:** the table of every count and sentence that claims something waits (1.2), with where each comes from.

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 6 are the design and section 7 is the overseer's first round; where a line below differs from section 7, this section governs.

### Rye's answers

| Q | His answer | What the builder does |
|---|---|---|
| no. 1 (Fire Q13) | "Yes with stewards holding all powers - until they pass them off" (28 Nov, coordinator session) | The Fire shows a power holder who is not an admin only the rows their own reads give them. This agrees with section 7, Q13. It still lands as its own pull request, the holders' garden pull request, on his word in the coordinator's session. |

### Still open, with the suggestion he will see

| Q | Question | Suggested | Until he answers |
|---|---|---|---|
| no. 7 (Fire Q15) | Should the dot on the member menu light for every door a power holder can open from it, so a treasurer sees cash rows waiting? | Yes (collator's suggestion). A light that misses someone's work tells them nothing waits when it does; the menu lane builds it from the same count the Fire reads. | The dot counts only the deciders' queue. |
| no. 37 (Fire Q16) | Accept the few deliberate extra presses: one ask before forgetting a person or making a new invitation, one ask on each of four money acts that cannot be undone, and Home's rarely used switches one press further away? | Yes. Each guards something that cannot be brought back, and "Open on the Fire" gives the Home press back to anyone who wants it. | Built with these exceptions and listed for you. |

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.4), and first on a phone as a one line block with her greeting and one button, "Hi Rye. One approval lapses Monday. Open it?" (2.13). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar, with "Open it" kept as the thumb dock's one press.
- **Two thirds for the work.** The Fire had its own narrow right rail of about 16rem holding Find and the launch line. The side panel's Find anything replaces the Fire's Find (its code row "Find B-71 in the Hall" and its name row carry over), and the launch line or The Game tonight moves into the two thirds as a short block under the Next card.
- **Free text.** The Fire has no free text box of its own. Scarlet's box in the side panel is the only one, and it grows and takes voice like every other.
- **Pictures.** The Fire has no card with a picture today. It keeps the Seed of Life drawn small beside the all clear line, its own painting small beside its name, and a face or initials beside any person a row names ("Rowan sent it").
- **Full panel.** None. The Fire decides nothing in place: every row is a door to the place that decides it, and that place draws the full panel.
- **One line with "more".** Its own acts are the device switches (Tour, Gentle quests, All clear line, Weekly recap, Show everything, Replay the short tour, the start page), all of which can be undone.
- **Rooms.** The row keeps Today and Since; On this device and Village brain, which sit behind More today, are shown behind "More rooms" at the end of the one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.

### Answered on 28 Nov, second round

Rye answered the collated questions page in the coordinator's session. His words: "Go with your suggestions except for 22. no, or explain why yes... 34. explain" (28 Nov, coordinator session).
So every question below is answered as suggested. Each supersedes its row under "Still open" above.
A yes that changes who may do or see something, or moves or sets value, still lands as its own pull request on his word in the coordinator's session.

| No. | Design question | Question | His answer |
|---|---|---|---|
| 7 | Fire Q15 | Should the dot on the member menu light for every door a power holder can open from it, so a treasurer sees cash rows waiting? | Yes. |
| 37 | Fire Q16 | Accept the few deliberate extra presses: one ask before forgetting a person or making a new invitation, one ask on each of four money acts that cannot be undone, and Home's rarely used switches one press further away? | Yes. |
