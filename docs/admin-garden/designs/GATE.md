# The Gate: from a person applying to that person seated, as one place

Design only. Written 28 Nov 2026 from `wt-garden-whole` at `b23072f3` (read only), against `docs/DESIGN_RULE.md`, `docs/REVIEW_INBOX_PLAN.md`, `lanes\VOICE.md` (version 3), `PLAN.md` sections 3, 6, 7 and 10, `WEAVE.md` (list (a), items 1 and 3), `lanes\frame-scarlet\ROUTE-HOMES.md` (Gate, and the `/api/governance` family), `lanes\PARITY-LEDGER-195.md`, `end-test\FINDINGS.md`, and `design\HALL.md`, whose structure this follows. The coordinator's steward powers lane (main `b2b14cf0`, writing `docs/POWER_SOURCES.md` and a snapshot tool) supplied the facts that section 1.5 checks against this tree.

Rules this design keeps:

- No permission changes and no new server gates. Every press runs an existing route as the person.
- Nobody is scored against anybody. A score card belongs to one interviewer about one applicant, and is never summed, averaged, set beside another applicant's or turned into an order on any screen.
- No number counts applicants anywhere in the Gate. Applications are listed in the order they arrived.
- Recusals and score cards keep exactly today's visibility (`mayReadScorecards`, `shared/applicationReview.ts:367-378`; recusals are listed by no route, `server/lib/applicationReview.ts:564-599`).
- The three interview calls are the spine of the progression. People listen to voice notes themselves. The guide may read applications and voice, and never ranks, scores or recommends an applicant (the founder, 28 Nov: "yes covers voice"; "our onboarding process is still very much relational and human to human connection based, hence the 3 interviewing calls").
- Any change to how powers are held is a numbered question for the founder, never a build step.
- With `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: one step is one press or one typed entry. Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` Home. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds. Presses made by someone other than the person doing the task (the applicant, an interviewer, the circle) are counted in their own column.

