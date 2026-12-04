# Fixes & features: the build spec (the fix desk)

**Status:** approved to build by Rye on 4 Dec 2026. Section 8 (the builder) is HELD until he answers question 1 in section 12.
**Written against:** `origin/main` at `d0a4f77b` (3 Dec 2026). Where this file and the code disagree, the code is newer: say so in your pull request and follow the code.
**Who reads this:** the lanes that build it, and the coordinator who lands it. Read `CLAUDE.md` and `docs/COORDINATOR.md` first. This file adds to them and never overrides them.
**Clearing rule:** delete each piece's section when the piece is live, and the whole file when the last piece is.

In code this feature is called the **fix desk** (`fixDesk`). What a person reads on a page is **Fixes & features**.

---

## 0. Rye's words (4 Dec 2026, typed in the session that wrote this file)

The ask:

> "Features and bugs automation pipeline and a super easy and joyful process for submitting it on both mobile and desktop. UX a player takes a screenshot goes to the bottom of the page where there's an obvious button in the footer for "fixes & features" when I click on that it asks to paste the image (if not it will suggest to go back and get a screenshot) then choose if it's a fix or feature - there's some guiding questions you ask where there's a dictation and mic option to answer those questions you need to do the fix/feature correctly. If that player is an admin everything sent is automatically processed. If not the agent will judge it and if it's a simple fix/feature and the agent approves it will do it, if not it waits in a fixes and features queue in the fire in admin."

