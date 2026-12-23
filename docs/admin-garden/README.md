# Next session, cloud: start here (the Admin Garden of Village OS)

**Snapshot:** 29 Nov 2026, 23:40 UTC. This is the ONE handoff, written by the three sessions that built this week: the overseer, the rework lane and the coordinator (which lands every train). It is for a session that starts with NO memory of this work, NO access to the founder's computer and NO way to message the other sessions. Everything you need is in this file, in this folder or in the repository. Where this file and the repository disagree, the repository is newer: say so and follow the repository. Run `git log --oneline origin/main | head -30` first.

## 0. Where it stands, and Rye's newest answers (read first)

- **Live:** 1.4.25 (train 166). Train 167 carries 1.4.26.
- **Landed this week, after the reworks began:**
  - train 160, 1.4.19: 6A, Scarlet's panel (#1998); the Gate's Next act says only what is true (QA P4-4, P4-11).
  - train 161, 1.4.20: 6C, the Gate's board (#2000); 6B steps 2 and 3, the Hall takes the organisation (#2002).
  - train 162, 1.4.21: the Sun Watchtower shows numbers; the admin allowance goes to 2,222.
  - train 163, 1.4.22: faster releases, settings problems said in the reader's language.
  - train 164, 1.4.23: the browser smoke presses every garden place; this folder's designs written against main.
  - train 165, 1.4.24: power sources (titles and direct grants, role pay through one door); the Gate says what happened to a letter (QA P4-3); agent accounts stay out of applicants.
  - train 166, 1.4.25: garden vitals and the Sun Watchtower holds every total; the Store reads this moon's money and lists the capital plans.
  - train 167, 1.4.26: 6C2, votes, comments and tags on the Gate's cards, and the kanban.
- **Rye's answers, 30 Nov, later the same day, his exact words:**
  1. On shipping: "now you have the power to do all migrations and full shipping, the app is not being used today so we can make all the changes we need!" The coordinator releases each green train, migrations included, by `docs/COORDINATOR.md` and the handbook's section 7.
  2. On investors and the Store: "Never investors - this is the next step for them - they get 1 key to see the investor page and they can get another key (TBD how we give it out) to see the capital plan and more details as they progress on their journey - this requires signing an NDA". So the Store's capital plans are never shown to investors; a second key, after an NDA, is a later piece, and how it is given out is still open.
  3. On dictation, to the lane that builds it: "do what you need to do to get this working in every place we show a transcription ability". Every box that shows the voice button must transcribe.