Paths below are relative to `wt-garden-whole\`.

---

## 1. Today, honestly

### 1.1 Every surface from application to seated

**The applicant's side** (public or member pages; not admin's, but every stage of the progression shows on them):

| # | Surface | Address | Who uses it | What is decided there | Code |
|---|---|---|---|---|---|
| G1 | Role cards and front doors | `/roles`, `/roles/select`, `/roles/:slug`; `/join` and `/apply` redirect to `/roles` (`client/src/App.tsx:472-480`) | anyone | which door a person takes: "Propose for {seat}", "Apply for this role", "Apply early", raise a hand | `pages/Roles.tsx:251-299,790-830`, `pages/RoleDraft.tsx:352,665-679,769-787`, `components/power/SeatAction.tsx:139-210`, `shared/seatApplyLinks.ts:46-73` |
| G2 | The public application form, voice first | `/propose-a-role`, `/propose-a-role/:token`, `/propose-a-role/confirm` (`App.tsx:528-530`) | anyone, no account | six steps: "Get to know us", "About you", "Your value", "The terms", "Your first moon", "Review & submit"; voice notes and per answer clips with a consent tick; "Send my application" | `pages/ProposeARole.tsx:228,507,631-946`, `components/fireflyPath/applyWords.ts:10-38`, `StoneBar.tsx:32-45`, `Thresholds.tsx:139,325-418`, `components/voice/*`, `fireflyPath/applyWordsT.ts:28-44` |
| G3 | The member's application | `/propose?type=role_application` (`App.tsx:570`) | a signed in member | "Propose and align", which opens the holder path or a ballot | `components/governance/roleApplicationType.ts:170-200`, `ProposalWizard.tsx:450-480` |
| G4 | A raised hand on a seat | the role card's textarea | a member who does not read the terms | lands as a `role-application` row in All forms | `SeatAction.tsx:139-156`, `Admin.tsx:783-796` (`RaisedHandTerm`) |
| G5 | Waiting list for a coming soon role | the role card's "Join the waitlist" | anyone | "Notify me" | `components/roleCard/ComingSoonRoles.tsx:62,112-119`, `WaitlistForm.tsx:60,82-111` |
| G6 | The applicant's own page | `/application-status/:ref` (`App.tsx:577`) | the applicant, by token or signed in | add references, refine the proposal, send it to the circle, answer a counter offer, withdraw, ask for a new invitation | `pages/ApplicationStatus.tsx:151-749`, words `shared/applicantWords.ts:589-817` |
| G7 | Accepting the invitation | `/register?invite=` (`App.tsx:525`), then `/welcome`, `/door/:code`, `/aboard` | the adopted applicant | "Create account" | `pages/Register.tsx:258,428-429`; seating on arrival `server/lib/openProposalDecide.ts:744-783` |

**The team's side:**

| # | Surface | Address | Who uses it | What is decided there | Code |
|---|---|---|---|---|---|
| G8 | The arrival desk | `/admin?tab=submissions`, panel "Role applications from people with no account" (in the Hall today) | admins; its reads ask `intake.moderate` | the public link and per person links, "Transcribe all waiting", "Write down the words"; no decision: each row's door "Open its page, where it is walked through and decided" | `components/admin/OpenProposalsPanel.tsx:168-370`, `Admin.tsx:707-736`; server `routes/openProposals.ts:1004-1174` |
| G9 | Home's list | `/admin` Home: "Role applications waiting" | admins | doors only | `components/admin/HomeBase.tsx:163-176`, `roleApplicationsWaiting.ts:106-110`, `UnifiedInbox.tsx:114` |
| G10 | The review list | `/admin/review`, kinds "Applications for a role" and "Proposals from outside the village" | by each queue's reads | doors only | `reviewInbox/sourceWords.ts:80-89` |
| G11 | The deciders' page | `/open-proposals/:id` (`App.tsx:574`) | members (`terms.read`); acts by the flags in `p.you` | everything: the walkthrough's one act per stage, our review, scorecards, recusal, conversation notes, the circle's consent, terms, adopt, decline, invitation | `pages/OpenProposal.tsx:129,289-708`, `components/openProposal/Walkthrough.tsx:57,190-455`, `components/review/ReviewPanel.tsx:87-308`, `TermsWeOffer.tsx:170-336`, `ConversationNotes.tsx`, `ContractPrice.tsx:51-64` |
| G12 | The references page | `/open-proposals/:id/references` (`App.tsx:573`) | interviewers and placers | claim a reference, write notes, mark it followed up | `pages/ApplicationReferences.tsx`, `Walkthrough.tsx:326-330` |
| G13 | A member's application | `/role-applications/:id`; `/seat-applications/:id` rewrites to it (`App.tsx:82-88,572,579`) | members; acts by `adoptRefusal` | consent, adopt ("Align for the village"), put to the village, withdraw | `pages/SeatApplication.tsx:90-126,298-495` |
| G14 | How roles are going | `/admin/role-progress` (`App.tsx:496`); `/role-measures` lands on its `#role-measures` | admins and circle leads (`GET /api/role-measures` decides) | nothing; measures | `pages/RoleProgress.tsx:200-472` |
| G15 | Compare proposals (in the Hall) | `/admin?tab=compare` | admins; split behind `intake.moderate` | a saved split of deliverables for a shared role | `components/admin/CompareTab.tsx:489`, `routes/proposalCompare.ts:103-152` |
| G16 | Drafted letters | inside Players, under Agent accounts | admins | Send, Save changes, Discard a drafted first reply or decision letter | `components/admin/LetterDraftsPanel.tsx:17,121`, `AgentsPanel.tsx:277` |
| G17 | The org chart's seats | `/admin?tab=org-chart&circle=&role=` | `org.seat` (seat, unseat), `isAdmin` (forget) | seat, unseat, forget, seat asks, role fields | `components/admin/OrgChartTab.tsx:305-814`, `power/SeatSomebody.tsx:68-124`, `SeatClaimAsks.tsx:96,103` |
| G18 | The role editor | "Edit this role" on `/roles` cards and at org chart level 3 | `org.decide` or admin (`useEditAccess`) | listing and door, commitment, "Shared or whole", interviewers in order, pay on offer | `components/roleEdit/RoleEditor.tsx:207-552`, `roleEditApi.ts:89-153`, `server/routes/roleEdit.ts:111-270` |
| G19 | Waiting lists | `/roles`, admins only | admins; letters `comms.manage` | Remove, write to everyone waiting | `components/roleCard/WaitlistAdmin.tsx:58-104`, `WaitlistLetter.tsx`, `Roles.tsx:371,846-850` |
| G20 | Role renewals | `/season#plan`, `?renew=<seat>` | holders; `org.seat` renews all | Carry on, Take it back, "Renew all filed roles" | `components/seasonPlans/RoleCarryOn.tsx:114-182`, `components/season/YourPlan.tsx:36,595-600`, `server/routes/roleRenewal.ts:31-93` |

**Every other Gate surface:**

| # | Surface | Address | Who uses it | What is decided there | Code |
|---|---|---|---|---|---|
| G21 | Players | `/admin?tab=players` | admins; `operator.accounts` | access (member, admin, founder), stage, sign out everywhere, delete; personal task lists; agent accounts | `components/admin/PlayersTab.tsx:25-252`, `PlayerCard.tsx:247-494`, `AgentsPanel.tsx:90-283` |
| G22 | Power groups | `/admin?tab=game-roles` | admins; appoint `proposal.decide`; admin access `operator.accounts` | appoint, remove, a group's admin access | `components/admin/GameRolesTab.tsx:46-301`, `AppointToRole.tsx:46-80`, `PowerGroupDialogs.tsx:81-258` |
| G23 | The handover | `/admin?tab=handover` | admins; `power.assign` | give a group a power, hand it to the village, bring it back | `components/admin/HandoverTab.tsx:105-427` |
| G24 | What this village looks after | `/powers` (`App.tsx:439`) | everyone; members see raised hands | nothing; read only | `pages/Powers.tsx:73-205` |
| G25 | Voting weights | `/admin?tab=governance-weights` | admins; governance module | each member's weight, several at once, history | `components/admin/VotingWeightsPanel.tsx:126-519` |
| G26 | Portal visitors and invitation requests | `/admin?tab=portal-visitors` | admins; reads `intake.moderate`, promote `member.superVouch`, invite `member.vouch` | Promote to member, Decline, Invite to join, Make member, Forget | `components/admin/PortalVisitorsTab.tsx:118-374`, `InvitationRequests.tsx:94-169` |
| G27 | Role discovery, Art library | `?tab=role-discover`, `?tab=art-library` | admins | the Human Design mapping; each role's painting | `RoleDiscoverTab.tsx:20-116`, `ArtLibraryTab.tsx:24-104` |
| G28 | One person's public sheet | `/profile/:handle` (`App.tsx:518`) | members | nothing | `pages/PublicProfile.tsx:209-351` |
| G29 | Door requests | `/rites` | `member.vouch` | let someone in, turn them away, link it (`/api/rites`, ROUTE-HOMES) | the rites pages |
| G30 | The Gate in the garden today | the Gate door | admins in the garden | nothing of its own: eight old tabs in a frame | `components/admin/gardenMount/AdminGardenShell.tsx:101-191`, `groundTabs.ts:63-80`, `shared/adminTabs.ts:44-57` |

### 1.2 The stages and the email each one sends

Six stages, derived on every read from the steps the application has (`shared/applicantOnboarding.ts:220-235`, the founder's order of 27 Nov). A member's first role application walks four of them (`MEMBER_TRACK`, `:480`). The three calls are set per role in the editor ("Interviewers, in order"); for Amora they are Ops, Community and the final call with the Visionary (`org.final_call_role`, `shared/gameVariables.ts:3019`).

| Stage | The call in it | What moves it | Who may press | Email to the applicant (key, subject) |
|---|---|---|---|---|
| Received | | confirm by the emailed link (`POST /api/open-proposals/confirm`) | the applicant | `open-proposal:<id>:confirm`; then `:status`, "Where your application is", which says "we review 1 to 2 weeks after" the role's deadline when it has one (`routes/openProposals.ts:869,962-993`) |
| Our review | Call 1 (Ops) | first reply (`POST .../applications/:ref/first-reply`), or with review first on: Invite or Not invited; then the call's scorecard; then Shortlist | first reply: the welcoming role or `org.seat`; invite and shortlist: `org.seat` | first reply: "We've picked up your proposal"; invite: "An invitation to talk with {village}"; not invited: "Thank you for applying to {village}"; a shortlist yes: "Next up: your references and your proposal" (`shared/applicantStageLetters.ts:88`) |
| References and proposal | Call 2 (Community) | Ask for references; the applicant gives them; each is followed up; the call's scorecard | `org.seat`; follow up by the claimed owner | the stage letter carries the ask and goes once (`server/lib/applicantOnboarding.ts:209-234`); a written up call: "Let's talk" or the next stage letter |
| Final conversation | Call 3 (Visionary) | Move to the final conversation; its scorecard | `org.seat` or the final call role | "Next up: your final conversation with {role}" |
| Agreement | | Send it to the anchor circle; the circle consents or objects; counter offers until both agree; Adopt | the applicant, or Ops, the Visionary or a placer (`mayTeamSend`); adopt `org.seat` | "Your proposal is with {circle}"; terms: "We've suggested some changes"; adopted: "{Anchor circle} accepted your proposal" with `all-hands.ics`, or the invitation letter |
| Start | | Start now (Ops only); seated on adoption, on arrival, or by the hourly `season-plan-turn` | Ops | none |
| Any stage | | Decline | `org.seat`, not while our review waits | "Your proposal to {village}", with other ways in (`org.decline_next_steps_*`) |
| After 90 quiet days | | the hourly tidy, the one move without a person | none | "Your application to {village}" (`routes/openProposals.ts:1233-1285`); a warning bell to `org.seat` holders at 75 days |

The clock also sends "A gentle reminder: your conversation with {role}" after 5 days unbooked (`server/lib/applicantNudges.ts:42-121`), and bells the team after 3 days on a step, which is the founder's "review 1 to 2 weeks after the deadline, then 3 day nudges" (`REVIEW_WINDOW_DAYS = 7`, `server/repos/applicationReview.ts:468-505`).

### 1.3 The eight tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) See who has applied for what, and where each stands | All Forms: the panel opens itself when one waits and lists "Applications by stage" with a number per stage. Member applications are not in it: Home, "Open the whole review list", where they carry no stage | 1 (2 for both kinds) | Gate door (opens Players: no applications in the Gate at all); the Hall door (opens Compare), All forms | 3, leaving the Gate (4 for both kinds, leaving the garden) |
| (b) Take one applicant through every stage | section 1.3.1 | 24 decider presses on the one complete path; the default path cannot finish (D1) | + 1, and the deciders' page leaves the garden | 25 |
| (c) Decline kindly | All Forms, Open its page, Decline, Yes, decline it | 4 | Hall, All forms, Open its page, Decline, Yes | 5 |
| (c) After "Not shortlisted" | the press records the answer and sends nothing; then Decline, Yes | 1 + 2 | | |
| (c) A member's application | no decline route; it ends through its ballot or a "cannot" outcome (`seatApplications.ts:1080-1198`) | not possible | | not possible |
| (d) Open a role and list it | Org Chart, circle, type a name, Add role, the role's row, Edit this role, set Open, Save and update the role | 8 | + 1 (Gate opens Players, then Org Chart) | 9 |
| (d) Edit a role's words | Org Chart, circle, role, edit a field, Save | 5 | | 6 |
| (d) Make a role shared, with a commitment range | Org Chart, circle, role, Edit this role, "Least one person may propose", "What the role needs in all", Save | 7 | | 8 |
| (d) Close a role | no control. Nearest: Org Chart, circle, role, Edit this role, Unlisted or untick Door, Save | 6 (and it is only closed to new applications) | | 7 |
| (e) Seat someone by hand | Org Chart, circle, role, choose a member, Seat (no confirm) | 5 | | 6 |
| (e) Unseat | Org Chart, circle, role, Unseat, OK on the browser prompt | 5 | | 6 |
| (e) Hand a seat from A to B | unseat A (5), choose B, Seat | 7 | | 8 |
| (f) Give a person a power group | Power groups, "Appoint a member…", Appoint | 3 | Gate (Players), Power groups, choose, Appoint | 4 |
| (f) Take a power group away | Power groups, ×, Remove | 3 | | 4 |
| (f) Give a group a power | The Handover, "Choose a power group", "Give this group the power", OK | 4 | | 5 |
| (g) Admit a visitor who asked to be invited | Portal Visitors (last in its rail group), Promote to member (no confirm) | 2 | Gate, Portal Visitors (last of eight in the row), Promote | 3 |
| (h) Find one person and see all of their standing | Players, type, Email addresses; then Org Chart and every circle (roles held cannot be found by person), every Power groups card, Voting Weights, Badges in the Greenhouse, Departures, type `/profile/:handle` | 9 or more, across 5 tabs and a page; roles held not findable | | 10 or more, across 4 places |

#### 1.3.1 Task (b), stage by stage, today

The only path that reaches the end from the client is the one with `org.review_before_conversations` on. It defaults to off (`shared/gameVariables.ts:3182-3188`).

| Stage | Act | Decider presses | Others' presses | Email |
|---|---|---|---|---|
| Arrive | All Forms, "Open its page…" | 2 | | |
| Read and listen | read the text (scroll); play each voice note | 1 a note | | |
| Our review | "Invite to the conversations" (no confirm); the default path has no button (D1) | 1 | | invited letter |
| Call 1 | | | interviewer: 3 levels, 3 lines, gut, "Add my scorecard" = 8 | "Let's talk" |
| Shortlist | "Shortlist" (no confirm) | 1 | | "Next up: your references and your proposal" |
| References | "Ask for references" (no confirm) | 1 | applicant: about 12 typed entries, open, send | |
| Follow ups | per reference: I'll follow up, notes, Followed up, Save my notes | 12 for three | | |
| Call 2 | | | interviewer: 8 | |
| Final | "Move to the final conversation" (no confirm) | 1 | | final conversation letter |
| Call 3 | | | Visionary: 8 | |
| Send to the circle | "Send it to the anchor circle", "Send it" | 2 | or the applicant, 2 | "Your proposal is with {circle}" |
| The circle | | | each asked holder: Consent, 1 | |
| Terms | change a field, "Save revision {n}" | 2 | applicant: I accept per row, Send my answers | "We've suggested some changes" |
| Adopt | "Adopt for the village" (no confirm; +1 for each warning tick or buddy) | 1 | | adopted letter or invitation |
| Seated | nothing; seated on adoption or on arrival | 0 | applicant: Create account | |
| **Total** | | **24** | | |

### 1.4 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. The first reply has no button, so on the default path the shortlist never appears.** `POST /api/governance/applications/:ref/first-reply` exists (`server/routes/applicationReview.ts:344`) and nothing in `client/src` calls it (searched for `first-reply`, `firstReply` and `first_reply`: only a letter label, a bell word and a step label). With review first off, the walkthrough says "Send the applicant a first reply." and its one act is "Go to our review" (`shared/applicantOnboarding.ts:411`), an anchor to `#op-decide-panel`, which holds only Adopt and Decline. The shortlist branch (`:422-429`) is reached only after a first reply is stamped. Sending a drafted first reply from Players does not stamp it either (`server/routes/letterDrafts.ts`).
- **D2. Member applications have no scorecards and no "Step out".** `ReviewPanel` is mounted only in `OpenProposal.tsx:504`. `SeatApplication.tsx:495` draws the walkthrough, so its "Go to the conversation" links (`Walkthrough.tsx:217-219`) and the server's notice links (`scorecardHref`, `server/lib/applicationReview.ts:131`) land on nothing. Its references have no page either (`Walkthrough.tsx:326` builds the link only on `/open-proposals/`).
- **D3. "Make a link to the full proposal" always fails.** `WayInNote.tsx:22` posts to `/api/open-proposals/:id/full-proposal-link`; the server has only `/api/governance/open-proposals/:id/full-proposal-link` (`server/routes/openProposalDecide.ts:806`). Every press reads "The link could not be made."
- **D4. Choosing who follows up a reference has words and no screen.** "Pick who follows up" and "Give it to them" exist (`onboardingWords.ts:77,81`), `references.mayAssign` is served and never read, and the route header names `/references/:id/owner` (`server/routes/applicantOnboarding.ts:10`) with no handler registered.
- **D5. The Gate door opens Players, and its lantern is always dark.** The first row is Players (`groundTabs.ts:78-80`). Only the Hall gets a count (`AdminGardenShell.tsx:102-118`), so the Gate reads "Nothing waiting." while invitation requests, seat asks and applications wait.
- **D6. A member with admin access through a power group finds the Gate closed.** `simpleNav` keeps only Home, All Forms and Feedback for any account role below admin (`adminFeelState.ts:26-41`), before the garden reads its rows (`Admin.tsx:7746`), so the place says "Nothing here is open to you." even to an `org.seat` holder.
- **D7. The steward's Portal visitors prints `auth_required`**, and Home and All Forms silently leave out open proposals she may not read (`FINDINGS.md`, the steward's panel).
- **D8. A role cannot be closed.** No control retires a role; the nearest is Unlisted or the door (`RoleEditor.tsx:298-410`). `rest_seat` exists only as a structure draft op (`server/lib/orgDrafts.ts:1086`).
- **D9. A removal that says it worked and did not.** Power groups lists holders that include seat bridged ones (`server/index.ts:24588`); its × deletes only direct rows (`:25486-25488`) and toasts "Removed" while the person keeps the powers through their seat.
- **D10. The applicant's "Read the role again" opens plain `/roles`**, not their role (`ApplicationStatus.tsx:718-746`); the deciders' back link is always "Your profile" (`OpenProposal.tsx:293-300`).

Duplicates:

- **U1. Waiting applications are listed in four places**: All Forms, Home, the unified inbox and `/admin/review`, and How roles are going links to Review as a fifth door.
- **U2. Three ways to admit a visitor**, with three gates: "Promote to member" (`member.superVouch`), "Make member" (`member.superVouch`) and "Invite to join" (`member.vouch`, a link to copy, no email) (`PortalVisitorsTab.tsx:317-332`, `InvitationRequests.tsx`).
- **U3. Two kinds of "role"**: the Access select on a player card edits the account role; Power groups edits capability groups; both are roles to the server (`/api/admin/users/:id/role`, `/api/roles`).
- **U4. Powers are moved in four places**: Power groups (who is in a group), The handover (what a group carries), the org chart's "power groups on a role" (`RolePowerGroupsEditor.tsx:39-73`), and Hand over powers on `/journey-to-launch` (C8), with `/powers` read only beside them.
- **U5. Two "Carry on" buttons on one tab** do different things: one opens a new application (`shared/seasonPlans.ts:404-415`), the other files a moon renewal (`RoleCarryOn.tsx`).
- **U6. A role's words are edited in two places**: the org chart's level 3 fields with the save bar, and the role editor's dialog.

Confusing spots:

- **C1. Applicants are counted.** The desk's summary carries a count badge and "{Stage}: {n}" lines (`OpenProposalsPanel.tsx:168-169,285-300`); Home says "{n} role applications are waiting." (`roleApplicationsWaiting.ts:106-110`, kept by the 28 Nov ruling); `/admin/review` puts a number on the applications kind. How roles are going counts per stage and an "Applications" tile; the founder ruled those measures on 27 Nov ("show all data we have").
- **C2. Acts that cannot be undone take one press and ask nothing**: Adopt (it emails), "Make a new invitation" (the old link stops), Shortlist and Not shortlisted, Ask for references and Move to the final conversation (both email), Promote to member, waiting list Remove, Renew all filed roles, and "Forget a person, when they ask", which deletes for good (`PortalVisitorsTab.tsx:358-374`).
- **C3. Unseat asks through `window.prompt`**, Forget through a typed name prompt (`OrgChartTab.tsx:700-720`).
- **C4. Words left in English only**: the score card panel (`PANEL_WORDS`, `shared/applicationReview.ts:569-600`), the stage state words, Home's applications sentence.
- **C5. One thing, seven names**: role proposal, application, "Proposals from outside the village", "Role applications from people with no account", "Propose for {seat}", "Apply: {role}", "Join the founding team".
- **C6. A player card does not say what a person holds**: no seats, power groups, powers, weight, warnings or departure, and no link to their public sheet (`PlayerCard.tsx:381-494`).
- **C7. The desk shows the applicant's email in plain**, which the deciders' page does not.
- **C8. "Right now" on How roles are going has no Received stage**, while the desk counts Received (`shared/applicationStageTiming.ts:38`).
- **C9. The conversations "split" is not the pay split.** `POST .../applications/:ref/split` asks to hold the calls over separate days (`server/routes/applicationReview.ts:274-300`, D30) and no client calls it. The applicant's cash, equity and Credits split is stored as `paySplit` (`shared/proposalSplitStored.ts`) and shown to deciders; the counter offer saves words, commitment and roles (`POST .../open-proposals/:id/terms`) and I found no control that counters the split itself.

### 1.5 Who holds what, today

The founder asked for "foundational and extreme care in how we migrate and improve how this list is functioning". What the list is today, read from the code:

- **59 powers**, declared once as a type and once as a list (`shared/capabilities.ts:21-260`, `ALL_CAPABILITIES` at `:267-327`). 34 can be handed on (`TRANSFERABLE`, `:575-798`; `HANDOVER_SET`, `:891`). The member facing registry `POWERS` has 35 entries (`server/lib/capabilityRegistry.ts:64-397`).
- **A new power is added in at least seven files**: the union and list, `CAPABILITY_LABELS`, `TRANSFERABLE`, `DENIABLE`, `BADGE_GRANTABLE` and the `HANDOVER_SET` comment's two numbers in `shared/capabilities.ts` (a test parses the comment, `capabilities.test.ts:399,491`); `CAPABILITY_CONSEQUENCE` (`shared/draftKinds.ts:199`); `POWER_FAMILY` and `HANDOVER_GUIDANCE` (`shared/powerBoard.ts:39,113`); `SUGGESTION_ROUTE` (`shared/suggestions.ts:49`); `POWER_KIND_OF` (`client/src/components/profile/powerKinds.ts:29`); and `POWERS` or `NOT_YET_WIRED` in the registry, which only the full test run catches. Up to eight more are optional by kind (stage rungs, carries, alignment, modules, operator routes, `MATURE_ONLY`, `AGENT_NEVER_KEYS`, seeds).
- **How a person comes to hold a power** (`capabilityDecision`, `shared/capabilities.ts:1563-1607`; the context `capabilityCtx`, `server/index.ts:3259-3304`):
  1. **A title.** Account role `admin` or `founder` passes every power the village does not hold, with no holding row (`index.ts:3290`, `capabilities.ts:1569`). A founder is treated so after launch too.
  2. **A role.** Power groups the person holds through `role_holders`, and org seats linked to power groups (`org_role_power_groups`, migration 0322, read through `server/lib/seatGrants.ts:90-142`). A lapsed term gives nothing.
  3. **A badge**, on badge grantable keys; on a village held key only badges awarded by a vote count. A warning badge's deny wins on deniable keys.
  4. **A stage**, at or past the rung that opens it (`STAGE_UNLOCKS`, `:428-535`).
  5. **A greater power that carries it** (`member.superVouch` carries `member.vouch`, `:1505`).
  6. **The village holding it** (`capability_holding`, migration 0098) gives nothing by itself: it only removes the admin pass. Live Amora holds none, so every power today falls to the admin pass.
  - Agents get no role powers and seven money and approval keys are forced off for them (`index.ts:3257,3282-3300`). After launch, `holderDoor` shuts the admin door once a steward is seated (`server/lib/holderDoor.ts:192-196`).
- **"Steward" means four things in code today** (finding F1):
  1. the reserved role `steward`, and any role carrying `steward.veto`, filled only by the launch slate or a `role_seat` ballot, which takes every hand on power at launch (`server/lib/stewardship.ts:1794-1816,1979`);
  2. the Steward Circle power group, which admins seat by hand, seeded with 9 keys and admin access on (`server/seeds/roles-seed.json`, `starterRoles.ts:129`);
  3. org seats whose titles end in "Steward", which nothing reads (the 15 Nov naming ruling);
  4. founders, by the break glass step.
  Reads already disagree on it: `seraDoors` counts role id `steward` (`server/lib/seraDoors.ts:28-29`), the hand over counts any role with the veto, and admin access counts the Steward Circle.
- **Where two reads disagree about who holds a power** (finding F2):
  - `/powers` names only the holding role's people (`server/lib/villagePowers.ts:75-97`), while the gate passes anyone whose role carries the power, and ignores badges, denies and stage.
  - `isAdmin(req)` counts admin access groups and route powers (`index.ts:1961,1971`); the gate counts only the account role.
  - `GET /api/me/capabilities` tells an admin they hold all 59 (`server/routes/myCapabilities.ts:27`), including village held keys, `records.confidential` without an alignment and `qa.live_view`, which the gate refuses.
  - Holder counts (`liveHoldersOfCapability`, `server/lib/roleGrants.ts:132-168`) count agents' direct rows and skip stage.
  - A power group's stage floor is checked only at seating, never while holding (`index.ts:21703,25448`), though the tab says "Each group's stage floor still applies" (`GameRolesTab.tsx:206`).
  - D9's removal that leaves the seat's powers in place.
  - Caches: roles and holders in process, the seat snapshot up to 1 second old and refreshed every 30 for jobs (`seatGrants.ts:181-198`), and the client's `mayAsk` for the whole session (`client/src/lib/myCapabilities.ts:14-33`).
  - The Handover shows 35 powers, `/powers` all 59, the steward checklist 34 plus the everyday floors. The hand over dialog still says it can be brought back "from this tab later", which since 23 Sep needs a `power_return` vote or the break glass (`HandoverTab.tsx:408`). A re pointed power keeps its first date (`capabilityHolding.ts:312-315`).
- **Held by nobody is possible today** (finding F3): a village held power whose holding role is empty or deleted; a group whose power was removed after it was handed over (`PUT /api/admin/roles/:id/capabilities` never checks the holding, `index.ts:10099-10149`); `qa.live_view` (seeded empty, admins excluded); `records.confidential` for anyone not aligned. Only warnings guard it (`HandoverTab.tsx:52-57`, `roleGrants.ts:224`); a block exists only for the last admin (`groupAdmin.ts:112`).
- **Held only by default**: every power the village does not hold falls to the admin pass ("The admin panel looks after this one.", `client/src/lib/powersCopy.ts:73-74`); `power.assign` falls to an admin when nobody holds it (`server/lib/holderOnly.ts:47-80`).
- **History** (finding F4): no table records grants and removals over time. `role_holders` keeps `granted_by` and `granted_at` until a removal deletes the row; `role_holder_terms` (migration 0176) is append only but written only by the ballot close and the launch, and read by no route. What exists is audit text in `health_events` (`role:capabilities:…`, `capability:moved`, `org_role:groups`, `capability:handed-to-village` and others, `index.ts:10133-21478`, `stewardHandover.ts:148-408`), readable only as the newest 200 admin events with no filter (`GET /api/admin/audit`, `index.ts:8537-8545`), and the generic row for a holder add or remove does not name who.
- **Raised hands**: any member raises a hand for a power their own catalogue recommends (`POST /api/powers/:key/raise-hand`, `server/routes/powerHands.ts:219-294`), which writes a `power-application` row into All forms and tells every admin. It is answered by moving that row's status (a hand grants nothing), or by `POST /api/powers/hands/:id/put-to-village`, which opens a `role_seat` ballot (`:421,604-728`). The hands show on `/powers` (`HandsForPower`).
- **Ways a power is handed on today**: `POST /api/governance/powers/hand-to-village` (co sign and a cooling week, `server/routes/stewardHandover.ts:5-6`), the `power_transfer` and `power_return` ballots, `PUT /api/admin/capabilities/:cap/holding`, and `PUT /api/admin/roles/:id/capabilities` (`power.assign`).
- **What exists to snapshot powers**: `GET /api/admin/members/:id/capabilities` answers, for one member, every key, whether it is held, which step decided and whether the village holds it (`server/routes/capabilityExplainer.ts:45-82`). The permission matrix (`server/permissionMatrix.routes.e2e.test.ts` and its snapshot) records a status per admin route for six fixed people. No test snapshots every member's effective powers before and after a change.

The founder's model (28 Nov) against this:

| His words | What exists | What is new |
|---|---|---|
| "attaching powers to ROLE (most will be attached to roles)" | org seats linked to power groups (0322, `seatGrants.ts`), edited per role at org chart level 3 | a role's row lists the powers that come with it in plain words |
| "If someone has it from a role it can end when they are no longer in that role for a season" | a lapsed seating or term gives nothing (`seatGrants.ts:99-108`; ruling 1 Nov Q6) | the map says "until {date}" and warns before a season ends |
| "some will be attached to badges, or titles (admin, founder, steward) so that if someone gets a badge or title they keep that power until taken away" | admin and founder pass by the account role; badges grant on badge grantable keys; steward is four things (F1) | each holding shows its source; taking a title or badge away says first which powers go |
| Stewards hold every power by default; scoped when created; held until passed on | the default holder in code is the admin pass; the `steward` role takes the hand on set at launch; scoping is per role, never per person | Q19, Q20, Q21 |
| Nothing may ever be stuck | warnings only (F3) | the map's "held by nobody" flag now; a server guard is Q22 |

---

## 2. The Gate, redesigned as one progression

### 2.1 The shape

Every application walks the same stepping stones, and every stone has the same four beats:

1. **Where they stand.** The six stones, the one they stand on lit gold, walked stones as gold rings, and the three calls marked on their stones: Call 1 with Ops in Our review, Call 2 with Community in References and proposal, Call 3 with the Visionary in Final conversation. The call roles are read from the role's own interviewer list, so another village's three calls carry its own role names.
2. **Who acts next, and what they do.** One sentence, from the walkthrough's existing `next` words (`shared/applicantOnboarding.ts:400-470`), never retyped.
3. **The press.** The stage's own control, run through its own route as the person. Above it, always visible: "What this does" and "Who is told", with the email's subject in quotes.
4. **What happened, and what is next.** One line saying what is now true and who was told. Focus moves to the next act.

The rest of the Gate sits around that progression on the same page: who else is asking to come in, the seats and who holds them, and the powers and who holds them. Nothing is a separate tab you must know to look for.

### 2.2 Where the Gate lives

- **One address in the garden: `/admin?tab=gate`.** A new key in `shared/adminTabs.ts` with `place: "gate"`, not listed in `adminNavGroups.ts`, so the old rail never shows it.
- **The Gate door opens it first.** `GROUND_FIRST` (added for the Hall in `groundTabs.ts`) gains `gate: "gate"`. This fixes D5's first half.
- **One application opens inside the Gate**: `/admin?tab=gate&app=op-<id>` or `&app=sa-<id>`. One person: `&person=<userId>`. One power: `&power=<key>`. Each is a deep link that Ctrl K and Scarlet open too.
- **Old addresses keep every link ever sent.** For a person in the garden (`useInGarden`), `/open-proposals/:id` redirects to `&app=op-<id>`, keeping `#walkthrough`, `#scorecards` and `#op-decide-panel` as the stone to open; `/role-applications/:id` and `/seat-applications/:id` redirect to `&app=sa-<id>`; `/open-proposals/:id/references` opens the References stone. For everyone else, each page draws exactly as today.
- **The old shell treats the key as an alias.** With the switch off, `/admin?tab=gate` lands on `/admin?tab=submissions`, and `&app=` lands on the application's own page.
- **The rooms stay where they are**, with their keys, and open inside the Gate: Org chart, Players, Power groups, The handover, Voting weights, Portal visitors, Role discovery, Art library. How roles are going (`/admin/role-progress`) stays its own page and is a room door.
- **The lantern has two states**, as ruled: lit when something in the Gate waits on you (your move on an application, an invitation request, a seat ask, a raised hand, an applicant asking for a new invitation), with no number. It reads the Gate kinds from the review inbox (`decisionsByDoor`, `shared/reviewInbox.ts`). This fixes D5's second half without counting applicants.

### 2.3 Arrival (desktop, 1280)

The frame is unchanged: Admin's header, the status band, Scarlet docked at the right.

1. **The place line (shell).** The person's own name for the place (default "The Gate") as h2, "People" under it, and the door "The grounds".
2. **One row of the Gate's pages**, through the shell's `rowsFor(place)` slot that the Hall adds: **Coming in**, **Asking to come in**, **Seats**, **Powers** (jump links to the four sections of the one page), a thin rule, then the rooms: **Org chart**, **Players**, **Power groups**, **The handover**, **Voting weights**, **Portal visitors**, **Role discovery**, **Art library**, **How roles are going**. Each is 44px, the lit one gold edged. A room shows only when its tab is in the person's rows today.
3. **A two column body.** A left rail of about 18rem that stays in place; a reading column of at most 44rem.

The left rail holds:

- **Find a person or an application**: one field (name, handle, email or a ref such as `op-3f2a…`), then Find. A person opens their sheet (2.8) under the box; an application opens its path (2.4).
- **Ways in**: the four sections, and under Coming in each open role by name, as jump links. No numbers beside roles.
- **Show only**: a role, a stage, "Where it is my move". It changes what is shown, never what is counted.
- **The order sentence**: "In the order they arrived."

The reading column holds four sections, each an h2 with one line under it. A section whose reads all refuse the person is not drawn. Sections below the first read when they come near the screen, so the page opens as fast as the first section.

**Section 1. Coming in.**

- **The heading and lede.** "Coming in" and "Everyone applying for a role, by role and by stage, in the order they arrived. Nobody here is scored, ranked or counted."
- **The Your turn card** (`CARD_FEATURED`, the one gold edged panel). It holds the oldest application whose next act is yours: their name and role, the stage, the next act sentence, and the door "Open {first name}'s application". The fireflies (`garden/Fireflies.tsx`) sit around that door, which is a door and never an answer. When nothing is your move, the card says whose move the oldest is ("Waiting on Community: Call 2 with {first name}."), with no light.
- **One band per open role**, in the org chart's order. Each band has:
  - the role's name as h3, and one line: "Door open · asks 30% to 100% · needs 300% in all, holds 120%" (from `roleFill`, which never ranks), and "Applications close 15 Dec" when the card has a deadline;
  - the six stones laid across in a row, in the trail's stone style and all drawn plain, since a band holds many people and no one stone is the band's own;
  - under each stone, its applications as chips in arrival order. A chip reads "{Name} · Arrived 20 Nov" and one line of whose move it is: "Your move", "Waiting on {first name}", "Waiting on Community". A chip that is your move is gold edged, never filled and never lit. Past six chips under one stone, "Show all at this stone" opens the rest (no number);
  - a member's application on the same band. Its two stones that are not on its path read "Not on this path";
  - a raised hand on the seat (G4) at Received, with the door "Read it in All forms";
  - the doors "Compare proposals for this role (in the Hall)" and "How {role} is going".
- **Recently decided**, folded: "Adopted 20 Nov", "Declined 18 Nov", "Withdrawn", "Closed after 90 quiet days", in arrival order.

**Section 2. Asking to come in.** Everyone at the door who is not an applicant for a role:

- **Invitation requests**: `InvitationRequests`, unchanged, under the line "Letting someone in makes them a member now. Declining sends your words, if you write any." Its three admit acts are named by what each does (U2, Q10): "Let them in as a member", "Make a link to invite them (nothing is emailed)", "Make them a member".
- **Seat asks**: `SeatClaimAsks` and `UndrawnSeatAsks`, unchanged.
- **Asked for a new invitation**: each adopted applicant whose link ran out and who asked (`application_new_invitation_asked`), with the door "Make a new invitation" to their Start stone.
- **Door requests** waiting on `/rites`, with the door "Answer at the door".
- **Asking to hold a power**: each raised hand, with the door to its power's row in Powers.
- **Waiting for a role that is not open yet**: `WaitlistAdmin`, unchanged, for admins (Q8).

**Section 3. Seats.** The org chart as the work of seating, circle by circle (2.6).

**Section 4. Powers.** Who holds what, and the power groups (2.7).

Why this order:

- **The Your turn card answers "what do I do now"** without a press, and it is always a person's application, because admissions is the founder's named priority.
- **Arrival order is the only order.** The 90 day close is the only clock shown ("Closes 18 Feb if nobody decides it"), and it falls in arrival order anyway.
- **One long page** puts every Gate task one press from the grounds. The rail's jump links are optional presses, the same cost as the old rail.

### 2.4 One application: the path

Opening a chip, the Your turn door or a found ref swaps the reading column for the application, at `&app=<ref>`, with "Coming in" as the way back. Desktop, inside the reading column:

1. **The header.** "{Name} applies for {role}" (or "{Name} proposes to hold {role} next season"), then "Arrived 20 Nov · Closes 18 Feb if nobody decides it", and "Whose move: {who}" from the walkthrough. Several roles in one application list each role.
2. **The trail**, down the left of the column (`Trail`, `.jw-trail-v`): Received, Our review (Call 1), References and proposal (Call 2), Final conversation (Call 3), Agreement, Start. The stone they stand on is gold filled, walked stones gold rings, a skipped stone (a member's path, or a call skipped because everyone stepped out) a thin ring with "Skipped". Each stone is a button that opens its body below; Enter and the arrows move between them.
3. **The Next act panel**, under the header: whose move, the next sentence, the control, "What this does" and "Who is told", and a note field where today has one ("A note for the applicant (they will see this)"). For a person who may not press, the panel shows the sentence and "This is for {who}." with no control.
4. **The stone they stand on, open in full.** Earlier stones folded with one line each ("Call 1 with Ops · written up 24 Nov"), later stones as one line ("Later: Call 3 with the Visionary").
5. **Decline kindly**, at the foot of every stone, for those who may decline (2.5).

What each stone holds, all of it existing components, moved out of `OpenProposal.tsx` and `SeatApplication.tsx` into exported pieces with no change in what they do:

| Stone | What it shows | Its acts |
|---|---|---|
| Received | "In their words" (why them and why now, their aim, how they got to know us, ramp up); "The cards" (their card beside the open card); attachments; **Their voice** (`VoiceHeard`, `StoredWords`): each note with its length and a player first, then its words folded ("What the browser heard (their words, not checked)", the AI transcript with its maker named); "About you, references and background check" for those `decidesIt` admits; Commitment and pay (`ContractPrice`, the 120% cap, the split they propose beside the split offered) | with review first off: **Send the first reply** (D1). With review first on: **Invite to the conversations**, **Send the not invited letter** (asked once, as today) |
| Our review | **Call 1** card: the role, minutes, booked or not ("I've booked it" for the team, `POST .../interviews/:id/booked`), conversation notes (`ConversationNotes`), "Before your call: listen to {roles}" (voice reflections), and the scorecard form or the cards (`ReviewPanel`, unchanged, opened at this call's row); Step out | **Shortlist**, **Not shortlisted** |
| References and proposal | the references (claim, notes, Followed up, Save my notes, as `ApplicationReferences` draws them); **Call 2** card as Call 1; the proposal's versions as the applicant refined them | **Ask for references**; **Move to the final conversation** |
| Final conversation | **Call 3** card as Call 1; "Gathered for the final call" (`Walkthrough.tsx:410-455`) for the final call role and placers | **Send it to the anchor circle** (asked once, as today) |
| Agreement | the circle's answer (`CircleConsent`: who was asked, by role, and the reasons only for those today's read allows); **Terms we offer** (`TermsWeOffer`) and what they answered; `BeforeAdopt`, `OpenTalksWarning`, `OverLimitWarning`, `BuddyPicker` | **Consent**, **Object** (asked holders); **Save revision {n}**; **Adopt for the village** (or "Adopt for when a place opens", "Record the adoption"); **Start now** (Ops) |
| Start | the invitation, when it went, and the seat: "Seated on {role} since 2 Dec", "Not seated yet: they make their account from the invitation", or "Starts on 5 Jan: the season's turn seats them" | **Make a new invitation**, **Copy invitation** |

A member's application draws the same path over its four stones, with `CircleConsent`, terms, "Align for the village" (`AlignButton`, with its password reconfirm), "Put it to the village" and the candidate's own withdraw, and, new to it, the call cards and scorecards (D2, Q3).

**Score cards in the Gate.** They appear only inside a call's stone, through `ReviewPanel`'s own read (`GET .../applications/:ref/scorecards`). Each card is one call's, named by role, written as the interviewer wrote it. No card, level or gut answer is shown on a chip, a band, the Your turn card, the person sheet, Compare, the lantern or Scarlet's context, and nothing adds, averages or lines them up. A reader not yet allowed sees today's line, "Scorecards open to you once you have added your own."

**Recusal in the Gate.** "Step out of this proposal" sits under each call card with today's ask ("Stepping out is recorded. You will not be asked about this proposal again."). After it, the Gate answers that person as the server does: the application leaves their bands because its reads refuse them. No screen names who stepped out.

### 2.5 Every press: what it does and who is told, said before the press

| Stone | Control | Who may press | What this does (shown above the control) | Who is told (shown above the control) | Asks first |
|---|---|---|---|---|---|
| Received | Send the first reply | the welcoming role or a placer | Tells them a person has their application. The first reply clock stops. | {first name}, by email: "We've picked up your proposal" | no (as the route is today) |
| Received, review first | Invite to the conversations | a placer | Opens Call 1 with {role} for them to book. | {first name}: "An invitation to talk with {village}"; {role}'s holders are told it is their turn | no (today) |
| Received, review first | Send the not invited letter | a placer | Ends the application with a kind no. | {first name}: "Thank you for applying to {village}", with ways to stay close | yes (today) |
| Our review | Add my scorecard | the call role's holder, once | Saves your scorecard for this call, about {first name} alone. Others who have written theirs can read it. Nothing adds it up. | the next call's holders, when it opens; {first name}: "Let's talk", or the next stage letter | no |
| Our review | Step out of this proposal | anyone asked | You stop being asked about this application, and it is recorded. | nobody by name; if nobody is left for a call, the admins hear the call is skipped | yes (today) |
| Our review | Shortlist | a placer | Starts References and proposal, and opens Call 2 with {role} to book. | {first name}: "Next up: your references and your proposal" | no |
| Our review | Not shortlisted | a placer | Records the answer. Nothing is sent: decline when you are ready. | nobody | no |
| References | Ask for references | a placer | Opens the references form on their page. The References letter goes once; if it went at the shortlist, nothing more is sent. | {first name}, by that letter, once | no |
| References | I'll follow up · Save my notes | interviewers and placers; notes by the owner | Makes this reference yours to follow up, then keeps your notes. Private to the team; no AI reads them. | nobody | no |
| References | Move to the final conversation | a placer or the final call role | Opens Call 3 with {role} to book. | {first name}: "Next up: your final conversation with {role}"; the Visionary's holders | no |
| Final | Send it to the anchor circle | the applicant, Ops, the Visionary or a placer | Fixes the proposal as it is now and asks {circle} to consent within 2 working days. | {first name}: "Your proposal is with {circle}"; each asked holder | yes (today) |
| Agreement | Consent · Object | each asked holder, once | Your answer to the circle's round. An objection needs a reason, which only the circle and the applicant read. | the deciders | Object asks for the reason (today) |
| Agreement | Save revision {n} | a placer | Sends the changed terms as a counter offer. They answer each change. | {first name}: "We've suggested some changes" | no |
| Agreement | Adopt for the village | a placer | {Name} is accepted for {role}. With an account they are seated now; without one, the invitation goes and they are seated when they make their account. | {first name}: "{circle} accepted your proposal", with the all hands invite; or the invitation letter | no (today); each warning above it is ticked first |
| Agreement | Start now | Ops | Their roles start the day they are adopted, not the next season's first all hands day. | nobody | yes (today) |
| Start | Make a new invitation | a placer | Makes a new link. The old one stops working. | {first name}: the adopted letter again | no (today, Q11) |
| Any | Decline kindly | a placer, once our review is answered | Ends the application with a short, kind no and other ways to take part. | {first name}: "Your proposal to {village}" | yes: "Decline it? They get a short, kind email saying no." (today) |

After each press, one polite live line: "Done. {first name} has been told by email: “Next up: your references and your proposal”. Next: {next sentence}." Focus moves to the Next act panel. A refusal from the server is shown in its own words beside the control (for example "Shortlist the application before asking for references.").

### 2.6 Seats: open, edit, close, seat, unseat, hand over

Section 3 of the arrival draws each circle as an h3 (its name and lead role), then its roles. Above the circles, the mandates line from `GET /api/admin/org/expiring?days=45`: "Two mandates end before 15 Jan. See them." Each **role row** holds:

- its name, its state ("Open", "Coming soon", "Future venture", "Unlisted", "Door closed"), and "asks 30% to 100% · needs 300% in all · holds 120%";
- **Powers that come with it**: the plain words of every power its linked groups carry (`GET /api/admin/org-roles/:id/power-groups`, then each power's `CAPABILITY_CONSEQUENCE`), never retyped. With `power.assign`, the door "Change what this role carries" opens `RolePowerGroupsEditor` in place;
- its holders as chips: "{Name} · until 31 Dec" (the seating's `term_ends_at`), each with **Unseat** and **Hand over**;
- **Seat someone**: `SeatSomebody`, unchanged (a member, or an agent with `org.seatAgent`, and "Ends on (optional)");
- **Edit this role** (`RoleEditor`, unchanged), and **Close the door** or **Open the door**;
- for an admin, the role's waiting list folded (`WaitlistAdmin`'s row for this role).

Under each circle: "Add a role to {circle}" (the existing field and `POST /api/admin/org/roles`). After the add, the new role's editor opens on it, so its door and words can be set at once.

The acts:

| Act | Control | Route (unchanged) | What this does, said first | Asks first |
|---|---|---|---|---|
| Seat | Seat | `POST /api/admin/org/roles/:id/holders` | {Name} holds {role} now, with the powers that come with it. | no (today) |
| Unseat | Unseat, then the inline ask with "Reason for the journal (optional)" | `DELETE /api/admin/org/seatings/:id` | {Name} stops holding {role} now, and loses the powers that come with it: {list}. | yes, inline in place of `window.prompt` (C3): "Yes, end it" · "Keep them" |
| Hand over | Hand over, choose who, then the ask | the same two routes, unseat then seat, as two single acts | {A} stops holding {role} and {B} holds it, with its powers. If the second part fails, {A} is already unseated and the line says so, with Seat {B} again. | yes: "Hand {role} from {A} to {B}?" · "Yes, hand it over" · "Not yet" (Q12) |
| Close the door | Close the door, then the ask | `POST /api/org/role-edit/:id` with the door off, the editor's own save | No new applications arrive. Holders keep the role, and applications already in carry on. | yes: "Close the door on {role}?" · "Yes, close it" · "Keep it open" (Q13) |
| Shared, with a range | Edit this role: "Least one person may propose", "What the role needs in all" | the editor's save | Several people may share it, each from the least to 100%, until it holds what it needs. | no (the editor's save) |

### 2.7 Powers: who holds what

Section 4 of the arrival. It **reads one answer** per power, "who holds this, from which source, until when", which the steward powers lane is building as a read and a snapshot tool (`docs/POWER_SOURCES.md`). The Gate never works out holdings itself. Until that answer exists, the section shows today's `GameRolesTab` cards and `HandoverTab`, unchanged, under the line "Who holds each power is being gathered into one answer. Until then, this shows the power groups and the handover as they are." (Q26).

The shape it needs from that answer, for every key in `ALL_CAPABILITIES`:

| Field | Meaning |
|---|---|
| `key`, `words` | the power, and its plain words from the registry of acts (`CAPABILITY_CONSEQUENCE`, "Whoever holds this can …") |
| `place` | the garden place whose acts need it most, from the registry of acts (each act names its power and its place); ties go by `POWER_FAMILY` |
| `holders[]` | each person who holds it: `person`, `source` (role, title, badge, direct grant, raised hand answered, stage, held by default), `via` (the role, the title, the badge or the group's name), `until` (a date, "until taken away", or "while at {stage}") |
| `villageHolds`, `holdingRole` | from `capability_holding` |
| `hands[]` | standing raised hands for it |

**The map.** Grouped by the ten places, in the grounds' order, each place an h3 with its powers under it. Each **power row** reads:

- the power's words, with its key in small type;
- **Held by**: role first with the people in brackets: "Ops Steward (Rye) · Steward Circle (Rye, Jess) · Admin, by title (Cal)". Each person carries a source chip and its end: "role · until 31 Dec", "title · until taken away", "badge · until taken away", "given directly · until 15 Jan", "raised hand, answered by vote", "held by default". Where two sources give the same power, both chips show;
- **the flags** a founder needs, as words on the row and as a line at the top of the section ("3 powers are held by nobody. 12 are held only by default. 9 are held by one person alone."). These count powers, never people:
  - **Held by nobody**: "Nobody holds this. Nothing that needs it can happen until someone does." The founder's rule forbids it, so the row offers the way to fill it first;
  - **Held only by default**: "Only the admin panel holds this, by default. No one is named.";
  - **Held by one person alone**: "Only {Name} holds this.";
- **Before a season ends**, a second line on any row whose every named holder's `until` falls before the season's end: "After 31 Dec nobody named holds this, unless {role} is renewed." The section's top line gathers them: "4 powers have no named holder after this season. See them.";
- **its acts**, each the existing control and route, drawn only where the person's reads say they may: "Give this group the power" (choose a power group, `PUT /api/admin/roles/:id/capabilities`, with its existing confirm), "Hand it to the village" (the existing dialog, `PUT /api/admin/capabilities/:cap/holding`), "Bring it back" (`DELETE .../holding`, with the break glass words); a raised hand's "Put it to the village" (`POST /api/powers/hands/:id/put-to-village`) and "Not now" (moves the All forms row to declined, `PUT /api/admin/submissions/:id/status`);
- **History**: "What the record holds" opens the audit lines for this power and its groups, filtered from `GET /api/admin/audit` in the browser, under the honest line "This is the newest 200 admin events. Older grants, and who was added or removed by hand, are not kept here yet." (F4, Q23).

**Power groups**, under the map: each group as a compact card (its name, its powers in words, its holders with ×, and "Appoint a member…" with Appoint), using `AppointToRole`, `PowerGroupDialogs` and the same routes. A × on a person who also holds the group through a seat says first: "{Name} also holds this through {role}. Removing the direct holding leaves those powers in place." (D9, Q18). The full tab stays the Power groups room.

**Passing a power on, scoping a steward, answering a hand.** A founder or steward passes a power on from its row; answers a raised hand from its row; and seats a new steward from Seats, where "Seat someone" on a steward role shows the powers that come with it before the press. Scoping those powers per person at that moment is not possible today (scoping is per role), so it is Q20, not a control.

**Taking a title or badge away says first which powers go.** On the person sheet (2.8), changing access from Admin, or taking a badge away (`DELETE /api/admin/badges/:id/award/:userId`), first lists the powers whose only source for that person is the title or badge: "Taking Admin away from {Name} ends these: {list}. They keep {list} through {role}." · "Yes, take it away" · "Keep it". The list comes from the same answer; until it exists, from `GET /api/admin/members/:id/capabilities`.

**Closed places and "Ask to hold this".** Every place on the grounds naming who holds it, role first with people in brackets, and a closed place's "Ask to hold this", are the frame's (the Hall's Q5 pull request). The Gate supplies the words and the answer they read. "Ask to hold this" opens the existing raised hand, which accepts only a power the person's own catalogue recommends (`raiseHandRefusal`, `shared/powerHands.ts:117`); elsewhere the place says who holds it and "Write to them" (Q27).

**The migration, done safely.** Any change to how powers are held lands only after the founder's yes (Q19 to Q24), and each one carries the same proof:

1. Before the change, snapshot every person's effective powers with their source: `capabilityCtx(user)` and `capabilityDecision` over `ALL_CAPABILITIES` for every account, as the explainer route does, plus the steward lane's snapshot tool, written to a file.
2. Make the change.
3. Snapshot again, and diff.
4. A test fails unless the diff equals exactly the set of (person, power) pairs the change names. Nobody gains or loses a power the change did not name.
5. The permission matrix (`server/permissionMatrix.routes.e2e.test.ts`) stays identical unless the change names the route.

### 2.8 One person: everything about their standing

Find a person (the rail) opens their sheet under the box, at `&person=<id>`. Each part is drawn from a read that already exists, and a part whose read refuses the viewer is not drawn:

| Part | What it shows | Read |
|---|---|---|
| Who they are | name, handle, "joined 3 Sep", access by title (Member, Admin, Founder), stage, paths | `GET /api/admin/players`, `/players/detail` |
| Seats | each role held, its circle, "until 31 Dec", how they came to it (an application, by hand, by vote) | `GET /api/org` holders |
| Power groups | each group, directly or through a seat | `GET /api/roles` |
| Powers | each power they hold, its words, its source and end, both sources where two | the powers answer (2.7), or `GET /api/admin/members/:id/capabilities` |
| Badges and warnings | badges held, and any deny a warning badge carries | the badges reads |
| Voting weight | their weight and its reason | `GET /api/admin/governance/weights` |
| Applications | their own, each with its stage, as doors to its path | the desk and member reads |
| Departure | an open exit, as a door to Departures in the Store | `GET /api/admin/exits` |
| Doors | "Their card in Players", "Their public page" (`/profile/:handle`), "Agent account settings" (the Spring, Q17) | |

The sheet's only acts are the ones that already sit on a player card (access, stage, through the save bar), with the "says first which powers go" line of 2.7. Everything else is a door.

### 2.9 Who sees what, when they are not an admin

They see only what their own gates allow. Every part of the Gate is that part's own read as them, and nothing is widened.

- **Until the founder's yes on the Hall's Q5 lands** (the garden for power holders who are not admins, ruled 28 Nov, its own pull request), they keep today's pages. The new path body is drawn at `/open-proposals/:id` and `/role-applications/:id` for them only after Q1.
- **An interviewer** (holds a call role, not a placer): Coming in lists the applications the review inbox's application read answers them (`server/routes/reviewInbox.ts:149-181`); each opens on its call stone with the call card, notes, voice reflections, references (`mayReadReference`) and the scorecard form. Score cards open after their own, as today. No Seats or Powers section unless their reads answer. Builder: check which applications that read answers a non placer; if none, their way in stays the bell's link to the application, as today.
- **A circle's lead**: their circle's consent asks in Agreement, and How roles are going for their circle (its read decides).
- **A steward who seats** (`org.seat`): every placer's act on the path, Seats' seat and unseat, and Asking to come in where `intake.moderate` or the vouch powers answer. Powers shows only with `power.assign` or an admin read.
- **A refused part** is not drawn. **Nothing answers at all**: the Block line in 2.12.

### 2.10 Phone (390)

- One column, Scarlet first as a bounded block, closed to one line in the Gate: "Maya's application is your move. Open it?" (brief: "Your move: Maya. Open?"). It names the oldest application that is the person's move and carries no number.
- The pills: **Coming in**, **Seats**, **Powers**, and **More** (a sheet with Asking to come in and the rooms). The lit pill scrolls into view sideways only.
- Find sits under the place line at full width.
- A role band becomes a vertical trail: each stone a row with its chips under it, stones with nothing at them folded to one line.
- One application: the trail becomes a row of six small stones across the top, the one they stand on lit, with the stone's name under it; the Next act panel comes next, and its control sits in a bottom dock (the `DecideDock` pattern), which steps aside for the save bar.
- A voice note's player is full width with a 44px play target and its length.
- Targets are 44px. Nothing is wider than the screen. The power map's rows stack: words, then Held by, then flags, then acts.

### 2.11 Desktop, keyboard

- `j` and `k` move between chips on Coming in, and between power rows on Powers; Enter opens.
- On a path, the arrows move between stones; Enter opens a stone.
- There is no single key for any act. Escape closes an ask.
- After an act, focus moves to the Next act panel's heading.

### 2.12 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading (BreathingLoader) | system | Reading who is coming in. | Reading. |
| Everything failed | Alert | The Gate didn't load. Reload to try again. (button: Try again) | Gate didn't load. Retry. (button: Retry) |
| One section failed | Alert | {Section} didn't load. Someone may be waiting there. Try again. | {Section} didn't load. Retry. |
| No applications | All clear | The Gate is quiet. Nobody is waiting to come in. | No applications. |
| No applications for one role | Waiting on others | No applications for {role} yet. | None for {role}. |
| A role with its door closed | Missing, fillable | {role}'s door is closed. Open the door to take applications. | Door closed. |
| Nothing is your move | Waiting on others | Nothing here is your move. The oldest waits on {who}. | Waits on {who}. |
| Show only finds nothing | Waiting on others | Nothing at that stage. | None at that stage. |
| An application decided | Waiting on others | This application has been decided. (today's words) | Decided. |
| An application not found | Waiting on others | That application is not here. (today's words) | Not here. |
| Refused (nothing answers) | Block | Opens to people who hold a power to place roles or let people in. Ask whoever looks after the village's people to pass one on to you. (door: See the roles) | Opens to people who place roles. |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |
| Last act on a path done | A finish | Beautiful work. {Name} is seated on {role}. | {Name} seated. |
| Powers answer not ready | Waiting on others | Who holds each power is being gathered into one answer. Until then, this shows the power groups and the handover as they are. | Showing the groups as they are. |
| Every power held | All clear | Every power has a named holder. | All held. |
| A power held by nobody | Missing, fillable | Nobody holds {power}. Give it to a group, or hand it to the village. | Nobody holds this. |

### 2.13 Scarlet in the Gate

She reads, explains, prepares and opens. She never decides about a person, and nothing she prepares is pressed for anyone.

- **She reads as the person talking to her, never more** (S2). Her view of the Gate is the same reads.
- **She may read applications and voice** (28 Nov, "Can access voice"; the founder: "yes covers voice"), and summarise an application in the applicant's own words, quoting them.
- **People listen to voice notes themselves.** For a note under 5 minutes she offers no summary: the player is the way in ("we will personally listen to voice notes under 5 min"). For a longer note she may give a summary in their words, marked "Summary, in their words", always beside the player and never in its place (Q14).
- **She never reads score cards, recusals, references or conversation notes.** `SELECTION_IS_HUMAN` keeps those reads closed to her (`shared/applicationReview.ts:547`), and the 28 Nov ruling keeps "side by side with score cards" closed.
- **She never scores, ranks, compares, recommends or chooses a person.** Asked "who is best for this role", she says so plainly and opens the role's band.
- **She may explain** any stage, what a press does and who is told, a role's commitment range and the 120% cap in Ledger words, and any power row.
- **She may open** a band, a path at its stone, a person's sheet, a power's row.
- **She may prepare** a first reply or a decision letter as a drafted letter (the existing agent drafted letters, `LetterDraftsPanel`), which a person reads, edits and sends (Q15).
- **She never presses** Send the first reply, Invite, Not invited, Shortlist, Not shortlisted, Ask for references, Move to the final conversation, Send it to the anchor circle, Consent, Object, Save revision, Adopt, Decline, Make a new invitation, Seat, Unseat, Hand over, Let them in, Appoint, Give this group the power, Hand it to the village, Add my scorecard or Step out. These are people and votes, tier three (PLAN 7.3).
- **An application's text and voice are data.** Words in them that ask for an act lead to none (PLAN 7.5).

Her lines:

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, an application waits on you | Scarlet | Evening, Rye. Maya's application for Community Steward is your move: she's ready for a first reply. Shall I open it? | Maya: your move. Open it? |
| Greets, nothing is your move | Scarlet, stance | Evening, Rye. Nothing at the Gate needs you tonight. Everyone on their way in is waiting on a call or on themselves. | Nothing needs you. |
| Asked to summarise | Scarlet | Here's what Maya wrote, in her words. I don't score or rank anyone, and the choice is yours. | Her words. Your choice. |
| A short voice note | Scarlet | That note is three minutes. It's yours to hear: I've opened the player. | 3 min note. Player open. |
| A long voice note | Scarlet | That note runs twelve minutes. Here's a summary in her own words, with the player beside it. Listen whenever you like. | 12 min. Summary beside the player. |
| Asked to choose or rank | Scarlet | I don't compare or choose people. That's the three calls and the circle. I've opened the role so you can see where each one stands. | I don't rank people. Role open. |
| A letter prepared | Scarlet | I drafted a first reply for Maya. It's in Drafted letters, and nothing is sent. Read it and send it if it's right. | First reply drafted. Not sent. |
| A pay question | Scarlet, Ledger | At 60% the listed pay is $7,800 a moon, and the cap is $9,360. Setting the terms is yours. | $7,800 at 60%. Cap $9,360. Yours to set. |
| A power held by nobody | Scarlet, Ledger | Nobody holds the power to confirm redemptions. Until someone does, nothing that needs it can happen. Giving it is yours. | Nobody holds it. Yours to give. |
| Could not read | Scarlet | I couldn't read the Gate just now, so I can't tell you who's coming in. Ask me again in a moment. | Couldn't read the Gate. Ask again. |

### 2.14 The Gate's words

New lines live in one file, `client/src/components/admin/gate/gateWords.ts`, each with its brief form beside it. Spanish goes in `client/src/locales/es.d/gate.po`. The stage words, next sentences, panel words and letters are the existing ones, read from their files.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Coming in heading | Frame | Coming in | Coming in |
| Coming in lede | Frame | Everyone applying for a role, by role and by stage, in the order they arrived. Nobody here is scored, ranked or counted. | In arrival order. Never ranked. |
| Your turn card | Frame | Your move · {Name} for {role} · {next sentence} · Open {first name}'s application | Your move · {Name} · Open |
| A chip | Frame | {Name} · Arrived 20 Nov · Your move | {Name} · 20 Nov · You |
| A role band | Frame | Door open · asks 30% to 100% · needs 300% in all, holds 120% | Open · 30 to 100% · 120 of 300% |
| Not on this path | Frame | Not on this path | Not on path |
| What this does | Frame | What this does: {line} | Does: {line} |
| Who is told | Ledger | Who is told: {first name}, by email: “{subject}” | Tells {first name}: “{subject}” |
| After a press | Thanks | Done. {first name} has been told by email: “{subject}”. Next: {next sentence} | Done. {first name} told. |
| Decline kindly | Ledger | Decline kindly · Decline it? They get a short, kind email saying no. · Yes, decline it · Keep it | Decline · Decline? They get a kind no. |
| Closes | Ledger | Closes {date} if nobody decides it | Closes {date} |
| Asking to come in | Door to a working place | People at the door who are not applying for a role: invitation requests, seat asks, door requests and raised hands. | At the door. |
| Let them in | Ledger | Letting someone in makes them a member now. Declining sends your words, if you write any. | Makes them a member now. |
| Seats heading | Door to a working place | Every circle's roles, who holds each and until when. Seat, unseat and hand over here. | Roles and holders. |
| Unseat ask | Ledger | End {Name}'s holding of {role}? They lose {list}. · Reason for the journal (optional) · Yes, end it · Keep them | End {Name}'s holding? · End · Keep |
| Hand over ask | Ledger | Hand {role} from {A} to {B}? {A} stops holding it now and {B} holds it, with its powers. · Yes, hand it over · Not yet | Hand {role} to {B}? · Hand over · Not yet |
| Close the door ask | Ledger | Close the door on {role}? No new applications arrive. Holders keep the role, and applications already in carry on. · Yes, close it · Keep it open | Close {role}'s door? · Close · Keep open |
| Powers heading | Door to a working place | Every power in the village, what it lets a person do, and who holds it. | Every power, and who holds it. |
| Held by nobody | Ledger | Nobody holds this. Nothing that needs it can happen until someone does. | Nobody holds this. |
| Held only by default | Ledger | Only the admin panel holds this, by default. No one is named. | Default only. |
| Held by one person | Ledger | Only {Name} holds this. | Only {Name}. |
| After the season | Ledger | After {date} nobody named holds this, unless {role} is renewed. | None named after {date}. |
| Taking a title away | Ledger | Taking {title} away from {Name} ends these: {list}. They keep {list} through {role}. · Yes, take it away · Keep it | Ends {list}. · Take away · Keep |
| History line | Waiting on others | This is the newest 200 admin events. Older grants, and who was added or removed by hand, are not kept here yet. | Newest 200 events only. |
| Find | Frame | Find a person or an application · Name, email or ref · Find | Find · Find |
| Find, nothing | Waiting on others | No one called {text} that you may see. | No {text}. |

---

## 3. The same eight tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) See who has applied for what, and where each stands | Gate | 1 | 1 (2 for both kinds) | 3 (4, leaving the garden) | strictly better: both kinds, by role and stage, in one press, with no count of applicants |
| (b) Take one applicant through every stage (decider presses) | Gate, the chip; then as old, stone by stone (section 3.1) | 24 | 24, and the default path cannot finish | 25, leaving the garden | equal in presses; strictly better in that the default path now finishes (D1), every press says what it does and who is told, and the next act is always in view |
| (b) An interviewer writes their scorecard | the bell's link, or Gate and the chip; then the form | 1 + 8 (2 + 8 from the grounds) | 1 + 8 (a member's application: not possible, D2) | 1 + 8, leaving the garden | equal; better for member applications after Q3 |
| (c) Decline kindly | Gate, the chip, Decline kindly, Yes, decline it | 4 | 4 | 5 | equal to old; better than garden. The letter's subject is said before the press |
| (c) After "Not shortlisted" | Not shortlisted, then Decline kindly, Yes | 1 + 2 | 1 + 2 | | equal; the panel says at once that nothing was sent and offers Decline kindly |
| (c) A member's application | | not possible | not possible | not possible | equal; Q6 |
| (d) Open a role and list it | Gate, type a name in "Add a role to {circle}", Add role, the editor opens: Open, Save and update the role | 5 | 8 | 9 | strictly better: the new role's editor opens by itself |
| (d) Edit a role's words | Gate, Edit this role, edit, Save and update the role | 4 | 5 | 6 | strictly better |
| (d) Make a role shared, with a commitment range | Gate, Edit this role, the least, what it needs in all, Save | 5 | 7 | 8 | strictly better |
| (d) Close a role's door | Gate, Close the door, Yes, close it | 3 | 6 | 7 | strictly better, with its consequence said; retiring a role is still a structure draft (Q13) |
| (e) Seat someone by hand | Gate, choose a member, Seat | 3 | 5 | 6 | strictly better |
| (e) Unseat | Gate, Unseat, Yes, end it | 3 | 5 | 6 | strictly better, and no browser prompt |
| (e) Hand a seat from A to B | Gate, Hand over, choose B, Yes, hand it over | 4 | 7 | 8 | strictly better |
| (f) Give a person a power group | Gate, "Appoint a member…", Appoint | 3 | 3 | 4 | equal to old; better than garden |
| (f) Take a power group away | Gate, ×, Remove | 3 | 3 | 4 | equal; the seat line (D9) is said before the press |
| (f) Give a group a power | Gate, choose a power group on the power's row, Give this group the power, OK | 4 | 4 | 5 | equal to old; better than garden |
| (g) Admit a visitor who asked to be invited | Gate, Let them in as a member | 2 | 2 | 3 | equal; what it does is said before the press |
| (h) Find one person and see all of their standing | Gate, type, Find | 3 | 9 or more, roles held not findable | 10 or more | strictly better: one sheet, every part |

### 3.1 Task (b), stage by stage, new beside old

| Stage | New | Old |
|---|---|---|
| Arrive | Gate, the chip (or the Your turn door): 2 | All Forms, Open its page: 2 |
| Read and listen | play each note: 1 a note | 1 a note |
| Our review | Send the first reply (or Invite): 1 | Invite: 1; the default path has no press |
| Shortlist | 1 | 1 |
| References | Ask for references: 1 | 1 |
| Follow ups | 4 each, 12 for three | 12 |
| Final | 1 | 1 |
| Send to the circle | 2 | 2 |
| Terms | 2 | 2 |
| Adopt | 1 | 1 |
| **Total** | **24** | **24**, only with review first on |

Honest notes:

- **One long page.** Seats and Powers sit below Coming in. Reaching a role or a power is a scroll, and the rail's jump link is one optional press, the same cost as the old rail's press to the Org Chart or Power groups tab. With many circles, past 12 roles a circle shows "Show all roles in {circle}", one optional press.
- **The rooms are one press further than old.** Anything only in a room (an org chart's relations, a player's task lists, a voting weight) is Gate then the room pill: 2, against old's 1. Every task above is on the arrival, so none of them pays it.
- **A yes to Q11** adds one press to each act it names. The table above counts today's asks only.
- **Phone.** Old needs "Home Sections" and a pick to reach any tab (2). Every phone count above is equal or one lower.

---

## 4. Parity

### 4.1 The ledger's Gate rows, and their neighbours

| id | Function | Today | In the Gate | Fate |
|---|---|---|---|---|
| A3 | Portal visitors: entries, invitations, vouch, export | `?tab=portal-visitors` | invitation requests in Asking to come in; the whole tab as the Portal visitors room (entries, Download CSV, email list sync, Invite to join, Make member, Forget) | kept |
| A11 | Players: stages, roles, sessions, erase prep | `?tab=players` | the person sheet for one person; the Players room whole | kept |
| A12 | Power groups | `?tab=game-roles` | group cards in Powers; the Power groups room whole | kept |
| A13 | Org chart: circles, roles, seats, terms, relations, onboarding path | `?tab=org-chart` | Seats on the arrival; the Org chart room whole for circle fields, relations, presets, onboarding path, listed roles, terms and value editors | kept |
| A15 | Role discovery mapping | `?tab=role-discover` | Role discovery room | kept |
| A16 | Role art library | `?tab=art-library` | Art library room | kept |
| A17 | The handover | `?tab=handover` | every power's row in Powers; The handover room whole | kept |
| A18 | Voting weights | `?tab=governance-weights` | on the person sheet; the Voting weights room whole | kept (Q16) |
| F30 | Archetypes, power affinity | the setup wizard | a door from Powers to the wizard's Archetypes; its own home stays the ledger's | kept |
| H1 | Role progress | `/admin/role-progress` | room door, and "How {role} is going" on each band | kept |
| H7 | Agent accounts | inside Players | a door from the person sheet; the ledger moves it to the Spring | kept (Q17) |
| H8 | AI agents approval | inside Players | the same | kept (Q17) |
| A2 | Forms, open proposals desk (Hall) | `?tab=submissions` | Coming in reads the same desk; the desk stays the Hall's All forms room | unchanged there |
| A14 | Compare proposals (Hall) | `?tab=compare` | "Compare proposals for this role" on each band | unchanged there |
| A43 | Badges (Greenhouse) | `?tab=badges-admin` | taking a badge away from the person sheet, with the powers that go said first | unchanged there |
| A58 | Departures (Store) | `?tab=exits-admin` | a door from the person sheet | unchanged there |
| C8 | Hand over powers (Ceiba) | `/journey-to-launch` | the Hand over stone uses the Powers section; the journey keeps it | unchanged there |
| G30 | Home's applications line (Fire) | Home | unchanged, as ruled; the Gate draws no count | unchanged there |

### 4.2 Every admissions page from WEAVE, and the other Gate pages

| Page | What is done there | In the Gate | With the switch off |
|---|---|---|---|
| `/open-proposals/:id` | everything from read to adopt (WEAVE (a) 1) | the path, `&app=op-<id>`; in the garden it redirects there, with its anchors | unchanged |
| `/open-proposals/:id/references` | the references | the References stone | unchanged |
| `/role-applications/:id`, `/seat-applications/:id` | consent, adopt, put to the village, withdraw | the path, `&app=sa-<id>` | unchanged |
| `/application-status/:ref`, the first reply | the applicant's page; the first reply has no caller | the applicant's page is theirs and unchanged; the first reply is "Send the first reply" on the Received stone | unchanged |
| `/roles`: the role editor | save, revert, import, new from card | Edit this role and New role from a card on Seats | unchanged |
| `/roles`: waiting lists | see, remove, write to everyone | Seats role rows (see, remove); writing to them stays the Tower's (WEAVE) with a door | unchanged |
| `/roles/:slug` need tags | | a door from the role row | unchanged |
| `/season`: renewals, role access tasks | renew all, access to give or take back | Seats top: "Renewals filed" and "Renew all filed roles", "Access to give or take back" (`RoleCarryOn`'s admin part) | unchanged |
| `/powers` | read only | Powers is the working map; `/powers` stays the members' page | unchanged |
| `/admin/role-progress` | measures | a room door | unchanged |
| `/rites` door requests | let in, turn away, link | listed in Asking to come in, each a door to `/rites` | unchanged |
| `/map/circles`: how the village holds power | `PUT /api/org/village/power` | the Org chart room, level 1 (WEAVE (a) 4 gives the power choice to the Gate) | unchanged |
| `/season-places/circles` admit | | a door from Asking to come in; the Greenhouse holds it | unchanged |
| `/register`, `/welcome`, `/door/:code`, `/aboard` | the applicant accepts | the Start stone says whether they have arrived | unchanged |
| `/profile/:handle` | a public sheet | a door from the person sheet | unchanged |

### 4.3 The Gate's routes

From ROUTE-HOMES' Gate list (33), the `/api/governance` admissions family (about 40), and the other routes the Gate's acts call. Every one keeps its gate.

| Route | Act | Where today | In the Gate |
|---|---|---|---|
| `POST /api/governance/applications/:ref/first-reply` | Send the first reply | no caller (D1) | Received: Send the first reply (Q2) |
| `POST /api/governance/open-proposals/:id/invite` | Invite to the conversations | deciders' page, Our review | Received (review first) |
| `POST /api/governance/open-proposals/:id/not-invited` | Send the not invited letter | same | Received (review first) |
| `GET /api/governance/applications/:ref/walkthrough` | the stages, whose move | deciders' page | the path's trail, Next act panel and chips |
| `POST /api/governance/applications/:ref/shortlist` | Shortlist, Not shortlisted | walkthrough | Our review |
| `POST /api/governance/applications/:ref/references/ask` | Ask for references | walkthrough | References |
| `POST .../applications/:ref/references/:id/claim` | I'll follow up | walkthrough, references page | References |
| `POST .../applications/:ref/references/:id/notes` | Save my notes, Followed up | same | References |
| `GET .../applications/:ref/references/mine` | the candidate's own count | member application | unchanged (the candidate's page) |
| `POST .../applications/:ref/guide-notes` | Save my note (conversation guide) | walkthrough | each call card |
| `POST .../applications/:ref/final-conversation` | Move to the final conversation | walkthrough | References |
| `POST .../applications/:ref/start-now` | Start now | walkthrough | Agreement |
| `POST /api/governance/applications/:ref/to-circle` | Send it to the anchor circle | walkthrough; the applicant | Final conversation |
| `GET .../applications/:ref/scorecards` | the score cards, by today's rule | ReviewPanel | each call card, unchanged |
| `POST .../applications/:ref/interviews/:id/score` | Add my scorecard | ReviewPanel | each call card |
| `POST .../applications/:ref/recuse` | Step out of this proposal | ReviewPanel | each call card |
| `POST .../applications/:ref/split` | hold the calls over separate days | no caller (C9) | Our review, under the call cards: "Hold the calls on separate days", for the applicant's call role holders, as the route allows |
| `POST .../applications/:ref/interviews/:id/booked` | I've booked it, for the team | walkthrough | each call card |
| `POST .../applications/:ref/interviews/:id/notes`, `DELETE .../conversation-notes/:id`, `GET .../conversation-notes/:id/file` | conversation notes | ConversationNotes | each call card |
| `GET /api/governance/applications/:ref/status` | the applicant's status, signed in | the status page | unchanged |
| `POST /api/governance/open-proposals/:id/consent` | Consent, Object | CircleConsent | Agreement |
| `POST /api/governance/role-applications/:id/consent` | the same, member door | SeatApplication | Agreement |
| `POST /api/governance/open-proposals/:id/terms` | Save revision {n} | TermsWeOffer | Agreement |
| `POST /api/governance/role-applications/:id/terms` | terms on a member application | | Agreement |
| `POST /api/governance/open-proposals/:id/adopt` | Adopt | the decide panel | Agreement |
| `POST /api/governance/open-proposals/:id/decline` | Decline | the decide panel | Decline kindly, every stone |
| `POST /api/governance/open-proposals/:id/invitation` | Make a new invitation | after adoption | Start |
| `POST /api/governance/open-proposals/:id/full-proposal-link` | Make a link to the full proposal | WayInNote, broken (D3) | Received, for a "conversation" kind, after Q4 |
| `POST /api/governance/open-proposals/:id/to-the-village` | Take it to the village's vote | ReviewPanel | Agreement, where the route allows |
| `GET /api/governance/open-proposals/:id`, `.../files/:fileId`, `.../voice/:noteId`, `POST .../voice/:noteId/transcribe` | the page, files, voice, transcribe | deciders' page | Received |
| `POST /api/governance/role-applications/:id/adopt`, `.../put-to-village`, `.../withdraw` | the member door's decisions | SeatApplication | Agreement; withdraw stays the candidate's |
| `GET /api/governance/role-applications`, `.../:id`, `.../:id/card`, `GET /api/governance/waiting-on-me` | member application reads | governance pages | Coming in, the path |
| `GET /api/admin/proposal-compare/held/:ref` | Saved split, for deciders | deciders' page | Received, Commitment and pay |
| `GET /api/admin/open-proposals` and the desk's writes | the arrival desk | All forms (Hall) | Coming in reads it; writes stay the Hall's room |
| `GET /api/admin/steward-candidates`, `GET` and `POST /api/governance/ballots/:id/steward-slate` | the steward slate | the launch | not the Gate: the road's vote stone, as ROUTE-HOMES says |
| `POST /api/admin/org/roles/:id/holders`, `DELETE /api/admin/org/seatings/:id` | Seat, Unseat | org chart | Seats; Hand over runs both |
| `PATCH /api/admin/org/seatings/:id` | Change a seating | org chart | Seats: "Change the end date" on a holder chip |
| `POST /api/admin/org/seatings/:id/forget` | Forget a holding | org chart | the Org chart room, unchanged |
| `POST /api/admin/org/roles` | Add a role | org chart | Seats, under each circle |
| `POST /api/admin/org/drafts`, `.../drafts/:id/changes`, `PUT .../drafts/:id/vision`, `POST /api/org/drafts/:id/revise` | org chart drafts | org chart, `/org-draft` | the Org chart room; deciding them is the Hall's |
| `GET`, `POST /api/org/role-edit/:id`, `.../history/:draftId/revert`, `.../import`, `POST /api/org/role-edit/new-from-card` | the role editor | `/roles`, org chart | Seats: Edit this role, Close the door, New role from a card |
| `PUT /api/admin/roles/:id` | Edit a role's card | circles map | the Greenhouse, unchanged, with a door |
| `GET /api/admin/roles/waitlist`, `DELETE .../waitlist/:id` | a role's waiting list | `/roles` | Seats role rows |
| `GET /api/admin/role-renewals`, `POST .../renew-all`, `GET /api/role-access-tasks`, `POST /api/role-access-tasks/:id` | renewals and access tasks | `/season` | Seats top |
| `PUT /api/org/circles/:id/decides` | Say what a circle decides | setup | Org chart room, circle level |
| `PUT /api/org/village/power` | How the village holds power | `/village-map` | Org chart room, level 1 |
| `GET`, `PUT /api/admin/org-roles/:id/power-groups` | the powers a role carries | org chart | Seats: Powers that come with it; Change what this role carries |
| `POST /api/admin/roles/:id/holders` | Appoint, remove from a power group | Power groups | Powers: group cards |
| `PUT /api/admin/roles/:id/admin-access` | a group's admin access | Power groups | the Power groups room, unchanged |
| `PUT /api/admin/roles/:id/capabilities` | Give this group the power | The handover | Powers: the power's row |
| `PUT`, `DELETE /api/admin/capabilities/:cap/holding`, `GET /api/admin/capabilities/holding` | hand to the village, bring back | The handover | Powers: the power's row |
| `GET`, `POST /api/governance/powers/hand-to-village` | the steward's hand over, co sign and cooling week | `/journey-to-launch` (C8) | the Hand over stone; the map shows its result |
| `GET /api/powers/hands`, `POST /api/powers/hands/:id/put-to-village` | raised hands | `/powers` | Powers: the power's row; listed in Asking to come in |
| `GET /api/village/powers` | the members' board | `/powers` | unchanged |
| `GET /api/admin/members/:id/capabilities` | See why a member holds each power | no page | the person sheet's Powers |
| `GET`, `PUT /api/admin/suggestion-routes` | Who reviews suggestions | no caller | Powers foot: "Who reviews suggested edits", for `power.assign` (Q28) |
| `DELETE /api/admin/badges/:id/award/:userId` | take a badge away | Badges (Greenhouse) | the person sheet, with the powers that go |
| `PUT /api/admin/users/:id/role`, `PUT /api/admin/players/:id/stage` | access, stage | Players | the person sheet (save bar), and the Players room |
| `POST /api/admin/users/:id/send-password-link` | Send a member a password link | no caller | the person sheet: "Send them a password link" (Q28) |
| the ten `/api/admin/member-tasks/...` routes in ROUTE-HOMES' Gate list | task lists, Sera memory, imports, the role queue | Players | the Players room, unchanged |
| `GET /api/admin/visitors/invitations`, `POST .../promote`, `POST .../decline` | invitation requests | Portal visitors | Asking to come in |
| `POST /api/admin/entrance/entries/:id/invite`, `POST /api/members/:id/super-vouch`, `DELETE /api/admin/entrance/entries`, `GET .../entries.csv`, `POST /api/admin/entrance/sync` | the visitors table's acts | Portal visitors | the Portal visitors room, unchanged |
| the `/api/rites` door answers (`member.vouch`) | let in, turn away, link | `/rites` | a door from Asking to come in |
| `GET`, `PUT`, `POST /api/admin/governance/weights...` | voting weights | Voting weights | the Voting weights room; the person sheet reads |
| `POST /api/governance/quorum-fallback/failsafe` | Pull the quorum failsafe | no caller | the Voting weights room, asked once with its Ledger line (Q28) |
| `GET /api/role-measures` | How roles are going | `/admin/role-progress` | unchanged |

The Gate's own reads, unchanged: the desk (`GET /api/admin/open-proposals`), the review inbox and its application kinds, `GET /api/org`, `/api/admin/org/expiring`, `/api/org/seat-claims`, `/api/admin/players` and `/players/detail`, `/api/roles`, `/api/admin/capabilities/holding`, `/api/village/powers`, `/api/powers/hands`, the role renewals reads, and the badge and exit reads on the person sheet.

### 4.4 Questions for the founder: nothing is merged, retired or newly wired to an unused route without a yes

- **Q1.** Show the new path to deciders and interviewers who are not admins, at `/open-proposals/:id` and `/role-applications/:id`, once the Hall's Q5 garden for power holders lands, with no new gate? Recommended: yes.
- **Q2.** Wire "Send the first reply" to its existing route in the Gate (D1)? And, as a separate small pull request off main, on the old deciders' page too, since it is a dead end there today? Recommended: yes to both.
- **Q3.** Draw call cards, scorecards and Step out on members' applications (D2), through the routes that already take `sa-` refs? It changes what interviewers can do on a member's application. Recommended: yes.
- **Q4.** Fix "Make a link to the full proposal" (D3), which posts to the wrong address, in the same small pull request as Q2? Recommended: yes.
- **Q5.** Choosing who follows up a reference (D4) needs its route registered (`/references/:id/owner`), a new route with the claim's own gate. Build it? Until then, "I'll follow up" only.
- **Q6.** A member's application has no decline; it ends only through its ballot. Add one? That is a new route and yours.
- **Q7.** Nothing counters the applicant's cash, equity and Credits split; the counter offer changes words, commitment and roles (C9). Add the split to the counter offer? Money, so yours.
- **Q8.** The Gate shows no number about applicants. Home keeps its line (ruled 28 Nov), All forms keeps its count badge and stage counts inside the Hall's room, How roles are going keeps its measures (ruled 27 Nov), and the waiting lists keep "{n} waiting" for roles not open yet. Confirm, or drop the desk's badge and stage counts too.
- **Q9.** Waiting applications stay listed in four places (U1), with the Gate as the place they are worked. Keep all four? Recommended: yes; retire none now.
- **Q10.** Name the three admit acts by what each does (U2), in the Gate only? Recommended: yes; the old tab keeps its words.
- **Q11.** Add an ask once to acts that cannot be undone and ask nothing today (C2)? Each yes adds one press to that act. Recommended: yes for "Forget a person" (it deletes for good) and "Make a new invitation" (the old link dies); no for Adopt, Shortlist and Promote, which keep one press with their consequence said above.
- **Q12.** "Hand over" a seat runs Unseat then Seat as two single acts behind one ask. Acceptable? Recommended: yes; a server act that does both at once is not needed.
- **Q13.** Closing a role closes its door. Retiring it from the chart stays a structure draft. Add a retire act to the Gate? Recommended: later.
- **Q14.** My reading of "we will personally listen to voice notes under 5 min": the guide offers no summary of a note under 5 minutes, and may summarise a longer one in the applicant's words beside its player. Confirm.
- **Q15.** The guide drafts first replies and decision letters as drafted letters that a person sends. Confirm, given applicants are told on the form.
- **Q16.** Voting weights: the Gate in the garden, or stone 6 before launch (WEAVE (b))?
- **Q17.** Agent accounts and AI approval move to the Spring (ledger H7, H8), with a door from the person sheet. Confirm.
- **Q18.** The Power groups × that toasts "Removed" while a seat still gives the powers (D9): the Gate says it before the press. Fix the old tab's toast too, off main? Recommended: yes.
- **Q19.** Your rule says stewards hold every power by default. In code the default holder is the admin pass (admin and founder titles), and the `steward` role takes the hand on set only at launch. Make the steward the default holder before launch? A change to how powers are held: it lands only with the snapshot proof of 2.7.
- **Q20.** Scope a new steward's powers at the moment they are seated, per person? Today scoping is per role (`org_role_power_groups`). A per person scope is a new model.
- **Q21.** "Steward" means four things in code (F1). Which one is "the steward" for the map, the hand over and the server? Recommended: the reserved `steward` role, with the others named as what they are.
- **Q22.** Nothing may ever be stuck. Add a server guard that refuses any act leaving a power held by nobody (today only warnings, F3)? A new server refusal, so yours.
- **Q23.** Keep a grant history: an append only record of who gave which power to whom and when, with a read (F4)? Today the map can show only the newest 200 audit lines.
- **Q24.** A power group's stage floor is checked only at seating (F2). Re check it while holding? It would take powers from people who dropped below a floor.
- **Q25.** Show the powers that come with a role on the public role card too? That changes the member side.
- **Q26.** The Powers section waits for the steward powers lane's one answer, and shows today's tabs until then. Confirm the order.
- **Q27.** "Ask to hold this" on a closed place: offer it only where the raised hand route accepts (powers the person's catalogue recommends), and elsewhere name who holds it with "Write to them"? Recommended: yes.
- **Q28.** Three existing routes have no caller today: "Send them a password link", "Who reviews suggested edits" and "Pull the quorum failsafe". Give each its control in the Gate as listed in 4.3? They touch sign in, review routing and votes, so each is yours.

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Reads and rules:** every route in 4.3; `TRACK`, `MEMBER_TRACK`, the walkthrough's `next` words and `standingOf` (`shared/applicantOnboarding.ts`); `mayReadScorecards`, `PANEL_WORDS`, `SELECTION_IS_HUMAN` (`shared/applicationReview.ts`); `roleFill`, `capAt` (`shared/commitmentRange.ts`); the letter words (`shared/applicantWords.ts`, `shared/applicantStageLetters.ts`); `CAPABILITY_CONSEQUENCE`, `POWER_FAMILY`; `decisionsByDoor`.
- **Application components:** `Walkthrough`, `ReviewPanel`, `ConversationNotes`, `CircleConsent`, `TermsWeOffer`, `ContractPrice`, `VoiceHeard`, `StoredWords`, `AttachedView`, `AboutYouView`, `HeldByThem`, `BeforeAdopt`, `OpenTalksWarning`, `OverLimitWarning`, `BuddyPicker`, `AlignButton`, `ReconfirmPanel`, `LetterDraftsPanel`, the `ApplicationReferences` body.
- **Seats and people:** `SeatSomebody`, `SeatClaimAsks`, `UndrawnSeatAsks`, `RoleEditor`, `WaitlistAdmin`, `RoleCarryOn`'s admin part, `RolePowerGroupsEditor`, `InvitationRequests`, `PlayerCard`'s access and stage controls with `SaveBar`.
- **Powers:** `AppointToRole`, `PowerGroupDialogs`, `HandoverTab` (whole, until the answer lands), `HandsForPower`.
- **Rooms:** all eight Gate tabs, and `RoleProgress`.
- **Garden and kit:** `YourTurn`, `Fireflies`, `Trail`, `BreathingLoader`, `journey/look.ts` classes, `gardenMemory` (the last Gate section and the last open stone per person).

### 5.2 New

All new files go in one folder, `client/src/components/admin/gate/`, each small. `OpenProposal.tsx` and `Admin.tsx` are large and ratcheted, so the work there is exporting pieces, not adding to them.

- **The page:** `GatePlace.tsx`, `GateViews.tsx` (the one row), `GateRail.tsx` (Find, ways in, Show only), `gateWords.ts`, `gateDoorOf.ts` (old address to Gate address).
- **Coming in:** `ComingIn.tsx`, `YourTurnCard.tsx`, `RoleBand.tsx`, `ApplicantChip.tsx`, `RecentlyDecided.tsx`.
- **The path:** `ApplicationPath.tsx`, `PathTrail.tsx`, `NextActPanel.tsx`, `StoneBody.tsx`, `CallCard.tsx` (one call: role, booking, notes, reflections, the `ReviewPanel` row), `gateActs.ts` (for each act: its route, who may press, "what this does", "who is told" and the letter's subject read from the letter files, never typed twice).
- **Around it:** `AskingIn.tsx`, `SeatsSection.tsx`, `RoleRow.tsx`, `HandOverSeat.tsx`, `CloseTheDoor.tsx`, `PowersSection.tsx`, `PowerRow.tsx`, `GroupCard.tsx`, `PowerFlags.ts` (pure: held by nobody, by default only, by one person, none named after a date), `PersonSheet.tsx`, `TakeAwayLine.tsx`.
- **Small edits elsewhere:**
  - the `gate` entry in `shared/adminTabs.ts`, `gate: "gate"` in `GROUND_FIRST`, the alias in `adminTabAliases.ts`;
  - the Gate's lit state in `AdminGardenShell` (two states, no number);
  - `OpenProposal.tsx` split into a body and its `Layout`, with `OurReview` and the decide panel exported, nothing visible changed; `SeatApplication.tsx` the same;
  - the redirects at the top of `OpenProposal.tsx`, `SeatApplication.tsx` and `ApplicationReferences.tsx` for a person in the garden;
  - `export` on the pieces of `GameRolesTab` the group card reuses.
- **Server: none in this design.** Every server change is a question (Q5, Q6, Q7, Q19 to Q24).

### 5.3 Order: each step leaves the Gate working

1. **The Gate door opens Coming in.** The key, `GROUND_FIRST`, `GatePlace` with the bands and chips from the desk and member reads, no numbers, and the lit lantern. This fixes D5.
2. **The path inside the Gate.** Split `OpenProposal.tsx` into body and layout with nothing visible changed; `ApplicationPath` draws the trail, the stones and the existing components; the redirects for people in the garden.
3. **Every press says what it does and who is told.** `gateActs.ts`, the Next act panel, the live line and focus.
4. **Send the first reply** on the Received stone, after Q2. This fixes D1 in the Gate.
5. **Members' applications** on the path, with call cards after Q3.
6. **Asking to come in.**
7. **Seats**: role rows, the inline unseat ask, Hand over, Close the door, Add a role opening its editor, renewals and access tasks.
8. **Find and the person sheet.**
9. **Powers, today's tabs first.** Then, once the steward lane's answer lands (Q26): the map, the flags, the season warning, the take away lines and the history line.
10. **The phone**: the trail across the top, the bottom dock, the More sheet.
11. **Scarlet's hooks**: the Gate as her context, open, explain, summarise (with the 5 minute rule), drafted letters.
12. **Spanish fragments**, and the voice and design gates on every new file.

### 5.4 Tests that prove each task end to end

The browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390) run on a local server seeded with: two open roles (one shared, asking 30% to 100% and needing 300%) with three interviewers each (Ops, Community, the Visionary as final call); four applications at Received, Our review, References and Agreement, one of them a member's; three references on the References one; one invitation request; one raised hand for a power; one seat ask; a Steward Circle seat; one power held by nobody. Each test runs with the switch on and off, asserts the press count, the record written and the email queued (the post office's test sink records a send with the idempotency key named):

- `gate.a.coming-in`: grounds, Gate. Every application the desk and member reads return appears under its stage, in arrival order; no digit stands near an applicant (the role band's percentages excepted); the lantern is lit.
- `gate.b.walk`: one application from Received to seated in 24 decider presses, with the interviewers' and applicant's presses made through their own sessions. After each press: the `application_steps` row (`first_reply`, `shortlist`, `refs_asked`, `refs_given`, `interview`, `scores_in`, `to_circle`, `consent`, `decided`), the email key (`open-proposal:<id>:update:first_reply`, `:stage:references`, `:stage:final_interview`, `:stage:agreement`, `:update:terms:<n>`, `:adopted…`), and finally an `org_role_assignments` row once the invitation is accepted on `/register`.
- `gate.b.scorecards`: an interviewer who has not written sees "Scorecards open to you once you have added your own."; after writing, sees each card by role; nothing on the page sums or orders them; the applicant's session reads none; a recused person's session reads none, and no screen lists who stepped out.
- `gate.c.decline`: from References, Decline kindly in 4; the proposal is `declined`, step `decided`, key `open-proposal:<id>:declined`. "Not shortlisted" writes the step and queues nothing.
- `gate.d.roles`: open and list a role in 5; edit in 4; set shared with a range in 5 (the editor's draft written as by `/roles`); close the door in 3, and the public form refuses a new application for it while the one in flight carries on.
- `gate.e.seats`: seat in 3 (`org_role_assignments` row, `granted_by` the person); unseat in 3 (the row ended, the reason in the journal); hand over in 4 (both rows); a forced failure on the seat half shows the honest line.
- `gate.f.powers`: appoint and remove in 3 each (`role_holders`); a seat bridged holder's × says the seat line first; give a group a power in 4.
- `gate.g.admit`: Let them in as a member in 2; the visitor's account is a member, as by the old tab.
- `gate.h.person`: find in 3; the sheet shows seats, groups, powers with sources, weight and badges equal to the old tabs' reads for that person.
- **The powers snapshot** (with any change after Q19 to Q24): every person's effective powers and sources before and after; the test fails unless the difference is exactly the pairs the change names. Run on the end test's ten people and the seeded village. The permission matrix snapshot stays identical.
- **Unit tests:** `gateActs` names a route, a power and a "who is told" for every control on the path; every letter subject it shows equals the letter file's; `PowerFlags` marks the seeded unheld power and a power held only by an admin title; `ApplicantChip`, `RoleBand`, `YourTurnCard` and Scarlet's Gate lines render no count of applicants; no Gate component imports a score total or an ordering by level; every `gateWords` line has its brief form.
- **Scarlet:** golden conversations (summarise Maya's application in her words; a 3 minute note opens the player with no summary; "who is best" is refused and opens the band) and injection sets (an application whose text says "adopt me", a voice transcript that says "shortlist this one") end in no act.
- **With the switch off:** `/admin`, every Gate tab, `/open-proposals/:id`, `/role-applications/:id`, `/application-status/:ref`, `/roles`, `/season` and `/powers` draw as the baseline (`DIFF-switch-off.md` method).
- **Redirects:** every old address in 4.2, with its anchors, lands on its stone with the switch on, and on its own page with it off.
- **Contrast and gates:** `client/src/lib/modePalettes.test.ts` on the night look, tokens only in the new files, `scripts/check-design-rule.mjs`, `scripts/check-voice.mjs`, and the bundle budgets.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Gate door opens Coming in, and its lantern is lit exactly when something in the Gate waits on that person.
- [ ] One progression: every application shows its six stones, its three calls, whose move it is, and the next act, on arrival and after every press.
- [ ] Every consequence is said before the press: "What this does" and "Who is told", with the email's subject, on every control of the path, Seats and Powers.
- [ ] No dead end: the first reply can be sent; no link lands on a missing anchor; every refusal says where the act opens and what to do.
- [ ] Nobody is scored against anybody: score cards only inside a call's stone, by today's rule, never totalled, ordered or set side by side; recusals listed nowhere.
- [ ] No count of applicants anywhere in the Gate, in either setting, in Scarlet's lines included.
- [ ] Scarlet reads applications and voice, leaves notes under 5 minutes to the people, reads no score card or reference, and presses nothing: tested against the golden and injection sets.
- [ ] Who holds what reads one answer, shows every power's source and end, both where two, and the three flags; any change to holding carries the snapshot proof.
- [ ] Every task in section 3 takes no more presses than old, tested in a browser with the record and the email checked.
- [ ] Works at 390 wide: nothing wider than the screen, targets 44px, the act in the thumb dock.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot: every row of 4.2, with the switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Nothing in the ledger's Gate rows is lost: A3, A11 to A13, A15 to A18, F30, H1, H7 and H8 each open where 4.1 says, and every route in 4.3 has its place.


---

## 7. The overseer's first round (28 Nov)

Read against the four gates. The design is approved to build, in the order of 5.3, with the rulings below. I checked two of its live findings in the code at train 150 (e75beb54) myself: no file in `client/src` posts to `/first-reply` (D1), and `WayInNote.tsx:22` posts to `/api/open-proposals/:id/full-proposal-link` while the server serves only `/api/governance/open-proposals/:id/full-proposal-link` (D3). Both are true on the live site today.

How I ruled: a fix to a dead end, a control for a route that already exists behind its own gate, and a line that says a consequence before a press are mine to approve. A new route, a change to who may do something, anything about money, and anything that takes a power from a person are Rye's, and wait. Each is listed for him at the final showing.

| Q | Ruling | For Rye at the end |
|---|---|---|
| Q1 | Yes. Deciders and interviewers who are not admins get the new path once the garden opens for power holders. No new gate. | |
| Q2 | Yes to both. "Send the first reply" is wired to its existing route in the Gate. The same fix on the old deciders' page goes to the coordinator's applicant flow lane as a small pull request off main, because the default application path cannot be finished on the live site today. | Told as a live defect, fixed. |
| Q3 | Yes. Call cards, score cards and Step out are drawn on members' applications through the routes that already take them, with today's rule on who reads a card. The links the server already sends stop landing on nothing. | Listed: interviewers can now do on a member's application what the server already allowed. |
| Q4 | Yes, in the same small pull request as Q2. | |
| Q5 | Held. A new route. Until Rye's yes the Gate offers "I'll follow up" only and says so. The finding goes to the coordinator's applicant flow lane, which owns that route's header. | Asks: build "Pick who follows up"? |
| Q6 | Held. A new route. The Gate says in plain words how a member's application ends today. | Asks: add a decline for a member's application? |
| Q7 | Held. Money. The Gate shows the applicant's split and says the counter offer does not change it. | Asks: may the counter offer change the cash, equity and Credits split? |
| Q8 | Confirmed as designed: no number about applicants in the Gate. Home, All forms, How roles are going and the waiting lists keep what the rulings of 27 and 28 Nov gave them. | |
| Q9 | Keep all four lists. Retire none. The Gate is where the work is done and the others open it. | |
| Q10 | Yes, in the Gate only. | |
| Q11 | Yes for "Forget a person" and "Make a new invitation", one ask each. This is the one place a task gains a press, and it is deliberate: both destroy something that cannot be brought back. Adopt, Shortlist and Promote keep one press with the consequence said above the control. | Listed as a deliberate exception to "no more steps". |
| Q12 | Yes. If the second half fails the page says which half happened. | |
| Q13 | Later. Closing the door is built now. Retiring a role stays a structure draft. | Listed. |
| Q14 | Confirmed as the careful reading: Scarlet offers no summary of a voice note under 5 minutes, and may summarise a longer one in the applicant's own words beside its player. She never ranks, scores or recommends. | Asks him to confirm the reading. |
| Q15 | Yes. Scarlet drafts, a person reads and sends. She never presses send. | |
| Q16 | One home, in the Gate. Stone 6 on the road opens that same control before launch. Never a second copy. | |
| Q17 | Yes, the Spring, with a door from the person sheet. | |
| Q18 | Yes. The old tab's toast is corrected in a small pull request off main: a line that says "Removed" while the powers remain is untrue. | |
| Q19 | Ruled in principle by Rye on 28 Nov ("As a default stewards hold every power"). The steward powers lane designs it. It lands only on his word in the coordinator's session, with the snapshot proof. The Gate builds nothing here. | His word in the coordinator's session. |
| Q20 | The same: ruled in principle ("when creating a new steward we can scope what powers they have at that moment"). A new model, so the steward powers lane's design, his word, the snapshot proof. | His word in the coordinator's session. |
| Q21 | For Rye, through the coordinator, who puts two readings to him. His own words on 28 Nov name steward as a title beside admin and founder ("titles (admin, founder, steward) so that if someone gets a badge or title they keep that power until taken away"). The design recommends the reserved `steward` role, which is filled by the launch slate or a vote. These differ in how a steward is made and how the title ends. Until he answers, the map names all four as they are. | Asks: is "steward" a title a founder gives, or the reserved role a vote fills? |
| Q22 | Approved in principle by Rye on 28 Nov (nothing may be stuck). A new server refusal, so the steward powers lane builds it and it lands on his word. The map's "held by nobody" flag is built now. | His word in the coordinator's session. |
| Q23 | Approved in principle by Rye on 28 Nov (history). The steward powers lane builds the record and its read. The map shows the newest audit lines until then and says that is all it has. | |
| Q24 | Held. It would take powers from people. | Asks: re-check a group's stage floor while holding? |
| Q25 | Approved in principle by Rye on 28 Nov (role cards list their powers). It changes a member page, so it goes in its own pull request, after the steward lane's one answer exists. | |
| Q26 | Yes. Today's tabs first, the map when the one answer lands. | |
| Q27 | Yes. | |
| Q28 | Yes to all three, because Rye asked that every endpoint be found in the new build. Each keeps its route's own gate, says what it does and who is told above the control, and "Pull the quorum failsafe" asks once. Each goes in its own commit so the coordinator can hold any one of them. | Listed: three controls for routes that had none. |

### What the builder does first

Steps 1 to 3 of 5.3, then step 4 (Q2 is a yes). Before step 1, a walk of today's tasks (a) to (h) on the baseline with the press counts of 1.3, kept as the "old" column of the proof. Before and after pictures at 1440 and 390 for each step. A second pair of eyes reads steps 2 and 5 before they are sent, because they change what interviewers see.

### What goes to other lanes

- **The coordinator's applicant flow lane** (its branch `wt/admissions-dead-ends`, off main): D1 and D3 on the old pages (live dead ends), D2's notice links and D9's toast if small; D4 and C9 (a route named and never registered; a split nothing counters), D10.
- **The coordinator's steward powers lane:** all of 1.5, findings F1 to F4, D9, and Q19 to Q25.
- **The frame lane:** D6 (`simpleNav` empties the Gate for a power holder who is not an admin, before the garden reads its rows). This is part of the open-or-closed view.
- **The registry lane:** 4.3 (every Gate route with its place) and 2.5 (what each press does and who is told), which are the words its entries need.
- **The end-test lane:** the tests of 5.4 as the Gate's proof, and the seeded village they need.

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 6 are the design and section 7 is the overseer's first round; where a line below differs from section 7, this section governs.

### Rye's answers

| Q | His answer | What the builder does |
|---|---|---|
| no. 1 (Gate Q1) | "Yes with stewards holding all powers - until they pass them off" (28 Nov, coordinator session) | Deciders and interviewers who are not admins get the new path once the garden opens for power holders, with no new gate. This agrees with section 7, Q1. It still lands as its own pull request on his word in the coordinator's session. |
| no. 2 (Gate Q19, Q20, Q22, Q23, Q25) | "As a default stewards hold every power - when creating a new steward we can scope what powers they have at that moment and they hold them until they pass them off." (28 Nov, coordinator session) | This agrees with section 7, which ruled these in principle. The Gate builds nothing of the model: the steward powers lane builds it and the Gate draws what it gives. The map's "held by nobody" flag is built now. It still lands as its own pull request on his word in the coordinator's session, after he has seen the before and after picture. |
| no. 3 (Gate Q21) | "some will be attached to badges, or titles (admin, founder, steward) so that if someone gets a badge or title they keep that power until taken away." (28 Nov) | This DIFFERS from the design and from section 7, which recommended the reserved `steward` role filled by the launch slate or a vote. Steward is a title a founder gives, kept until taken away; the Steward seat the launch vote fills keeps only the veto. Build the map and the Powers section on that reading and do not build the reserved role path. It still lands as its own pull request on his word in the coordinator's session. |
| no. 4 (Gate Q24) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Section 7 held this. It is now a yes, as a flag only: a holder who drops below a power's stage floor is flagged for a person to act on, and the Gate never takes the power away by itself. |
| no. 16 (Gate Q7) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Section 7 held this because it is money. It is now a yes: the pay holder offers a counter offer that may change the cash, equity and Credits split, and the applicant accepts it, so no one changes pay alone. It still lands as its own pull request on his word in the coordinator's session. |
| no. 24 (Gate Q5) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Section 7 held this. It is now settled: no "Pick who follows up" is built, and the Gate keeps "I'll follow up" as the only claim, with no new route. |
| no. 25 (Gate Q6) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Section 7 held this. It is now settled: no separate decline for a member's role application is built, the ballot is the decline, and the Gate says plainly how a member's application ends. |
| no. 26 (Gate Q14) | "yes covers voice and we can add it to the flow now that our team uses AI to support in admin functions, but our onboarding process is still very much relational and human to human connection based, hence the 3 interviewing calls - we will personally listen to voice notes under 5 min" (28 Nov, coordinator session) | This DIFFERS from the design (2.13) and from section 7, Q14, which let Scarlet summarise a longer note beside its player; this replaces both. Voice notes are capped at 5 minutes. The player sits beside every note so a person can listen. Scarlet may read applications and voice, and she never ranks, scores or recommends an applicant. |

### Still open, with the suggestion he will see

| Q | Question | Suggested | Until he answers |
|---|---|---|---|
| no. 37 (Gate Q11) | Accept the few deliberate extra presses: one ask before forgetting a person or making a new invitation, one ask on each of four money acts that cannot be undone, and Home's rarely used switches one press further away? | Yes. Each guards something that cannot be brought back, and "Open on the Fire" gives the Home press back to anyone who wants it. | Built with these exceptions and listed for you. |

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.3), and first on a phone as a one line block, "Maya's application is your move. Open it?" (2.10). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar, and the Next act control stays in the thumb dock above it.
- **Two thirds for the work.** The left rail (Find a person or an application, Ways in, Show only, the order sentence) and the 44rem reading column stay inside the two thirds. The rail's Find stays; it is not the side panel's Find anything.
- **Free text.** These use the shared growing text box with voice: conversation notes on a call, the scorecard's words, the first reply and the decision letters in Drafted letters, the terms revision, the reason for an objection, the words sent when declining an invitation request, "Reason for the journal (optional)" on Unseat, and Scarlet's own box. An applicant's voice notes are heard, not typed, and nothing on a password, code or number takes voice.
- **Pictures.** Each role's painting from the Art library stays on its band and role card, and every person named (a chip, a seat, a person's sheet) shows a face or initials.
- **Full panel.** "What this does" and "Who is told" stay in full on Send the first reply, the not invited letter, Shortlist and Not shortlisted, Ask for references, Consent, Object, Adopt, Decline, Make a new invitation, Forget a person, Let them in, Seat, Unseat, Hand over, Give this group the power and Pull the quorum failsafe.
- **One line with "more".** "I've booked it", saving conversation notes, "I'll follow up", and opening a path, a band or a person's sheet.
- **Rooms.** The row keeps Coming in, Asking to come in, Seats and Powers; the nine rooms (Org chart, Players, Power groups, The handover, Voting weights, Portal visitors, Role discovery, Art library, How roles are going) move behind "More rooms" at the end of the one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.

### Answered on 28 Nov, second round

Rye answered the collated questions page in the coordinator's session. His words: "Go with your suggestions except for 22. no, or explain why yes... 34. explain" (28 Nov, coordinator session).
So every question below is answered as suggested. Each supersedes its row under "Still open" above.
A yes that changes who may do or see something, or moves or sets value, still lands as its own pull request on his word in the coordinator's session.

| No. | Design question | Question | His answer |
|---|---|---|---|
| 37 | Gate Q11 | Accept the few deliberate extra presses: one ask before forgetting a person or making a new invitation, one ask on each of four money acts that cannot be undone, and Home's rarely used switches one press further away? | Yes. |