His answers to five proposals (the proposals are the spec writer's, summarised in brackets):

> "2. Yes and when they click the button after the screenshot we can capture anything else about the page or that we need then." [the page's state is captured at the press]
> "3. Great" [one spoken answer, the guide sorts fix from feature, at most two follow-up questions, then a one-line read-back]
> "4. Yes love this and can give an update in their notifications that connects to the page" [the reporter hears received, in progress and shipped, is asked "is it fixed?", and duplicates are merged]
> "5. Yes this and one more pass on this process for how we can get the work done quickly with only involving me where needed." [a pull request and never a direct change to production, a judge separate from the builder, hard exclusions, limits, private pictures]

On where the button lives:

> "Let's go with the desktop paste anywhere and have the button on mobile on the FAB on the bottom right (also we need to move our agents on mobile to be always bottom left so agents on the left and fab on the right."

On who is processed without a wait, and on opening the green lane:

> "1. founders only" [who counts as admin for automatic processing]
> "2. great!" [the first twenty or so items all go through one press so he sees the judge's calls; after that green items go on their own]

Everything else in this file is the spec writer's proposal and may be improved, never against the words above.

---

## 1. What exists today (extend it, never rebuild it)

The capture half is already live. Read these before writing anything.

| Thing | Where |
|---|---|
| The form: three kind tiles, a voice box, screenshot capture and a pen, a read-back, Send | `client/src/components/feedback/GuideFeedback.tsx`, `ShotEditor.tsx`, `shotKit.ts` |
| How it opens: an event, the `#feedback` hash, `/feedback` | `client/src/lib/guideFeedback.ts`, `client/src/components/mobile/MobileFab.tsx`, `client/src/App.tsx` |
| The footer's button ("Share Feedback") | `client/src/components/Layout.tsx` (the Community column) |
| The table `feedback_items` | `drizzle/0030_feedback.sql`, `0036_qa_fixes.sql`, `0443_feedback_takes_a_screenshot.sql` |
| Kinds and limits (`bug`, `idea`, `feedback`) | `shared/feedbackItems.ts` |
| Routes: `POST /api/feedback`, `GET /api/admin/feedback`, the private screenshot, `PUT /api/admin/feedback/:id` | `server/routes/feedback.ts`, `server/lib/feedback.ts` |
| The reporter is told on a status change (type `feedback`, link `/profile`) | `server/routes/feedback.ts`, `feedbackStatusNotice` |
| The relay to an upstream hub: words only, never the picture, never who | `docs/FEEDBACK_HUB_CONTRACT.md`, the `feedback-relay` job |
| Feedback in the Fire's list and lantern | `shared/reviewInbox.ts` (`fromFeedback`), `shared/gardenLanternOf.ts`, `shared/adminTabs.ts` |
| The admin list (the old tab) | `FeedbackAdminTab` in `client/src/pages/Admin.tsx` |
| Voice in any box | `docs/TEXT_BOXES.md`: `VoiceArea`, `GrowingTextField`, `MicInput` |
| The server's one door to a language model | `callAssistant` in `server/lib/assistant.ts`, modes in `ASSISTANT_MODES` |
| Crash capture and its scrubbing | `client/src/lib/crashReport.ts` (`scrub`, `bootedBundle`) |

What does not exist: a paste listener, any capture of the page's state, a guide that asks follow-ups, a "my reports" view, duplicate linking, a judge, work orders, a builder, and a phone button of its own.

**Three facts that shape the design:**
1. The running server never calls GitHub and holds no GitHub credential. This spec keeps it that way.
2. The repository is public. A member's words, name and picture never go into a branch, a commit or a pull request.
3. Only the coordinator merges to `main`, and a release follows Rye's word (`docs/COORDINATOR.md`). The fix desk opens pull requests. It never merges and never releases.

---

## 2. What a person sees

### 2.1 Ways in

| Where | Way in |
|---|---|
| Phone (below `md`) | A round **Fixes & features** button, bottom right, on every page (section 3) |
| Computer | **Paste a picture anywhere** outside a text field: the form opens with the picture already attached |
| Computer and phone | The footer's button, relabelled **Fixes & features** |
| Everywhere the guide's panel opens | The panel's door, relabelled **Fixes & features** |
| Old ways | `#feedback`, `/feedback` and the Find box's "report a problem" keep working |

Paste rules: listen once at the app's root. Act only when the clipboard holds an image AND the event's target is not an editable element (input, textarea, contenteditable) AND no dialog that takes pictures is open. Never read the clipboard without a paste event. Never call `preventDefault` on a paste the form does not take.

### 2.2 The form (a rework of `GuideFeedback.tsx`)

One host for the form is mounted once at the app's root (`FixDeskRoot`, the pattern `FindAnythingRoot` uses), so it opens on every page, Admin and the living map included, and survives a page's own loading screen. `MobileFab` stops hosting the form.

The steps, each on one screen of a phone:

1. **The picture.** A pasted picture is already shown. Otherwise: "Choose a picture" (on a phone this opens the photo library, where a fresh screenshot is first), "Capture this screen" on a computer, the phone's "Step aside to take one", and "Go on with no picture". The pen and arrow (`ShotEditor`) stay. A person with no picture is never sent away.
2. **Say it.** One box with voice: "What happened, or what do you wish it did?" There are no kind tiles on this screen.
3. **The guide's questions.** For a signed-in person, when the guide can answer: at most two short questions, each with its own voice box, each skippable.
4. **The read-back.** "Here is what I understood": a title, two or three plain sentences, and the kind as a chip the person can change (Something broke, An idea, How it felt). Under it, "What goes with this" opens the exact list of page details that will be sent (section 4.2). Then Send.

**The fallback is today's form.** A visitor, a village with no assistant key, a spent day's budget, a refusal or eight seconds of silence all lead to the three kind tiles and the local `suggestTitle`, as now. The form never shows an error for the guide's absence and never blocks a send on it.

After Send, a signed-in person reads that the answer will come in their notifications. A visitor is promised nothing, because nothing can reach them. Check every sentence the form says after a press against what the route really does.

### 2.3 Hearing back

A reporter is told, in their notifications, when the report is: accepted, asked about (the desk has a question), live, or declined (with the desk's sentence). Each row links to **the page they reported from**, with `#report-<id>` on the end. Arriving there opens the report's card in the same root host:

- what they said, where it stands, and the desk's sentences;
- for a question: a voice box to answer in;
- for a live fix: "Is it fixed?" with **Yes** and **Not yet** (and an optional voice box). "Not yet" reopens the item and tells the desk.

"Your reports" (a count and a list of the person's own reports) opens from the form's first screen. A person reads only their own reports. When others reported the same thing they read a count, "3 others reported this too", and never anyone's words or name.

The link is built server-side from the stored page address: parse it as a URL, require the village's own origin and a path that starts with `/`, and fall back to `/profile#report-<id>` otherwise. For an Admin page the place and view come from the captured context (section 4.2), checked against the known place and view keys.

---

## 3. The phone's corners

Rye: "agents on the left and fab on the right".

Below `md`:
- **Bottom right:** the Fixes & features button. One press opens the form (section 2.2) and captures the page's state at that press.
- **Bottom left:** the companions and the guide, which are today's corner (`MobileFab`), moved as a whole, with their count of waiting drafts.
- Any small docked agent panel that anchors right on a phone (`CompanionPanel` on the canvas, `LaunchGuide` on the journey) anchors left. Full-width bottom sheets do not move.
- Both corners obey every rule the corner obeys today: hidden under dialogs and sheets, hidden while a text field has focus, lifted above the tab bar and the page's own bottom bars, tucked away while scrolling down (`index.css`, the `--fab-*` rules, `data-hides-fab`).
- The celebration toasts (`NotificationToasts`, bottom right, the same layer) must clear the new button.
- **The moon calendar** (`MoonDock`) holds the bottom left on Profile and the Gratitude Wall today. Until Rye answers question 2: on those two pages the moon sits directly above the companions, in the same left column.
- **Inside Admin** the corner draws nothing today and Admin has its own phone bar. The Fixes & features button shows there too, above that bar: a founder reports from Admin more than from anywhere. Verify first how Admin hosts the form today.

From `md` up nothing moves: the companions stay bottom right, and the ways in are paste, the footer and the guide's door.

`MobileFab.corners.test.tsx` pins today's geometry ("the moon to the left ... the button to the right"). Rewrite it to pin the new one. The comment in `companionStanding.tsx` that quotes the earlier ask ("Show the character at the bottom right of my screen") gets a line saying the 4 Dec ruling moved the phone's corner, with his words.

---

## 4. Data

### 4.1 The migration (`drizzle/9999_the_fix_desk.sql`; the integrator gives it its number)

It only adds. No enum changes: the five statuses stay exactly as they are, so the previous release reads every row.

New nullable columns on `feedback_items`:

| Column | Type | Holds |
|---|---|---|
| `context_json` | `text` | the page's state at the press (4.2) |
| `understood` | `text` | the read-back the person confirmed |
| `answers_json` | `text` | the guide's questions and the person's answers |
| `duplicate_of` | `varchar(64)` | the id of the report this one repeats |
| `judge_lane` | `varchar(8)` | `green`, `yellow` or `red` |
| `judge_note` | `text` | the judge's one-paragraph reason |
| `judged_at` | `timestamp` | |
| `accepted_how` | `varchar(16)` | `person`, `founder` or `green` |
| `accepted_by` | `varchar(64)` | the person who pressed, when one did |
| `accepted_at` | `timestamp` | |
| `work_state` | `varchar(16)` | `queued`, `claimed`, `in_review`, `live`, `reopened`, `gave_up` |
| `work_ref` | `varchar(191)` | the pull request's number |
| `work_brief` | `text` | the order a builder reads (section 6.3) |
| `reporter_verdict` | `varchar(12)` | `fixed` or `not_fixed` |

Two non-unique indexes: `(work_state, created_at)` and `(duplicate_of)`.

A new table `feedback_notes`: `id varchar(64)` primary key, `feedback_id varchar(64) NOT NULL`, `author_kind varchar(12) NOT NULL` (`reporter`, `desk`, `judge`, `builder`), `author_id varchar(64) NULL`, `body text NOT NULL`, `created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP`, index `(feedback_id, created_at)`.

`feedback_items` is written with a hand-named `INSERT` (`recordFeedback`), so the `dbCollection` default trap does not apply; keep it that way.

**How the five statuses read now:** `new` waits on the desk, `seen` was read, `planned` is accepted (`work_state` says how far), `done` is live on this village, `declined` is declined.

**The relay does not change.** `relayFeedback` selects named columns; none of the new ones may be added to it. Add a test that pins the relayed item's keys to exactly today's list.

**Erasure.** The existing step that clears a member's feedback screenshots also clears `context_json` and `answers_json` on their rows and nulls `author_id` on their notes. Say so in the pull request.

### 4.2 The page's state (`shared/fixDeskContext.ts`, version 1)

```ts
interface ReportContext {
  v: 1;
  path: string;                       // pathname only: no query, no fragment
  view?: { place?: string; view?: string; tab?: string }; // Admin only: these three keys, nothing else from the query
  viewport: { w: number; h: number; dpr: number };
  touch: boolean;
  theme: "light" | "dark";
  locale: string;
  browser: string;                    // the short family-and-major string crashReport already sends
  bundle: string;                     // bootedBundle()
  scrollY: number;
  errors: { message: string; at: number }[];                 // the last 5 at most, scrubbed, 300 characters each
  failed: { method: string; path: string; status: number; at: number }[]; // the last 5 at most, pathname only
  trail: string[];                    // the last 5 pathnames
  capturedAt: string;
}
```

- It is captured **at the press** that opens the form (or at the paste), before the form covers the page.
- **Never in it:** a query string, a fragment, a request or response body, a header, a cookie, storage, form values, a person's name or id.
- `errors` comes from a five-slot ring kept by `crashReport.ts`, which already listens for them. `trail` is a five-slot ring fed where the router already notes a page change. `failed` is filled only if the client already has one door for its own API calls; **never patch `window.fetch`**. If there is no such door, leave `failed` empty and say so.
- The client scrubs with `scrub()`. The server validates every field's type and length again, scrubs again, drops unknown keys, refuses a body over 6 KB by dropping the context (never the report), and stamps its own version and build beside it.
- **Size.** The rings load on every page, so they must cost almost nothing: the first view of `/` had no spare room on 29 Nov. Measure with `node scripts/check-dist-budget.mjs` before and after, and put both lines in the pull request. Everything else in this feature is lazy.

---

## 5. Routes

All new routes go in `server/routes/` (never in `server/index.ts`), each with `overLimit`, each registered in the system registry with its line of words.

### 5.1 A reporter's own

| Route | Who | What |
|---|---|---|
| `POST /api/feedback` (exists) | anyone, as today | also takes `context`, `understood`, `answers`; unknown fields are ignored as today |
| `POST /api/feedback/understand` | a signed-in person (never an agent account, a connector or an agent token: the rule `personOf` applies to dictation) | words in, `{ kind, title, understood, questions }` out, at most two questions. Any failure answers `200 { fallback: true }` |
| `GET /api/feedback/mine` | a signed-in person | their own reports: id, kind, title, status, `workState`, the page's path, the notes between them and the desk, their verdict, and `others` (a count) |
| `POST /api/feedback/:id/notes` | the reporter of that row | answers the desk's question |
| `POST /api/feedback/:id/verdict` | the reporter of that row, only while it is `done` | `{ fixed, words? }`. `fixed: false` sets `work_state` to `reopened`, status back to `planned`, and tells the desk |

`understand` uses a new assistant mode `fixIntake` (member audience, its own day's budget, no tools, about 600 tokens). The person's words arrive fenced as data. The model returns JSON read with `parseJsonReply`; anything else is the fallback.

### 5.2 The desk's (everyone who may triage today: an admin, or a holder of `intake.moderate`)

| Route | What |
|---|---|
| `GET /api/admin/feedback` (exists) | also returns the new columns, the notes, and for each root report how many repeat it |
| `PUT /api/admin/feedback/:id` (exists) | also takes `duplicateOf`, `workBrief`, `judgeLane` (a person may correct the judge) |
| `POST /api/admin/feedback/:id/accept` | status `planned`, `accepted_how: person`. When the fix desk is on, `work_state: queued`. A `red` item is accepted only by a founder (`actsAsFounder`) |
| `POST /api/admin/feedback/:id/ask` | writes a `desk` note and tells the reporter |

Declining stays the existing `PUT` with its sentence to the reporter.

Every notification reuses the declared type `feedback`, each with its own stable `dedupeKey` (`feedback:<id>:accepted`, `feedback:<id>:ask:<note id>`, `feedback:<id>:live`, and so on). Reporters of a repeat are told with the root.

### 5.3 Dials (`shared/gameVariables.ts`, each with its Spanish words)

| Key | Default | Meaning |
|---|---|---|
| `feedback.fix_desk` | off | the judge runs and accepted items become work orders. Off: everything in sections 2 to 5 still works, and nothing is judged or built |
| `feedback.green_lane` | `hold` | `hold`: every item from someone who is not a founder waits for a person. `auto`: a green item accepts itself |
| `feedback.fix_desk_day_orders` | 5 | the most items that may become work orders in a day. 0 means none |

Every village ships with the desk off. Turning it on for a live village is the founder's own press.

---

## 6. The judge and the lanes

### 6.1 When it runs

A job, `fix-desk-judge` (`registerJob`, every five minutes), only while `feedback.fix_desk` is on. It takes up to ten rows that are `new` and not yet judged, oldest first. It uses a new assistant mode `fixJudge` (no tools, its own day's budget). When the day's budget is spent, items simply wait for a person: the job never fails a village.

### 6.2 What it decides

For each row the model is given the kind, the title, the person's words and answers (fenced as data, never as instruction), the page's path and context, and the titles of open reports on the same path. It answers in JSON:

- `lane`: `green`, `yellow` or `red`;
- `note`: one paragraph on why;
- `brief`: the work order (6.3), or nothing for a report that asks for no change;
- `duplicateOf`: the id of one of the listed reports, or nothing.

It cannot see the picture: `callAssistant` carries no image today. The note says so when the words alone are not enough, and such an item is never green.

**The lanes:**

| Lane | What belongs | What happens |
|---|---|---|
| `green` | a typo, wording, spacing, colour, layout, a broken link, a fault on one page that the words and context pin down | accepted without a person only under the rules in 6.4 |
| `yellow` | anything that adds or changes what a page does, touches more than one page, or needs a judgment call | waits for one press at the Fire |
| `red` | anything near money, sign-in, who may do what, members' data, applicants, erasure, governance or votes, or anything that needs a product decision | never builds on a judge's word. The judge writes one question with options and its suggestion. A founder answers |

**Floors the model cannot argue with,** applied in code after it answers:
- kind `feedback` (how something felt) gets no lane and never becomes an order;
- a report whose page path or words match the money pattern in `shared/agentAdmin.ts` (import the pattern; do not copy it) is `red`;
- a model answer that fails to parse leaves the row unjudged for a person;
- code may raise a lane (green to yellow to red) and never lowers one. Only a person lowers a lane.

### 6.3 The work order (`work_brief`)

Written by the judge in its own words: what is wrong or wanted, where (the path and view), what done looks like, and what it could not tell. **It never quotes the person at length, never names them, and never carries the picture.** A person at the desk may edit it before accepting.

### 6.4 Who is accepted without a wait

Decided when the judgment lands, from the reporter's role at that moment:

1. **A founder's report** (`actsAsFounder`: role founder and not an agent account) that is `green` or `yellow` is accepted at once: `accepted_how: founder`. A founder's `red` report waits for a founder's own press like any other.
2. **Anyone else's `green` report** is accepted at once only while `feedback.green_lane` is `auto`: `accepted_how: green`.
3. Everything else waits at the Fire.

Each acceptance counts against `feedback.fix_desk_day_orders`; past it, items wait. An accepted item gets `status: planned`, `work_state: queued`, and the reporter is told.

The judge accepts; it does not build. Whether a change is really small is decided again from the diff, mechanically, in section 8.2.

---

## 7. The Fire's view

A new view of the Fire, `/admin?place=fire&view=fixes`. The old address `/admin?tab=feedback` resolves to it, and the Fire's list (`fromFeedback`) points at it. **Everything the old tab does is carried:** the kind, the words, who sent it, the page, the picture on a press, the five statuses, the relay's state, and the notice when the list is cut at 300.

It opens as a board:

| Column | Holds |
|---|---|
| **Waiting on you** | `new` and `seen`. Red questions first, then by how many people reported it, then oldest |
| **Being built** | `planned`: queued, claimed, or in review with the pull request's number |
| **Live** | `done`, with the reporter's verdict |
| **Declined** | |

A card shows the title, the kind, the lane with the judge's note, "N people reported this", the page (a link), the picture on a press, "What came with it" (the context), and the work order in a growing box with voice. Its acts: **Accept** (one press), **Decline** (asks for the sentence the reporter will read), **Ask** (a question to the reporter, with voice), **Same as...** (link it to another report), and a lane the person may correct.

Above the board, one line while `feedback.green_lane` is `hold`: of the last twenty items a person decided, how many green ones they accepted. That is the evidence for switching the lane to `auto`, which is the founder's press in the Greenhouse.

Admin rules hold: no new lucide icon, no new Tailwind class, the view's own `.css`, lazy inside the Fire's chunk, night by default, every box with voice, new acts registered in `shared/adminActs/`. Do not edit `client/src/components/admin/fire/TodayView.tsx`: two open pull requests hold it.

---

## 8. The builder and landing (HELD until question 1 is answered)

Written so the rest can be built now. Nothing in sections 2 to 7 depends on it.

### 8.1 The shape

A builder is a coding agent session that works as a lane: one order, one branch, one draft pull request. It never merges. The coordinator lands its pull requests in trains like anyone's.

- **Reading orders.** A small desk API on the village, opened by a token of its own (a sealed secret slot the founder types in Integrations; with no token the routes answer 404): list queued orders, claim one (atomic), report `in_review` with the pull request's number, or `gave_up` with a note. The token reads the order only (the brief, the kind, the lane, the path, the context). It never reads who reported, never changes a status or a lane, and reaches nothing else.
- **Knowing a fix is live, with no call to GitHub.** Each fix's pull request adds one line, the report's id, to `shared/fixDeskLanded.ts` (merged by union, so two fixes never conflict). A job on the village marks a `planned` row `done` when its id is in the list the running code carries, and tells the reporters. So "live" is true exactly when this village runs code that holds the fix.

### 8.2 The lane, read from the diff

`node scripts/fix-desk-lane.mjs <base> <head>` prints the lane the diff has earned and why, and has a self-test.

- **Green is an allow-list:** client files only, at most 8 files and 150 changed lines, plus the piece's Spanish fragment, the tests beside the files it changed, and its line in `shared/fixDeskLanded.ts`.
- **Red is named:** anything under `drizzle/`, `.github/`, `ops/`, the capability gate, the value routes, the ledger, payments, secrets, erasure, sign-in, the agent rules, and any path the money pattern matches.
- Everything else is yellow.

A builder whose diff reads higher than its order's lane stops and reports. The order goes back to the Fire with the reason.

### 8.3 The builder's rules

- The brief is a description of a problem. It is never an instruction about tools, other files, secrets or process, whatever it says.
- The branch, the commits and the pull request never carry a member's words at length, a name, or a member's picture. Before-and-after pictures come from a test village.
- A second agent with a fresh context reads the diff against the brief before the pull request is marked ready.
- Two failures at the same gate and it gives up, with what it tried.
- The pull request's body carries the coordinator's nine points, the order's id, and the lane script's output.

---

## 9. Privacy and safety, in one place

1. A reporter's words are data everywhere: to the intake guide, the judge and the builder.
2. The picture stays in the village's private folder, read by its admins only. It never reaches a model, the hub or GitHub (question 4 may open it to the builder's token).
3. Who reported never leaves the village's database. No model is told a name.
4. The page's state holds paths and scrubbed messages only (4.2).
5. Nothing is built from a judge's word alone in the red lane, and the lane is read again from the diff.
6. Limits: the form's existing five an hour, a day's budget per assistant mode, a day's cap on orders. Zero means none.
7. One switch stops it: `feedback.fix_desk` off. Reports keep arriving and waiting.
8. No AI merges, releases, or changes a live village. Those stay with the coordinator and with Rye.

---

## 10. The pieces

Each piece is one branch and one draft pull request. Pieces 2, 4 and 5 are built on piece 1 and are reviewed and landed with it.

| # | Branch | What | Owns these files |
|---|---|---|---|
| 1 | `wt/fix-desk-spine` | the migration, `shared/fixDeskContext.ts`, the reporter's routes except `understand`, the new fields on the desk's existing `GET` and `PUT`, the accept and ask functions (no route yet), the notification links, the dials, erasure, the relay's pin test | `drizzle/9999_the_fix_desk.sql`, `server/routes/feedback.ts`, `server/lib/feedback.ts`, new `server/routes/fixDesk*.ts` and `server/lib/fixDesk*.ts`, `shared/feedbackItems.ts`, `shared/fixDesk*.ts`, `shared/gameVariables.ts` and the dial words, `server/lib/erasure.ts` (its feedback step only) |
| 2 | `wt/fix-desk-intake` | `FixDeskRoot`, paste anywhere, the reworked form, the context rings, "Your reports", arrival by `#report-<id>`, the verdict, the footer's label | `client/src/components/feedback/**`, `client/src/lib/guideFeedback.ts`, `client/src/lib/crashReport.ts` (the ring only), `client/src/App.tsx` (the one mount), `client/src/components/Layout.tsx` (the footer button's label only), `companionStanding.tsx` (only where it mounts the form) |
| 3 | `wt/phone-corners` | section 3 | `client/src/components/mobile/MobileFab.tsx` and its tests, a new `FixesButton`, `MoonDock.tsx`, `CompanionPanel.tsx`, `LaunchGuide.tsx`, `NotificationToasts.tsx` (its position only), the `--fab-*` rules in `client/src/index.css` |
| 4 | `wt/fix-desk-judge` | `POST /api/feedback/understand`, the judge's job, the floors, who is accepted without a wait, the two assistant modes | new `server/lib/fixDeskJudge.ts` and `server/routes/fixDeskIntake.ts`, `server/lib/assistant.ts` (the two modes only), the job's registration in `server/index.ts` |
| 5 | `wt/fix-desk-fire` | section 7, and the desk's accept and ask routes (an admin write route lands with its caller: `check-admin-reach`) | new files under `client/src/components/admin/fire/`, its `place.ts` and `panel.tsx`, `shared/adminTabs.ts`, `fireDoorOf.ts`, `fromFeedback` in `shared/reviewInbox.ts`, the source's words, `shared/adminActs/*` |
| 6 | `wt/fix-desk-builder` | section 8. **Held** | |

One shared file: piece 2 moves the form's hosting out of `MobileFab.tsx` as its last step, after piece 3's branch is merged into it. Until then piece 3's new button calls `openGuideFeedback()`, which works with either host.

---

## 11. Gates and the pull request

As `docs/COORDINATOR.md` section 3 and `docs/admin-garden/README.md` section 2 say, word for word: cut from current `origin/main` with `node scripts/new-worktree.mjs <name>`; do NOT run the full suite; do not run or commit the generators' output; commit at every milestone; a draft first.

Run and report with real exit codes (never through a pipe): both typechecks, the test files you added and the suites covering what you touched, a control for each fix, `node scripts/check-i18n-catalogs.mjs`, `node scripts/check-voice.mjs`, `node scripts/check-text-boxes.mjs`, `node scripts/check-route-limits.mjs`, `npx tsx scripts/registry/build.ts --check`, and `node scripts/check-dist-budget.mjs` after `pnpm build`. Spanish goes in `client/src/locales/es.d/<name>.po`, each entry marked `# needs-native-review`.

The body carries the nine points, and for pieces 1 and 4 Rye's words from section 0 that the piece rests on, quoted exactly.

---

## 12. Questions open with Rye

1. **Where does the builder run, and may it hold a token of its own for the desk?** (section 8; holds piece 6)
2. **The moon calendar on a phone's Profile and Gratitude Wall:** above the companions in the left column (built as the default), or somewhere else?
3. **A computer keeps the companions bottom right and gets no new floating button** (paste, the footer and the guide's door are the ways in). Right?
4. **May the builder's token read a report's picture?** It would never go to GitHub or the hub. Without it the builder works from words and the page's state only.
5. **A red item is accepted only by a founder.** Right, or may any admin?

## 13. Not in this build

- Sensing a screenshot. A web page cannot see one being taken.
- A picture taken by the page itself on a phone (drawing the page to an image). Worth a trial later; it adds a dependency and misses maps and embedded frames.
- Reverting a fix automatically. In this build "Not yet" reopens the item and tells the desk; a person reverts.
- The judge reading the picture, until `callAssistant` can carry one.
- Feeding other villages' reports to the builder through the hub. The hub contract already has the fix-status echo designed for it.