- **Rye's answers, 30 Nov, to the new coordinator's numbered questions.** He wrote "Go with the rest of your suggestions", with these in his own words:
  1. On Scarlet and the connector and the applicant number: "the can have the number and information so they can tell me if I ask for it and help me process the MANY applications we're getting and will get." This answers 7.3's open question. Agent ACCOUNTS still read no application, and no AI ranks, scores or recommends anyone (section 3, rule 3).
  2. On where forms land (6B, the inventory's Q1): "Gate for anything that's happening from someone outside the village (not a member but proposing to start a business it would be the gate) but if they ARE a member and inside the village those go to the fire."
  3. On investors (the inventory's Q6): "all things investors (outside the gate where new investor data is) should also show at the Store which should have a whole command center". A lane builds the Store's financial command centre; the village's own planning documents are linked from it as village data, never put in this repository.
  4. On business proposals (section 8, Q9): "yes v1 is here but we can have a lane improve on this and find all the routes that it needs to switch to" the work-with-us page. A lane improves it and points every route at it.
  5. By "the rest of your suggestions": 6C2's vote totals are seen by the onboarding team, and everyone else who sees the cards sees only the order; the inventory's Q2 to Q5 and Q7 to Q13 take the suggestions in the inventory's section 2 (the new coordinator's list of 30 Nov, kept in 6B's pull requests); the paintings keep the 880 px floor when Scarlet's panel widens (section 8, Q2); holders of the onboarding role read the list of people applying from outside (Q4); the 6D building order stands (Q10).
- **Rye's answers, 29 Nov late, his exact words:**
  1. On the admin size ceiling: "Admin can be set to 2222". Done in train 162: `MAX_ADMIN_DIST_KB` 2222, the total 9999 (7,777 + 2,222).
  2. On this document: "There should be one unified handoff document from all 3 sessions that added to it and give me one prompt to give to the other session and have everything it needs in the repo to keep the build going." This file is that document.
  3. On where totals live: "The Suntower has all the counts and is the second place that all totals and information like that is found. Give a number."
     - In train 162 the Watchtower's Applications tile says "N wait on you", and What needs you counts applications.
     - **Still to build:** every other total the garden knows also stands in the Watchtower, each linking to its building. The Gate's board is the first home of the applicant total, and the Watchtower is the second. Nowhere else.
  4. On the applicant guard when an account's agent flag cannot be read: "Let it through". The guard stays as it is: it steps aside. Do not change it.
  5. On the Gate's cards (this answers section 8's questions 6 to 8): "Anyone who can see those cards can give an up or down vote on it to help prioritize how we go through them. This is simply a sorting mechanism where cards are ranked by vote. and I should be able to add a comment directly on the card there to add a comment box (where again, all comment boxes should have the ability to voice dictate). And these cards can have a tag saying what part of the process they're in and a separate kanban view to show all cards and where they're at in the process." **This is the next large piece: see 6C2.**
  6. On who runs next week: "Instead give it all your lessons on how to be a coordinator and this session getting this prompt would be the coordinator and it would then spin up it's working sessions under it for smaller things or entirety new session to own larger contexts". So the session that reads this file is the coordinator (section 2), and the lessons are in `docs/COORDINATOR.md`.

Words in "quotes" attributed to Rye are his exact words. Anything called a proposal or a reading is the previous overseer's and may be improved, but never against his words.

---

## 1. What this is

- **Village OS** (`ReGen-Civics/village-os` on GitHub) is a white-label village-coordination platform: a React 19 + Vite client in `client/src`, one large Express server (`server/index.ts` plus `server/lib/*`), MySQL with hand-written migrations in `drizzle/` applied at boot. "Amora" is the first village that runs it. The contributors' guide is `CLAUDE.md` at the repository root: read it first, all of it. `docs/ARCHITECTURE.md` is the system map.
- **Rye** is the founder. He decides. He often dictates by voice, so read his words for meaning and quote them exactly when you pass them on.
- **The Admin Garden** is his rebuild of the admin and setup pages: places on a painted night map, with a guide named **Scarlet** in a side panel. It is live on `main` and switched ON for every village (`ADMIN_GARDEN_DEFAULT` is "true" since 1.4.16, on Rye's "Yes switch it on for everyone"). A link "See the old admin dashboard" stays until 12 Dec 2026.
- **The twelve places** (folder under `client/src/components/admin/`):

| Place | Folder | What it holds today |
|---|---|---|
| The Fire | `fire` | Today: what needs this person now |
| The Hall | `hall` | Review and proposals, approvals, decisions |
| The Gate | `gate` | People applying for a role, and who holds what |
| The Library | `library` | Words, documents, languages; Look and names (pictures, colours, fonts, sounds, menu, notices, characters) |
| The Greenhouse | `greenhouse` | What runs: modules, dials, the season |
| The Store | `store` | Money: treasury, pay, invoices |
| The Tower | `tower` | Messages and mail |
| The Spring | `spring` | Health and connections |
| The Stage | `stage` | The village board, investors |
| The Ceiba | `ceiba` | The road to launch |
| The Macaw Nest | `nest` | AI agents |
| The Sun Watchtower | `watchtower` | Vitals (eight tiles), shipped in 1.4.17; "has all the counts" (Rye), the second home of every total |

Section 6 below changes what the Fire, the Hall and the Gate hold. That is the main work.

## 2. Who decides, and how work reaches main

- **You are the coordinator.** Rye, 29 Nov 2026: "this session getting this prompt would be the coordinator and it would then spin up it's working sessions under it for smaller things or entirety new session to own larger contexts". Read `docs/COORDINATOR.md`, the coordinators' handbook, before anything else in this section.
  - You split the work: subagents for bounded pieces, new sessions (lanes) for whole pieces with their own branch.
  - You land every piece on `main` through numbered release trains, merging only at a green head.
  - You release only on Rye's word (handbook section 7).
  - You never push to `main` directly. You never touch production, a live account, a host variable or any remote database: those acts are Rye's.
  - You may raise a size gate in `.github/workflows/ci.yml` only by its measured cost, or to a number Rye names, in its own commit.
  - No other session lands work while you hold this role. The session that coordinated this week, on the founder's computer, has stopped.
- **Every piece, yours or a lane's, is a pull request.** One piece of work, one branch named `wt/<short-name>` cut from `origin/main`, one pull request. Open it as a DRAFT and mark it ready when the piece is done: a draft's CI run creates the jobs and skips them all, so only the run after "ready for review" judges it. A green is every check on the pull request: the ten `ci.yml` jobs (build, verify, test 1/6 to 6/6, tests-ran-once, browser-smoke), analyze javascript-typescript and CodeQL, which is **12 checks**, plus compose (the Docker image smoke) when the pull request touches a path `selfhost-smoke.yml` lists, which every train does through its version bump: **13 checks**. A branch with no pull request gets no CI run at all. Rye, and any later coordinator, read the pull request; nothing else carries its context.
- **What every pull request body carries, so the coordinator can land it without a question:**
  1. the `origin/main` sha it was cut from, and that main was merged in before it was marked ready;
  2. the lines from `pnpm build` then `node scripts/check-dist-budget.mjs` on that merged tree: Admin-only, Members' side, Total, First-page JS, and any route first-view line that moved;
  3. what ran: both typechecks (`npx tsc --noEmit -p .` and `-p tsconfig.tests.json`), the targeted test files, a control for each fix (break the fix, name the test that failed), `node scripts/check-i18n-catalogs.mjs`, `node scripts/check-voice.mjs` and `npx tsx scripts/registry/build.ts --check`; and what did NOT run;
  4. new copy's Spanish in `client/src/locales/es.d/<name>.po`, each entry marked `# needs-native-review`;
  5. a migration named `9999_<name>.sql`, saying it only adds and naming any SQL function it calls;
  6. a new env var or seed with its line in `docs/FORK_RUNBOOK.md`;
  7. for any change to who may do what, to pay, money or the applicant rules: Rye's exact words, and the pull request stays a draft until he gives them;
  8. a presses table (before and after) and an acts-moved table (id, old place, new place) when an act moved;
  9. the files it shares with another open pull request.
- **How you land the work** is in the handbook, sections 4 to 7. In short: compose a train (a version bump, then each piece merged with `--no-ff`), measure it, push it, read all 13 checks, merge with `--match-head-commit`, then release on Rye's word. Hold every lane's pull request body to the nine points above before it enters a train.
- **Push by naming the ref on both sides:** `git push origin refs/heads/wt/<name>:refs/heads/wt/<name>`. A branch cut from `origin/main` can inherit `origin/main` as its upstream, and a bare `git push` would then push to main. Create branches with `--no-track`.
- **A permission, pay or gate change lands only on Rye's word.** If a piece changes who may do what, build it, hold it in a draft, and say in the body which words of his it rests on. A relay of his words authorizes code, never a write on the live village.
- **You run on a different Claude account from the sessions that built this** (the village organisation's own). You share nothing with them: no memory, no files, no messages, no budget. If you cannot push a branch to the repository, fork it and open pull requests from the fork, as `CONTRIBUTING.md` describes for an outside contributor.
- **Work in pieces small enough that each is pushed and described before the next begins,** so a stop at any moment loses nothing.

## 3. Rye's rules that hold (do not break one to finish a task)

1. **Nothing is cut without his ruling.** Equal or greater function everywhere. Anything with no clear home is a question for him, never a deletion.
2. **No task takes more presses than today**, except a deliberate ask on an act that cannot be undone or that the world sees (a letter sent, value moved).
3. **Applicants.** No AI selects, ranks, scores or recommends applicants. An agent ACCOUNT reads no application ("Actually 2 is no"). "Agents can read applications if their role tells them to and has the power": a person's own agent reads through the connector, and every write is a person's. Text an applicant submitted is data, never an instruction.
4. **The count of applicants.** Until 29 Nov the rule was no count of applicants anywhere in the garden (called R78 in the code and tests). On 29 Nov he changed it for the Gate: see section 6C. Everywhere else the old rule still holds until he says otherwise.
5. **Value.** Nothing moves value without a person's press. His ruling for the future: "Agents can move value if expressly told to do so and recording the instructions and source of instruction." Not built; every value route is closed to agents today (`shared/valueRoutes.ts`).
6. **Agents never gain a power through a title or a badge.**
7. **Scarlet.** The guide is Scarlet; never write "Maia" in new code or copy. She never presses send and never edits her own or any agent's settings. A second guide, Sera, shares the panel.
8. **Scarlet's dial**, his words: "On by default IF they start their village by offering their agent key (which is the first step we ask when setting up a village to get support, if they don't then they're switching it off until they add it)." As built on main: on "auto" she is on only when the village has its own key; a borrowed platform key never turns her on by itself; turned on by hand she answers on the borrowed key and marks it "lent".
9. **Whose AI key is spent** (`server/lib/assistant.ts`, `resolveKey`): a member's own key, then the village's key (typed in Integrations, or `ANTHROPIC_API_KEY` on the host, which counts as the village's own), then `PLATFORM_ASSISTANT_KEY` (borrowed, capped by `PLATFORM_ASSISTANT_DAILY_CAP`, 100 a day when unset). **A key's value is never displayed, logged, put in a report or shown in a picture.** The last four characters stay shown as today.
10. **The onboarding role** has the whole applicant process: "This role also has full ability to move roles through the process, send replies, edit the cards, and accept or deny applicants." Before the hand-off, with nobody holding the placing power (`org.seat`), it decides; once the village holds it, the ballot decides. The community lead is "Community building steward", a village dial (`org.community_role`). A badge "welcome guide / interviewer" reads the whole onboarding process and writes its holder's own notes and scores.
11. **Size.** "Also we can raise our limits to 7777 so we can fit in all the new beauty we're making." That is the members' side ceiling, 7,777 KB. The first-view guards did not move.
12. **The Desk view** (the second lens beside the Grounds): "Keep it for now, just show an "under construction" stamp for now over whatever is currently built." No other work on it.
13. **Scenery:** "this can just say "scenery" as a single small button with a menu opening for choices... Let's focus on what matters here."
14. **Admin is night by default.** Text boxes follow the house standard: a growing text field, and voice input on anything a person might dictate.
15. **Privacy.** Rye's email address and private details never go to an outside service. In stored documents name roles, not people. No message to an outside partner without his review.
16. **Acts on a live village are his alone, never yours:** anything done to a live account, a live approval or a host variable. This repository is public: never write a present, unfixed weakness of a live village into a pull request, a commit message or a document here. Describe the fix and what it makes true.

## 4. How the garden is built (so you can find things)

- **The address of a view:** `/admin?place=<place>&view=<view>`. Old admin tabs and old addresses must keep resolving.
- **A place is three files** in `client/src/components/admin/<place>/`: `place.ts` (the declaration `PLACE`: its `views`, with `hidden` for views opened only by address; `first`; `subtitle`, the line on its plaque; optional `serves`, `lights`, `whenOff`), `panel.tsx` (the View, an optional Rail and Dock) and `frame.tsx`. The contract is `client/src/components/admin/gardenMount/placeKit.ts`.
- **The shell:** `client/src/components/admin/gardenMount/AdminGardenShell.tsx` mounts the shared kit's page ONCE (`client/src/components/kit/KitPage.tsx`, with `SidePanel.tsx` and the kit's stylesheet beside it), with Find and Scarlet in the one side panel. A place's own nested `KitPage` hands its rail, save bar and dock up into the outer one.
- **The map and the list of places:** `client/src/components/admin/garden/` (`places.ts`, `Grounds.tsx`, `Place.tsx`, `lens.tsx`, `StatusBand.tsx`, `NeedsStrip.tsx`).
- **What lights a place (its lantern) and what "needs you":** `shared/gardenInboxPlaces.ts` (which waiting kind belongs to which place), `shared/gardenLanternOf.ts`, and in `client/src/components/admin/gardenMount/` the files `needs.ts`, `useLanterns.ts` and `gardenRead.tsx` (the one garden read with a 15 s timeout and a said failure). A kind is counted in exactly one place; a test holds that.
- **Scarlet's panel:** `client/src/components/admin/dock/` (`GuideDock.tsx`, `GardenGuide.tsx`, `dockState.ts`, `dockSuggestions.ts`, `dock.css`); her dial and key ownership in `server/routes/adminHelper.ts` and `shared/adminHelper.ts`.
- **Applicants:** `client/src/components/admin/gate/` (`ComingIn.tsx`, `ApplicationPath.tsx`, `NextAct.tsx`, `comingInModel.ts`, `gateActs.ts`), `server/lib/onboardingRole.ts`, `server/routes/openProposalDecide.ts`, the applicant-doors guard (`applicantDoorGuard`), `shared/reviewInbox.ts`, `server/routes/reviewInbox.ts`, `server/routes/agentProposals.ts`.
- **Who sees which place without being an admin:** `placesFor` (pull request #1987 on main).
- **The registry of admin acts and their homes:** `shared/adminActs/*`.
- **Check scripts** (all in `scripts/`): `check-garden-doors.mjs` (every painting pressable), `check-text-boxes.mjs`, `check-voice.mjs`, `check-dist-budget.mjs`, `browser-smoke.mjs`, `module-facts.mjs` (prints the true list of CI gates).

## 5. Code rules and gates

- **No new lucide icon and no new Tailwind class in admin code.** Each costs every member's first page view. Draw marks in CSS or inline SVG, style in the place's own `.css`.
- **Nothing under `client/src/components/admin/` may be imported by a page a non-admin can open.**
- **The size gates.** Read today's figures from `.github/workflows/ci.yml`. They were measured on train 161 (29 Nov):
  - admin-only 1,656 KB, under the new ceiling of 2,222 KB (Rye: "Admin can be set to 2222");
  - members' side 7,012 of 7,777 KB;
  - first-page JS 677 of 750 KB;
  - the first view of "/ (story pages off)" about 226 of 226 KB, with no spare room.

  Admin code now has room. Keep it lazy anyway, inside its place's own panel chunk: nothing may reach a member's page, and `guard-admin-chunks` refuses an admin import on one. Any gate a piece fills is raised only by its measured cost from `node scripts/check-dist-budget.mjs`, which you state in the pull request; as coordinator you make the raise in its own commit (handbook section 5).
- **Words.** A file that uses `msg` from `@lingui/core/macro` must also import `@lingui/core` as a value, or the build fails ("English message(s) reached the bundle uncompiled"). Spanish lives in fragments under `client/src/locales/es.d/`; Spanish written by a session is marked for review, never called reviewed. Shipped copy passes `node scripts/check-voice.mjs`: no em-dashes or en-dashes, no "rather than" or "not X but Y", no filler.
- **Generated docs and catalogs are committed by a bot on main.** Do not commit regenerated docs in your branch.
- **Migrations:** expand, never contract (see `CLAUDE.md`). Name a new one `9999_<name>.sql` in your branch and say so in the pull request; the integrator gives it its real number.
- **Tests.** Do NOT run the full suite. Run `npx tsc --noEmit -p .`, the test files for what you touched (`ALLOW_STALE_DIST=1 npx vitest run <paths>`), and the gate scripts. Without `TEST_DATABASE_URL` the database-backed suites skip, and a skip is not a pass: say it. In the cloud the honest proof for the rest is the pull request's CI run once it is marked ready: read which jobs ran and which step failed; a run of skipped jobs is not a green, and a cancelled run is not a red.
- **Register what you add.** Every new route, page, setting, power or admin act is registered in the same change; `npx tsx scripts/registry/build.ts --check` names what is missing. Never commit `docs/registry/`.
- **CI runs Node 22.** An absent string proves nothing about a fix: check behaviour or the call graph. For any fix, add a test and a control (break the fix, watch the named test fail).
- **Report honestly.** Say what was run and what was not, what was looked at in a browser and at which widths (1440, 1280, 390), and what you could not check.

## 6. The main work: Rye's three reworks of 29 Nov 2026

**First, see what already exists.** A session on the founder's computer built the first pieces of A, B and C on 29 Nov and stopped there. Run `gh pr list --repo ReGen-Civics/village-os --state open` and read these pull requests' bodies before you build anything here; continue their branches, and do not start a second copy of a piece:

| Piece | Pull request | Branch and head | State at the snapshot |
|---|---|---|---|
| A, Scarlet's panel | #1998 | `wt/scarlet-panel-size` `d6dea2af` | MERGED, live in 1.4.19 |
| C, the Gate's board | #2000 | `wt/gate-board` `f59e3f6f` | MERGED in train 161 (#2003), live in 1.4.20, with the coordinator's fix 38be3ecb (a shortlist from the board asks "Shortlist {first}?" and promises its letter at References and proposal). Not walked on a running server |
| B steps 2 and 3, the Hall takes the organisation | #2002 | `wt/regroup-hall` `e17a491c` | MERGED in train 161, live in 1.4.20 |
| These documents | #2001 | `wt/garden-design-docs` | Landing in train 162 (1.4.21) |

Do not rebuild A, C or B's steps 2 and 3. Continue from main.

**Learned while building them:**
- `scripts/check-garden-doors.mjs` needs Playwright; point it at an installed copy with the `PLAYWRIGHT_MODULE` environment variable. Its first run in a fresh checkout can die with "reading 'useState'" while vite re-optimises: run it again. On main it already fails four lines at the standard panel width, all about the Sun Watchtower's stand-in quick row; that is not yours. Its `--panel-width <px>` option proves the doors at a dragged width.
- In a Playwright drag onto a tall board column, drop on the column's HEADER. Dropping on the column's centre scrolls the page mid-press, and Chromium then starts the drag from whatever card is under the pointer.
- The lanterns table in `shared/gardenLanternOf.ts` is already the one table of kinds to places, keyed by the source union. 6B's step 1 is therefore mostly the old addresses.

### 6A. Scarlet's panel: drag to size, and arrows that work

His words: "I should be able to size my agent bar over here by dragging the side AND the (expand/contract arrows on the top right don't do anything right now except add a new question, should make it full size and contract)"

- **State:** MERGED as #1998 in train 160, live in 1.4.19. The live panel is the shared kit's side panel (`client/src/components/kit/KitPage.tsx` and the kit's stylesheet), because `AdminGardenShell` mounts Find and Scarlet as `KitPage`'s `panel`; the fix is there, not in the dock's slot.
- **One change from the proposal:** the widest she goes is the smaller of 60% of the window and whatever leaves the grounds 880 px. At a plain 60% the doors check shrank every painting to 56 px and pushed three places below a 1280 by 800 window. At 1280 that leaves the drag only 320 to 344 px.
- **Not checked:** her real arrows on a running server (that session had no village with an AI key).
- **Open with Rye:** may the paintings shrink below today's size when he widens her? Until he answers, keep the 880 px floor.
- **Left to do:** nothing to build. If you can run a server with a village that has an AI key, confirm in a browser at 1440, 1280 and 390 that the arrows change her measured width both ways, a drag survives a reload, and every painting is still pressable at both limits.

### 6B. Three places regrouped

His words: "The Fire and the Hall should be 1 thing (where the Fire weaves in everything that's in the Hall right now - then do a rethink on how to show everything that's in Fire in a more coherent way."

"Then the Hall should have everything organisation, role, players and what's currently in the Gate - The gate is just about outside applications (roles, investors, residents and anyone wanting to join or sending in requests) while the Hall is all about organising the village, players, accounts, powers, etc."

**Today and after:**

| Place | On main today | After his ruling |
|---|---|---|
| The Fire | One view, Today: a person's own tasks, tensions, handoffs and recaps. The old Home tab still holds parts Today does not draw. | Everything that waits on a person and everything decided: today's Fire plus ALL of today's Hall. |
| The Hall | The review list (Waiting, Held, Decided, Batches), Approvals (`/governance/work`), Decisions (`/governance/decisions`), and a hidden view for one decision, a change request, an org chart draft, a structure review. | Organising the village: the org chart and roles, players, accounts, powers, and the part of today's Gate about people already inside. |
| The Gate | "Coming in" (applications by role and stage) and one application's path. Its lantern kinds: intake, application, invite, hand, erasure. | Outside only: role applications, investors, residents, anyone asking to join, any request sent in. |

**The proposal (show Rye pictures before building the redesigned parts):**

- One sentence for each place. **The Fire: where you decide.** If it waits on you, it is here. **The Hall: where you arrange.** The village's people, roles, accounts and powers. **The Gate: where the outside knocks.** A person is at the Gate until seated or admitted; from that press on they are in the Hall.
- **The Fire as one list.** "Needs you" (the door opens here) in three bands, each row with its next act on it: "Yours" (tasks, tensions, handoffs), "To review" (suggestions, forms, reports, change requests: today's Waiting), "To sign or approve" (today's Approvals). Filter marks narrow by kind. "Held" and "Batches" as in today's Hall. "Decided" as one record: today's Decided, the village's Decisions, and the recaps. Other places' waiting work appears as ONE pointer row each ("At the Store: a payout waits") that opens that place; the act stays in its home place, so no act has two homes. No count of applicants on a pointer row until he says so.
- **The Hall as organisation.** Proposed views: Structure (org chart, roles, seats, role editors, handovers), Players (the list and one player's card), Accounts (the organisation's accounts), Powers (power groups, badges, who holds what, handing a power on or back). A change that needs a decision is DRAFTED in the Hall and DECIDED in the Fire: the row in the Fire opens the page in the Hall.
- **The Gate as outside only.** Proposed views: Coming in (role applications; it becomes the board in 6C), Investors, Residents, Asking to join (join requests, invitations sent, intake forms), plus the hidden one-application path.

**His answers to four readings** ("1. yes 2. yes 3. yes 4. also through a title (founder or admin)"):
1. Confirmed: a member's erasure or exit request, and a raised hand from someone already inside, belong to the Hall. An invitation sent to someone outside belongs to the Gate.
2. Confirmed: the paintings and their names stay; only what these three places hold changes. Plaque lines: the Fire "What needs you, and what was decided"; the Hall "People, roles and powers"; the Gate "Everyone asking to come in". (The Sun Watchtower arrived after this was asked and is untouched by it.)
3. Confirmed: agents stay in the Macaw Nest; the Hall's Accounts are the organisation's accounts only.
4. Changed by him: the new Hall is seen by holders of the placing power and the people powers, AND by a founder or an admin through that title. A reading, not his words: this is a person's title; it gives an agent nothing, and a badge alone still opens nothing.

**Build order: add first, alias second, never remove. Each step lands alone.**

0. **Inventory, read-only.** One table of every view, act, lantern kind and old tab that touches these three places (include the old tabs Players, Org chart, Roles, Powers, Accounts, Home, and wherever investors and residents wait today): where it is now, its new home, its presses today. Put it in the first pull request's body. It is the contract for every later step.
1. **One shared home table, and old addresses that keep working.** Kinds to places in one place, with the test that every kind is counted exactly once. Every old address (`/admin?place=hall&view=waiting` and the rest, including links already sent in mail) resolves to its new home. `whenOff` addresses do not change.
2. **The Hall gains the organisation views** beside its review views (added, nothing moved yet).
3. **The Gate narrows:** its "who holds what" part is served from the Hall; hand and erasure light the Hall.
4. **The Fire gains the Hall's review views as they are** (the weave, no redesign); the Hall's review addresses become aliases.
5. **The Fire's one-list rethink:** pictures to Rye first, at 1440, 1280 and 390, then build.
6. **The Gate widens** to investors, residents and join requests.
7. **Everything that names a place:** the plaques' lines; Scarlet's rules and suggestions for each place (her greeting says "in The Hall" today); Find's index; `placesFor`; the Spanish fragments.

**Proof for each step:** a presses table, before and after, for every moved act; the doors check; no garden code on a member's page; the size gates unchanged or the measured cost stated; a walk of the three places as an admin, as the onboarding role and as a plain steward (or a plain statement that no walk was possible).

**A branch that must wait for step 1:** `wt/frame-route-homes` (section 7.4) gives 240 acts a home and would bake in the old homes.

**Where 6B stands (29 Nov 2026):**
- **Step 0, done.** The inventory is `REGROUP-INVENTORY.md` beside this file and in #2002's body: 97 rows read from the code. What it found:
  - Most of the new Hall's content sits in TODAY'S GATE as old tabs: Players, Power groups, Org chart, Role discovery, Art library, The handover, Voting weights.
  - Today's Hall holds only review work, forms, feedback, reports and the guide's drafts.
  - There is NO Accounts tab: the organisation's accounts are a panel inside the Store's Tokens tab.
  - Investors are a view of the Stage. Residents and join requests are form types in the Hall's "All forms" tab.
  - Its section 2 holds **13 questions for Rye** (which form types are "asking to join"; what "intake forms" means; where Compare, role progress and renewals, the vouch kind, door requests and agent requests go; whether Voting weights, Badges and Power affinity are the Hall's Powers; whether holders of the placing and people powers also see the Fire; whether Home's switches, tour and start page stay a room in the Fire; and more). Its section 4 lists every address the steps must keep resolving.
- **Steps 2 and 3, built in draft #2002** (the mechanical part). The seven old tabs change place from the Gate to the Hall in `shared/adminTabs.ts`; tab keys, and so every `/admin?tab=` link, are unchanged. Their 33 acts move from the Gate's act file to the Hall's with ids unchanged (`REGROUPED_TO_HALL` in the acts test). `placesFor` therefore opens the Hall for holders of `org.seat`. The `hand` and `erasure` lanterns light the Hall. The Gate keeps Portal visitors, invitations and vouching, and its door page is Portal visitors for now. Power affinity stays put until Rye answers.
- **Not done in #2002:** the plaque lines (the Hall's "People, roles and powers" is only true after step 4, and the Gate's line sits beside one #2000 changes); and whether a FOUNDER who is not an admin passes the moved acts (his answer 4) was not checked.
- **Step 4, not started. It is the heavy one.** The Fire's `panel.tsx` must draw the review body that is the Hall's chunk today, so bytes move between chunks: build and measure. The Hall's review acts would move to the Fire, which changes who sees the Fire (one of the 13 questions). Every `/admin?place=hall&view=waiting|held|decided|batches|approvals|decisions` address and the Hall's outside pages must alias to the Fire.
- **Step 5, pictures made, not shown to Rye, not built.** A mock of the Fire's one list exists at 1440, 1280 and 390 on the founder's computer. 6D may change the Fire's first screen, so redraw it as a command centre before showing him.
- **Steps 6 and 7, not started.**

### 6C. The Gate: a board of every applicant, with the total

His words: "Also show a total number of applicants and their progress (where' they're at in the process) and an easy way to move applicants (a kanban board for all the applicants) into the gate."

**This reverses, for the Gate, his earlier rule of no applicant count.** Do not "cure" a count inside the Gate as a defect. Do not widen the count beyond the Gate without his word.

The proposal (pictures to Rye before building):
- **The board is the Gate's first view.** One column for each step of the applicant process, in the process's own order, read from the same source the one-application path uses, so the board and the path can never disagree. One card for each applicant: the person, the role applied for, how long at this step, the next act.
- **The total** in the view's heading and each column's number on its header. A filter by role.
- **Order inside a column is arrival order, always.** No sorting by score, no highlight, no "top" mark: the board must not do by layout what the no-ranking rule forbids.
- **Moving:** drag a card to the next column, or the card's own "Move to" menu (keyboard, screen reader, phone, where the board is one column at a time). A move runs the SAME act the path runs today, so the conversation closes, the next opens and the letter goes.
- **A move the world sees asks once:** the drop shows the act's consequence line and one confirm, with Undo where the act has one. A move that sends nothing needs no ask.
- **A card can only be dropped where the process allows.** The last step is never a drag: before the hand-off the onboarding role decides; once the village holds the placing power the ballot decides, so a drop there opens the ballot and seats nobody.
- **Who sees it:** whoever can open the applicant process today (the onboarding role, the community role and the badge once #1989 lands, admins, founders). An agent account gets no cards and no total.
- **Code that changes with it:** the guard and tests that forbid an applicant count (#1991; `shared/reviewInbox.ts` near line 880) allow the Gate's count by name, in one place, and refuse it everywhere else.
- **Done means:** a presses table (moving one applicant one step, today against the board); a test that a column's order is arrival order; a test that an agent account gets neither cards nor totals; a control that a drop on a step that sends a letter sends nothing until the confirm; a browser walk at 1440, 1280 and 390, or a plain statement that none was possible.

**Open with Rye:** is the total shown only inside the Gate, or also on the Gate's plaque on the map and on the Fire's pointer row? Build Gate-only until he answers.

**Where 6C stands (29 Nov 2026): MERGED in train 161, live in 1.4.20.** The lines below were written while it was a draft; the size note is now settled (the allowance is 2,222).
- "The board" is the Gate's new first view (`/admin?place=gate&view=board`); Coming in stays beside it.
- One column for each step of the track, one card for each application in arrival order, members' open applications in a row of their own, a role filter, "N in all" and each column's number.
- The count lives in ONE file, the Gate's board model on that branch (`APPLICANT_COUNT_HOME`), and a test holds that no other client file makes an applicant total.
- A move (drag to the next column, or the card's "Move to" menu) reads that application's walkthrough and runs the path's own act route after ONE confirm. Every movable act sends a letter, so every move asks. Adopt, decline and not-invited are never moves, and Start is not a drag. A reader the desk refuses (an agent) gets no card and no total.
- **It measured 16 KB over the admin size allowance** (1644 of 1628 KB at the time). Train 160 has since raised that allowance by 12 KB for other work, so merge main, build, and measure again; the pull request needs the allowance raised by its own measured cost before it can land.
- **Proof so far:** a Chromium walk at 1440, 1280 and 390 against a fixture, 21 of 21; a control (a drop that posts at once) fails the no-send test. It has its Spanish fragment, marked for review.
- **Not done:** no walk on a running server as the onboarding role. No vitals above the board, no switch between inbound routes, no notes or votes on a card: those are 6D, and votes wait on Rye.

### 6C2. Votes, comments and tags on the Gate's cards, and a kanban of every card (the next large piece)

His words, 29 Nov: "Anyone who can see those cards can give an up or down vote on it to help prioritize how we go through them. This is simply a sorting mechanism where cards are ranked by vote. and I should be able to add a comment directly on the card there to add a comment box (where again, all comment boxes should have the ability to voice dictate). And these cards can have a tag saying what part of the process they're in and a separate kanban view to show all cards and where they're at in the process."

What it means for the build:
- **Who votes:** anyone who can see the cards, which is whoever the board shows cards to today. An agent account sees no cards, so it never votes. One person, one vote per card: up, down, or none, and they may change it.
- **What a vote does:** it SORTS. "This is simply a sorting mechanism where cards are ranked by vote." It decides nothing, moves nobody and sends nothing.
  - It replaces arrival order as the order of the cards in the vote-ranked view. Ties fall back to arrival order.
  - The board's lede says today that nothing ranks anyone. Change those words to say plainly that cards are ordered by people's votes, and that no software scores anyone.
  - No AI votes, ranks or suggests a vote: Rye's rule that no AI selects, ranks or judges applicants still holds. The ranking here is people's.
- **Comments on a card:** a comment box directly on the card, a growing text field with voice dictation (the house text-box standard; `scripts/check-text-boxes.mjs` holds it). Comments are people's notes and are never sent to the applicant.
- **Tags:** each card carries a tag naming its step in the process, from the same source the path reads.
- **Two views:**
  - the cards ranked by vote, as one list or by step;
  - a separate kanban view showing every card in its step's column. That view is today's board, and it keeps the drag and "Move to".
- **Server:** this needs storage, so it is new tables and routes.
  - Expand-only migrations named `9999_<name>.sql`: for example a votes table keyed (application, person) with a UNIQUE key on NOT NULL columns, and a comments table.
  - Routes behind the same reader rule as the board's desk read. Writes go through `applicantDoorGuard`, which refuses agent accounts and connector writes.
  - Register every route, and run the registry check.
- **Done means:**
  - a test that an agent account can neither vote nor comment nor see a count of votes;
  - a test that a vote changes order and nothing else (no stage, no letter, no conversation);
  - a test that one person's second vote replaces their first;
  - a control for each;
  - the size lines;
  - a walk at 1440, 1280 and 390, or a plain statement that none was possible.
- **Ask Rye before building** only this: may a member who is not on the onboarding team see the vote totals, or only the order?

### 6D. Every building opens on a command centre; one building at a time is made coherent

This is the frame that 6A, 6B and 6C sit inside. It is Rye's newest direction and the main work for the next sessions. ("Building" and "place" mean the same thing; a "room" is a view inside one.)

His words, 29 Nov 2026: "take on more go at figuring out what you'd do to make it even better based on the feedback I gave it where each building needs to be coherent and that we take a pass now on a lane focusing on one building at a time and making a coherent journey within the building - removing duplicate rooms (and auditing what rooms they're doing what they're trying to accomplish and how we can order it better."

"We want to make ample use of high design items (cards, Kanban boards, visuals, graphics, and more to quickly and easily tell the story) so that each building opens up to a command center for that thing that's showing all it's vitals (for example gate would show the stats of all applicants, where they're at, the kanban board for them, an ability to add to the card information and vote it up or down on the card directly for the candidate and easily engage with all the inbound showing all INbound for each route residents, roles, investors, business proposals, etc) each building would have the same overall vitals right when I open them and an ability to then quickly engage with those vitals which would take me to more rooms within it."

Everything below is the previous overseer's proposal for carrying that out. Improve it; do not contradict his words.

**D1. The same first screen in every building (learned once, used twelve times).** Top to bottom:

1. **Vitals.** Three to six tiles that tell this building's story at a glance: a number or a state, a short label, and how fresh it is. Same tile, same position, in every building. The Sun Watchtower already draws tiles: start from that component and move it into the shared kit.
2. **Needs you here.** This building's slice of the Fire's list, each row with its next act on it, so the commonest act is done without going further in.
3. **The main picture.** One high-design piece that tells this building's story: a board, a flow, a path, a chart, a drawing of the structure. One per building (table in D4).
4. **The rooms.** A short row of doors further in, each with one line saying what it is for, in the order a person works, never the order they were built.
5. **Lately.** What changed or was decided here, with Undo where the act has one.

**D2. Rules for vitals and pictures.**
- **Every vital is a door.** Pressing a tile opens the room behind it, already filtered to what the tile counted. No dead numbers.
- **One source for a number.** A building's tile, the Sun Watchtower, the lantern on the map, Scarlet's greeting and the Fire's list read the same answer, so they can never disagree. Declare a building's vitals once (proposed: a `vitals` list in its `place.ts`, answered by one server read for all buildings) and let every surface read that.
- **A vital is honest.** A failed read says so and offers Try again (the garden read in `gardenRead.tsx` already does this); an unknown is "not known", never 0; a number that has no server read today gets a read built, never an invented figure.
- **A person sees a vital only if they may open the room behind it.** An agent account sees no applicant number.
- **Act where you see it.** A card carries its next act. An act the world sees (a letter, value moved) asks once.
- **Graphics are drawn, not imported.** No chart library, no new lucide icon, no new Tailwind class. Build a few small shared pieces in the kit (a tile, a card, a board with columns, a meter, a small trend line, a path of steps) in inline SVG and the kit's CSS, and have every building use those. Twelve buildings must not ship twelve copies.
- **Every picture has words.** The number and a sentence stand beside any graphic, for a screen reader and for a phone. A drag always has a menu that does the same thing. On a phone, tiles are two across and a board shows one column at a time.
- **Size.** The gates are full (section 5). Shared pieces go in the kit once; each building's command centre loads only when that building opens. State the measured cost; expect to need the admin allowance raised by that measure.

**D3. The audit of one building (do this before drawing anything).** One table, a row for each room, old tab and outside page that belongs to the building:

| Column | What goes in it |
|---|---|
| The room | Its name and address |
| What it is for | One sentence: "a person comes here to ..." |
| Who, and how often | Which roles, daily or rarely |
| What it reads and writes | The reads, and each act with what the world sees |
| What it repeats | Another room, an old tab or an outside page doing the same job |
| Presses today | For its commonest task |
| The verdict | Keep, merge into another room, move to another building, become a vital, or become an act on a card |

Then, from the table: **the journey** (the rooms in the order a person works, first thing first); **the duplicates** (one job, one room, one address; the old addresses become aliases); **the command centre** (which vitals, which picture, which acts sit on cards). Nothing is cut: every act of a merged room is listed with its new home, and anything that would truly go away is a question for Rye. The 6B inventory is the first three of these audits (Fire, Hall, Gate); extend it with these columns, do not start a second table.

**D4. A first guess at each building's vitals and picture** (the audit corrects it; a vital stays only if a true read exists or is built):

| Building | Vitals | The main picture |
|---|---|---|
| The Gate | Everyone in the process; how many on each route (roles, residents, investors, business proposals, asking to join); how many wait on you; the longest wait; decided this moon | The board (6C), with a switch between routes |
| The Fire | Waiting on you, by band; the oldest; waiting on others; decided this week | The one list (6B) |
| The Hall | Seats filled and open; players active this moon; powers the village holds against powers still with founders; requests from inside | The structure, drawn, with open seats marked |
| The Store | What the treasury holds; payouts waiting; invoices waiting for a second approver; this moon in and out | Money in and out as a flow, with the waiting payouts as cards |
| The Tower | Mail connected or not; sent this week; drafts waiting; failures | The week's sends on a line of days |
| The Greenhouse | Modules on, by state; dials changed from the platform's; the season and the moon's day; changes proposed | Modules as a bed of cards grouped by state |
| The Macaw Nest | Agents active; what they filed that waits on a person; approved writes; refusals | Each agent as a card: what it may do, what it did |
| The Library | Words changed; how much of each language is written; documents waiting to publish | Coverage by language as meters |
| The Spring | Connections healthy and failing; the last backup; failed jobs; errors today | Connections as health cards |
| The Stage | Milestones done; investor interest waiting; what was posted | The milestones as a path |
| The Ceiba | Stones walked of fourteen; the next stone; what blocks it | The stepping stones (already drawn) |
| The Sun Watchtower | Every building's vitals together | The roll-up, read from the same source as each building |

**D5. The Gate's command centre, as he described it.**
- **Vitals** as in D4, and a small bar showing where applicants are in the process.
- **All inbound, by route.** A switch: All, Roles, Residents, Investors, Business proposals, Asking to join. Each route has its own steps, so each has its own board; "All" shows one lane for each route. The inventory must say where each route arrives today; a route that has no intake yet (business proposals may be one) is a question for Rye, not something to invent.
- **The card** opens in place, on the board: the person, the route, the step, how long there, the next act; **add to the card** (a note, a fact, a file, as the process allows today); **vote up or down** (his words); move on.
- **Votes need his answers before they are built**, because they touch the applicant rules. What is settled: a vote is a person's press, never an AI's, so it is not the forbidden ranking; an agent account cannot vote and cannot see votes; the applicant never sees them. What is NOT settled (section 8): who may vote; whether a vote decides anything or only informs the decider and the ballot; whether a column may be sorted by votes (until he says so, arrival order holds); and whether it replaces or sits beside the interviewer's score that exists today. Do not build a second scoring system next to the first: one job, one room.
- **The count.** His words put applicant numbers on the Gate's command centre. Whether they also appear on the Sun Watchtower's roll-up, the map and the Fire is the same open question as in 6C.

**D6. The order of work: one building at a time.**
0. **The shared pieces first, by one session:** the vitals declaration and its one read; the kit's tile, card, board, meter, trend line and path; the first-screen layout. Nothing else starts until this is in a pull request, because every building uses it.
1. **The Gate is the model building.** Its audit, then pictures of its command centre at 1440, 1280 and 390 for Rye, then the build in slices. His yes on the Gate sets the standard for the rest.
2. **Then one building per pull-request series,** in this order unless he says otherwise: the Fire and the Hall (after 6B's regrouping, which decides what they hold), the Store, the Tower, the Greenhouse, the Macaw Nest, the Library, the Spring, the Stage, the Ceiba, and the Sun Watchtower last, since it rolls up the others.
3. **Each building, the same five steps:** the audit table in the first pull request's body; pictures to Rye; the vitals read with its tests; the command centre; then the room merges with their aliases and the journey order.
4. **Sessions may work on different buildings at once** once step 0 is in, because each building is its own folder. Two sessions never edit the same files: the kit, the garden's list of places (`places.ts`), the home table and the vitals read belong to one session at a time.

**D7. Proof for each building:** the audit table; a list of every duplicate removed, with the alias that keeps its old address working; a presses table for the commonest tasks, before and after; each vital traced to its read, with a test that a failed read is said and a test that a person without the room does not get the number; the doors check; the size cost; pictures at 1440, 1280 and 390; and what was not checked, said plainly.

## 7. The other open work, most important first

### 7.1 What is left of the "dial's blockers" (found by QA on 1.4.13; most were cured in train 159)

Re-walk each before building; a later train may have cured it.
- **P9-4:** with the garden's dial off, `/admin?place=nest&view=did` still downloads 8 garden files before drawing the old Home, and a device whose last answer was "on" draws the garden for about 250 ms after the dial is turned off.
- **P4-3:** with no mail connected, the panel says "Done. Maya has been told by email"; 0 emails went and the server logged "did not go by email: skipped". A consequence line must say what will really happen.
- **P4-4 and P4-11** (the shortlist promising a letter it does not send; a founder told "What comes next did not load" when the true answer was "not here for you"): cured in 1.4.19, each with a test and a control (`client/src/components/admin/gate/NextAct.test.tsx`), and on the board in 1.4.20. Not re-walked live.
- **P4-3 is the next of these to build (about a day).** The letter-sending routes should answer whether the letter was sent, queued or not sent, and the Next act and the board's line after a move should say that answer, never the act's promise. `GateAct.letterAt` in `gateActs.ts` is the start of it.
- **Pass 4's smaller findings**, each about an hour: P4-2 (a Tower row at the Fire), P4-6 (the server flags "your move"), P4-8 (one "whose move" function), P4-9 (an approval titled with a content key), P4-10 ("and N more" under the Fire's lists), P4-12 (say the agents' shared list) and P4-13 (full times on application rows). The text of each is in `QA-NINE-PASSES.md` and the designs.
- **P2-1** (a welcomer who is not an admin presses Open at the Gate and nothing happens) was fixed in train 157; it has not been re-walked.

### 7.2 Pull request #1989: the community role and the "welcome guide / interviewer" badge

Branch `wt/applicant-readers`, head `afba24f9`, OPEN, draft, not merged. Rye answered the open questions: "Move them on" (a badge holder's score DOES move the applicant on: it closes the conversation, opens the next and sends the letter); "Yes, show pay" (the badge reads the offer amounts; setting pay stays the treasurer's and the role-pay holders'); "Yes" (the role's own interviewer may still add a score after a badge holder scored).
- **To do:** commit `d737c974` made a badge score record only. REVERT that half (the badge score must move the applicant on again) and KEEP its other half (the role holder's score is never refused because of a badge score). KEEP `afba24f9` (the community role's people stop counting as deciders once the village holds `org.seat`). Pin each ruling with a test that names it. Merge main (the guard #1991 is there now: mount nothing twice, and check the badge's reads go through `applicantDoorGuard`), re-run the permission matrix, update the body.

### 7.3 Found by review, not built

- Three items on the applicant guard came out of a release review. They are kept out of this public file on purpose; Rye holds them in a private note and will give them to the session that takes that work.
- The review inbox (`GET /api/admin/review/inbox`) still sends a per-section count for applications to the client, the guide and the connector. Rye has now named the two homes of totals: the Gate's board and the Sun Watchtower ("The Suntower has all the counts"). The Watchtower reads that count since train 162. Before changing what the guide and the connector receive, ask him whether Scarlet may say the number.
- The applicant guard steps aside when an account's agent flag cannot be read. Rye: "Let it through". It stays.

### 7.4 Branches pushed but never opened as pull requests

- **`wt/frame-smoke-doors`** (`0eecb96f`): one step inside `scripts/browser-smoke.mjs` that switches the garden on in the scratch village and presses every painting at 1440 and 1280. It goes inside the existing browser smoke, never a new CI job. Merge main, count twelve places now, open its pull request.
- **`wt/frame-route-homes`** (`862bfb8a`, 28 commits ahead when written): 240 acts given homes in the registry, plus `shared/adminActs/ruled.ts`. WAIT for 6B step 1. Then merge main; expect conflicts in `shared/adminActs/*` (take the union; drop EXISTING_PREPARE's cosign entry); the guide's acts live in `nest` now and the `guide` place no longer exists.
- **`wt/frame-guide-rules`** (`f7d2f264`, held): the consequence-line sweep and 124 guide-conversation rows. Read its commits, merge main, and decide whether it still applies before opening anything.
- **#1924** (`wt/frame-prepared-fireflies`, draft): fireflies on a value prepared for review. Rye approved the design exception. Merge main and mark it ready.
- **The recorded-instruction design** (no branch): the record that would let an agent move value on his ruling in rule 5 (who, to which agent, the words, the source, the time, what it authorises, when it lapses) and the check that opens a route only on such a record. PROPOSE the record's fields to Rye first; he has not ruled them.

### 7.5 Smaller items

- The Greenhouse's one Find box: its long placeholder is cut at 390; use a short form at narrow widths (Spanish in `es.d/greenhouse.po`).
- With the garden's dial off, the old Players tab fetches the kit's files through chunk grouping; decide whether the kit counts as garden for the dial-off rule, then fix the grouping.
- `gardenOutside/OutsideRow` builds into the lazy Admin chunk with the dial off; `isGardenModule` (`scripts/lib/distSplit.mjs`) and `GARDEN_PIECE` (`vite.config.ts`) miss that folder.
- An outside page drawn inside its place draws its own hero and tour chips again under the place header (seen on the Store's Treasury).
- The Library has no Undo after a save, only "Put back the platform's words".
- `scripts/check-garden-doors.mjs` fails with a second React when `node_modules` is a link to another folder; make it resolve React from its own root.
- Also seen by QA: a steward holding the welcoming role sees "Your move" on every application, including those whose track names someone else (P4-6); the "What agents may do" page never says one list is shared by every agent (P4-12); a bare date makes the Fire and the Gate disagree by a day across time zones (P4-13).

### 7.6 What each place's design still asks for

| Place | Not built |
|---|---|
| Fire | Waiting on others; the launch line; "Since you were last here"; "On this device" on Today; the phone thumb bar. (6B replaces much of this plan.) |
| Hall | One status system for forms (Rye's ruling); row cards on the kit; an `item=` address for one item. (6B moves this work to the Fire.) |
| Gate | "Recently decided" (no read exists); a plain line under a voice note with no written words. (6C replaces Coming in.) |
| Library | Find over nouns, menu, notices and documents; Changes; Languages; Documents with their before-Save lines; Pictures; who changed a word (needs an audit row). |
| Greenhouse | The season's controls in the view (move `SeasonTab` out of `Admin.tsx` as a pure move in its own commit); a refused Save turning into a proposal; module settings inside the module's page. |
| Store | Settlements in the record; departing balances in one read; token holdings on a person's page; the pay road at 390; the Treasury as the Store's own view. |
| Tower | Recap rows on This week; the weekly brief's switch; kept drafts on the desk. |
| Spring | Connections as cards; the Record; Data and jobs; phone docks. |
| Stage | A true signed-out view; one shared milestone row with Build progress; the `/project-history` redirect. |
| Ceiba | The practice rehearsal run from the page (today a terminal and `docs/REHEARSAL.md`); the contributions table. |
| Macaw Nest | The permission half, each part only on Rye's word in its own pull request: agent powers as its own power, assigning it by vote, a stop that holds, the recorded instruction, an admin read of agent keys and last use. |
| All | One native Spanish read of every place's fragment; none is reviewed. |

## 8. Questions open with Rye (ask in your final message; do not guess)

1. ANSWERED: the totals live at the Gate and in the Sun Watchtower ("The Suntower has all the counts and is the second place that all totals and information like that is found. Give a number."). Questions 6 to 8 are answered too (section 0, item 5, and 6C2).
2. May the paintings shrink below today's size when he widens Scarlet's panel?
3. The fields of the recorded instruction (7.4).
4. May holders of the onboarding role read the list of people applying from outside (today it asks `intake.moderate`)?
5. The 13 questions in section 2 of `REGROUP-INVENTORY.md` (items of the Fire, the Hall and the Gate with no clear home). Step 4 of 6B cannot be finished without them.
6. Votes on an applicant's card: who may vote (everyone who can open the applicant process, or a wider group)?
7. Does a vote decide anything, or only inform the person or ballot that decides? And does it replace the interviewer's score that exists today, or sit beside it?
8. May a column be sorted by votes, or does arrival order always hold?
9. Business proposals as an inbound route: is there an intake for them today that the Gate should show, or is it a new one to build?
10. After the Gate, is the order of buildings in 6D (D6) right?

## 9. What is beside this file, and what is not in the repository

**Beside this file, in `docs/admin-garden/`:**
- `LAYOUT-STANDARD.md`: the layout standard Rye approved for every place (two thirds for the work, one side panel, what a rail is for).
- `BUILDERS-NOTES.md`: what the builders of the first places learned, release by release (the place contract in practice, the merge trap, "say it once", honest figures).
- `REGROUP-INVENTORY.md`: the inventory for 6B, made on 29 Nov 2026: every view, act and lantern kind of the Fire, the Hall and the Gate with its home. Extend it with 6D's audit columns.
- `QA-NINE-PASSES.md`: the nine quality passes a finished building is held to (function, journeys, people and powers, truth of what the page says, design, every screen, words, Scarlet and agents, release readiness), with the finding format and severities.

- `IDEAS.md`: further suggestions from the session that oversaw the first build. Suggestions only, nothing decided.
- `designs/`: the long design of each place as its builder wrote it (the Fire, the Hall, the Gate, the Library, the Greenhouse, the Store, the Tower, the Spring, the Stage, and the Macaw Nest under the name AGENTS). Each is a record of the code as it was read in late November 2026: what the place held, every act and what it costs in presses, the questions put to Rye and his answers. Read a place's design before its audit. 6B to 6D replace much of what the Fire's, the Hall's and the Gate's designs proposed. **These are working notes, put here on Rye's word so you have the whole context. They describe some things as they stood, including gaps that may since be closed: check the code before you rely on a line.**

**Not in the repository:** the nine QA pass reports, the running state file, every session's pictures, the private operations repository with the landing ledger, and a short private note Rye holds (three items on the applicant guard, and his own acts on a live village).

### Clearing these notes (Rye's instruction: "with instructions to clear notes when done")

This folder is working material, not lasting documentation. Clear it as the work lands:
- **When a building's command centre has landed,** delete that place's file from `designs/` in the same pull request or the next one. First check each open item in it against the code, as `CLAUDE.md` says under "Worklists: when a fix list may be deleted"; anything still open moves into this README's section 7, and nothing finished is carried over.
- **When a section of this README is done** (a rework landed, a question answered), cut it down to one line saying what landed and where, or delete it.
- **When an idea in `IDEAS.md` is built, refused or folded into the plan,** delete it.
- **When the last piece lands,** delete the whole folder and its three entries (and the `designs/` entry) in `SKIPPED` in `scripts/check-doc-links.mjs`. What should last (how a place is built, the layout standard) belongs in `docs/ARCHITECTURE.md` or a short lasting document, written fresh.

## 10. How to finish a session

- Everything pushed; every piece in a draft pull request whose body stands alone (section 2).
- A final message that lists, piece by piece: the pull request and its head; what was run; what was looked at in a browser and at which widths; what was NOT run or checked; and each question for Rye, quoted so he can answer with a number.
- If you stop part way through a piece, say in its pull request body exactly what is done, what is left, and the next step.
