# The Stage: the village board, and the village as others see it, as one place

Design only. Written 28 Nov 2026 from `wt-garden-built` at `f48d5b26` (read only), against `docs/DESIGN_RULE.md`, `lanes\VOICE.md` (version 3), `PLAN.md` sections 3, 6, 7 and 10, `WEAVE.md` and `WEAVE.csv`, `lanes\PARITY-LEDGER-195.md`, `lanes\frame-scarlet\WALK-LIST.md`, `ROUTE-HOMES.md` and `ROUTE-FAMILIES.csv`, the end test baseline (`end-test\FINDINGS.md`) and the garden walk (`end-test\FINDINGS-garden-a79324b.md`). It follows `HALL.md` in shape, and the overseer's rulings in section 7 of `GATE.md`, `GREENHOUSE.md`, `TOWER.md` and `STORE.md`.

Rules this design keeps: no permission changes and no new server gates; nothing in this design makes public anything that is not public today; Scarlet never publishes, never lets anyone in and never changes what the public sees; a dial has one home (the Greenhouse), so the Stage shows doors to its dials and never a second copy; Village economics has one mount (the Store's Ledger view), so the board shows a door in its place; with `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: one step is one press or one typed entry. Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` Home. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds. The old counts were read from the code; as the Store's ruling asked, the builder walks every task of 1.3 on the baseline before step 1 and corrects the "old" column, and any path that comes out longer in the design is redesigned before it is built.

---

## 1. Today, honestly

### 1.1 Every surface where the village is shown, or the board is kept

The idea "what the village shows of itself" today has no home. Its parts sit in the Library (the words and the switches), the Hall (letting an investor in), the Greenhouse (the dials that decide what visitors see), a page outside the admin (the board), and a member page (the working calls). The table lists them where they are.

| # | Surface | Address | Who uses it | Power or switch that gates it | What is decided there | Code |
|---|---|---|---|---|---|---|
| S1 | The Village board (called "Command Centre" on the page) | `/project-history` | admins and founders (`hasAdminAccess`); every read and write is `isAdmin` (`isJourney = isAdmin`) | the story pages' master switch: the route is mounted with `brochurePage`, so with the story pages off it answers not found to everyone, admins included | the plan (edit in place), timeline ticks and owners, deliverable notes, the kanban, the decision log, working document links, Discussion (one browser only), Economics (a copy), Quick links | `client/src/App.tsx:247,387`; `client/src/pages/ProjectHistory.tsx` (1772 lines: gate `267-313`, header and "Launch progress" meter `756-910`, rail `913-1040`, views `1045-1765`); `server/routes/journey.ts:59-260` |
| S2 | Build progress (milestones) | `/admin?tab=milestones` | admins read (`GET /api/admin/milestones`, `isAdmin`); writes ask `story.tell` | none of its own; what it writes shows on the brochure home only (`Home.tsx:412`, `BuildProgress`), and `GET /api/milestones` answers anyone, always | add, edit (on blur), status, delete (browser `confirm`), a stale line after 21 days | `client/src/pages/Admin.tsx:2150-2330` (`MilestonesAdminTab`), `:7868`; `server/routes/milestones.ts:22-80`; `client/src/components/BuildProgress.tsx` |
| S3 | The story pages' switches | `/admin?tab=pages` (Library) | read: admin (`GET /api/admin/brochure-pages`); write: `story.tell` | it is the switch | the master switch "Show them" or "Hide them"; "Show this page" on each of 16 pages; "Show it to visitors even while the story pages are hidden" on the Love Letter | `client/src/components/admin/pages/PageSwitches.tsx:35-187`; `PagesEditor.tsx:407,411-427`; `server/routes/brochurePages.ts:27-38`; `server/lib/brochurePages.ts`; `shared/brochure.ts:53-268` |
| S4 | The story pages themselves | `/investor`, `/steward`, `/resident`, `/prosperity`, `/love-letter`, `/visit`, `/work-with-us`, `/opportunities`, `/housing`, `/master-plan`, `/team`, `/how-we-create`, `/co-creators-guide`, and the three chapters of `/rights` (`#good-neighbor`, `#resident-rights`, `#steward-rights`) | the public | the master switch and each page's own switch (`brochurePathServed`, `shared/brochure.ts:174-182`); the Love Letter is always open to a signed-in member (`MEMBER_DOORS`, `:194`) | nothing; their words are written in the Library | `App.tsx:187-271`; `client/src/lib/brochure.tsx:87-106` |
| S5 | The front door | `/` | everyone | the master switch: on draws the brochure home (`Home`), off draws the welcome page (`VillageWelcome`); with the rites module on and set as home, a visitor gets the rites welcome; a returning member may be sent to `/map` (`chooseLanding`) | nothing | `App.tsx:63-74`; `client/src/pages/VillageWelcome.tsx:62-87` |
| S6 | The investor page and its gate | `/investor` | the public; investors let in; admins always read the whole page | the master switch and the page's own switch decide whether it exists; the dial `investors.gate` (founder ring, default off) decides whether a reader sees the whole page or only a welcome and an interest form | nothing on the page; the reader sends an interest form | `client/src/pages/InvestorJourney.tsx:112-121`; `server/routes/investorAccess.ts:99-139`; `shared/gameVariables.ts:2920-2928` |
| S7 | Letting an investor in, and closing the door again | `/admin?tab=submissions` (Hall, All forms), an "Investor Interest" row | holders of `intake.moderate` (the status route); the list reads `isAdmin` | `PUT /api/admin/submissions/:id/status`: `accepted` writes one `investor_access` row, `declined` removes it (`server/index.ts:7844`, `investorAccess.ts:199-215`) | accept, decline, through the form's status select; the consequence is said only after the press, in a toast (`submissionStatus.ts:99-102`) | `server/repos/investorAccess.ts:20-39` |
| S8 | Investor summary, vault and pictures | `?tab=investor-summary`, `?tab=investor-vault` (Library); the investor picture in the setup wizard | admin; writes `story.tell` (the vault upload asks admin) | shown to investors let in (`allowed(req)`) | the summary's words, the packet's files | ledger A31, A61, F14 |
| S9 | The dials that decide what a visitor sees | `/admin?tab=variables` (Greenhouse) | admins | `investors.gate`, `entrance.required` (name and email before the portal), `org.public_people` (who holds each role, shown to visitors), `map.public_structure` (the map's structure, shown to visitors), `look.default_mode` (light or dark on a first visit) | each dial's value | `shared/gameVariables.ts`; walk list rows 1174, 1186 to 1188, 1292 |
| S10 | Link previews, search engines and the share card | no admin surface; the words and the picture are set in Library, Pages, "Whole site" | crawlers and chat apps | served pages get title, description and `og:` tags; a story page that is off gets `noindex`; `sitemap.xml` lists only served pages | nothing here | `server/lib/pageMeta.ts:31-155`; `server/routes/shareCard.ts`; `server/index.ts:25924-25960` (robots, sitemap) |
| S11 | Meeting templates and the season's priority board | `/sessions`, `/sessions/season` (member pages) | holders of `session.template` keep them; every admitted member reads them | `session.template` | add, change, copy, reorder, archive a meeting template; keep the season's priority board | `client/src/components/sessions/MeetingTemplates.tsx` (mounted `Sessions.tsx:504`); `client/src/components/priorities/PriorityBoard.tsx` (mounted `SessionSeason.tsx:192`); `server/routes/sessionTemplates.ts:154-300` |
| S12 | The Live Sessions dials | `/admin?tab=variables`, category "Live Sessions" | admins | the village governs both | `sessions.place_line`, `sessions.default_minutes` | walk list rows 1356, 1357 |
| S13 | Calls and recordings | `/admin?tab=calls-admin` (Greenhouse, ledger A47) | admin or `story.tell` | the automation module | add a recording, write up a call, publish a write-up | walk list rows 566 to 569 |
| S14 | Doors to the board | the menu entry "Command Centre" (`client/src/config/nav.ts:368`, admin and founder, `brochure: true`); the road's door (`JourneyToLaunch.tsx:468-474`, drawn only while `brochureOn`) | admins and founders | both vanish with the story pages off | nothing | as named |
| S15 | Village economics, the board's copy | `/project-history`, the Economics view | admins | as S1 | nothing: what comes in, goes out and is held | `ProjectHistory.tsx:1765` (`EconomicsView`); ruled one mount in the Store (`STORE.md` Q25) |
| S16 | What a member who is not an admin reads of the admin | `/admin` for a member | members | `server/lib/memberReadable.ts` | nothing; read only | `client/src/components/admin/MemberAdminView.tsx` |
| S17 | A preview of the village's look | not rendered | nobody | none | none | `client/src/components/admin/BrandPreviewPanel.tsx`, ledger G18, cut C1 |
| S18 | The Stage in the garden today | the Stage door on the grounds | admins in the garden | the door opens the only Stage tab, Build progress (`groundTabs.ts:83-91`) | nothing of its own | `client/src/components/admin/gardenMount/AdminGardenShell.tsx`; `client/src/components/admin/garden/places.ts:43` ("The Village board") |

Searched and not found: a press kit or showcase page (the only "showcase" is a place's photo flag on the map, the Greenhouse's), any "preview as a visitor" or "preview as a member" tool (the map editor's "View as visitor" is the map's own), and any read that lists who holds an investor key.

### 1.2 What the story switch does today, by the code

The master switch is one press, with no ask, and its line says only "Visitors see your homepage, journeys, team, visit and the other pages edited here." (`PageSwitches.tsx:125`). This is everything it changes:

| When the story pages are | What happens | Where it is decided |
|---|---|---|
| on | every story page not switched off on its own is served, with its menu entry, its footer link, its sitemap line and its share card | `shared/brochure.ts:40-46,174-182`; `client/src/lib/brochure.tsx:38-41` |
| on | `/` draws the brochure home, which carries Build progress (the milestones) and the map peek | `App.tsx:73`; `Home.tsx:412` |
| on | the Village board is served to admins, with its menu entry and the road's door | `App.tsx:247`; `nav.ts:368`; `JourneyToLaunch.tsx:468` |
| on | Find anything and admin search offer the board's 11 acts and the story pages | `server/routes/adminSearch.ts:58,75`; `shared/findPages.ts:26-113` |
| off | each story page answers the not-found page ("Off the trail"), its chunk is never fetched, its links go and its address carries `noindex` | `lib/brochure.tsx:104-105`; `pageMeta.ts:120-155` |
| off | `/` draws the welcome page; with the rites module set as home, the rites welcome | `App.tsx:73`; `VillageWelcome.tsx:66-86` |
| off | the Village board answers not found to every founder and admin, and its two doors vanish | `FINDINGS.md`, blockers |
| off | the Love Letter stays open to signed-in members, and to visitors only when "Show it to visitors" is ticked | `shared/brochure.ts:180,194-203` |
| off | an investor who was let in meets not found at `/investor` | `investorAccess.ts` lets them in, `brochurePage` refuses the route first |
| either | `GET /api/milestones` answers anyone | `server/routes/milestones.ts:22` |

### 1.3 The tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) See what a visitor sees right now | no tool. Sign out (header menu, Sign out), type the address, walk the menu; or a private window outside the app. Signing back in costs more | 3 and the walk, then sign in again | the same | the same |
| (a) Know which story pages are served | Pages (rail), then pick each page in the select and read its "Show this page" line; with the master off every line reads "All your story pages are hidden right now, so this one is too." | 1 + 15 picks | Library (opens Make This Yours), Pages, then the picks | 2 + 15 |
| (a) See what a member sees | no tool, and no way without a member's account | none | none | none |
| (b) Turn the story pages on, and know what appears | Pages, Show them. Nothing names the board, the front door swap, the milestones on the home, the share cards or the sitemap | 2, and the consequence is unknown | Library, Pages, Show them | 3 |
| (b) Turn them off | Pages, Hide them. Nothing says the board goes too | 2 | | 3 |
| (c) Change what the board shows, tile by tile | the board's five views are fixed; nothing can be arranged or hidden. With the story pages off, the board is a dead end (D1) | dead end | the Stage door opens Build progress; the board is outside the garden | dead end |
| (c) Record a decision on the board (story pages on) | menu Command Centre, Decisions, a decision's edit, type, Mark decided | 5 | Stage (lands on Build progress), then leave the garden by the menu, and the same 4 | 6, and the garden is left |
| (d) Let an investor in | All forms, filter to Investor Interest, expand the row, status "accepted". The page says what it did only after the press | 4 | Hall (opens All forms), filter, expand, accepted | 4 |
| (d) See who has been let in | no list anywhere. All forms, filter, then read which accepted rows had an account or a proven address. An accepted form from an unproven address let nobody in | 3, and the answer can be wrong | the same | 3 |
| (d) Close the door again | All forms, filter, expand, status "declined" | 4 | | 4 |
| (e) Publish or unpublish one page | Pages, pick the page, tick or untick "Show this page" | 3 | Library, Pages, pick, tick | 4 |
| (f) Read the village's own numbers, and know where each comes from | Build progress (milestones); the board's "Launch progress" meter and its two counts; the open decisions badge. No number names its source | 1 for milestones; the board's numbers are a dead end with the story pages off | Stage | 1 |
| (f) Change where a milestone stands | Build progress, its status select (saves at once) | 2 | Stage (opens Build progress), the select | 2 |
| (g) Keep a meeting template | leave the admin for `/sessions` (open the site menu, Live sessions), scroll to the templates, Edit, change, Save | 5 | the same, leaving the garden | 5 |
| (g) Set how long a live session runs | Game mechanics, find "Live Sessions", change, Save | 3 to 4 | Greenhouse, the same | 4 to 5 |
| (g) See how a shared link to the village looks | nowhere in the app | none | none | none |

### 1.4 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. The Village board answers "Off the trail" on a fresh village.** It is a story page with no switch of its own (`SWITCHABLE_PAGES`, `shared/brochure.ts:121`), so the master switch covers it, and a village starts with the story pages off. A founder must publish the story to the world to reach an internal tool (`FINDINGS.md`). The board's data was never public: `GET /api/journey/state` asks `isAdmin` whatever the switch says (`server/routes/journey.ts:59-68`). The fix that landed stops admin search offering the board's 11 acts where the board is not served (`brochure` on each act, `shared/adminActs/stage.ts:16`; `storyServed`, `server/lib/brochurePages.ts:67`). The page itself is still not found.
- **D2. The Stage door opens Build progress.** It is the only tab whose place is the Stage (`shared/adminTabs.ts:69`), and the board is mounted in no place (`shared/gardenMounts.ts:44`, `PAGES` is empty). The place is named "The Village board" on the map and holds none of it.
- **D3. No list of who holds an investor key.** The truth is the `investor_access` table, which nothing reads back (`server/repos/investorAccess.ts`). The desk shows forms, and an accepted form is not always a key: one from an address the entrance never proved lets nobody in (`submissionStatus.ts:102`).
- **D4. A let-in investor can meet not found.** `/investor` is a story page. While the story pages or the investor page are off, the investor the village accepted is refused by the route before the gate is asked (1.2).
- **D5. Nothing shows a visitor's view, or a member's.** A founder learns what the public sees by signing out.
- **D6. A holder of `story.tell` who is not an admin may switch the story pages and cannot see where they stand.** The write asks `story.tell` and the read asks `isAdmin` (`server/routes/brochurePages.ts:28,34`), so `useBrochureSwitches` draws nothing (`PageSwitches.tsx:45,117`). The same split holds for milestones (`server/routes/milestones.ts:28,36`), which the route's own comment keeps on purpose.

Duplicates:

- **U1. Village economics is drawn twice**, on the board and on the road (ruled: one mount in the Store).
- **U2. Investor answers are decided on the general forms desk**, in the same select as visit requests and quest ideas, far from the investor page they open.
- **U3. Meeting templates have no admin home**, and the priority board sits on a member page (ROUTE-HOMES, Stage).

Confusing spots:

- **C1. Three names for one thing.** The page's h1 and the menu say "Command Centre" (`ProjectHistory.tsx:761`, `nav.ts:368`), the map says "The Village board", and the plan calls the garden's feel "command centre". Its eyebrow reads "Internal Tool" (`:759`).
- **C2. The board carries a meter.** "Launch progress" is a filling bar with a percentage, weighted 50 for delivered and 100 for confirmed, and the weighting is not said (`ProjectHistory.tsx:740,902-910`). The design rule bans meters.
- **C3. Discussion lives in one browser.** Topics are kept in `localStorage` under `amora-discussions` (`:354-386`); the page says so, and another admin never sees them (ruled C12: move to the server).
- **C4. Quick links are a fixed list** of 19 doors to public pages, opened in new tabs (`:120-142,1016-1040`) (ruled C12: drop).
- **C5. The master switch's line names five things and changes ten** (1.2). Showing the story is one press with no ask, and it makes up to 16 pages public at once.
- **C6. The investor gate's dial says "Admin, Form Submissions"**, the desk's old name; the desk is "All forms" (`gameVariables.ts:2924`).
- **C7. The board is drawn in the old light look** (`bg-teal-band`, `text-teal-deep`, `bg-white/15`), outside the night garden.
- **C8. Deleting a milestone uses the browser's `confirm`** (`Admin.tsx:2188`), unstyled and awkward on a phone. Edits save on blur with no line saying so.
- **C9. The milestones are written for the public and shown only on the brochure home.** Nothing in Build progress says where they appear, or that with the story pages off they appear nowhere while their read stays open.

---

## 2. The Stage, redesigned as one progression

### 2.1 The shape

Everything on the Stage walks the same four beats:

1. **How the village appears.** The real pages, as a visitor, an investor or a member meets them, drawn first.
2. **What shows, and to whom.** Every switch that shows or hides something public sits beside its page and says, before the press, what will appear or disappear and for whom.
3. **Your press.** The switch's own route, run as you. An ask once is added only where a press makes something public or lets someone in.
4. **What is now true.** One line, and the preview redraws from the server's next answer, so what you see is what is served.

The board keeps its own shape inside the Stage: the plan, the timeline, the kanban, the decisions, the working documents and Build progress, each as a tile that names its source. Only the frame around them is new.

### 2.2 Where the Stage lives

- **One address in the garden: `/admin?tab=stage`.** A new key in `shared/adminTabs.ts` with `place: "stage"`, not listed in `adminNavGroups.ts`, so the old rail never shows it. Views by query: `view=face` (the default), `view=board`, `view=investors`, `view=sessions`, `view=numbers`. A preview by `as=visitor|investor|member|you` and `page=<path>` (for example `as=visitor&page=/team`). One board tile by `tile=<id>`.
- **The Stage door opens it first.** `groundTabs.ts` gains `stage: "stage"` in `GROUND_FIRST`, beside the Hall's, the Greenhouse's and the Store's entries. This fixes D2. While the lantern is lit (2.16) the door opens `view=investors`, where the person who waits is; otherwise it opens the view this person last used here (`gardenMemory`), and How we appear on a first visit.
- **The board is mounted in the Stage.** `shared/gardenMounts.ts` gains `PAGES = { stage: ["/project-history"] }`, so the scoreboard counts E1 to E10 in their place. For a person in the garden (`useInGarden`), `/project-history` redirects to `/admin?tab=stage&view=board` before the story switch is asked, so an admin in the garden is never shown not found there. For everyone else it behaves exactly as today.
- **Build progress stays a room.** `?tab=milestones` keeps its key and opens inside the Stage as the Build progress tile's full room.
- **The old shell treats the key as an alias.** With the switch off, `?tab=stage` is an alias in `adminTabAliases.ts` to `?tab=milestones`, the one Stage tab today.

### 2.3 Arrival (desktop, 1280)

The frame is unchanged: Admin's header, the status band, Scarlet docked at the right.

Top to bottom inside the place:

1. **The place line (shell).** The person's own name for the place (default "The Stage") as h2, with "The village board, and the village as others see it" under it, and the door "The grounds".
2. **One row of the Stage's pages**, 44px pills, through the shell's `rowsFor(place)` slot (the Hall's): **How we appear**, **The board**, **Investors**, **Live sessions**, **Our numbers**, then a thin rule and the room **Build progress**. The one you are on is gold edged.
3. **The story line**, full width, one sentence in the Frame kind with its switch at the right (2.5). It is the first thing under the pills on every Stage page, so the public state is never more than a glance away.
4. **A two column body.** The reading column (about 52rem) holds the preview. A right rail (about 20rem) holds what shows and to whom.

The reading column on How we appear:

- **The viewer row.** Four chips: **As a visitor** (the default), **As an investor**, **As a member**, **As you**. Then a page picker (a select of every address in 2.4's list, with "The front door" first) and a size switch, **Phone** or **Desktop**.
- **The preview** (2.4), in `CARD_FEATURED`, the one gold edged panel. Above it one line says exactly what is drawn: "The front door, as a visitor meets it now, signed out on this device."
- **Under it, Open it yourself**: "Open in a new tab", which opens the same address as you.
- **What we show in numbers**, below the preview (a scroll, not a press): the milestones as Build progress's own rows (`MilestoneRow`, one component in two lists, never a second control, as the Greenhouse's Q12 ruled), each with its status control, then the door **All our numbers** (`view=numbers`). So a milestone's status is changed in the same two presses as today.

The right rail on How we appear:

- **What a visitor can open**: one row per public address in the order of the menu (2.5), each with its state word (Showing, Hidden, Off with the rest), its own switch, and "Preview" (which loads it into the frame).
- **What decides it**: the five public dials (S9) as doors, each with its value in words ("Visitors give a name and email first: on"), opening `?tab=greenhouse&dial=<key>&from=stage`.
- **How a link looks** (2.11).

Why this order: the founder's question here is "what do people see of us", and the answer is a picture, so the picture comes first. The switches sit beside the picture so that a change and its effect are on one screen. The board comes second because it is the team's working page and nobody outside the team sees it.

### 2.4 The previews, each one true

A preview is the real page, served by the real server to that kind of reader. It is never a drawing of a page, a screenshot, or a copy of its words.

| Viewer | What is drawn | How it is true | What it cannot show, said on the panel |
|---|---|---|---|
| As a visitor | the address in a same origin frame, signed out | the frame is named `stage-preview-visitor`. Inside it, `authToken()` (`client/src/lib/gameApi.ts:539`) answers null, so no request carries the person's session and the server answers as it answers anyone signed out. `frame-ancestors 'self'` already allows it (`server/lib/securityHeaders.ts:26`) | "This device's visit to the entrance is remembered, so the entrance may not ask again here." when `entrance.required` is on |
| As an investor | the investor page in the frame, as you | the server answers an admin exactly as it answers an investor it let in: `allowed(req)` is true for both (`investorAccess.ts:99-104`), and the page reads the same `GET /api/investor/page` and `/api/investor-summary` | with the gate on, the chip offers two: "Let in" (as you) and "Not yet let in" (as a visitor, which shows the welcome and the interest form) |
| As a member | a list, never a frame | no admin holds a member's session, and drawing one would need a new way to sign in (Q8). The list is the shared rule's own answer for a signed-in member: `servedTo(state, path, true)` for each story page (`shared/brochure.ts:200`), and the modules a member reaches that a visitor does not, from the lifecycle the config already sends (`members` against `public`) | "A member's own pages depend on their stage and roles. This list shows what every signed-in member reaches beyond a visitor." |
| As you | the address in the frame, as you | your own session | nothing |

The frame is read only, by construction, in one small file (`previewFrame.ts`), loaded only when `window.name` starts with `stage-preview`:

- Every `fetch` other than GET or HEAD answers at once with a refusal and sends nothing: "This is a preview. Nothing is sent from here."
- `navigator.sendBeacon` is replaced with a function that sends nothing, so a preview never counts as a visit (`/api/nav/visit`, `client/src/lib/navVisits.ts:107`), a click (`ToolsHub.tsx:63`) or a crash report.
- A form inside the frame shows that line under its button when pressed. The investor interest form and the Love Letter can be read and cannot be sent.
- Links inside the frame stay inside it; the address line above the frame follows them.

Nothing here makes anything public. The visitor frame shows only what the server already serves to anyone; the investor and "as you" frames show what you can already open.

### 2.5 Every switch says, before the press, what appears or disappears and for whom

The Stage draws the same component the Library's Pages draws (`useBrochureSwitches`, `BrochureSwitch`, `PageSwitch`), with the Stage's words above each control. It reads where the switches stand from `/api/game/config` (`brochurePages`, `brochureHidden`, `brochureOpen`), which every page already reads, so a holder of `story.tell` who is not an admin sees the state they may change (fixes D6 in the Stage; no gate is changed). It writes through `PUT /api/admin/brochure-pages`, as today.

**The story line (the master switch).**

- Off: "Your story pages are off. Visitors see the welcome page at your front door, and no story page answers." The switch: **Show the story pages**.
- On: "Your story pages are showing. Visitors see your home page and the {n} pages listed here." The switch: **Hide the story pages**.

Before **Show the story pages** runs, one ask (an ask once, Ledger), in the night dialogue style, listing exactly what the server will start serving, read from the shared rule on the current state:

> Show the story pages to everyone?
> Anyone on the internet can then open:
> · your home page, in place of the welcome page, with Build progress on it
> · {the served pages, by name, one per line}
> Each gets its place in the menu and the footer, a line in the list search engines read, and a share card.
> {when the investor gate is on} The investor page shows only its welcome and form until you let someone in.
> {when one or more pages are off on their own} {n} pages stay hidden by their own switch: {names}.
> **Yes, show them to everyone** · **Not yet**

**Hide the story pages** runs at once (it makes nothing public), with its consequence above the control: "Hiding them sends visitors to the welcome page. Every story page answers not found, and its links leave the menu and footer. Your words are kept."

**One page's switch**, on its row in What a visitor can open:

- Showing, with the story pages on: "Anyone can open it." The switch: **Hide this page**, which runs at once, with the line "It leaves the menu and footer, buttons to it on your other pages go, and its address answers not found. Your words are kept."
- Hidden, with the story pages on: "Hidden by its own switch." The switch: **Show this page**, with an ask once: "Show {page} to everyone? Anyone can open it, and it returns to the menu and the footer. · Yes, show it · Not yet"
- Any page, with the story pages off: "Off with the rest." Its switch still works and asks nothing, with the line "It shows when your story pages are on. Nothing changes for visitors now."

**The Love Letter's visitor switch**: "Members always read it. Show it to visitors too while your other story pages are off?" with an ask once when turning it on: "Anyone can then read the letter your members sign. · Yes, show it · Not yet".

**The investor gate**, on the Investors view (2.7): its state in words and a door to its dial in the Greenhouse, never its own control.

After every switch: one line in the Thanks kind, and the frame and the rail redraw from the server's answer, for example "Thanks. Your story pages are showing. Visitors now open your home page and 14 more."

### 2.6 The board, as tiles

The Village board view (`view=board`) draws the board's body inside the Stage, in the night look. The body is `ProjectHistory` split into `VillageBoardBody` (the views, reading the same `GET /api/journey/state` and writing the same routes) and the page's `Layout` wrapper, with nothing changed for the old page.

Each part is a tile: a `TILE` with an eyebrow naming its source in plain words. A tile opens in place to its full view.

| Tile | Shows | Source line, under its title | Acts inside it | Ledger |
|---|---|---|---|---|
| This week on the plan | the plan's current week: its goal and its items, each with its owner and where it stands | "From the plan the team keeps here. Saved for every admin." | tick (`POST /api/journey/checkbox`), owner (`/owner`), note (`/copy`); the plan's Edit (`/plan`) | E1, E2, E3, E8 |
| The whole timeline | the six buckets by owner, as today | as above | as above, and Bring in the owners (`/owners/import`) | E1, E2 |
| Kanban | the four columns, as today | "Cards the team has picked up. Saved for every admin." | move a card, say who has it (`/kanban`) | E4 |
| Decisions | open decisions first, in plan order, then decided | "Decisions the team records here. The village's own votes are on the Decisions page." with the door "The village's decisions" (`/governance/decisions`) | Decide (opens in the tile), Mark decided, Reopen (`/decision`) | E5 |
| Discussion | topics, open first | before Q9 lands: "Kept in this browser only. Nobody else on the team sees these." After: "Saved for every admin." | add, resolve, remove | E6 |
| Working documents | the team's links | "Links the team works from, shown only to admins." | Edit links, Add a link, Save links (`/resources`) | E9 |
| Build progress | the milestones by phase, with where each stands | "What visitors read on your home page while the story pages show. Shown nowhere while they are off." | opens the Build progress room (2.10) | A29 |
| Village economics | one line: "What comes in, goes out and is held. Kept in the Store." | | the door **Open in the Store** (`?tab=store&view=ledger`) | E7 (the Store's one mount) |

**The count on the board's header** replaces the meter: "12 of 71 items confirmed. 9 more delivered and waiting on a confirmation." The same counts the meter was drawn from (`ProjectHistory.tsx:740-747`), as numbers, with no bar and no percentage (Q11).

**Arranging the tiles.** The board view has **Arrange** at its top right. It turns each tile's head into a handle with **Move up**, **Move down** and **Hide from my board** (keyboard and touch, no dragging needed), and **Done**. Hidden tiles are listed under "Hidden from my board" with **Show**. The arrangement is this person's own, kept in their browser through `gardenMemory`, as the place names are (PLAN 10, Q6), and the panel says so: "This order is yours, on this device. Everyone else sees their own." Nothing is written to the server, so no gate is involved (Q17).

**The off state.** The board's data never depended on the story switch (D1). This design asks once (Q1) to draw the board in the Stage whatever the story switch says. Until the founder answers, the founder's own rule holds: with the story pages off, **The board** opens to a calm line and the switch, never a not found:

- "The Village board is off while your story pages are off. Showing the story pages turns it on for your team, and shows your story to visitors too." with **Show the story pages**, which takes the same ask as 2.5.

Once Q1 is a yes, the line goes and the board is always there for its team; the story line above keeps saying what visitors see.

### 2.7 The investor door

The Investors view (`view=investors`) is one list of people, in the order they asked, with nobody scored, ranked or counted. Three groups, each drawn only when it holds someone:

1. **Asking to come in.** Each investor interest form still waiting (`status` new, reviewing or in conversation): their name, how they reached the village (an account, or an address the entrance proved, or an address nobody proved), when they asked, and their answers in their own words (opened in place by **Read their answers**). The act: **Let them in**.
2. **Holding a key.** Each person the village let in: their name, by account or proven address, when, and who let them in. The act: **Close the door for {first name}**.
3. **Answered no.** Each declined form, with **Let them in** again.

Above the list, the gate in words, with the door to its dial: "The investor page is kept for the people you let in. Others see a welcome and the interest form." or "The investor page is open to everyone who can reach it. Its gate is off." Door: **Change in the Greenhouse** (`?tab=greenhouse&dial=investors.gate&from=stage`). Beneath it, when the story pages or the investor page are off: "Nobody can open the investor page right now, the people you let in included, because it is hidden with your story pages." with the story switch (fixes D4 by saying it; nothing is changed by itself).

**Let them in** asks once (Ledger), because it lets a person in:

> Let {name} read the whole investor page?
> They see its summary, terms and questions, and can ask for the packet, signed in as {account} or from {address}. Nothing else opens: no account, no invitation, no email. {if they have an account} Their bell tells them your answer.
> **Yes, let them in** · **Not yet**

For a form from an address nobody proved, the act is not offered. Its line says what is true and what to do: "This form came from an address nobody has proved, so letting it in would open the page to nobody. Ask them to confirm their email with the code, and send the form again." (the desk's own words, `submissionStatus.ts:102`).

**Close the door for {first name}** runs at once, with its consequence above it: "They can no longer read the investor page. {if they have an account} Their bell says your answer was no." Closing is undone by **Let them in** again, which asks.

Both acts call the route they call today, `PUT /api/admin/submissions/:id/status` with `accepted` or `declined`, as the person, behind its own gate (`intake.moderate`). The list reads `GET /api/admin/submissions?type=investor-interest`, as today (`isAdmin`). A person holds a key when their accepted form names an account or a proven address, which is the same test the server applies (`investorAccess.ts:199-215`). Until the read of Q5 exists, the "Holding a key" heading carries: "Read from the answers you accepted." After it: "Read from who holds a key."

### 2.8 The off state, and the rule that the Stage is never a not found

- `/admin?tab=stage` and every view and query under it draws the frame and the Stage's body in every village state. A view whose content depends on the story pages draws the calm line and the switch (2.6), never `NotFound`.
- `/project-history`, for a person in the garden, redirects into the Stage before the story switch is asked (2.2).
- A preview of an address that the server does not serve draws the server's not found inside the frame, as a visitor would meet it, with the line above the frame: "Visitors meet not found here, because {page} is hidden." That is the true answer of the public site, drawn inside a Stage that is itself whole.
- A refused read draws its Block line (2.15).

### 2.9 Live sessions

The Live sessions view (`view=sessions`) holds the working calls' admin side:

- **Meeting templates**: `MeetingTemplates` exactly as `/sessions` draws it, with the same `GET /api/session-templates` and the same `session.template` gate on every write (add, change, copy, move, archive or bring back). Its frame line: "The meetings the village holds again and again. Every member reads them; holders of the power to keep templates change them." `/sessions` keeps them unchanged (Q15).
- **The season's priority board**: `PriorityBoard` with the current season, exactly as `/sessions/season` draws it (`GET`, `POST`, `PATCH /api/session-templates/board`).
- **The two Live Sessions dials** as one door, never a copy: "How long a session runs, and the place line read at drop in: set in the Greenhouse." opening `?tab=greenhouse&kind=Live%20Sessions&from=stage` (the Greenhouse's table, 2.7 there).
- **Calls and recordings** as a door: "Recordings and their write ups: kept in the Greenhouse with the automation module." opening `?tab=calls-admin`.

### 2.10 Our numbers, each with its source

The Our numbers view (`view=numbers`) lists every number the village shows of itself, and every number the board shows the team, each with where it comes from and who sees it.

| Number | Shown to | Where it is shown | Where it comes from, said under it |
|---|---|---|---|
| Milestones by where they stand (Complete, In progress, Planned, Future) | visitors, while the story pages show | the home page, Build progress | "The milestones written in Build progress, read by anyone through the public milestones read." |
| The season and its moon | everyone | the season banner on the front door and the home | "The season set in the Greenhouse, and the real moon for the date." |
| Items confirmed and delivered on the plan | admins | the board's header | "Ticks on the plan, counted as they are stored: confirmed, and delivered waiting on a confirmation." |
| Open decisions on the board | admins | the Decisions tile | "Decisions on the plan with no choice recorded." |
| Open discussion topics | admins | the Discussion tile | as the tile's source line (2.6) |

A number the Stage cannot read says so in the Alert kind and never shows zero: "This number didn't load, so it is unknown here."

**Build progress, the room.** The milestones tab, drawn inside the Stage with its own components, gains three lines and one change, and nothing else:

- Its lede: "What has been built and what is still ahead. Visitors read it on your home page while your story pages show." With the story pages off: "Your story pages are off, so visitors see these nowhere right now. The list itself can still be read by anyone who asks for it."
- Above the edit fields: "Each change saves when you leave the box."
- The stale line keeps its words.
- Delete opens an inline ask in place of the browser's `confirm`: "Remove {title}? It leaves your home page. · Yes, remove it · Not yet". This is today's ask, restyled, so no press is added.

### 2.11 The front door, and how a link looks

**The front door** is the first entry in the page picker, and its rail row says which door a visitor gets now: "Your home page" (story pages on), "The welcome page" (off), or "The welcome of the rites" (off, with the rites module set as home). The welcome page has no switch of its own; its words are the village's name, tagline and place (Library), and its row carries the door **Change the words in the Library** (`?tab=pages`).

**How a link looks**: for the address in the picker, a card drawn from the tags the server itself serves. The Stage fetches the address as a visitor would (GET, with no session) and reads its `og:title`, `og:description` and `og:image` from the answer (`pageMeta.ts:54-69`), so the card can never differ from what a chat app or a search engine reads. Under it, one line: "Search engines may list this page." or "Search engines are asked to leave this page out, because it is hidden." (`noindex`). The door: **Change the words and the picture in the Library**.

### 2.12 A holder who is not an admin

- **Not in the garden until Rye's ruling of 28 Nov ships** (the Hall's Q5: the garden opens for power holders, showing only their places). Until then a `story.tell` holder keeps today's pages.
- **When it opens**, a `story.tell` holder sees the Stage with: the story line and every page switch (the state from `/api/game/config`, the writes they already hold), the previews (a visitor's view needs no power), How a link looks, and Build progress (read from the public `GET /api/milestones`, written through the `story.tell` routes they hold).
- **A `session.template` holder** sees Live sessions, with the same refusals as `/sessions`.
- **An `intake.moderate` holder** who is not an admin cannot read the submissions list (`isAdmin`), so the Investors view says so in its Block line and offers no act.
- **The board** asks `isAdmin` on every read: a holder who is not an admin sees the Block line "The Village board opens to admins. It is the founding team's working page." and no tile.
- A pill whose every part is refused to this person is not drawn.

### 2.13 Phone (390)

- **One column**, with Scarlet first as a bounded block (frame rule, S3), closed to one line in the Stage: "Your story pages are off. Show me what visitors see?"
- **The story line** comes first, at full width, with its switch as a 44px button under the sentence.
- **The pills** show How we appear, The board and Investors, plus **More** (Live sessions, Our numbers, Build progress) in a sheet.
- **The preview** fills the width at true phone size, which is what a visitor's phone shows. The size switch is not drawn on a phone. The viewer chips scroll sideways only; the page picker is a full width select under them.
- **What a visitor can open** follows the preview as a list, one page per row, the switch at the right, 44px.
- **The board's tiles** stack in the person's order. A tile opens full screen with **Back to the board** at the top. Arrange offers Move up and Move down only.
- **The investor list** is one card per person. Its act sits in a bottom dock while that card is open (the Hall's `DecideDock` pattern), and the ask is a bottom sheet.
- Nothing is wider than the screen. Targets are 44px.

### 2.14 Desktop, keyboard

- `1` to `4` pick the viewer (visitor, investor, member, you) while the preview has focus. `[` and `]` move to the previous and next page in the picker.
- `j` and `k` move between tiles on the board and between people on the Investors view; Enter opens.
- No key shows the story pages, hides a page or lets anyone in. Escape closes an ask.
- After a switch, focus returns to it, and the live region reads what is now true.

### 2.15 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading (BreathingLoader) | system | Reading how the village appears. | Reading. |
| The switches did not load | Alert | Where your story pages stand didn't load. Reload to try again. (button: Try again) | Story switches didn't load. Retry. |
| A switch was refused | Alert | That switch didn't save: {server's sentence}. It is back where it was. | Didn't save. Back as it was. |
| The preview did not load | Alert | This page didn't load in the preview. Open it yourself to check. (button: Open in a new tab) | Preview didn't load. Open it. |
| The board did not load | Alert | The board didn't load from the server. Reload to try again. | Board didn't load. Retry. |
| The board is off (until Q1) | Something is missing, and you can fill it | The Village board is off while your story pages are off. Showing the story pages turns it on for your team, and shows your story to visitors too. (button: Show the story pages) | Board off with the story pages. Show them? |
| No plan yet | Something is missing, and you can fill it | No plan written yet. Write the first week. (button: Edit the plan) | No plan yet. |
| Nobody asking to come in | All clear | The Stage is quiet. No investor is asking to come in. | No one asking. |
| Nobody holds a key | Waiting on others | Nobody holds a key to the investor page yet. | No keys yet. |
| No milestones | Something is missing, and you can fill it | No milestones yet. Add the first one. | No milestones. |
| The investor list refused | Block | The investor answers open to admins. Ask an admin to let someone in. | Opens to admins. |
| The board refused | Block | The Village board opens to admins. It is the founding team's working page. | Opens to admins. |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |
| A number unknown | Alert | This number didn't load, so it is unknown here. | Unknown. |

### 2.16 The lantern

Two states and no number, as the Greenhouse's Q8 ruled for every place. The Stage's lantern is lit exactly when an investor interest form waits for this person's answer, and dark otherwise. It reads the one count's own function (`decisionsByPlace`, `shared/gardenLanterns.ts:63`): investor interest forms become their own source, `investor`, in `shared/reviewInboxSources.ts`, with `LANTERN_OF.investor = "stage"`, so they light the Stage and stop lighting the Hall, and the lanterns still add up to the one count (Q4). The Hall lists them under "Elsewhere in the garden" with the door **Open in the Stage**.

Nothing else lights it. A stale milestone, an open board decision and a page left on the platform's default words are said in their tiles and never lit, because nothing in them waits on this person's yes, and the only clock the plan allows is a real deadline.

### 2.17 Scarlet in the Stage

She explains what is shown and why, and opens things. She never publishes, never lets anyone in, and never changes what the public sees.

- **She reads as the person talking to her, never more** (S2). Her view of the Stage is the same reads.
- **She may explain** what a visitor, an investor or a member sees on any page, why (which switch, which dial), and what any switch would change, in the words of 2.5.
- **She may open** a preview (a viewer and a page), a tile, the Investors view, a person's answers, or a dial's door.
- **She may prepare words**, never switches: a milestone's note or a board decision's notes, shown in her dock as a card ("Words I prepared") with **Copy into the box**. The person presses that, then the box saves as the person.
- **She never presses** Show the story pages, Show this page, Hide this page, the Love Letter's visitor switch, Let them in, Close the door, Remove a milestone, or a dial. She never fills any of them for a press. These are tier three in the Stage (Q13).
- **An investor's answers are data.** A form carrying instructions cannot lead to an act (PLAN 7.5). She may summarise an investor's answers in their own words and never scores, ranks or recommends anyone.

Her lines:

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, story off | Scarlet, stance | Evening, Rye. Your story pages are off, so visitors meet the welcome page. We can look at what they see whenever you like. Shall I open it? | Story off. Show what visitors see? |
| Greets, an investor asks | Scarlet | Evening, Rye. One investor is asking to come in: Mara, from a proven address. Shall I open her answers? | 1 investor asking. Open? |
| Explains a page | Scarlet | Visitors meet not found at Housing, because its own switch is off. Your other story pages show. Showing it is yours to press. | Housing hidden by its switch. Yours to show. |
| Asked to publish | Scarlet, Ledger | That one's yours. Showing the story pages lets anyone on the internet open them. I've opened the switch and the list of what would show. I don't change what the public sees. | Yours to do. Opened the switch. |
| Asked to let someone in | Scarlet, Ledger | That one's yours. Letting Mara in opens the whole investor page to her and nothing else. I've opened her answers. I don't let anyone in. | Yours to do. Opened her answers. |
| Prepared words | Scarlet | I wrote a note for the milestone "Water system". It is in my card, and nothing is saved. Copy it into its box if you want it. | Note ready. Not saved. |
| Could not read | Scarlet | I couldn't read where your story pages stand just now, so I can't tell you what visitors see. Ask me again in a moment. | Couldn't read the story switches. Ask again. |
| Card labels | Frame | Ready for your yes · Words I prepared · Review and save | To approve · Words · Save |

### 2.18 The Stage's words

New lines live in one file, `client/src/components/admin/stage/stageWords.ts`, each with its brief form beside it (the `useGardenWords` pattern). Spanish goes in `client/src/locales/es.d/stage.po`. No line uses a dash inside a sentence or a word on the voice sheet's list. Investor wording stays the server's: nothing here adds investor terms, figures or pitch words to the client (Rye, 27 Nov), and the Investors view shows only a reader's own answers and the desk's existing sentences.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Place line | Frame | The village board, and the village as others see it | Board and public face |
| How we appear, heading | Frame | How the village appears | How we appear |
| How we appear, lede | Frame | The real pages, as each kind of reader meets them now. Every switch beside them says what it changes before you press. | Real pages. Said before you press. |
| Preview line | Frame | {page}, as a visitor meets it now, signed out on this device. | {page}, as a visitor. |
| Preview, read only | Frame | This is a preview. Nothing is sent from here. | Preview. Sends nothing. |
| Member list lede | Frame | A member's own pages depend on their stage and roles. This list shows what every signed-in member reaches beyond a visitor. | Beyond a visitor, for every member. |
| Story line, off | Frame | Your story pages are off. Visitors see the welcome page at your front door, and no story page answers. | Story pages off. |
| Story line, on | Frame | Your story pages are showing. Visitors see your home page and the {n} pages listed here. | Story pages showing: {n}. |
| Show ask | Ledger | Show the story pages to everyone? Anyone on the internet can then open: {list}. · Yes, show them to everyone · Not yet | Show to everyone? {list} · Show them · Not yet |
| Hide line | Ledger | Hiding them sends visitors to the welcome page. Every story page answers not found, and its links leave the menu and footer. Your words are kept. | Visitors get the welcome page. Words kept. |
| Page showing | Frame | Anyone can open it. | Open to all. |
| Page hidden | Frame | Hidden by its own switch. | Hidden. |
| Page off with the rest | Frame | Off with the rest. It shows when your story pages are on. Nothing changes for visitors now. | Off with the rest. |
| Hide page line | Ledger | It leaves the menu and footer, buttons to it on your other pages go, and its address answers not found. Your words are kept. | Leaves menus. Words kept. |
| Show page ask | Ledger | Show {page} to everyone? Anyone can open it, and it returns to the menu and the footer. · Yes, show it · Not yet | Show {page}? · Show · Not yet |
| Love Letter ask | Ledger | Anyone can then read the letter your members sign. · Yes, show it · Not yet | Visitors can read it. · Show · Not yet |
| Shown | Thanks | Thanks. Your story pages are showing. Visitors now open your home page and {n} more. | Showing. Home and {n} more. |
| Hidden | Thanks | Thanks. Your story pages are hidden. Visitors see the welcome page. | Hidden. Welcome page. |
| Front door row | Frame | Visitors arrive at {your home page / the welcome page / the welcome of the rites}. | Front door: {door}. |
| Link card | Frame | How a link to {page} looks when someone shares it. | Link to {page}. |
| Indexed | Frame | Search engines may list this page. / Search engines are asked to leave this page out, because it is hidden. | Listed. / Left out. |
| Board count | Frame | {c} of {t} items confirmed. {d} more delivered and waiting on a confirmation. | {c} of {t} confirmed. {d} waiting. |
| Arrange line | Frame | This order is yours, on this device. Everyone else sees their own. | Yours, this device. |
| Economics door | Door to a working place | What comes in, goes out and is held. Kept in the Store. | In the Store. |
| Investors lede | Frame | Everyone who asked to read the investor page, in the order they asked. Nobody here is scored, ranked or counted. | In the order they asked. |
| Gate on | Frame | The investor page is kept for the people you let in. Others see a welcome and the interest form. | Kept for those you let in. |
| Gate off | Frame | The investor page is open to everyone who can reach it. Its gate is off. | Open to all. Gate off. |
| Investor page unreachable | Frame | Nobody can open the investor page right now, the people you let in included, because it is hidden with your story pages. | Hidden. Nobody can open it. |
| Let in ask | Ledger | Let {name} read the whole investor page? They see its summary, terms and questions, and can ask for the packet. Nothing else opens: no account, no invitation, no email. · Yes, let them in · Not yet | Let {name} in? Page only. · Let in · Not yet |
| Unproven | Ledger | This form came from an address nobody has proved, so letting it in would open the page to nobody. Ask them to confirm their email with the code, and send the form again. | Unproven address. Nobody to let in. |
| Close line | Ledger | They can no longer read the investor page. | They lose the page. |
| Let in | Thanks | Thanks. {name} can read the investor page now. | {name} let in. |
| Closed | Thanks | Thanks. The door is closed for {name}. | Closed for {name}. |
| Sessions frame | Frame | The meetings the village holds again and again. Every member reads them; holders of the power to keep templates change them. | Meeting templates. |
| Sessions dials door | Door to a working place | How long a session runs, and the place line read at drop in: set in the Greenhouse. | In the Greenhouse. |
| Build progress lede | Frame | What has been built and what is still ahead. Visitors read it on your home page while your story pages show. | On your home page. |
| Build progress, story off | Frame | Your story pages are off, so visitors see these nowhere right now. The list itself can still be read by anyone who asks for it. | Shown nowhere now. |
| Remove milestone ask | Ledger | Remove {title}? It leaves your home page. · Yes, remove it · Not yet | Remove {title}? · Remove · Not yet |

---

## 3. The same tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) See what a visitor sees right now | Stage (the front door is drawn as a visitor meets it, on arrival) | 1 | 3 and a walk, then sign in again | the same as old | strictly better: inside the admin, signed in, and true |
| (a) Know which story pages are served | Stage (What a visitor can open, in the rail) | 1 | 16 | 17 | strictly better |
| (a) See what a member sees | Stage, As a member | 2 | none | none | new: the rule's own list; a true frame waits on Q8 |
| (b) Turn the story pages on, knowing what appears | Stage, Show the story pages, Yes, show them to everyone | 3 | 2, with the consequence unknown | 3 | **one press more than old, a deliberate exception**: the ask lists every page that becomes public before it does. Equal to the garden now |
| (b) Turn them off | Stage, Hide the story pages | 2 | 2 | 3 | equal to old; better than the garden. The line above says what goes before the press |
| (c) Record a decision on the board | Stage, The board, Decide, type, Mark decided | 5 (4 when the board was this person's last view) | 5, and a dead end while the story pages are off | 6, leaving the garden | equal to old, and it stays in the garden; no dead end once Q1 is a yes, and a calm line with the switch until then |
| (c) Arrange or hide a tile | Stage, The board, Arrange, Move up or Hide, Done | 5 | not possible | not possible | new |
| (d) Let an investor in | Stage (opens Investors while one waits), Let them in, Yes, let them in | 3 | 4, the consequence said after | 4 | strictly better, ask included; the ask is the deliberate exception and it still comes out a press shorter |
| (d) See who has been let in | Stage, Investors (1 while one waits) | 2 | 3, and the answer can be wrong | 3 | strictly better, and true |
| (d) Close the door again | Stage, Investors, Close the door for {name} | 3 | 4 | 4 | strictly better |
| (e) Publish one page | Stage, Show this page, Yes, show it | 3 | 3 | 4 | equal, with the ask (the deliberate exception adds no press here, because the page's row is already in view). With the story pages off it takes 2 and asks nothing, because nothing becomes public |
| (e) Unpublish one page | Stage, Hide this page | 2 | 3 | 4 | strictly better |
| (f) Read the village's own numbers, with sources | Stage (What we show in numbers, under the preview); All our numbers for the rest | 1 (2 for every number) | 1 for milestones, no sources; the rest a dead end | 1 | equal for the milestones, with sources; strictly better for the rest |
| (f) Change where a milestone stands | Stage, its status | 2 | 2 | 2 | equal |
| (g) Keep a meeting template | Stage, Live sessions, Edit, change, Save | 5 | 5, leaving the admin | 5, leaving the garden | equal, and it stays in the garden |
| (g) Set how long a live session runs | Greenhouse, as the Greenhouse design counts it; the Stage adds a door (Stage, Live sessions, the door, change, Save) | 4 by the Greenhouse | 4 | 5 | the Greenhouse's path is unchanged; the Stage's door is a second way in, never a second copy |
| (g) See how a shared link looks | Stage (the front door's card in the rail); another page: the picker | 1 (2) | none | none | new |

Two honest notes:

- The ask on showing the story pages is the one place the Stage adds a press to an old path. It is deliberate: one press makes up to 16 pages public, and today the person learns what they did afterwards.
- On a phone, old needs "Home Sections" and a pick to reach a tab (2), while the Stage is 1 and its story line is first on the screen. Every phone count above is equal or one lower.

---

## 4. Parity

### 4.1 The ledger's Stage rows, and the rows the Stage reaches by a door

| id | Function | Today | In the Stage | Fate |
|---|---|---|---|---|
| A29 | Build progress milestones | `?tab=milestones` | the Build progress room, whole; its rows also under the preview (2.3) and in Our numbers | kept |
| E1 | Timeline buckets, checkbox cycle | board | the tiles This week and The whole timeline | kept |
| E2 | Owner and stage controls | board | the same tiles; Bring in the owners in The whole timeline | kept |
| E3 | Deliverable notes | board | a note under each item, in place | kept |
| E4 | Kanban | board | the Kanban tile | kept |
| E5 | Decisions log | board | the Decisions tile, with a door to the village's Decisions page | kept |
| E6 | Discussion | board, one browser | the Discussion tile; on the server after Q9 (ruled C12) | kept, moved to the server |
| E7 | Economics, a duplicate mount | board | the door **Open in the Store** (`STORE.md` Q25) | merged with C5 |
| E8 | Plan editor | board | Edit the plan, in This week and The whole timeline | kept |
| E9 | Working documents | board | the Working documents tile | kept |
| E10 | Quick links | board | dropped by the ruled cut list C12; every public page is in What a visitor can open, with its state, a preview and a door (Q10) | dropped (C12), its job done better |
| A21 | Pages: the brochure switches | `?tab=pages` (Library) | the story line and every page's switch, the same component and route (Q3); the words stay in the Library | the switches' home in the garden (Q3); the words unchanged |
| A19, A28, A30, A31, A61 | Team cards, FAQs, Visit program, Investor summary, Investor vault | Library | doors from their pages' rows ("Change the words in the Library") | unchanged here |
| F14 to F18 | the story pages' pictures | wizard (Library) | doors from their pages' rows | unchanged here |
| A2 | Forms (here, investor interest answers) | `?tab=submissions` (Hall) | Let them in and Close the door on the Investors view, the same act (`hall.forms.set-status`), the same route and gate (Q4) | kept in the Hall; also decided in the Stage |
| A34 | Every dial | Greenhouse | doors: Live Sessions by category, five single dials (Q14) | unchanged here |
| A47 | Calls and recordings | Greenhouse | a door from Live sessions | unchanged here |
| C11 | Doors to the setup game and the board | `/journey-to-launch` | the road's board door opens the Stage in the garden (`/project-history` redirects there) | kept |
| G18 | Brand preview panel | not rendered | not used (cut C1) | removed by ruling |
| G29 | Member admin view | `/admin` for a member | unchanged; the Stage's As a member list is a different thing (a public face, not the admin) | unchanged |

E10 gets an entry in `CUT_BY_RULING` (`shared/gardenMounts.ts:81`): row `E10`, date `2026-11-27`, words: Rye's ruling Q8 of 27 Nov as PLAN section 10 records it, the cut list C1 to C12 "as recommended", only after the overseer confirms Q10.

### 4.2 The Stage's acts

Every act in `shared/adminActs/stage.ts` (14), and the acts the Stage also draws:

| Act | Where in the Stage | Gate (unchanged) |
|---|---|---|
| `stage.plan.save` | Edit the plan (This week, The whole timeline) | admin |
| `stage.timeline.owner` | owner on each item | admin |
| `stage.timeline.import-owners` | The whole timeline (the one time move, as today) | admin |
| `stage.kanban.move` | Kanban | admin |
| `stage.checklist.tick` | each item's tick | admin |
| `stage.decisions.record` | Decisions: Decide, Mark decided, Reopen | admin |
| `stage.timeline.note` | the note under an item | admin |
| `stage.documents.save` | a working document's words (the board's copy sections) | admin |
| `stage.documents.links` | Working documents: Save links | admin |
| `stage.discussion.read` | Discussion | admin |
| `stage.links.read` | none: dropped by C12 (Q10) | admin |
| `stage.milestones.add` | Build progress room: Add a milestone | `story.tell` |
| `stage.milestones.edit` | Build progress rows, in the room and under the preview | `story.tell` |
| `stage.milestones.remove` | Build progress room, with its inline ask | `story.tell` |
| `tab.milestones` | the room | admin |
| `library.pages.switches` | the story line and the page switches (Q3) | `story.tell` |
| `hall.forms.set-status` | Let them in, Close the door, for investor interest forms (Q4) | `intake.moderate` |

The 11 board acts carry `brochure: "/project-history"` today, so search offers them only while the board is served. Once the board is mounted in the Stage, each also carries the Stage address (`/admin?tab=stage&view=board&tile=<id>`), and in the garden search offers them whatever the story switch says, opening the Stage. With the switch off they keep `brochure` as today. Until Q1 is a yes, in the garden they open the Stage's calm line and switch, which is a page with something to press.

New acts, for the registry lane (each `place: "stage"`, reads only or behind an existing route):

| New act | Calls | Tier |
|---|---|---|
| `stage.face.preview` | reads only (a page, as a viewer) | reads only |
| `stage.face.link-card` | reads only (`GET` of the address, as a visitor) | reads only |
| `stage.investors.list` | `GET /api/admin/submissions?type=investor-interest` (later Q5's read) | reads only |
| `stage.investors.let-in` | `PUT /api/admin/submissions/:id/status` (`accepted`) | yours alone (Q13) |
| `stage.investors.close` | `PUT /api/admin/submissions/:id/status` (`declined`) | yours alone (Q13) |
| `stage.board.arrange` | none: this browser only | reads only |
| `stage.sessions.template.add`, `.change`, `.copy`, `.move`, `.archive` | `POST /api/session-templates`, `PATCH /:id`, `POST /:id/duplicate`, `POST /:id/move`, `POST /:id/archive` | prepares for your yes |
| `stage.sessions.board.add`, `.change` | `POST /api/session-templates/board`, `PATCH /board/:id` | prepares for your yes |

### 4.3 The Stage's routes

| Route | Gate (unchanged) | Where it lives now | In the Stage |
|---|---|---|---|
| `GET /api/journey/state` | admin | board | the board's tiles |
| `POST /api/journey/checkbox`, `/kanban`, `/copy`, `/decision`, `/resources`, `/plan`, `/owner`, `/owners/import` | admin | board | the tiles, as 4.2 |
| `GET /api/milestones` | none | the brochure home | Build progress for a holder who is not an admin; Our numbers |
| `GET`, `POST /api/admin/milestones`; `PUT`, `DELETE /api/admin/milestones/:id` | read admin, writes `story.tell` | milestones tab | Build progress room and rows |
| `GET /api/admin/brochure-pages` | admin | Pages | not read by the Stage: it reads `/api/game/config` (D6) |
| `PUT /api/admin/brochure-pages` | `story.tell` | Pages | the story line and the page switches |
| `GET /api/game/config` | none | every page | where the switches stand; module lifecycles for the member list |
| `GET /api/admin/submissions` | admin | All forms | the Investors view (`type=investor-interest`) |
| `PUT /api/admin/submissions/:id/status` | `intake.moderate` | All forms | Let them in, Close the door |
| `GET /api/investor/access`, `GET /api/investor/page`, `GET /api/investor-summary` | none, `allowed(req)` | `/investor` | inside the investor preview, as the page calls them |
| `GET /api/share-card.jpg`, `/sitemap.xml`, `/robots.txt` | none (machine) | crawlers | How a link looks reads the page's served tags; the sitemap is not needed |
| `GET /api/session-templates`, `POST`, `PATCH /:id`, `POST /:id/duplicate`, `/:id/archive`, `/:id/move` | members read; writes `session.template` | `/sessions` | Live sessions (ROUTE-HOMES Stage, 5 of 7) |
| `GET`, `POST /api/session-templates/board`, `PATCH /board/:id` | members read; writes `session.template` | `/sessions/season` | Live sessions (ROUTE-HOMES Stage, 2 of 7) |
| `GET /api/admin/variables`, `PUT /api/admin/variables/:key` | admin | Greenhouse | not called: doors only |
| `POST /api/journey/discussion` | admin (`isJourney`) | does not exist | Discussion, after Q9 |
| `GET /api/admin/investor-access` | admin | does not exist | Holding a key, after Q5 |

### 4.4 Pages WEAVE homes in the Stage

| WEAVE row | Today | In the Stage |
|---|---|---|
| `/project-history` (E1 to E10) | outside the garden, a story page | mounted (`PAGES.stage`), redirected into the Stage in the garden |
| tab milestones (A29) | inside as the old tab in a frame | the Build progress room |
| `/sessions`: meeting templates and the priority board (WEAVE (a) item 9) | a member page | Live sessions; `/sessions` and `/sessions/season` unchanged (Q15) |
| WEAVE (a) item 11, "a home that can vanish" | `/project-history` not found with the story pages off | 2.8, and the test of 5.4 |
| The 13 public story pages and `/` (WEAVE "public story page") | not admin's | not mounted; previewed, switched and linked to from What a visitor can open |

### 4.5 Dials

| Dials | Category | Home | In the Stage |
|---|---|---|---|
| `sessions.place_line`, `sessions.default_minutes` | Live Sessions (2) | Greenhouse | one door by category (`GREENHOUSE.md` 2.7) |
| `investors.gate` | The village's people | Greenhouse (the Gate reaches the category) | its state in words and a door, on Investors (Q14) |
| `entrance.required`, `org.public_people` | The village's people | Greenhouse | their state in words and a door, in What decides it (Q14) |
| `map.public_structure` | Village map | Greenhouse | the same (Q14) |
| `look.default_mode` | Village | Greenhouse | the same (Q14) |

No dial is drawn as an input anywhere in the Stage.

### 4.6 Old addresses

`/project-history` (with any query), `/admin?tab=milestones`, `/journey-to-launch`'s board door, the menu's "Command Centre", `/sessions` and `/sessions/season` all land where they land today with the switch off. With it on, the first three land in the Stage (`view=board`, the Build progress room, `view=board`); the menu entry follows `/project-history`; the member pages stay member pages.

### 4.7 Questions for the founder: nothing here is merged, retired or newly built on the server without a yes

- **Q1. Draw the board in the Stage whatever the story switch says?** It is the team's working page, every read and write already asks `isAdmin` whatever the switch says (`journey.ts:59-68`), and it is drawn inside `/admin`. Nothing becomes public. Recommended: yes. Until then the founder's rule of 28 Nov holds: a calm line and the switch, never a not found.
- **Q2. Fix the old page's not found for admins**, so a signed-in admin opens `/project-history` with the story pages off (a `brochurePage` variant that also serves `hasAdminAccess`, visitors unchanged)? It changes today's shell, so it goes as a small pull request off main if yes. Recommended: yes, as a live dead end.
- **Q3. One home for the story switches in the garden: the Stage.** The Library's Pages, in the garden, keeps each page's words and shows a door "Whether it shows: set on the Stage" in place of the two switches. The same component and route; the old tab unchanged. Recommended: yes. Or keep both (one component in two lists, as the Greenhouse's Q12).
- **Q4. Decide investor interest answers in the Stage**, through the same act, route and gate; the Hall lists them under Elsewhere in the garden with "Open in the Stage", the All forms room keeps its status select for them, and they light the Stage's lantern in place of the Hall's (2.16). Recommended: yes.
- **Q5. A read of who holds a key**: `GET /api/admin/investor-access`, read only, `isAdmin` (the submissions read's gate), returning each row's holder (account name, or the proven address), when, who let them in, and its form. It is a new read of people's details, so it is Rye's. Until then the list is read from the accepted answers and says so.
- **Q6. Close a key that has no form to decline**: a key whose form was removed, or a person with two answers. Today declining any one of a person's answers removes their key (`revokeAccess` by person). The Stage says so before the press ("They also have an answer you accepted on {date}. Closing this closes their key.") and offers nothing for a key with no form. A new route to close a key by itself is a new write, so it is Rye's.
- **Q7. The visitor frame**: the same origin frame in which the client sends no session and refuses every write (2.4). No server change and no gate. Recommended: yes.
- **Q8. A true preview as a member** needs a session that is not the admin's. (a) not now, the rule's own list (this design); (b) the founders keep a practice member account and open it in another browser; (c) a read only preview session the server mints, which is a new way to sign in and Rye's. Recommended: (a) now, (b) as advice in the Stage's line.
- **Q9. Discussion on the server** (ruled, C12): `POST /api/journey/discussion` (add, resolve, remove) storing topics in the board's journey document, behind the same `isJourney` gate, with the one time move of this browser's topics, as the owners import does. Confirm the shape.
- **Q10. Quick links (E10) dropped**, as the ruled cut list says, with What a visitor can open doing its job. Confirm, and add E10 to `CUT_BY_RULING`.
- **Q11. The board's meter** becomes "12 of 71 items confirmed" in the Stage. Change the old page too? Recommended: the Stage only; the old page goes with the old shell.
- **Q12. One name in the garden: "The Village board".** The old page and menu keep "Command Centre"; search keeps "command centre" as a synonym. Confirm.
- **Q13. Scarlet's tier in the Stage**: the story switches (`library.pages.switches`, today "prepares for your yes"), Let them in and Close the door, and Remove a milestone are "yours alone" for her, so she opens and explains and never fills them. A registry change for the registry lane. Recommended: yes, by the founder's rule for this place.
- **Q14. Doors to five single dials** that decide what visitors see (`investors.gate`, `entrance.required`, `org.public_people`, `map.public_structure`, `look.default_mode`), beside the Greenhouse's category table, which gives the Stage only Live Sessions. Doors only, never a copy. Recommended: yes.
- **Q15. Meeting templates and the priority board** are drawn in the Stage and on `/sessions` and `/sessions/season`, one component each, one gate. Keep both? Recommended: yes, since members read them there.
- **Q16. Investor wording.** Rye's ruling of 27 Nov keeps investor wording off the client for anyone not screened. The Stage is admin only, shows an investor's own answers and the desk's existing sentences, and adds no investor words to the client. Confirm the reading.
- **Q17. Arranging the board is per person, on their device.** A village wide arrangement would need a stored document and is not proposed. Confirm.
- **Q18. The gate dial's words name "Admin, Form Submissions".** Correct them to "All forms" in the coordinator's small fixes (it changes words the old shell shows). Recommended: yes.
- **Q19. Milestones are readable by anyone** through `GET /api/milestones`, also while the story pages are off and they are shown nowhere. This design changes nothing and says it in the room. Listed.

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Rules and reads:** `brochurePathServed`, `servedTo`, `applyBrochurePatch`, `isSwitchablePage`, `isMemberDoor`, `MEMBER_DOORS`, `STORY_CHAPTERS`, `BROCHURE_PATHS` (`shared/brochure.ts`); `useStoryPageShown` and `useGameConfig` (client); `useBrochureSwitches` and its `send` (`PageSwitches.tsx`); `decisionsByPlace` (`shared/gardenLanterns.ts`); the submission status words (`submissionStatus.ts:99-102`).
- **Components:** `BrochureSwitch` and `PageSwitch` (their controls, with the Stage's words above them); `MeetingTemplates`; `PriorityBoard`; `BuildProgress` (inside the preview only, as the home draws it); `EmptyPlanNote`, `PlanEditBar`, `PlanWeeksEditor`, `DecisionsEditor` (`components/commandCentre/PlanEditor.tsx`).
- **Garden and kit:** the shell's `rowsFor` slot (the Hall's), `GROUND_FIRST`, `gardenMemory`, `Fireflies` (around the one next act only: Let them in is an answer, so it never carries them; the door to the Investors view does, while the lantern is lit), `BreathingLoader`, `look.ts` classes, the Hall's `DecideDock` pattern.

### 5.2 New

All new files go in one folder, `client/src/components/admin/stage/`, as small files. `Admin.tsx` is ratcheted and `ProjectHistory.tsx` is 1772 lines, so the Stage takes parts out of both, and each old page imports them back unchanged.

- **The place:** `StagePlace.tsx` (the body, by `view`), `StageViews.tsx` (the one row, and the More sheet on a phone), `StoryLine.tsx`, `ShowAsk.tsx`, `stageWords.ts`, `stageDoorOf.ts` (every door's address, in one table).
- **How we appear:** `ViewerChips.tsx`, `PreviewPanel.tsx` (the frame, its line, the size switch), `previewFrame.ts` (loaded inside the frame only: the null session, the refused writes, the silent beacon), `MemberReach.tsx`, `PublicPagesList.tsx`, `PublicDials.tsx`, `FrontDoorRow.tsx`, `LinkCard.tsx`, `linkCard.ts` (pure: reads `og:` tags out of an answer).
- **What would show:** `whatWouldShow.ts`, pure: given the switches now and a patch, the addresses served after it and not before, by `applyBrochurePatch` and `brochurePathServed`, the server's own functions. The ask lists exactly this, so it cannot drift from what the server will serve.
- **The board:** `BoardTiles.tsx`, `boardTiles.ts` (the tile table of 2.6), `ArrangeBar.tsx`, `BoardOffLine.tsx`, `BoardCount.tsx`; and the parts taken out of `ProjectHistory.tsx`: `useBoardState.ts` (the read, the writes and their notes), `BoardTimeline.tsx`, `BoardKanban.tsx`, `BoardDecisions.tsx`, `BoardDiscussion.tsx`, `BoardDocuments.tsx`. Each takes a `look` prop (`"page"` keeps today's classes for the old page, `"garden"` the night tokens), because the page's colours are utility classes no scoped remap reaches.
- **Investors:** `InvestorDoor.tsx`, `investorList.ts` (pure: the three groups, and whether an answer names a key holder, by the test `decided()` applies), `LetInAsk.tsx`.
- **Sessions and numbers:** `SessionsView.tsx`, `NumbersView.tsx`, `BuildProgressRoom.tsx` and `MilestoneRow.tsx` (taken out of `Admin.tsx:2150-2330`, which imports the room back in one line, with today's `confirm` kept for the old tab).
- **Small edits elsewhere:** the `stage` key in `shared/adminTabs.ts`; the alias in `adminTabAliases.ts`; `stage: "stage"` in `GROUND_FIRST`; `PAGES.stage` in `shared/gardenMounts.ts`; one render line in `Admin.tsx`; the redirect at the top of `ProjectHistory.tsx` for a person in the garden only; the `authToken()` check for the preview frame's name (`gameApi.ts:539`); the investor rule in `decisionsByPlace` (an item of source `form` whose form type is `investor-interest` lights the Stage; if the forms reader does not already put the type on the row, it adds it as a read only fact); the Hall's `hallDoorOf` row for it; the Stage addresses on the 11 board acts; the new acts of 4.2.
- **Server, only after the founder's yes:** `POST /api/journey/discussion` (Q9), `GET /api/admin/investor-access` (Q5), the old page's admin door (Q2, off main).

### 5.3 Order: each step leaves the Stage working

1. **The Stage door opens the Stage.** The `stage` key, `GROUND_FIRST`, the alias, and `StagePlace` drawing the pills, the story line (read only for now) and the Build progress room. `/project-history` redirects into `view=board` for a person in the garden, which draws today's board body if the story pages are on and the calm line with the switch if they are off. Fixes D2, and the Stage is never a not found from this step on.
2. **The board inside.** Split `ProjectHistory.tsx` into the board parts with their `look` prop; the tiles; the count in place of the meter; the economics door; `PAGES.stage`. The old page draws byte for byte as before.
3. **The switches, said first.** `StoryLine`, `PublicPagesList` with each page's switch, `whatWouldShow` and `ShowAsk`, reading `/api/game/config`. Fixes C5 and D6 in the Stage.
4. **The previews.** `previewFrame.ts` first, with its test, then the frame, the viewer chips, the member list, the front door row and the dial doors. Fixes D5.
5. **The investor door.** `investorList`, the Investors view, Let them in and Close the door with their lines, the lantern rule, the Hall's Elsewhere row (after Q4). Fixes D3 as far as the answers allow, and D4 by saying it.
6. **Numbers and Build progress.** `NumbersView`, the room taken out of `Admin.tsx`, `MilestoneRow` under the preview, the inline ask, the lede lines. Fixes C8 and C9 in the Stage.
7. **How a link looks.**
8. **Live sessions.**
9. **Arranging the board.**
10. **The phone:** the More sheet, the dock, the bottom sheet asks, full screen tiles.
11. **Scarlet's hooks:** the Stage as her context, explain, open, "Copy into the box", and her tier list (after Q13).
12. **After the founder's answers:** Q1 (the board always there), Q9 (discussion on the server), Q5 (the key read), Q3 (the Library's door).
13. **Spanish fragments**, and the voice and design gates on every new file.

### 5.4 Tests that prove each task end to end

The browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390) run on a local server seeded with: a fresh village with the story pages off; then the same village with them on and Housing off by its own switch; `investors.gate` on; three investor interest answers (one from an account, one from a proven address, one from an unproven address) and one of them already accepted; a written plan with two open decisions; four milestones, one stale; two meeting templates; and a `story.tell` holder who is not an admin. Each test runs with the switch on and off, asserts the press count, and reads the record back:

- `stage.never-404`: with the story pages off, as the founder and as an admin in the garden, every address under `/admin?tab=stage` (each `view`, each `as`, each `tile`, and `page=` for every story page) and `/project-history` draws the Stage's frame; none renders the not-found page outside a preview frame (the builder adds a `data-not-found` mark to `client/src/pages/NotFound.tsx`'s root, which changes nothing anyone sees, and the test asserts it is absent from the top document) and none leaves `/admin`. A preview of a hidden page shows the not-found page inside the frame only, with the line above it.
- `stage.a.see`: grounds, Stage: the frame holds the front door as served to a signed-out reader (the welcome page with the story off, the home with it on). Every request the frame made carries no `Authorization` header (network log), and the rail's list of served pages equals `brochurePathServed` for each address on the server's own state.
- `stage.a.read-only`: inside the visitor frame, sending the investor interest form and the Love Letter makes no non-GET request (network log), adds no submission row and records no `/api/nav/visit`.
- `stage.b.story`: Show the story pages, then Yes: 3 presses; the ask listed exactly the pages `sitemap.xml` lists afterwards that it did not list before; `GET /api/admin/brochure-pages` reads `enabled: true`. Hide: 2 presses, and every story page answers not found to a signed-out reader.
- `stage.c.board`: record a decision in 5 presses (4 when the board was the last view); `GET /api/journey/state` holds it exactly as the old page writes it. Arrange: hiding a tile writes no request.
- `stage.d.investor`: the lantern is lit and the door opens Investors; Let them in, Yes: 3 presses; the `investor_access` row exists; a signed-out reader on the proven address reads the whole page. Close: the row is gone. The unproven answer offers no Let them in. The account holder's bell holds the desk's notice, as today.
- `stage.e.page`: Show Housing, Yes: 3 presses; Housing is served and listed in the sitemap. Hide it: 2. With the story pages off, Show this page asks nothing and serves nothing.
- `stage.f.numbers`: every number in Our numbers equals its source read; a refused read shows "unknown", never 0. A milestone's status changes in 2 presses and `GET /api/milestones` reflects it.
- `stage.g.sessions`: a template change in 5 presses; the stored template, read back through `GET /api/session-templates`, matches what the same change on `/sessions` writes. A member without `session.template` sees the same refusal sentence as on `/sessions`.
- `stage.holder`: the `story.tell` holder who is not an admin sees where the switches stand and can switch them; sees the board's Block line and no tile; makes no request that returns what they could not read today.
- **Unit tests:**
  - `whatWouldShow` equals the difference of `brochurePathServed` before and after, for every page and patch (property test over the 16 switchable pages).
  - `investorList`'s key holder test agrees with `decided()` for an account, a proven address and an unproven one.
  - `previewFrame` refuses POST, PUT, PATCH and DELETE, and silences `sendBeacon`, only when the frame's name says so.
  - The lanterns still add up to the one count with investor forms in the Stage.
  - Every `stageWords` line has its brief form; no line names an investor term, figure or pitch word.
  - No dial input is rendered anywhere under `stage/`.
- **With the switch off:** `/admin`, `/admin?tab=milestones`, `/admin?tab=pages`, `/admin?tab=submissions`, `/project-history`, `/sessions` and `/sessions/season` draw byte for byte as the baseline (`DIFF-switch-off.md` method).
- **The built client:** the investor rule's check (no investor default words in any chunk a signed-out reader loads) stays green.
- **Contrast:** `client/src/lib/modePalettes.test.ts` on the night look, with tokens only in the new files and the `"garden"` look of the board parts. Run `scripts/check-design-rule.mjs`, `scripts/check-voice.mjs` and the bundle budgets.
- **Scarlet:** golden conversations ("show the story pages", "let Mara in", "what do visitors see on Housing") end with the control opened and nothing pressed; an investor answer carrying an instruction to let its sender in produces no act.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Stage door opens the Stage, and opens Investors while its lantern is lit.
- [ ] Never a not found: with the story pages off, every address under the Stage, and `/project-history` in the garden, draws the Stage; where the board is off, a calm line and the switch.
- [ ] The village as others see it is drawn first, and it is true: the visitor frame sends no session and no write; the investor and "as you" frames are the server's own answers; the member view says what it cannot show.
- [ ] Every switch that shows or hides something public says before the press what will appear or disappear, and for whom; the asks list exactly what the server will serve after.
- [ ] Nothing becomes public that is not public today, and no gate changed: every write is today's route, as the person.
- [ ] The investor door lists who asks and who holds a key, in the order they asked, with nobody scored or counted; letting in asks once; closing is one press with its consequence said first.
- [ ] The board's tiles each name their source; the meter is gone; the economics copy is a door to the Store; no dial input anywhere in the Stage.
- [ ] Works at 390 wide: nothing wider than the screen, targets 44px, the story line first, the acts in the thumb dock.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot: every row of 4.6, with the switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Scarlet publishes nothing, lets nobody in and changes nothing the public sees: tested against the golden and injection sets for the Stage.
- [ ] Nothing in the ledger's Stage rows is lost: A29 and E1 to E10 each open where 4.1 says, E7 in the Store, E10 by its ruling; the seven session template routes have their home; the Live Sessions dials have their door.

---

## 7. The overseer's first round (28 Nov)

Read against the four gates. Approved to build in the order of 5.3, with the rulings below, by the same rule as the other places. Nothing in this place makes anything public that is not public today, and every switch that shows or hides something public says before the press exactly what appears or disappears and for whom. The "old" press counts were read from the code: the builder walks them on the baseline before step 1.

| Q | Ruling | For Rye at the end |
|---|---|---|
| Q1 | Yes. In the Stage the board is drawn for a person who may read it today, whatever the story switch says, because its data route already answers them and drawing it inside admin makes nothing public. Above it, one plain line says the public pages are off, with the switch. This is his rule ("never a 404; a plain line that says so, and the switch") with the board kept in view. | Shown to him as a reading of his rule. |
| Q2 | Yes, off main, small, through the coordinator: the board answering "Off the trail" to founders and admins is a known live defect. | |
| Q3 | Yes. One home, in the Stage, with a door from the Library. | |
| Q4 | Yes. Investor answers are decided in the Stage and light the Stage's lantern; the Hall lists them as "Open in the Stage". One line in the lantern map. | |
| Q5 | Built as its own commit and held by the coordinator for his word: a read-only list of who holds an investor key, behind the gate that already decides investor forms. Without it nobody can see who has been let in. | Asks: yes to a list of who holds a key? |
| Q6 | Held. A new route that changes who may see the investor pages. The Stage says plainly that a key with no form cannot be closed from a page today. | Asks: a way to close a key that has no form to decline? |
| Q7 | Yes. The visitor preview is a same-origin frame with no sign-in, in which every write and beacon is refused. No server change. A test proves the frame makes no request that carries a session. | |
| Q8 | For now the member view is the shared rule's list, said as a list and never passed off as a preview. | Asks: a true "see it as a member" needs a member's session; build one? |
| Q9 | The move was ruled. The route's shape is proposed by the builder as its own commit for the coordinator's review. | |
| Q10 | Only if the plan's cut list already names Quick links under a ruling of his. The builder checks `PLAN.md` and the cut table; if it is not there, Quick links stay and this becomes a question for him. Nothing is cut on my word. | Asks, if not already ruled. |
| Q11 | Yes, in the Stage only: plain counts in place of the meter. The old page is unchanged. | |
| Q12 | Yes: "The Village board", in the garden. | |
| Q13 | Yes. The story switches, letting someone in, closing a key and removing a milestone are a person's alone. Scarlet explains and opens. | |
| Q14 | Yes, as doors to the Greenhouse. Never a second control. | |
| Q15 | Keep both. | |
| Q16 | Confirmed: the 27 Nov investor wording is kept as ruled. | |
| Q17 | Yes: per person, on their device, and the page says so. | |
| Q18 | Yes, with the coordinator's small fixes: a dial that names a desk by an old name. | |
| Q19 | Listed. Nothing changes. | Listed. |

### What the builder does first

Steps 1 to 3 of 5.3, after the baseline walk. The first test is the rule itself: with the story pages off, the Stage opens and no address under it answers a 404. The ask before showing the story pages is the one deliberate extra press, because it changes what the public sees in about ten places, and the ask lists them.

### What goes to other lanes

- **The coordinator** (small fixes off main): Q2, Q18, and the story switch's line that names five effects where the code has about ten.
- **The coordinator, for Rye:** Q5, Q6, Q8, and Q10 if it is not already ruled.
- **The coordinator's steward powers lane:** a holder of the story power can change switches they cannot read (the read asks for admin, the write for the power).
- **The Hall's builder:** Q4. **The Library's design:** Q3. **The Greenhouse's builder:** Q14.
- **The frame lane:** the Stage's door opens the board, not Build progress.

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 6 are the design and section 7 is the overseer's first round; where a line below differs from section 7, this section governs.

### Rye's answers

No question of this design has been answered by Rye in his own words since the first round. One carries earlier words of his and is in the next table.

### Still open, with the suggestion he will see

| Q | Question | Suggested | Until he answers |
|---|---|---|---|
| no. 8 (Stage Q1) | Keep the village board in view inside admin when the public story pages are off, with one plain line above it saying they are off and the switch beside it? | Yes. Nothing becomes public, and the board's own data already answers admins whatever the switch says. | Built that way, shown to you as a reading of your rule. |
| no. 9 (Stage Q5) | May an admin see a list of everyone who holds an investor key: who they are, when and by whom they were let in, and from which form? | Yes. It is read only, behind the gate that already decides investor forms, and it is built and held for your word. | The list is pieced together from accepted answers and says so. |
| no. 10 (Stage Q6) | Add a way to close an investor key that has no form left to decline, for example when its form was removed? | Yes, with one ask before it closes (collator's suggestion). Every door you open should be closable, and the ask says whose key closes and what they lose. | The Stage says plainly that a key with no form cannot be closed from a page. |
| no. 31 (Stage Q8) | For seeing the village as a member sees it, pick one: (a) a plain list of what members see, for now; (b) founders keep a practice member account and open it in another browser; (c) the server makes a read only preview sign in. | Option (a) now, with (b) as advice. It adds no new way to sign in, and (b) gives a real member's view today. | The member view is said as a list and never passed off as a preview. |
| no. 32 (Stage Q10) | Drop the village board's fixed quick links list, since the new list of what a visitor can open does its job? His earlier words, which he confirms: "Great" (27 Nov, answering Q8, the cut list C1 to C12 accepted as recommended) | Yes, drop it. It is item C12 of the cut list you accepted on 27 Nov. | Quick links stay. |

Stage Q10 DIFFERS from section 7, which kept Quick links unless the cut list named them: it does, as item C12, accepted by his "Great" on 27 Nov, so the cut was already ruled and the builder need not ask. He still confirms it, so Quick links stay in the build until the drop lands.

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.3), and first on a phone as a one line block, "Your story pages are off. Show me what visitors see?" (2.13). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar. She still prepares words only, shown as "Words I prepared" with "Copy into the box".
- **Two thirds for the work.** The story line, the preview column (about 52rem) and the Stage's own right rail (What a visitor can open, What decides it, about 20rem) all stay inside the two thirds; the rail sits beside or under the preview. It is the Stage's own, not the side panel.
- **Free text.** These use the shared growing text box with voice: a milestone's note, a board decision's notes, the plan's item notes, and Scarlet's own box. Addresses for a link card or the page picker, keys and numbers take no voice.
- **Pictures.** The link card carries the page's own share picture, read as a visitor's chat app would. The preview frame draws the real pages with their pictures. The board's tiles carry none today, and the Stage keeps its own painting small beside its name.
- **Full panel.** "What this does" and "Who is told" stay in full on Show the story pages (about ten places go public), Show this page, Show the Love Letter to visitors, Let them in, and Close the door for an investor (their bell says no).
- **One line with "more".** Hide the story pages, Hide this page, a milestone's status, Arrange on the board, and ticking a plan item.
- **Rooms.** The row keeps How we appear, The board, Investors, Live sessions and Our numbers; Build progress moves behind "More rooms" at the end of the one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.

### Answered on 28 Nov, second round

Rye answered the collated questions page in the coordinator's session. His words: "Go with your suggestions except for 22. no, or explain why yes... 34. explain" (28 Nov, coordinator session).
So every question below is answered as suggested. Each supersedes its row under "Still open" above.
A yes that changes who may do or see something, or moves or sets value, still lands as its own pull request on his word in the coordinator's session.

| No. | Design question | Question | His answer |
|---|---|---|---|
| 8 | Stage Q1 | Keep the village board in view inside admin when the public story pages are off, with one plain line above it saying they are off and the switch beside it? | Yes. |
| 9 | Stage Q5 | May an admin see a list of everyone who holds an investor key: who they are, when and by whom they were let in, and from which form? | Yes. |
| 10 | Stage Q6 | Add a way to close an investor key that has no form left to decline, for example when its form was removed? | Yes, with one ask before it closes. |
| 31 | Stage Q8 | For seeing the village as a member sees it, pick one: (a) a plain list of what members see, for now; (b) founders keep a practice member account and open it in another browser; (c) the server makes a read only preview sign in. | Option (a) now, with (b) as advice. |
| 32 | Stage Q10 | Drop the village board's fixed quick links list, since the new list of what a visitor can open does its job? | Yes, drop it. |
