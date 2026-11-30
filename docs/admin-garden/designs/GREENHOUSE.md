# The Greenhouse: every game control, as one place

Design only. Written 28 Nov 2026 from `wt-garden-whole` (read only; its checkout is `wt/garden-whole-2` at `6c8205da`, one merge past the `b23072f3` the Hall was read at), against `docs/DESIGN_RULE.md`, `lanes\VOICE.md` (version 3), `PLAN.md` sections 3, 6, 7 and 10, `WEAVE.md` and `WEAVE.csv`, `lanes\frame-scarlet\WALK-LIST.md` and `ROUTE-HOMES.md`, `lanes\PARITY-LEDGER-195.md`, the end-test baseline (`end-test\FINDINGS.md`) and the mounted garden's findings (`end-test\FINDINGS-garden-a79324b.md`). It follows `design\HALL.md` in shape and in its rules.

Rules this design keeps: no permission changes and no new server gates; no dial changes its key or its stored value; every write goes through the route it goes through today, as the person; a change that binds the village says so before the press; nothing is scored, ranked or counted about a person; with `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: one step is one press or one typed entry. Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` Home with the rail in view. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds.

How the dials were counted: by loading `shared/gameVariables.ts` and `shared/modules.ts` with `npx tsx` from a scratch folder (nothing written in the tree). The brief and `docs/VARIABLES.md` say 375; that is main's count, and the walk list measured 375 at `5cc20477`. **This tree has 387**: 357 written out and 30 generated (12 stage multipliers, 1 quest threshold, 16 stage openings, 1 language switch). Of the 387, **222 are owned by a module** (`modulesOwning`, `shared/modules.ts:2384-2391`) and **165 are owned by none**. Every number below is from that load, and the tests in 5.4 read the count from `VARIABLES_BY_KEY` on the day they run, never from this page.

---

## 1. Today, honestly

### 1.1 Every surface where something the village runs is switched, tuned or set

| # | Surface | Address | Who uses it | What is decided there | Code |
|---|---|---|---|---|---|
| S1 | Game Mechanics (the variables tab) | `/admin?tab=variables`, deep link `&variable=<key>` | admins (the list read is `isAdmin` only, `server/index.ts:19695`) | the 165 dials no module owns: type a value, Reset to the platform default, Save on the bar | `client/src/components/admin/VariablesTab.tsx:79-386`, mounted `pages/Admin.tsx:7863`; save bar `components/SaveBar.tsx`; write `PUT /api/admin/variables/:key` (`server/index.ts:20033`) through `writeDial` (`server/lib/dialWrite.ts:78-237`) |
| S2 | The public shelf of modules | `/modules` | everyone reads; the lede "Turn on the ones your village wants." shows to a viewer who may switch (`pages/Modules.tsx:191-195`) | nothing on the shelf itself: each tile is one link (`components/modules/ModuleCard.tsx:77-78`); plan basket and starter sets | `pages/Modules.tsx` (261 lines), read `GET /api/modules/catalog` (`server/routes/moduleLibrary.ts:149-221`) |
| S3 | One module's page | `/modules/:id` | visitors and members read; admins and `module.switch` holders switch | the turn on door ("Turn on", "Turn on all {n}", "Propose to turn on"), menu name and place, consent card for money modules | `pages/ModuleDetail.tsx:257-301`, `components/modules/TurnOnAction.tsx`, `switchDoor.ts:53-70`, `switchModules.ts:45-132`, `ConsentCard.tsx:36-76` |
| S4 | The steward panel on that page | `/modules/:id`, below the page's text | stewards (admins; `module.switch` holders after launch) | the four rungs Off, Preview, Members, Everyone; go live; clear examples; card image; Settings and Details | `components/admin/ModuleStewardPanel.tsx:242-471` (returns nothing for a core module, line 227) |
| S5 | A module's settings | `/modules/:id`, steward panel, "Settings" | as S4, and `dial.set` for the dial writes | the 222 owned dials, one by one or by the bar; each module's structural editor (`CONFIG_PANELS`: forum, tools, crowdpool, resources, automation, saberra, rites, protocols, hidden-map); the Hypha panel | `components/admin/ModuleSettingsSection.tsx` (590 lines; panels 97-113, save 252-318, bar 587); structural config `PUT /api/admin/modules/:id/config` (`server/index.ts:8979`) |
| S6 | The mint | `/admin/mint` | admins and `token.mint` holders (others get the not-found page, `FINDINGS.md`) | the 7 dials of "The Mint" (saved when a box loses focus, no bar); economy rules; supply; the settlement preview | `pages/Mint.tsx` (645 lines; dials 164-237, 499-584; Hypha space 323-382) |
| S7 | How we work: the game mechanics | `/governance/how#game-mechanics` (`/game-mechanics` redirects) | members | stage changes to open-ring dials, write a proposal, support, sponsor, open the village vote, Hypha route out; admins apply, verify, adopt, withdraw | `pages/Governance.tsx:681-704`, `pages/GameMechanics.tsx` (1383 lines; folds 815-1299, basket 1303-1374) |
| S8 | A member's dial suggestion | `/modules/:id`, for members once the module is on | members | files a one-dial proposal | `components/modules/SuggestDial.tsx:101,222` |
| S9 | Seasons | `/admin?tab=season` | admins; the write carries `dial.set` (`server/lib/operatorRoutes.ts:153`) | seasons (name, theme, dates, focus, goals, plan window), the rhythm, the timezone | `SeasonTab`, `pages/Admin.tsx:6589-6745`; `GET`/`PUT /api/admin/seasons` (`server/routes/seasons.ts:96,109-150`) |
| S10 | Season shapes | `/admin?tab=seasons-patterns` | admins; writes carry `dial.set` | shapes, what a season carries, turn the season, read the season | `SeasonPatternsTab`, `pages/Admin.tsx:2921-3126`; routes `server/index.ts:25229-25324` |
| S11 | Quests (admin side) | `/admin?tab=quests-admin` | admins; route power `quest.approve` | post, edit, open or close, keep an example, mark as examples, delete, needs it serves, step needs, safety | `components/admin/QuestsTab.tsx:35-512`; `server/routes/quests.ts:753-1114`, `questSteps.ts:265` |
| S12 | Quest controls on member pages | `/quests` (link a quest to a thread), `/quests/:id` (need tags) | admins | one control each | `pages/Quests.tsx`, `pages/QuestDetail.tsx:78`; `PUT /api/admin/quests/:id/thread` |
| S13 | Places: circles and the map's words | `/admin?tab=circles-map` | admins (`org.declare`, `map.publish`) | circles, role to circle, the concierge and contact logs | `CirclesMapTab`, `pages/Admin.tsx:3128-3316` |
| S14 | Where the land is | `/admin?tab=land` | `map.publish` | the land, its picture from above, its outline | `components/admin/LandTab.tsx`; `server/routes/land.ts:287-662` |
| S15 | Housing and reservations | `/admin?tab=housing` | `map.publish` | a home's availability, a reservation, a kind of home | the housing tab; `PUT /api/housing/*` |
| S16 | The map editor | `/map` | admins and map hands | draft, publish, restore, masterplan | `pages/LivingMap.tsx`; `server/routes/mapScene.ts:210-450` |
| S17 | Place photographs | `/places#reports`, `/places/:key` | holders of `map.curatePhotos` | answer a photo report, hide, restore, delete, choose the main photo | `pages/Places.tsx:140-151,238-242`, `components/places/PhotoReportsPanel.tsx`; `server/routes/places.ts:302-635` |
| S18 | Season places | `/season-places/circles` | deciders | admit or decline a season place, a circle's crew and berths | `pages/SeasonCircles.tsx` |
| S19 | The network | `/network` | members read; admins (`canManage: !!admin`, `server/index.ts:12960`) | publish, open or close, add, sync, resume and remove peers | `pages/Network.tsx` (328 lines; 103-109, 163, 212, 300, 309) |
| S20 | What this village is for | `/admin?tab=needs-admin` | `map.publish` | the needs taken on, retired, linked | the needs tab |
| S21 | Each module's own admin tab | `/admin?tab=tools-admin`, `library-admin`, `badges-admin`, `stays-admin`, `exchange-admin`, `crowdpool-admin`, `calls-admin`, `intents-admin`, `health-admin` | admins and each tab's power (WALK-LIST 496-585) | each module's own records | rail entries filtered by `TAB_MODULE` (`shared/adminTabModules.ts:25-68`) |
| S22 | The setup wizard's Numbers and Map steps | `/admin?tab=setup` | admins | nothing of their own: Numbers opens the settings tab, which holds dues and land figures, never a dial (`pages/Admin.tsx:7103-7112`) | ledger F28, F31 |
| S23 | The Greenhouse in the garden today | the Greenhouse door on the grounds | admins in the garden | nothing of its own: the door leaves the garden for `/modules` | `gardenMount/AdminGardenShell.tsx:108-122`, `groundTabs.ts:78-80`, `pages/Admin.tsx:7747-7748` |

### 1.2 The seven tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) See what runs and what is off | rail "Module Library" opens the public `/modules` shelf; each tile carries "Always on", "On in this village" or nothing | 1 (and Admin is left behind) | Greenhouse: leaves the garden for `/modules` (D1); the lantern is dark and says nothing | 1, outside the garden, no way back but the browser |
| (b) Turn a module on for members | Module Library, its tile, "Turn on" (lands in preview), "Members only" on the go live card | 4 (3 by the "Members" rung of the steward panel, after a long scroll) | the same pages, outside the garden | 4 |
| (b) The same with a menu entry, or a money module | + "Turn on" in the menu step; money adds the tick and "Turn on" in the consent card | 5; money 6 to 7 | | 5; 6 to 7 |
| (b) Turn a module off | Module Library, its tile, "Off" | 3 | | 3 |
| (b) After launch, without the power | Module Library, its tile, "Propose to turn on", type why, "Send the proposal" | 5 | | 5 |
| (b) See what that changed for members | nothing says it before the press; after, `ModuleHistoryStrip` on the module's page | none before | | none before |
| (c) Change one dial no module owns | Game Mechanics, type in search, type the value, Save | 4 | Greenhouse leaves (D1); the working path is Ctrl K, type, pick (lands on the dial), type the value, Save | 5 |
| (c) Change one dial a module owns (222 of them) | Game Mechanics search finds nothing (D2); the working path is Module Library, its tile, "Settings", type the value, Save, if you know which module | 5, after a dead end | Ctrl K lands on Game Mechanics, where the dial is not drawn (D4) | dead end; then 5 outside the garden |
| (c) Change one dial a core module owns (40 of them) | no page draws an editor for it (D3) | dead end | | dead end |
| (c) Change one that binds the village | as above; nothing on the card says it binds | 4 | | 5 |
| (d) Change a dial the village holds | Game Mechanics: search, value, Save, and the bar shows the refusal with no door (D5); then the Govern menu, Game Mechanics, open The Dials, search, value, "Write the proposal", title, why, "Open the proposal" | 4 to the dead end, then 9 (13 in all) | the same, outside the garden | 9, outside |
| (d) Then open its vote, once supported | "Open the village vote", the browser's confirm | +2 | | +2 |
| (e) Edit a protocol | Module Library, Protocols, "Settings", edit, save | 5 | | 5, outside |
| (e) Sync with Sera now | Module Library, Organisational Memory, "Sync now" (the board is open on the page) | 3 | | 3, outside |
| (e) Refresh from Hypha | Module Library, Hypha Bridge, "Settings", "Refresh" | 4 | | 4, outside |
| (e) Add a peer village | the member menu, Village Network, type the address, add | 4 | | 4, outside |
| (e) Answer a photo report | the member menu, Places, the reports view, hide or keep | 4 | | 4, outside |
| (f) Queue the next season | Season, "Queue the next season" (dates come from the rhythm), type its name, Save | 4 | Ctrl K to Season (3), then the same 3 | 6 |
| (f) See the moons | no admin page shows the moons of the Game; Moon 1 is counted from `village.first_moon_at`, a dial | none | | none |
| (g) See which dials changed, by whom and when | no admin page; the Govern menu, Game Mechanics, open "Amendment History" | 3 | | 3, outside |
| (g) Put one back | no control anywhere; Game Mechanics, search, type the old value, Save | +4 (7 in all, and a dead end for an owned dial) | | +5 |

### 1.3 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. The Greenhouse door leaves the garden.** The door opens the first Greenhouse row in menu order (`groundTabs.ts:78-80`), which is `modules` (`adminNavGroups.ts:121`). `?tab=modules` is "a door, not a tab, since 2026-10-09" (`adminNavGroups.ts:118-120`) and redirects to `/modules` (`pages/Admin.tsx:7747-7748`, `LEAVES_ADMIN` at `shared/gardenMounts.ts:41`). The garden's own seventeen Greenhouse tabs are behind a door that never opens them. The lantern has no number: only the Hall gets one (`AdminGardenShell.tsx:111-118`).
- **D2. Game Mechanics hides 222 of the 387 dials and cannot find them.** It drops every dial a module owns (`VariablesTab.tsx:199`). Its search runs over what is left, so "vote" finds 3 of the 45 dials that mention it, and "gratitude" finds 2 of 26. Its empty answer then suggests the very word that failed: `Nothing matches "gratitude". Try one word, or part of a key like "gratitude" or "quest".` (`VariablesTab.tsx:277`). Its match line divides by all 387 while listing 165 (`VariablesTab.tsx:278`). The whole Governance category (56 dials, the voting rules among them) lives on the Governance module's page.
- **D3. Forty dials have no editor on any page.** They are owned only by core modules (Gratitude, Stages and Roles, Quests), so Game Mechanics drops them, and the steward panel draws nothing for a core module (`ModuleStewardPanel.tsx:227`). They include `cycle.mode` (constitutional), `gratitude.pool_per_cycle`, `gratitude.pool_token`, every stage multiplier and every stage opening (`progression.unlock.*`). The Cycle Close tab tells the admin it is "Set by gratitude.pool_per_cycle, on its module card" (`pages/Admin.tsx:6220`), a raw key and a card that has no settings. Today they change only by a proposal on `/governance/how`.
- **D4. Ctrl K sends every dial to Game Mechanics.** Every dial entry's address is `/admin?tab=variables&variable=<key>` (`shared/adminSearch.ts:295`). For the 222 owned dials the element is not on that tab, the scroll finds nothing (`VariablesTab.tsx:126-127`) and the page opens at its top with no word said.
- **D5. A refused save has no way forward.** The server answers a held dial with `proposeInstead: true` (`dialWrite.ts:123,137,142`, the launch lock at 141-143, the weight lock at 147-149) and its sentence says "Raise it as a proposal". The tab shows that sentence in the bar's failure list and offers nothing: only `switchModules.ts:37,64` reads `proposeInstead`, for module switches.
- **D6. A holder of "Turn the village's own dials" who is not an admin can write and cannot read.** `writeDial` asks `mayAct("dial.set")` (`server/index.ts:3476`); the list asks `isAdmin` only (`server/index.ts:19695`, not in `ROUTE_POWERS`). Every page that edits dials loads through that list, so none opens to them.
- **D7. Sera's "Back to admin" loops.** It links `/admin?tab=modules&module=saberra` (`ModuleStewardPanel.tsx:258-262`), which `legacyModulesTabTarget` sends back to `/modules/saberra` (`shared/moduleSetupLink.ts:66-78`).
- **D8. The record of module switches has no admin reader.** `GET /api/admin/modules/:id/events` (`server/index.ts:15226-15243`, last 100 rows with full names) has no client caller (ROUTE-HOMES, Greenhouse).

Duplicates:

- **U1. Dials are edited in five places, three ways.** Game Mechanics (165, by the bar), each module's settings (222, one at a time or by the bar), `/admin/mint` (the 7 dials of "The Mint", saved when the box loses focus, and also listed in Game Mechanics), `/governance/how` (staged into a proposal), and the helper's apply (`adminHelperApi.ts:96-109`). Each calls the same `PUT /api/admin/variables/:key`.
- **U2. One module's switch is drawn three times on one page.** The turn on door (`TurnOnAction`), the four rungs in the steward panel, and the go live card (`GoLiveCard.tsx:121-154`), which writes the same lifecycle.
- **U3. "Settings" names three different things.** The settings tab (dues and land figures, a separate `settings` document with no change record, `server/index.ts:18023-18028`), a module's Settings, and Game Mechanics. The wizard's Numbers step opens the first, which holds no dial.
- **U4. The history of changes is in two places, neither in Admin.** Dials: "Amendment History" on `/governance/how` (`GameMechanics.tsx:1272-1299`, `GET /api/game/mechanics/history`). Switches: the strip on each module's page (`ModuleHistoryStrip`).

Confusing spots:

- **C1. Nothing says a dial binds before the press.** Game Mechanics shows neither the ring ("founder held") nor the timing ("takes effect at the next cycle close"), though the list read sends both (`server/index.ts:19717-19718`). The module card shows both (`ModuleSettingsSection.tsx:434,459`). The launch lock is said only in the refusal after Save.
- **C2. The mint's lede says every change waits for the next moon** (`Mint.tsx:304-306`), while its dials apply at once (`Mint.tsx:579-582`).
- **C3. Seasons: "Remove" has no ask** (`pages/Admin.tsx:6685`), and saving the seasons can move the seats whose term ends with a season (`server/routes/seasons.ts:132`), which the tab never says before Save.
- **C4. Switch consequences are hints on a hover.** The rungs carry `title` hints (`ModuleStewardPanel.tsx:292`); what members gain or lose is not said in words before the press.
- **C5. The tabs are light, inside a night frame.** Game Mechanics, the module card and the steward panel draw in gray utilities (`text-gray-900`, `bg-white`), which the frame's remap carries.
- **C6. Moons are nowhere an admin looks.** The season tab sets seasons; the moon is derived from the real sky (`shared/moonRhythm.ts:1-23`); the moon rhythm (send hour, walkthrough day) is edited by a `cash.pay` holder inside the cash payouts tab (`CashPayoutsTab.tsx:97,526`, `RhythmEditor.tsx`).

---

## 2. The Greenhouse, redesigned as one progression

### 2.1 The shape

Every game control walks the same four beats:

1. **What runs.** The shelf: every module as a living thing, with its state in words. The season beside it.
2. **What it changes.** Each switch and each dial says, in plain words, what it changes for members, shown before any press.
3. **Who may change it, and how.** Each says who holds the pen now and its path by the village's vote, and says it before the press when the change binds.
4. **Your press, and its record.** The control's own route, as you. Then one line saying what is now true, an Undo where the server allows it, and the change in the record with who and when.

The Greenhouse copies no control. A dial has one card, used everywhere it is shown. A module's tools are its own components, moved into small files where they are inline today, with their behaviour unchanged.

### 2.2 Where the Greenhouse lives

- **One address in the garden: `/admin?tab=greenhouse`**, a new key in `shared/adminTabs.ts` with `place: "greenhouse"`, not listed in `adminNavGroups.ts`, so the old rail never shows it. Views by query: `view=shelf` (the default), `view=dials`, `view=season`, `view=changes`; one module by `module=<id>`; one dial by `dial=<key>`; a kind of dial by `kind=<category>`.
- **The Greenhouse door opens it first.** `groundTabs.ts` gains `GROUND_FIRST: { greenhouse: "greenhouse" }` beside the Hall's entry, read before `firstOnGround`. This fixes D1.
- **Old addresses land in it, in the garden only.** For a person in the garden (`useInGarden`): `?tab=modules` opens `view=shelf` (with `&module=saberra` it opens that module, which also fixes D7 in the garden); `?tab=variables` opens `view=dials`, and `&variable=<key>` opens that dial's card, owned or not (fixes D4 in the garden); `/modules/:id` keeps its public page and gains one door for a steward, "Open in the Greenhouse". With the switch off every one of them behaves exactly as today.
- **The rooms keep their keys.** `season`, `seasons-patterns`, `quests-admin`, `needs-admin`, `circles-map`, `land`, `housing` and the nine module tabs open inside the Greenhouse as rooms, unchanged.

### 2.3 Arrival (desktop, 1280)

The frame is unchanged: Admin's header, the status band, Scarlet docked at the right.

Inside the place, top to bottom:

1. **The place line (shell).** The person's own name for the place (default "The Greenhouse") as h2, with "What the village runs" under it (`components/admin/garden/places.ts:39`), and the door "The grounds".
2. **One row of the Greenhouse's pages.** 44px pills that replace the shell's generic row for this place, through the `rowsFor(place)` slot the Hall adds. **Shelf**, **Dials**, **Season**, **Changes**, then a thin rule and the rooms: **Quests**, **Season shapes**, **What this village is for**, **Circles and map**, **Where the land is**, **Housing**. Module tabs are not in the row: they open from their module (2.4). The pill you are on is lit gold edged.
3. **A two column body.** A left rail of about 18rem that stays as you scroll, and a reading column of at most 48rem.

   The left rail holds:
   - **Find a dial**: one field that takes a word, a key or a plain question (2.6). Typing opens the Dials view with the answers; Enter is not needed.
   - **The season card**: this season's name and its last day, the moon tonight as `MoonPhase` for the date with its name, and "Queue the next season" when none is queued (2.10).
   - **Waiting on the village**: dial changes proposed and not yet decided, each by its dial's name, with the door to the proposal. Shown only when there is one.

   The reading column, on the Shelf view, holds:
   - The page heading **What the village runs**, and the lede.
   - **The count line**, about modules, never about people: "14 running. 3 in preview. 22 resting." (`brief`: "14 on. 3 preview. 22 off.")
   - **The Next card** (`CARD_FEATURED`, the one gold edged panel), drawn only when the village has a real next act here, chosen in this order: a module in preview whose setup is complete (its go live choice), then a module on whose required answers are missing (the first of `setupNeeds`), then a passed dial change waiting to be applied. Fireflies sit around its door. With none of these, there is no Next card and nothing glows.
   - **The shelf, in four rows**, each an `H2` with one line under it. A row with nothing in it is not drawn:
     1. **Running.** Core modules and modules on for members or for everyone.
     2. **In preview.** On for the people who run the village only.
     3. **Needs answers first.** Off, and a required setup answer is missing (`setup: "required"` and not `ready`). This is the row drawn under scaffolding: the Greenhouse's own scaffold sprite (`gardenSpriteUrl("greenhouse", true)`, `shared/gardenArt.ts:47`) sits behind the row's heading once, never behind text.
     4. **Resting.** Built and ready, and off.

   Each tile shows the module's own card art (or the platform art), its name, its state in words, and one line: what it is for (`promise`). A tile is a link; it opens the module (2.4) in place. Tiles keep the order of `MODULES` inside each row, so no row reads as a ranking.

Why this order:

- **The Next card answers "what should I do here"** without a press, and only when the answer is real.
- **Running comes first** because a founder's first question about a village is what it is playing now.
- **Needs answers first sits above Resting** because those are the modules someone already chose and has not finished.

### 2.4 One module: the leaf

Pressing a tile opens `?tab=greenhouse&module=<id>` in the reading column, with the shelf still in the rail as a short list of names (the one you are on gold edged). Top to bottom, every leaf has the same anatomy:

1. **What it is.** Name, state chip, `promise`, and "What it does" (the module's own text from the catalog).
2. **The switch.** "Who can see it", the four rungs **Off**, **Preview**, **Members**, **Everyone**, each 44px, the current one lit. A core module shows "Always on. The Game needs it." in place of the rungs. Rungs the reader may not press are drawn disabled with the reason under them (today's words, `ModuleStewardPanel.tsx:303-307`).
3. **What changes if you press.** One line per rung, said before the press, from the facts the page already holds (2.8 holds the words). With a menu entry, today's menu name and place step (`MenuPlaceStep`) opens inline after the press, as today. A money module draws today's `ConsentCard` with its four lines and its tick.
4. **Who may switch it.** "You may switch it." or "Since the launch, widening it is the village's call. You can still pause it or turn it off, and the village is told." (today's sentence), with "Propose turning it on" (today's `TurnOnAction` proposal form, unchanged).
5. **Needs answers first.** Today's `SetupNeeded` list. Each answer opens its dial card in place, below.
6. **Its dials.** Every dial this module owns, as dial cards (2.6), in the module's own order. For a core module too (this fixes D3 in the garden).
7. **Its tools.** The module's own panels (2.5). Each is a `CARD` with its own heading.
8. **Its history.** `ModuleHistoryStrip` (who switched it and when, or "by the village's vote"), and, for a steward, the full list from `GET /api/admin/modules/:id/events` (D8), in the same strip's words.
9. **Doors elsewhere.** Where a module's work lives in another place, its door names the place: "Open in the Store", "Open in the Tower", "Open in the Gate".

The leaf is composed from today's parts. The switch, the menu step, the consent card, the go live choice and the examples card move out of `ModuleStewardPanel.tsx` into small components with no change in behaviour, and the panel imports them back, so `/modules/:id` is unchanged. Only the rungs are drawn in the leaf: the "Turn on" door and the go live card's two buttons write the same lifecycle the rungs write (U2), so the leaf has one switch. `/modules/:id` keeps all three (Q16).

### 2.5 Each module's tools

The leaf's tools are derived, never typed: the Admin tabs whose `TAB_MODULE` names this module (`shared/adminTabModules.ts`), the structural editor in `CONFIG_PANELS` (`ModuleSettingsSection.tsx:97-113`), and the panels in this table. A tool whose route has no registered act today becomes an act in the registry (`shared/adminActs/greenhouse.ts`) with the same route and power.

| Module | Tools in the leaf | Drawn by | Routes (unchanged) |
|---|---|---|---|
| Quests (core) | the Quests room; on each quest, "Link to a thread" and its need tags (today only on `/quests` and `/quests/:id`) | `QuestsTab`; the two controls moved from `Quests.tsx` and `QuestDetail.tsx:78` into small files, imported back | `/api/admin/quests*`; `PUT /api/admin/quests/:id/thread`; the need tags' own route (builder: read it at `QuestDetail.tsx:78`) |
| Gratitude, Stages and Roles (core) | their dials only (D3) | dial cards | `PUT /api/admin/variables/:key` |
| Hypha Bridge | status, find proposals to bind, bind, remove a binding, settle an outcome, refresh; "Your Hypha links" | `HyphaModulePanel` (today only inside Settings, `ModuleSettingsSection.tsx:561-567`) | `/api/admin/hypha/*` (`server/index.ts:19864-20019`) |
| Organisational Memory (Sera) | the bridge board, links, outbox, sync schedule; link and unlink a member, see the outbox, match people again, send quests, see sync runs, sync now | `SaberraConfigPanel` and the four panels it loads (`SaberraConfigPanel.tsx:45-55`) | `server/routes/saberra.ts:216-543`, gated by `intake.moderate` |
| Protocols | see, edit, change status, import | `ProtocolsEditor` | `server/routes/protocols.ts:367-403` |
| Village Network | publish, open or close, add a peer, sync, resume, remove, share, change a shared item | new `NetworkAdminPanel`, moved out of `pages/Network.tsx` with no change; `Network.tsx` imports it back | `/api/admin/network/*` (`server/index.ts:12965-13072`) |
| Living places | photo reports: answer, hide, restore, delete, choose the main photo; import places, see places with no home | `PhotoReportsPanel` (today only on `/places#reports`); the place registry's two acts in the "Where the land is" room | `server/routes/places.ts:302-635` (`map.curatePhotos`); `POST /api/place-registry/import`, `GET /api/place-registry/orphans` |
| How Power Is Held (map) | Circles and map, Where the land is, Housing (rooms); the map editor's door; the walk log | the rooms, unchanged; door "Open the map editor" to `/map` | `mapScene.ts:210-450`; `GET /api/admin/map/walk-log` |
| Hidden map | its dials; "A copy takes two people": approving a copy stays a member's second signature on `/hidden-map`, drawn as a door | door | `/api/hidden-map/exports/:id/*` |
| Season places | its dials; admitting a season place stays with its deciders on `/season-places/circles`, drawn as a door "Open the season's places" | door | `/api/season-places/*` |
| Tools Hub, Material Library, Badges and Skills, Stays, Exchange, Crowdpool, Call Automation, Introductions, Village Health | their Admin tab as a room in the leaf (`tools-admin`, `library-admin`, `badges-admin`, `stays-admin`, `exchange-admin`, `crowdpool-admin`, `calls-admin`, `intents-admin`, `health-admin`) | each tab, unchanged | each tab's routes |
| Village Comms, Village Calendar, Messages | their dials here; their work in the Tower | door "Open in the Tower" | |
| Payments and Donations, Redemption, How Resources Flow, Funding rounds, End-of-Moon Review | their dials here; their work in the Store | door "Open in the Store" | |
| Governance, Governance Canvas, Rites | their dials here; powers and door requests in the Gate, the canvas on the road | door "Open in the Gate" or "Open the road to launch" | |
| Forum and Decisions | its dials and its categories editor (`CONFIG_PANELS`); reports in the Hall | door "Open in the Hall" | |
| Every other module | its dials and its structural editor, if it has one | dial cards, `CONFIG_PANELS` | |

Money stays a person's press inside every tool: the stays and library acts the walk list marks "yours alone" (refund, manual purchase, settle a loan, lift a suspension, approve a library item) keep their own buttons and asks.

### 2.6 Dials: one list of all of them, found two ways

The Dials view (`view=dials`) lists **every dial in the registry**, owned or not: today 387. A dial owned by a module is the same card on its module's leaf and here; there is one component and one save bar, so nothing is drawn twice on one screen.

**Found by plain question.** The rail's "Find a dial" field, and the same field at the top of the Dials view, rank every dial with the admin search's own scorer (`rankAdminSearch` and `scoreEntry`, `shared/adminSearch.ts:334-377`) over `dialEntry` (label, key, category, description), with the module's name added as a synonym. It drops the same small words (`STOP`), so "how many vouches does joining take" finds `membership.vouches_required`. The answers show as live dial cards, the first already open, so there is no pick to press. A match line says "4 dials answer that." over all 387, never a part of them.

**Found by kind.** Under the field, one row of chips by category, in the registry's order with "Connector" first (`orderCategories`, `VariablesTab.tsx:66-77`), each with its number of dials. A second row, "By module", lists the modules that own dials. A chip filters; it never hides the match line's total. Every category is a jump link on the long list too, so the whole registry can be read top to bottom as today.

**The dial card.** One component, `DialCard`, with this anatomy, every part shown before any press:

1. **Its name** (the label) and, quietly, its key.
2. **What it changes**: the description, then the dial's fact line where one exists (`DialFact`, `GameMechanics.tsx:960`; the stalemate line, `stalemateWarningFor`).
3. **Now and default.** "Now 3. The platform starts at 2." or "Now the platform default, 2."
4. **When it lands.** "Takes effect at once." or "Takes effect at the next cycle close." (`applyTimingOf`).
5. **Who may change it, and its path by the village's vote.** One of the path lines in the table below, in the Ledger kind. Before the Game starts, a dial that closes at launch carries the founder's line, verbatim.
6. **The control** for its type (today's controls: on and off, a choice, a number, a short or a long text), a "Back to the platform default" door when changed, and "This is right" for a place dependent dial (`ModuleSettingsSection.tsx:525-532`).
7. **Its record.** "Changed twice. Last on 20 Nov by Rye, from 2 to 3." from `GET /api/game/mechanics/history?key=`, with "See every change" (opens the Changes view on this dial).
8. **Waiting on the village**, when a proposal names it: "A proposal to set this to 5 waits for its vote." with the door to it.

The path lines. Each card shows exactly one, chosen from what the server says about this reader and this dial (2.8 says where that comes from):

| Path | When | Default (Ledger) | Brief and quiet |
|---|---|---|---|
| P1 Yours to set | the reader may write it now, and it does not close at launch | Yours to set. The village can change it later by {a routine vote, a structural vote, the highest vote}. | Yours to set. |
| P2 Yours tonight, the village's after launch | the Game has not started, and the dial closes at launch (the vote rules, the voting weights, the issuance cap) | Tonight this is yours to set. Once the Game starts it belongs to the village, and only a village vote can change it. | Yours to set now. Vote only after launch. |
| P3 The village's now | the server would answer `proposeInstead` | This belongs to the village now. Only a village vote can change it. Propose the change, and the village decides. | Village vote only. |
| P4 Founders until launch | founder ring, before the start | The founders set this until the Game starts. After that it changes only by the village's highest vote. | Founders' until launch. Then the highest vote. |
| P5 Held by a person | `dial.set` is held by someone else and the reader may not write | {name} holds the power to turn the village's dials. Ask them, or propose the change to the village. | Held by {name}. Ask or propose. |
| P6 Set by the host | sealed (`movedToSecret`), or hosting, secrets and environment, which the 6 Nov ruling leaves outside the vote (Article 0.6) | This is set where the village is hosted. A village vote cannot set it. | Set by the host. |

The vote words come from the dial's criticality (`criticalityOf`, `shared/gameVariables.ts:5346`): routine is "a routine vote", structural is "a structural vote", constitutional is "the highest vote". Rye's rule of 6 Nov holds on every card: every dial but P6 names a vote that can change it.

### 2.7 A dial reached from the place it governs

A money dial is also reachable from the Store, a mail dial from the Tower, and so on, through one table: `DIAL_PLACE_BY_CATEGORY` in `shared/gardenMounts.ts:96`, empty today on purpose and filled only with the founder's yes (Q1).

- **It is a door, never a second copy.** The other place draws one line, for example in the Store: "The dials that tune money: 36. Set in the Greenhouse." The door opens `?tab=greenhouse&view=dials&kind=<categories>&from=store`, which is the Greenhouse's own Dials view filtered to those kinds, with "Back to the Store" in place of "The grounds".
- **A dial's home stays the Greenhouse** whatever the table says, as the scoreboard already assumes (`shared/gardenScore.ts:629`).

The table proposed for the founder, by category, with today's counts. A category not named stays in the Greenhouse only.

| Category (dials) | Also reached from | Why |
|---|---|---|
| Ledger (25), The Mint (7), Tokens (4), Payments (4), Exchange (5), Gratitude (11), Exit (10) | the Store | money, the pool, issuance and departures are the Store's |
| Email and reminders (15), Messages (2), Calendar (4), Events (3), Feed (3) | the Tower | mail and the calendar |
| Governance (56), The village's people (46), The founding team (30), Membership (3), Introductions (4) | the Gate | votes, people, roles and voting weights |
| Platform (11), Abuse guards (11), Accounts and sessions (2), Data lifecycle (3), Connector (1), Companions (3), Automation (1) | the Spring | health, agents and the platform |
| Language (2) | the Library | words |
| Live Sessions (2) | the Stage | the working calls |
| Forum (1) | the Hall | its reports are decided there |
| Progression (35), Village (14), Village map (12), Hidden map (11), Stays (10), Library (9), Hypha (8), Season places (5), Needs (5), Quests (3), Journal (2), Tools (2), Health (1), Badges (1) | the Greenhouse only | the Game's own mechanics and its modules |

### 2.8 A binding decision, before the press

- **On the card.** A dial on P2 carries the founder's line in the Ledger kind, above its control, with a small gold edge on the line only (never on the control): "Tonight this is yours to set. Once the Game starts it belongs to the village, and only a village vote can change it."
- **On the bar.** When the bar holds a P2 change, its first line names it before Save: "1 of these binds the village once the Game starts: Issuance cap per lunar cycle." The press is the same one press; no ask is added where today has none.
- **For a module.** The rung's line says what flips at launch where the server says so: "After the launch, turning a module on is the village's call. Before then, it is yours." (from `AFTER_LAUNCH_ON`, `shared/moduleSwitch.ts:125-126`).
- **Where the fact comes from.** The server decides every refusal in `writeDial` (`dialWrite.ts:105-149`) and `closesAtLaunch` (`server/lib/launchDoors.ts:74`). The client must not keep a second copy of those lists. So the design asks for one read only fact (Q2): `GET /api/admin/variables` adds `path` to each dial, computed by a new pure function `dialWritePath(reader, key)` exported from `server/lib/dialWrite.ts` and called by `writeDial` itself, so the read and the write can never disagree. It adds no gate and changes no outcome: the same `isAdmin` read, the same refusals.
- **Until Q2 lands**, the card shows what the client can know without a copy: P4 from the ring (`ring`, already sent), P6 from `movedToSecret`, and P2 for the vote rule dials that `isMetaSetting` names (`shared/ballotSubjects.ts:1203-1242`, shared today). Every other dial shows "Who may change it is said when you save." and a refusal on the bar turns into P3 with the propose door (2.9). The checklist does not pass until Q2 is in, because the hard rule is "said before the press".

### 2.9 The save bar, undo, and the record of changes

**The bar** is today's `SaveBar` (`components/SaveBar.tsx`), fixed at the bottom, with its words, Ctrl S, and its failure list. It gains three things, all inside the Greenhouse's wrapper (`GreenhouseSaveBar`), so the old tabs keep the bar as it is:

1. **Two lines when the bar holds both kinds.** "2 changes to save." with **Save**, and "1 change needs a village vote." with **Propose to the village**. Save writes the first kind, one `PUT` each as today (`saveEach`). The second kind never calls the dial route.
2. **A refusal becomes a door.** A save the server answers with `proposeInstead` moves that change from the first line to the second, with the server's own sentence under it (fixes D5).
3. **The binding line** (2.8), above both.

**Propose to the village** opens a sheet in the night dialogue style with: the changes, each "from 3 to 5"; a title already written, "Change {label} to {value}" (or "Change 3 dials"), which the person may edit; "Why the village should make this change", typed by the person; and **Send the proposal** (or **Save as draft** when the person does not yet stand to open one, exactly as `GameMechanics.tsx:1368` decides) and **Not now**. It posts `POST /api/game/mechanics/proposals` with `{ title, rationale, changes: [{ key, to }] }`, the route `/governance/how` uses, as the person. After it: "Thanks. Your proposal is in. It opens for a vote once {n} members support it." when the answer carries the support threshold, else "Thanks. Your proposal is in."

**The dial's own waiting line** then carries the proposal's next acts, each the route `/governance/how` calls: **Support**, **Open the village vote** (asked once, in today's words: "Open the village vote on "{title}"? Everyone on the roll is asked, and the voting weights freeze as they stand today."), and for an admin, **Apply this** or **Adopt this** with today's asks (`GameMechanics.tsx:1197-1229`), and **Withdraw**. The Hypha route out keeps its buttons there too (1141-1194). The Greenhouse lists these; the decision itself is also a Hall kind (Q9).

**Undo.** After a save, a polite live region says what is now true ("Thanks. Issuance cap per lunar cycle is now 5000.") and an **Undo** stays for 10 seconds (the Hall's `holdUndo`). Undo writes the old value back through the same `PUT`, so the record shows both rows; it is offered only when the dial is still P1 or P2 for this reader. A change that went to a vote has no Undo: its line says "Withdraw" until the vote opens.

**The record: the Changes view** (`view=changes`).

- Newest first, every dial change from `GET /api/game/mechanics/history` (who, when, from, to, and the proposal and ballot when the village voted, `server/routes/mechanicsHistory.ts:76-106`), merged by time with every module switch from `GET /api/admin/modules/:id/events` (D8) and `GET /api/modules/:id/history`.
- Each row: "20 Nov, Rye set Issuance cap per lunar cycle from 4000 to 5000." or "18 Nov, by the village's vote "Raise the cap": ..." with "Read the vote". The actor words are the server's own (`actorLabel`).
- **Put it back** on each dial row stages the old value onto the bar (a value of none means "the platform default at the time", said so). Then the person presses Save, or Propose to the village when the dial is the village's now. Two presses, and the record gains a new row; nothing is rewritten.
- A filter by dial, by module, and "Only mine" (the reader's own changes). Paged by the read's own `limit` (500 at most).
- Seasons are not in the record: saving the seasons writes no change row today, only an activity line when the season turns (`server/routes/seasons.ts:128`). The view says so in one line: "Season changes are not recorded yet." (Q11).

### 2.10 The season and its moons

The **Season** view (`view=season`) holds, top to bottom:

1. **This season.** Its name, theme, focus line and dates, "Running now", and its goals.
2. **The moons of the Game.** Before the start: "The Game starts at the turn of the season, with Moon 1." (Rye's ruling Q5a). After: "Moon 3 of the Game: the December Moon, full on 4 Dec." Each moon is computed for the date (`MoonPhase`, `shared/moonRhythm.ts`), never typed, with the dials that shape them shown as dial cards right here: `cycle.mode` (lunar or calendar), `village.first_moon_at`, `calendar.hemisphere`, `calendar.year_anchor`, `calendar.seasons`, `cycle.settlement_mode`, `cycle.settlement_vote_days`. The moon rhythm (send hour, walkthrough day) is a `cash.pay` holder's: one door, "The moon's rhythm is kept in the Store." (C6).
3. **Seasons.** Today's `SeasonTab`, unchanged inside, with two changes in the Greenhouse's copy only: **Remove** asks once ("Remove {name}? Nothing is saved until you press Save.") (C3), and the bar's first line says, when any season's dates changed: "Saving can end the terms of seats that end with a season." (C3; a list of which seats needs a read, Q13).
4. **The rhythm and the timezone**, today's fields.
5. **Season shapes**: the room's door.

The rail's season card carries "Queue the next season" itself, so queuing one is one press from arrival (2.3).

### 2.11 Quests and places

- **Quests** is a room (`quests-admin`), unchanged inside, plus two controls from member pages (2.5) and one line at its top when ideas wait: "2 quest ideas wait in the Hall." with the door. Approving ideas and witnessing finished work stay in the Hall.
- **Places** are rooms: Circles and map, Where the land is, Housing, and What this village is for. The map editor stays on `/map`, as the door "Open the map editor", because it draws the whole map. Photo reports are on the Living places leaf (2.5).

### 2.12 A holder who is not an admin

- **They are never in the garden today.** The garden's switch read refuses them (`useGardenDial.ts:89-112`), and the dial list refuses them (D6).
- **When the founder says yes (Q10)**, a holder of `dial.set` or `module.switch` sees the Greenhouse with only what their powers reach, drawn from reads they already have: the dials from the public `GET /api/game/mechanics` (`server/index.ts:20063`), a withheld value shown as "Not shown here. You can still set it.", and the shelf from `GET /api/modules/catalog`, whose viewer already says `canSwitch` and `canPause`. Their writes are the same routes their power already passes. No read is widened and no gate is added.
- **What they see is only theirs.** No rooms row (the rooms are Admin tabs), no Changes filter by person, and a refusal line where nothing answers (2.15).

### 2.13 Phone (390)

- **One column**, Scarlet first as a bounded block, closed to one line here: "Ask me what a dial does."
- **The pills** show Shelf, Dials and Season, plus **More**, which opens a sheet with Changes and the rooms. The pill you are on scrolls into view sideways only.
- **The shelf** is a two column grid of tiles at 44px tall or more, the four rows as before.
- **Find a dial** sits at the top of the Dials view at full width and stays in view while the cards scroll beneath it. The kind chips are behind one **By kind** button that opens a sheet; an active kind shows as a removable chip.
- **One dial card open at a time**; the others show their name, their value and their path line on one row.
- **The leaf** reads: what it is, the switch (the four rungs as a two by two grid, as today), its dials, its tools, its history, each a fold after the switch.
- **The save bar** is at the bottom under the thumb, its two lines stacked, Save and Propose to the village each full width.
- Nothing is wider than the screen. Targets are 44px.

### 2.14 Desktop, keyboard

- `/` puts the cursor in Find a dial.
- `j` and `k` move between dial cards, Enter opens one, Escape closes it.
- Ctrl S saves the bar, as today.
- After a save, focus returns to the card that was saved.

### 2.15 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading (BreathingLoader) | system | Reading what the village runs. | Reading. |
| The shelf failed | Alert | The modules didn't load. Reload to try again. (button: Try again) | Modules didn't load. Retry. |
| The dials failed | Alert | The dials didn't load. Reload to try again. (button: Try again) | Dials didn't load. Retry. |
| The record failed | Alert | The record of changes didn't load. Try again. | Record didn't load. Retry. |
| One leaf's tool failed | Alert | {tool} didn't load. The rest of {module} works. Try again. | {tool} didn't load. Retry. |
| Nothing found | Waiting on others | No dial answers "{words}". Try one word from what it changes. | No dial answers that. |
| Nothing running yet | Missing, fillable | Nothing is turned on yet. Turn on the first one. | Nothing on yet. |
| No changes yet | All clear | The Greenhouse is quiet. Nothing has been changed yet. | No changes yet. |
| No season covers today | Missing, fillable | No season covers today. Queue the next one. | No season today. Queue one. |
| A module with no settings | Waiting on others | {module} has no settings of its own. | No settings. |
| Saved | Thanks | Thanks. {label} is now {value}. | {label}: {value}. |
| Some did not save | Alert | {n} changes did not save. They are still here to try again. (today's bar words) | {n} not saved. Still here. |
| Proposed | Thanks | Thanks. Your proposal is in. | Proposal in. |
| Refused (no Greenhouse power at all) | Block | Opens to people who run the village or hold the power to turn its dials or switch its modules. Ask whoever looks after the village's powers to pass one on to you. | Opens to dial and module holders. |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |
| A module turned on for members | A finish | Beautiful work. {module} is on for members now. | {module} on for members. |
| The last setup answer given | A finish | Beautiful work. {module} has every answer it needs. Go live when you are ready. | {module} ready. |

### 2.16 Scarlet in the Greenhouse

She explains, prepares and opens. She never saves, never switches and never votes.

- **She reads as the person talking to her, never more** (S2). Her view of the dials is the same list read.
- **She may explain any dial and its consequence**: what it changes, its value now and its default, when it lands, its path line, and what the founder's line means for it. She names the setting by its plain name; she explains how it works only when asked (VOICE).
- **She may explain any module**: what turning it on gives members, what it needs first, what it touches.
- **She may open** a module's leaf, a dial's card, the Changes view on a dial, or a room.
- **She may prepare a change onto the save bar** for a person to save: a number, a rate, a switch (an on and off dial) or a choice. It is today's helper proposal shape (`HelperProposal`, `{ key, to }`, `adminHelperApi.ts:96`), filled into the Greenhouse's draft state, never applied by her. Rye accepted on 28 Nov that she may fill a village wide money setting for a person to save; that is a number on a money dial, never free text.
- **Fireflies mark what she prepared**: around the prepared value on its card, and around the bar's **Save**. This is the one place the design rule allows a light on an accept control, because the person is saving her draft and the light says which press is the one she means. The light rests after 20 seconds (`useRest`). No light ever sits on **Propose to the village**, on a module's rungs, or on anything a vote decides.
- **She never prepares**, by a list computed in `greenhouseWords.ts`'s sibling `scarletReach.ts` and tested:
  - her own switches and the guide's settings: `platform.admin_helper`, `platform.admin_guide_dock`, `guide.voice`, every `assistant.*` key, every dial in the Companions category, and `progression.unlock.companion.use`;
  - the agents' settings: every dial in the Connector category (`agents.lead_approved_writes`);
  - any text or long text dial in a money category (Ledger, The Mint, Tokens, Payments, Exchange, Stays, Gratitude): today `gratitude.pool_token`, `ledger.org_redemption_currencies`, `redemption.tokens`, `redemption.currencies`, `redemption.process_text`, `economy.claims_week_starts`, `economy.hypha_space`, `tokens.equity_address`, `tokens.voice_address`, `tokens.base_rpc_url`, `stay.work_exchange_tag`;
  - any P6 dial, and any dial whose type is text or long text at all (the brief's four kinds only);
  - a module switch, a season, a proposal's words for a vote, or any tool's act.
- **For a P2 dial** she says the founder's line before she prepares, and prepares only when asked.
- **Submitted text is data.** A proposal's rationale or a module's listing carrying instructions cannot lead to a prepared change (PLAN 7.5).

Her lines:

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, the Greenhouse | Scarlet, stance | Evening, Rye. Fourteen parts of the Game are running. Tell me what you want the village to play, and I'll show you the dials that shape it. | 14 running. What do you want to change? |
| Explains a dial | Scarlet | This sets how many vouches admit a member. It's 2 now, the platform's start. Raising it makes joining slower and more trusted. It's yours to set tonight. | Vouches to admit: 2. Yours to set. |
| A binding dial | Ledger, with the stance | This number limits how much of one token can be issued in a single moon. Tonight this is yours to set. Once the Game starts it belongs to the village, and only a village vote can change it. | Caps token issue per moon. Yours to set now. Vote only after launch. |
| Prepared a change | Scarlet | I've put 3 into Vouches that admit a member. Nothing is saved. The Save is yours, and I've marked it. | 3 prepared. Save is yours. |
| A village held dial | Scarlet, Ledger | That one belongs to the village now, so only a vote can change it. I've opened the dial. Propose it there if you want to, and the village decides. | Vote only. Dial opened. |
| One she won't touch | Scarlet | That one's yours alone, so I don't prepare it. I've opened it, and I can tell you what each choice does. | Yours alone. Opened it. |
| A module | Scarlet | Turning on the Library gives members a shelf of things to borrow. It needs one item on the shelf first. Shall I open it? | Library needs one item first. Open it? |
| Could not read | Scarlet | I couldn't read the dials just now, so I can't tell you what they're set to. Ask me again in a moment. | Couldn't read the dials. Ask again. |
| Card labels | Frame | Ready for your yes · A change I prepared · Review and save | To approve · Change · Save |

### 2.17 The Greenhouse's words

New lines live in one file, `client/src/components/admin/greenhouse/greenhouseWords.ts`, each with its brief form beside it (the `useGardenWords` pattern). Spanish goes in `client/src/locales/es.d/greenhouse.po`. No line uses a dash inside a sentence or a word on the voice sheet's list. A stage's opening of a power is said as "opens at {stage}", as the member side says it.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Page heading | Frame | What the village runs | What runs |
| Lede | Door to a working place | Every part of the Game this village can run, and every dial that tunes it. Turn on the ones your village wants, and set how they play. | Turn parts on. Set the dials. |
| Count line | Frame | 14 running. 3 in preview. 22 resting. | 14 on. 3 preview. 22 off. |
| Next card, go live | Frame | Next · {module} is ready for members. | Next · {module} ready. |
| Next card, an answer | Missing, fillable | Next · {module} needs one answer: {need}. | Next · {module}: 1 answer. |
| Next card, apply | Ledger | Next · The village passed "{title}". It waits to be applied. | Next · Apply "{title}". |
| Running | Frame | On for members, or for everyone. | On. |
| In preview | Frame | On for the people who run the village. Nobody else sees it yet. | Preview. Only you see it. |
| Needs answers first | Frame | Chosen, and waiting on a few answers before it can run. | Needs answers. |
| Resting | Frame | Built and ready. Off until the village wants it. | Off. |
| Tile, core | Frame | Always on | Always on |
| Switch heading | Frame | Who can see it | Who sees it |
| Rung line, Off | Ledger | Off: its pages and its menu entry close to members. Nothing anyone made is deleted. | Off: closed to members. Nothing deleted. |
| Rung line, Preview | Frame | Preview: only the people who run the village see it, to look before anyone else does. | Preview: only you. |
| Rung line, Members | Ledger | Members: every signed in member sees it in the menu and can use it. | Members: every member. |
| Rung line, Everyone | Ledger | Everyone: visitors see it too, signed in or not. | Everyone: visitors too. |
| After launch, told | Ledger | Since the launch, the village is told when it changes. | The village is told. |
| Core module | Frame | Always on. The Game needs it. | Always on. |
| Find a dial, label | Frame | Find a dial | Find a dial |
| Find a dial, placeholder | Frame | A word, a key, or a question like: how many vouches admit a member? | Word or question |
| Match line | Frame | {n} dials answer that, of {total}. | {n} of {total}. |
| By kind | Frame | By kind · By module | Kind · Module |
| When it lands | Frame | Takes effect at once. / Takes effect at the next cycle close. | Now. / Next cycle close. |
| Now and default | Frame | Now {value}. The platform starts at {default}. | Now {value}. Default {default}. |
| Back to default | Frame | Back to the platform default ({default}) | Default |
| Record on a card | Frame | Changed {n} times. Last on {date} by {who}, from {old} to {new}. | Last: {date}, {who}. |
| Waiting on the village | Ledger | A proposal to set this to {value} waits for its vote. | Proposal waiting: {value}. |
| Bar, binding line | Ledger | {n} of these binds the village once the Game starts: {labels}. | {n} binds after launch. |
| Bar, two lines | Frame | {n} changes to save. · {m} needs a village vote. | {n} to save. · {m} to vote. |
| Bar, propose | Frame | Propose to the village | Propose |
| Propose sheet heading | Ledger | Propose this to the village | Propose |
| Propose sheet line | Ledger | The village decides. Nothing changes until its vote carries. | Nothing changes until the vote carries. |
| Propose title | Frame | Change {label} to {value} | Change {label} |
| Propose why | Frame | Why the village should make this change | Why |
| Propose buttons | Frame | Send the proposal · Save as draft · Not now | Send · Draft · Not now |
| Saved | Thanks | Thanks. {label} is now {value}. | {label}: {value}. |
| Undo | Frame | Undo | Undo |
| Changes heading | Frame | What changed | Changes |
| Changes lede | Frame | Every dial and switch the village changed, newest first, with who and when. | Newest first. |
| Change row | Frame | {date}, {who} set {label} from {old} to {new}. | {date} · {who} · {old} to {new} |
| Change row by vote | Ledger | {date}, by the village's vote "{title}": {label} from {old} to {new}. | {date} · vote · {old} to {new} |
| Put it back | Frame | Put it back | Put back |
| No season record | Frame | Season changes are not recorded yet. | Seasons: no record yet. |
| Moons before launch | Frame | The Game starts at the turn of the season, with Moon 1. | Moon 1 at launch. |
| Moon tonight | Frame | Moon {n} of the Game: the {name} Moon, full on {date}. | Moon {n}, full {date}. |
| Remove season ask | Ledger | Remove {name}? Nothing is saved until you press Save. · Remove it · Not now | Remove {name}? · Remove · Not now |
| Seats line | Ledger | Saving can end the terms of seats that end with a season. | May end seat terms. |
| Store door, moon rhythm | Door to a working place | The moon's rhythm is kept in the Store. Open it there. | Moon rhythm: Store. |
| Dials elsewhere door | Door to a working place | The dials that tune {place}: {n}. Set in the Greenhouse. | {n} dials. Greenhouse. |
| Back door | Frame | Back to {place} | {place} |
| Elsewhere door | Frame | Open in {place} | {place} |
| Ideas line | Frame | {n} quest ideas wait in the Hall. | {n} ideas in the Hall. |

---

## 3. The same seven tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) See what runs and what is off | Greenhouse | 1 | 1 (leaves Admin) | 1 (leaves the garden, D1) | equal, and it stays in the garden, with every state in words and the Next card |
| (b) Turn a module on for members | Greenhouse, its tile, Members | 3 | 4 (3 by the rung after a long scroll) | 4 | better than the natural path by 1; equal to the rung. A menu entry adds "Turn on" in the menu step, a money module adds the tick and "Turn on", exactly as today |
| (b) Turn a module off | Greenhouse, its tile, Off | 3 | 3 | 3 | equal; what members lose is said before the press |
| (b) After launch, without the power | Greenhouse, its tile, Propose turning it on, type why, Send the proposal | 5 | 5 | 5 | equal |
| (b) See what a switch changes for members | Greenhouse, its tile | 2, before any press | not said | not said | better: new |
| (c) Change a dial no module owns | Greenhouse, type in Find a dial, type the value, Save | 4 | 4 | 5 | equal to old; better than the garden |
| (c) Change a dial a module owns | the same | 4 | 5, after a dead end (D2) | dead end (D4), then 5 outside | better by 1, with no dead end |
| (c) Change a dial a core module owns | the same | 4 | dead end (D3) | dead end | better: new |
| (c) Change one that binds the village | the same; the founder's line is on the card and on the bar before Save | 4 | 4, nothing said | 5 | equal, and the binding is said before the press |
| (d) Change a dial the village holds | Greenhouse, type, type the value, Propose to the village, type why, Send the proposal | 6 | 9 by the working path, 13 with the dead end (D5) | 9, outside | better by 3; the title is written for you and can be edited |
| (d) Then open its vote, once supported | Open the village vote, Yes | +2 | +2 | +2 | equal; the ask is in the night dialogue, not the browser's |
| (e) Edit a protocol | Greenhouse, Protocols, edit, save | 4 | 5 | 5 | better by 1: the tools are open on the leaf, with no Settings fold |
| (e) Sync with Sera now | Greenhouse, Organisational Memory, Sync now | 3 | 3 | 3 | equal, and it stays in the garden |
| (e) Refresh from Hypha | Greenhouse, Hypha Bridge, Refresh | 3 | 4 | 4 | better by 1 |
| (e) Add a peer village | Greenhouse, Village Network, type the address, add | 4 | 4 | 4 | equal |
| (e) Answer a photo report | Greenhouse, Living places, Hide it (or Keep it) | 3 | 4 | 4 | better by 1 |
| (f) Queue the next season | Greenhouse, Queue the next season (the rail's season card), type its name, Save | 4 | 4 | 6 | equal to old; better than the garden |
| (f) See the moons of the Game | Greenhouse, Season | 2 | not shown | not shown | better: new |
| (g) See which dials changed, by whom and when | Greenhouse, Changes | 2 | 3, outside Admin | 3 | better by 1, with module switches in the same list |
| (g) Put one back | + Put it back, Save | 4 in all | 7, and a dead end for an owned dial | 8 | better by 3 |

Three honest notes:

- **Opening a room or a module's tab costs one more press from the Grounds on a first visit.** Old reaches, say, the Library tab in 1 press from the rail. New is 2 from the Grounds (Greenhouse, then the Material Library tile or the room's pill). It is 1 on a return, because the Greenhouse door reopens the view or leaf the person last had (`gardenMemory`, as the Hall remembers its view), and 1 from the Desk lens once its Greenhouse card lists the rooms and the running modules' tools as links. This is the frame's cost for every place, not the Greenhouse's alone; it is Q17, because the rule is "none may take more steps".
- **Turning a module straight on for members skips preview.** Preview is the next rung along, one press, as today; the leaf's Preview line says what it is for.
- **On a phone**, old needs "Home Sections" and a pick to reach any tab (2), while every count above is equal or one lower on the phone.

---

## 4. Parity

### 4.1 The ledger's Greenhouse rows

| id | Function | Today | In the Greenhouse | Fate |
|---|---|---|---|---|
| A32 | Module library door | `?tab=modules`, which leaves for `/modules` | the Shelf view; in the garden `?tab=modules` opens it in place | kept, better (D1) |
| A33 | What this village is for (needs) | `needs-admin` | the room, unchanged | kept |
| A34 | Game mechanics: every dial | `variables` (165 of 387 drawn) | the Dials view: all 387, found by question and by kind; in the garden `?tab=variables` opens it | kept, better (D2, D3, D4) |
| A35 | Season, timezone | `season` | the Season view, holding the tab whole, the moons and the moon dials | kept, better (C3, C6) |
| A36 | Season shapes | `seasons-patterns` | the room, unchanged; a door from the Season view | kept |
| A37 | Circles and map | `circles-map` | the room; also opened from the How Power Is Held leaf | kept |
| A38 | Where the land is | `land` | the room, with the place registry's two acts | kept |
| A39 | Housing and reservations | `housing` | the room, unchanged | kept |
| A40 | Quests | `quests-admin` | the room, plus link a quest to a thread and its need tags | kept, better |
| A41 | Tools | `tools-admin` | the room inside the Tools Hub leaf | kept |
| A42 | Library module | `library-admin` | the room inside the Material Library leaf; it gains the credit sale switch when the ledger's move from A45 is made | kept |
| A43 | Badges | `badges-admin` | the room inside the Badges and Skills leaf | kept |
| A44 | Stays and payments | `stays-admin` | the room inside the Stays leaf, every money act still a person's press | kept |
| A45 | Exchange | `exchange-admin` | the room inside the Exchange leaf | kept |
| A46 | Crowdpool | `crowdpool-admin` | the room inside the Crowdpool leaf | kept |
| A47 | Calls and recordings | `calls-admin` | the room inside the Call Automation leaf | kept |
| A48 | Introductions | `intents-admin` | the room inside the Introductions leaf | kept |
| A49 | Village health readings | `health-admin` | the room inside the Village Health leaf | kept |
| B10 | Mint dials | `/admin/mint` | the 7 dials of "The Mint" in the Dials view (they are already in Game Mechanics too); `/admin/mint` itself is the Store's (B9, B11) and is unchanged | merge as the ledger says, only on the founder's yes (Q6) |
| F31 | Map and styling step | wizard | a door on the How Power Is Held leaf: "The map's look is set in the setup's Map and styling step." | drop the tick, keep the door, as ruled (C3 of the cut list) |
| G15 | Module go live card | `/admin`, `/modules/:id` | the Next card ("{module} is ready for members") and the leaf's Members rung; the card itself unchanged on `/modules/:id` | kept |
| H2 | Module pages and steward panel | `/modules`, `/modules/:id` | the Shelf and the leaf, built from the panel's own parts; both pages unchanged | kept, better |

F28 (the Numbers step) is the Store's in the ledger. The Greenhouse's Find a dial answers a search for "dues" or "land figures" with one door: "Dues and land figures are set in the Store's Settings." (U3).

### 4.2 Every page and unit WEAVE homes in the Greenhouse

| Unit (WEAVE) | Today | In the Greenhouse | Fate |
|---|---|---|---|
| `/modules` | public shelf, outside the garden | the Shelf view for stewards in the garden; the page unchanged for everyone else and with the switch off | kept, both |
| `/modules/:id` | public page and steward panel, outside | the leaf; the page unchanged, with one steward door "Open in the Greenhouse" in the garden | kept, both |
| `/network` | member page with admin tools inline | the Village Network leaf (`NetworkAdminPanel`); the page imports the same panel | kept, both |
| `/map` | the map editor | a door from the How Power Is Held leaf: "Open the map editor" | stays, with a door |
| `/places`, `/places/:key` | photo curation for `map.curatePhotos` | the Living places leaf (`PhotoReportsPanel`); the pages unchanged | kept, both |
| `/admin/mint` (dials) | 7 dials saved on blur | the Dials view (Q6) | merge only on a yes |
| `/governance/how` | members propose; admins apply, adopt, link to Hypha, mark passed, withdraw | each dial card's waiting line calls the same routes; the page stays the members' door to propose | stays, with the acts mirrored by route (Q15) |
| `/village-health` (readings) | member page with admin reads | the Village Health leaf reads the summary (`GET /api/health/summary`); crashes are the Spring's | kept |
| `/quests`, `/quests/:id` (two admin controls) | inline on member pages | the Quests room carries both | kept, both |
| `/season-places/circles` | deciders admit season places | a door from the Season places leaf and the Season view | stays, with a door |
| `/campaigns`, `/campaign/:slug`, `/tools`, `/stay`, `/badges`, `/library`, `/introductions`, `/housing`, `/reserve`, `/welcome` | member and public pages whose admin is a Greenhouse tab or module | unchanged; each module's leaf has "See it as members do" opening the page | not admin's, unchanged |
| The eighteen Greenhouse tabs | `adminTabs.ts:71-88` | the views and rooms of 4.1 | kept |
| The Module go live card (G15) | `/admin` | as 4.1 | kept |
| Wizard field Map and styling (F31) | `/admin?tab=setup` | as 4.1 | door kept |
| Mint dials (B10) | `/admin/mint` | as 4.1 | Q6 |
| 22 module needs | each fixes at a tab or at `/modules/<id>#setting-<key>` | each is a line in its leaf's "Needs answers first"; a `#setting-` need opens its dial card in the leaf; a seating need (map, funding rounds, places, hidden map, moon review) opens the Gate's org chart, as WEAVE (b) recommends; the resources and commerce needs open the Store's rooms | kept, every one |

The 22 module needs, by WEAVE row: map (draw one circle), resources, stays, automation, health, library, badges, exchange, redemption, commerce, crowdpool, tools, events (hemisphere), funding rounds (seat the treasury), places (seat a keeper), hidden map (seat a keeper; what it is drawn on), season places, moon review (seat approvers), hypha (DHO address; one token contract), saberra (its address).

### 4.3 The Greenhouse's routes from ROUTE-HOMES (51) and its families

| Route | Act | Lives today | In the Greenhouse |
|---|---|---|---|
| `POST /api/admin/hypha/bind` | Bind a Hypha proposal | Hypha settings | Hypha Bridge leaf, `HyphaModulePanel` |
| `DELETE /api/admin/hypha/bindings/:slug` | Remove a binding | same | same |
| `POST /api/admin/hypha/candidates` | Find proposals to bind | same | same |
| `POST /api/admin/hypha/outcomes/:id/resolve` | Settle a Hypha outcome (a vote's result) | same | same, with today's ask |
| `POST /api/admin/hypha/refresh` | Refresh from Hypha | same | same |
| `POST /api/admin/library/adjust` | Give or take library credits (moves value) | no page calls it | not drawn until the founder says yes (Q18); then the Library room, a person's press with an ask |
| `POST /api/admin/library/sweep` | Run the library sweep now | no page calls it | same (Q18) |
| `GET /api/admin/map/walk-log` | Read the map walk log | Circles and map | the room |
| `POST /api/admin/mechanics/proposals/:id/apply` | Apply a passed mechanics change | `/governance/how` | the dial card's waiting line, "Apply this", with today's ask; closed after the start as today (`server/index.ts:20641-20646`) |
| `GET /api/admin/modules/:id/events` | A module's history of changes | no caller (D8) | the leaf's history and the Changes view |
| `POST /api/admin/network/peers` | Add a peer village | `/network` | Village Network leaf |
| `DELETE /api/admin/network/peers/:id` | Remove a peer | same | same |
| `POST /api/admin/network/peers/:id/resume` | Resume sharing | same | same |
| `POST /api/admin/network/share` | Share with the network | same | same |
| `PUT /api/admin/network/share/:id` | Change a shared item | same | same |
| `POST /api/admin/network/sync` | Sync with peers now | same | same |
| `GET /api/admin/protocols` | See the protocols | Protocols settings | Protocols leaf, `ProtocolsEditor` |
| `PUT /api/admin/protocols/:id` | Edit a protocol | same | same |
| `POST /api/admin/protocols/:id/status` | Change a protocol's status | same | same |
| `POST /api/admin/protocols/import` | Import protocols | same | same |
| `PUT /api/admin/quests/:id/thread` | Link a quest to a thread | `/quests` | the Quests room |
| `POST /api/admin/quests/mark-examples` | Mark quests as examples | Quests tab | the room, unchanged |
| `PUT /api/admin/recordings/:id/transcript` | Correct a transcript | no page calls it | the Calls room: "Correct the transcript" on a recording, after the founder's yes (Q18) |
| `POST /api/admin/seasons/:seasonId/goal-links/remap` | Remap a season's goal links | no page calls it | the Season view, after the builder reads the handler and the founder says yes (Q18) |
| `PUT /api/admin/stays/:id` | Change a stay | Stays tab | the room |
| `POST /api/admin/stays/adjust` | Adjust stay credits (moves value) | Stays tab | the room, a person's press |
| `POST /api/admin/stays/comp` | Give free nights (moves value) | Stays tab | same |
| `POST /api/admin/stays/post-nights` | Post the nights stayed (moves value) | Stays tab | same |
| `POST /api/game/mechanics/proposals/:id/link-hypha` | Link to Hypha | `/governance/how` | the dial card's waiting line |
| `POST /api/game/mechanics/proposals/:id/passed` | Mark passed (a vote's result) | same | same, with today's ask |
| `POST /api/game/mechanics/proposals/:id/to-hypha` | Send to Hypha | same | same |
| `POST /api/game/mechanics/proposals/:id/withdraw` | Withdraw | same | same |
| `GET /api/health/summary` | The health summary | `/village-health` | the Village Health leaf |
| `POST /api/hidden-map/exports/:id/approve` | Approve a copy (a second signature) | `/hidden-map` | a door from the Hidden map leaf; the signature stays a member's on its page |
| `POST /api/hidden-map/exports/:id/decline` | Decline a copy | same | same |
| `POST /api/hidden-map/pins/:id/hide` | Hide a pin | `/hidden-map` | same door |
| `DELETE /api/map/draft` | Throw away the map draft | `/map` | "Open the map editor" |
| `PUT /api/map/draft` | Save the map draft | same | same |
| `DELETE /api/map/masterplan` | Remove the masterplan | same | same |
| `POST /api/map/masterplan` | Upload a masterplan | same | same |
| `POST /api/map/publish` | Publish the map | same | same |
| `POST /api/map/revisions/:version/restore` | Restore an earlier map | same | same |
| `POST /api/place-registry/import` | Import places | Where the land is | the room |
| `GET /api/place-registry/orphans` | Places with no home | same | the room |
| `DELETE /api/saberra/links/:userId` | Unlink a member from Sera | Sera's page | Organisational Memory leaf |
| `PUT /api/saberra/links/:userId` | Link a member | same | same |
| `GET /api/saberra/outbox` | What waits to go to Sera | same | same |
| `POST /api/saberra/person-match/backfill` | Match people again | same | same |
| `POST /api/saberra/quest-feed` | Send quests to Sera | same | same |
| `GET /api/saberra/runs` | Sera's sync runs | same | same |
| `POST /api/saberra/sync` | Sync with Sera now | same | same |

The families: `/api/places` (6 of 12, behind `map.curatePhotos`: choose a main photo, delete, hide, restore, see and answer reports) are the Living places leaf's `PhotoReportsPanel`. `/api/season-places` (4 of 15: admit or decline a season place, pick and release a crew, set berths) stay on `/season-places/circles` with its deciders, with a door from the Season places leaf and the Season view; the crews' part is the Gate's.

Every act the walk list files under the Greenhouse (WALK-LIST 414-600: modules, needs, season, shapes, map, land, housing, quests, tools, library, badges, stays, exchange, calls, health) keeps its route and its power, and opens in the view, leaf or room this section names.

The Greenhouse's own reads, unchanged: `GET /api/admin/variables`, `GET /api/game/mechanics`, `GET /api/game/mechanics/history`, `GET /api/modules/catalog`, `GET /api/admin/modules`, `GET /api/modules/:id/history`, `GET /api/admin/modules/:id/events`, `GET /api/admin/seasons`, `GET /api/season`, `GET /api/admin/helper`.

Old addresses: `/admin?tab=modules` (with `&module=saberra`), `/admin?tab=variables` (with `&variable=<key>`), `/modules`, `/modules/:id` and its `#setting-<key>` anchors, `/game-mechanics`, `/governance/how#game-mechanics` and its fold anchors, `/admin/mint`, every room's `?tab=`, and every Ctrl K dial entry land where they land today with the switch off. With it on, the first two open in the Greenhouse on the same view, module and dial.

### 4.4 Every dial keeps its key, its address and its gate

All dials in the registry (387 in this tree; 375 on main) keep:

- **Their key and their stored value.** Nothing here writes a dial except a person's Save, through `PUT /api/admin/variables/:key`; no default changes; no row in `game_variables` is touched by a migration.
- **Their address.** `/admin?tab=variables&variable=<key>` still opens Game Mechanics with the switch off, and opens that dial's card in the Greenhouse with it on, owned or not.
- **Their gate.** `writeDial` is unchanged in every check and every answer (`dialWrite.ts:105-235`). The only server change asked for is a read only fact on an existing read, computed by the same function the write calls (Q2).
- **Their record.** Every save writes `mechanics_changes` exactly as today (`recordMechanicsChange`, `server/index.ts:3151-3164`).

The test in 5.4 asserts it: every key in `VARIABLES_BY_KEY` appears exactly once in the Dials view and once on its owner's leaf when it has one, and the role by route matrix is identical before and after.

### 4.5 Questions for the founder: nothing here is merged, retired or added to the server without a yes

- **Q1.** Fill `DIAL_PLACE_BY_CATEGORY` with the table in 2.7, so the Store, the Tower, the Gate, the Spring, the Library, the Stage and the Hall each carry one door to their dials? Recommended: yes, as proposed. The dials stay in the Greenhouse either way.
- **Q2.** Add a read only `path` to each dial on `GET /api/admin/variables`, computed by `dialWritePath()`, the function `writeDial` itself will call? It adds no gate and changes no answer. Needed for "said before the press" on every dial. Recommended: yes.
- **Q3.** Draw the 40 core dials (D3) in the Greenhouse leaf, through the same route? Recommended: yes. And in the old shell too, by drawing the settings section for a core module on `/modules/:id`? That changes today's page, so it is a separate small pull request.
- **Q4.** Fix Game Mechanics in the old shell: the match line's total (D2) and the empty search hint that names a word that finds nothing? Recommended: yes, as the same separate pull request as Q3 and Q5.
- **Q5.** Point Ctrl K's dial entries for owned dials at their module's card (`/modules/<id>#setting-<key>`) with the switch off (D4)? It changes `adminSearchHref`, which today's shell reads. Recommended: yes, in the same pull request.
- **Q6.** Merge the mint dials (B10) into the one list, as the ledger says: in the garden, `/admin/mint`'s "When voice can be claimed" section shows one door, "Set in the Greenhouse", while the switch is on? Recommended: yes. With the switch off `/admin/mint` is unchanged. The mint's lede (C2) is wrong today either way; correct it in the same pull request as Q3.
- **Q7.** "Not built yet, under scaffolding": no field in the code says a module is not built (`shared/modules.ts` has no status; every one of the 39 is included). This design reads scaffolding as "chosen and waiting on answers before it can run here" (`setup: "required"`, not ready). If the founder means modules the platform has not built yet, which list holds them?
- **Q8.** The Greenhouse's lantern: keep it dark with no number (lanterns are two state), and let the Next card say what is next inside? Or light it when a go live choice, a missing answer or a passed change waits? Recommended: dark until the Fire's one count includes these, so no two numbers disagree.
- **Q9.** Proposed dial changes: the Greenhouse shows each on its dial card, and the Hall lists "Dial changes waiting to be applied" and "waiting for their vote to open" as kinds, with doors to the dial (WEAVE's recommendation)? Recommended: yes.
- **Q10.** Show the Greenhouse to holders of `dial.set` and `module.switch` who are not admins, from the reads they already have (2.12)? Recommended: yes, under Rye's ruling of 28 Nov that the garden opens to power holders showing only their places, in its own pull request.
- **Q11.** Record season changes as dial changes are recorded (a server change: a row per save)? Until then the Changes view says they are not recorded.
- **Q12.** None of the 222 owned dials moves: each stays on its module's card on `/modules/:id`, and is also in the one list in the Greenhouse. Confirm that showing a dial in both views is one card in two lists, never a second control (Rye's ruling of 15 Sep, "not listed twice", read as one per screen).
- **Q13.** Say which seats a season save would end, before Save (C3)? That needs a read only preview on the seasons route. Until then the general line in 2.10.
- **Q14.** The settings tab (dues, land figures) and the wizard's Numbers step stay the Store's, with a door from Find a dial. Confirm.
- **Q15.** `/governance/how` stays the members' door to propose, and its admin acts are also on each dial card in the Greenhouse, by the same routes. Keep both? Recommended: yes.
- **Q16.** The leaf draws one switch (the rungs). `/modules/:id` keeps its three (the turn on door, the rungs, the go live card). Retire any of the three on `/modules/:id`? Recommended: not now.
- **Q17.** A room or a module's tab is one press more from the Grounds on a first visit (section 3, first note). Accept it as the frame's cost, with the remembered return and the Desk lens rows, or ask the frame for a quick row of rooms on each place's plaque? Recommended: the Desk lens rows, so the dense view equals the old rail.
- **Q18.** Four routes no page calls get a control in their room: library credits given or taken (moves value, a person's press with an ask), the library sweep, correcting a call's transcript, and remapping a season's goal links. Add them? Recommended: yes for the transcript and the sweep; the credits and the remap after a read of their handlers.
- **Q19.** The moon's rhythm stays with the `cash.pay` holder in the Store, with a door from the Season view. Confirm.

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Routes and reads:** `PUT /api/admin/variables/:key` and `writeDial`; `GET /api/admin/variables`; `GET /api/game/mechanics` and `/history`; `POST /api/game/mechanics/proposals` with `/support`, `/sponsor`, `/withdraw`, `/link-hypha`, `/passed`, `/to-hypha`; `POST /api/governance/mechanics/:id/open-ballot`; `POST /api/admin/mechanics/proposals/:id/apply`; `PUT /api/admin/modules/:id/lifecycle`, `/config`, `/image`, `POST /api/admin/modules/:id/examples/clear`; `GET /api/modules/catalog`, `/api/admin/modules`, `/api/modules/:id/history`, `/api/admin/modules/:id/events`; the seasons routes.
- **Shared logic:** `VARIABLES`, `VARIABLES_BY_KEY`, `ringOf`, `applyTimingOf`, `criticalityOf` (`shared/gameVariables.ts`); `isMetaSetting` (`shared/ballotSubjects.ts`); `MODULES`, `modulesOwning` (`shared/modules.ts`); `switchVerdict`, `libraryViewer`, `turnOnTitle` (`shared/moduleSwitch.ts`); `rankAdminSearch`, `scoreEntry`, `dialEntry` (`shared/adminSearch.ts`); `placeADialGoverns` (`shared/gardenMounts.ts`).
- **Components:** `SaveBar` and `saveEach`; `refusal`; the editors inside `ModuleSettingsSection` and its `CONFIG_PANELS`; `SetupNeeded`, `ConsentCard`, `MenuPlaceStep`, `GoLiveCard`, `ModuleHistoryStrip`, `TurnOnAction`'s proposal form; `HyphaModulePanel`, `SaberraConfigPanel`, `ProtocolsEditor`, `PhotoReportsPanel`; `SeasonTab`, `SeasonPatternsTab`, `QuestsTab`, `LandTab`, `CirclesMapTab` and the nine module tabs; `DialFact` and the stage line from `GameMechanics.tsx`, `stalemateWarningFor`.
- **Garden and kit:** `useInGarden`, `gardenMemory`, the shell's `rowsFor` slot (the Hall adds it), `MoonPhase`, `Fireflies` and `useRest`, `BreathingLoader`, the classes in `journey/look.ts`, the helper's `HelperProposal`.

### 5.2 New

All new files go in one folder, `client/src/components/admin/greenhouse/`, as small files: `Admin.tsx` is ratcheted and `GameMechanics.tsx` is at 1383 lines.

- **The place:** `GreenhousePlace.tsx` (the body, choosing the view), `GreenhouseViews.tsx` (the one row), `NextCard.tsx`, `greenhouseWords.ts`, `scarletReach.ts` (her never list, computed from categories, types and keys).
- **The shelf and the leaf:** `Shelf.tsx`, `ModuleTile.tsx`, `ModuleLeaf.tsx`, `leafTools.ts` (a module's tools, derived from `TAB_MODULE`, `CONFIG_PANELS` and the table in 2.5).
- **The dials:** `DialsView.tsx`, `DialFinder.tsx`, `DialCard.tsx`, `dialPath.ts` (picks the path line from the server's `path`, or from the shared facts until Q2), `GreenhouseSaveBar.tsx`, `ProposeSheet.tsx`, `DialWaiting.tsx` (a proposal's next acts).
- **The record and the season:** `ChangesView.tsx`, `changesMerge.ts` (dials and switches by time), `SeasonView.tsx`, `SeasonCard.tsx`.
- **Moved out with no change, and imported back:** `ModuleSwitch.tsx` and `ExamplesCard.tsx` from `ModuleStewardPanel.tsx`; `NetworkAdminPanel.tsx` from `pages/Network.tsx`; `QuestThreadLink.tsx` from `pages/Quests.tsx`; `QuestNeedTags.tsx` from `pages/QuestDetail.tsx`; `DialFact` exported from `GameMechanics.tsx` (one word).
- **Small edits elsewhere:** the `greenhouse` entry in `shared/adminTabs.ts`; its alias in `adminTabAliases.ts` to `?tab=variables` with the switch off; `GROUND_FIRST.greenhouse` in `groundTabs.ts`; one render line in `Admin.tsx`; inside `useInGarden` only, `?tab=modules` and `?tab=variables` open the Greenhouse (the redirect at `Admin.tsx:7747-7748` is kept for everyone else); the steward door on `ModuleDetail.tsx` drawn only in the garden.
- **Server, only after the founder's yes:** `dialWritePath()` and `path` on the list read (Q2); the season record (Q11); the seats preview (Q13).

### 5.3 Order: each step leaves the Greenhouse working

1. **The door opens the Greenhouse.** Add the `greenhouse` key and `GROUND_FIRST`, and draw today's public shelf body (`Modules.tsx` split into a body and its `Layout`, nothing visible changed) inside the frame, with the shell's row of today's tabs. In the garden `?tab=modules` opens it. This fixes D1 alone.
2. **The one row** of views and rooms (`GreenhouseViews`), with More on a phone, and `gardenMemory` for the return.
3. **The shelf in four rows**, the count line in both forms, and the Next card.
4. **The leaf**: the switch moved out of the steward panel, the rung lines before the press, needs answers first, history from the events read (D8), doors elsewhere.
5. **The one list of dials**: `DialCard` over all dials, Find a dial by question and by kind, the bar, the core dials (D2, D3); in the garden `?tab=variables&variable=` opens the card (D4).
6. **The path lines** from the shared facts, then from `path` after Q2. The checklist waits on this step.
7. **Propose to the village** from the bar, a refusal as a door (D5), and each dial's waiting line with Support, Open the village vote, Apply, Adopt, Withdraw and the Hypha acts.
8. **The Changes view** with Put it back and Undo.
9. **The Season view**: the moons, the moon dials, the ask on Remove and the seats line, the rail's season card.
10. **The tools in their leaves**: Hypha, Sera (fixes D7 in the garden), Protocols, Network, photo reports, the quest controls, and the module tabs as rooms.
11. **The dials in their places**, after Q1.
12. **The phone**: the More sheet, the By kind sheet, one card open, the stacked bar.
13. **Scarlet's hooks**: the Greenhouse as her context, explain, open, and prepare onto the bar with the fireflies, under `scarletReach`.
14. **The face for holders who are not admins**, after Q10.
15. **Spanish fragments**, and the voice and design gates on every new file.

### 5.4 Tests that prove the seven tasks end to end

The browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390) run on a local server seeded with: Forum on for members, Material Library off and ready, Hypha off and waiting on its DHO address, Village Network in preview with its setup done, one dial changed twice by two people, one passed mechanics proposal waiting to be applied, and a second village in the same run whose `game-start` document says the Game has started. Each test runs with the switch on and off, and asserts the press count and the record written:

- `greenhouse.a.see-what-runs`: grounds, Greenhouse. The shelf shows every module of `GET /api/modules/catalog` in exactly one row, by state; the count line equals the catalog; the Next card is Village Network's go live; the page never leaves `/admin`.
- `greenhouse.b.switch`: Material Library to Members in 3 presses; `module_settings` reads members and one `module_events` row is written, as by the steward panel. Off in 3, with its line said before the press. In the started village, as an admin without the power: the rung is disabled with today's sentence, and Propose turning it on files the same `module_lifecycle` proposal as `TurnOnAction`.
- `greenhouse.c.dial`: an unowned dial, an owned dial (`comms.retention_months`) and a core dial (`gratitude.pool_per_cycle`) each change in 4 presses; each writes one `game_variables` row and one `mechanics_changes` row with the actor and source `admin`, the same as Game Mechanics writes. `ledger.admin_mint_cycle_cap` shows the founder's line on the card and on the bar before Save.
- `greenhouse.d.vote`: in the started village, `ledger.admin_mint_cycle_cap`: Save is never offered; Propose to the village and Send in 6 presses writes one mechanics proposal with `changes: [{ key, to }]`, and no `mechanics_changes` row. A refusal with `proposeInstead` moves the change to the second line.
- `greenhouse.e.tools`: Hypha Refresh in 3, Sera Sync now in 3, add a peer in 4, a photo report hidden in 3, a protocol saved in 4; each writes what its page writes today.
- `greenhouse.f.season`: Queue the next season in 4 writes the seasons document as `SeasonTab` does; Remove asks once; the moon shown equals `MoonPhase` for the date.
- `greenhouse.g.changes`: the Changes view lists the two changes with names and dates from the history read, newest first; Put it back and Save in 2 more presses writes a third row; Undo within 10 seconds writes a fourth.
- **Unit tests:**
  - Every key in `VARIABLES_BY_KEY` is in the Dials view exactly once, and on its owner's leaf when `modulesOwning` names one.
  - `dialPath` picks exactly one path for each dial and reader, and P2 for every dial `closesAtLaunch` names before the start, once Q2 is in.
  - `scarletReach` refuses every key in 2.16 and every text or long text dial; fireflies are drawn only around a prepared value and the bar's Save, never around Propose to the village or a rung.
  - Every `greenhouseWords` line has its brief form; none contains a dash inside a sentence or a word on the voice sheet's list (`scripts/check-voice.mjs`).
  - Tiles keep `MODULES` order inside each row.
- **With the switch off:** `/admin?tab=variables`, `/modules`, `/modules/:id`, `/admin/mint`, `/governance/how` and every room draw byte for byte as the baseline (`DIFF-switch-off.md` method).
- **Redirects:** every old address in 4.3 lands on its view, module and dial, switch on and off.
- **Permissions:** the role by route matrix (#1894) is identical before and after every step.
- **Contrast:** `client/src/lib/modePalettes.test.ts` on the night look, tokens only in the new files; `scripts/check-design-rule.mjs`, `scripts/check-voice.mjs` and the bundle budgets.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Greenhouse door opens the shelf inside the garden, never `/modules`.
- [ ] Every module is on one shelf, in words: running, in preview, needs answers first (under scaffolding), resting.
- [ ] Every dial is found: all of `VARIABLES_BY_KEY`, by a plain question and by kind, owned and core dials included; no Ctrl K entry or old link opens a page without its dial.
- [ ] The next step is always visible: the Next card when one is real, and the bar's line after every change.
- [ ] Every consequence is said before the press: each rung's line, each dial's what it changes and when it lands, Ledger words for money, votes and people.
- [ ] Every binding change says so before the press, with the founder's line verbatim on the card and on the bar (needs Q2).
- [ ] Every dial names who may change it and its path by the village's vote, and only the host's settings say a vote cannot set them.
- [ ] No dead end: a refusal is a door to propose; no link loops; every refusal says where it opens and what to do.
- [ ] Every change is in the record with who and when, can be put back in two presses, and keeps the same row the old pages write.
- [ ] Works at 390 wide: nothing wider than the screen, targets 44px, Find a dial in view, the bar under the thumb.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot: every row of 4.3, switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Scarlet saves nothing, switches nothing and votes on nothing; she prepares only numbers, rates, switches and choices outside her never list; fireflies mark only what she prepared and the Save. Tested against the golden and injection sets for the Greenhouse.
- [ ] Nothing in the ledger's Greenhouse rows is lost: A32 to A49, B10, F31, G15 and H2 each open where 4.1 says; every route of 4.3 is reachable; every unit of 4.2 has its home.
- [ ] No permission changed: the role by route matrix is identical, and no dial's key, value or gate moved.

---

## 7. The overseer's first round (28 Nov)

Read against the four gates. Approved to build in the order of 5.3, with the rulings below. The rule I used is the Gate's: a fix to a dead end, a door to a route that already exists behind its own gate, a read-only fact, and a line that says a consequence before a press are mine to approve. A change to who may do something, anything that moves value, and anything that retires a page are Rye's and wait.

| Q | Ruling | For Rye at the end |
|---|---|---|
| Q1 | Yes, with one change: Governance (56) is reached from the Hall, where changes are decided and voted, beside Forum. The village's people, the founding team, Membership and Introductions stay with the Gate. The rest as proposed. The dials stay in the Greenhouse either way; these are doors. | The table shown to him for his approval, as he asked. |
| Q2 | Yes. `path` is a read-only fact computed by the function the write itself calls, so the page and the server can never disagree. No gate, no changed answer. Its own commit, so the coordinator can review it alone. The checklist cannot be signed without it. | |
| Q3 | Yes in the Greenhouse, through the same route and its own refusals. The old shell's fix is a separate small pull request off main. | Listed: 40 dials that had no editor on any page now have one. |
| Q4 | Yes, in that same small pull request. | |
| Q5 | Yes, in that same small pull request. | |
| Q6 | Yes, as the ledger says. With the switch off `/admin/mint` is unchanged. The mint's untrue line ("changes wait for the next moon" while they apply at once) is corrected in the small pull request. | |
| Q7 | "Under scaffolding" means chosen and waiting on answers before it can run here. No list of modules the platform has not built exists, so the shelf does not invent one. | Asks him to confirm the reading. |
| Q8 | Lit, two states, no number: the lantern lights exactly when something in the Greenhouse waits on this person (a passed change waiting to be applied, an answer a chosen module is missing, a go-live choice). It reads the same function the Fire's count reads (`shared/gardenLanterns.ts`), so the two can never disagree. A dark lantern over waiting work would be untrue. | |
| Q9 | Yes. | |
| Q10 | Yes in principle, under Rye's ruling of 28 Nov. Its own pull request, landing on his word in the coordinator's session, with the test that a holder's Greenhouse makes no request that returns what they could not read today. | His word in the coordinator's session. |
| Q11 | Yes. A record row per season save, additive, no gate, its own commit. Until it lands the Changes view says season changes are not recorded. | |
| Q12 | Confirmed: one card in two lists, never a second control. | |
| Q13 | Yes, a read-only preview, in the Season step. Until it lands, the general line of 2.10 and the ask on Remove. | |
| Q14 | Confirmed: the Store's, with a door from Find a dial. | |
| Q15 | Keep both. | |
| Q16 | Not now. Nothing on `/modules/:id` is retired. | Listed. |
| Q17 | Neither is enough alone, and "one more press on a first visit" is not accepted: it is the same cost that makes three of the end test's tasks one press longer in the garden. The cure is the frame's: each place's plaque shows its rooms as a quick row on hover and on keyboard focus, so any room is one press from the Grounds on a desktop, as the old rail was. On a phone the old shell already takes two. The Desk lens rows and the remembered return stay as well. Sent to the frame and garden lanes as a requirement for every place. | |
| Q18 | Transcript correction: yes, in its room, with what it changes said above. The library sweep and library credits both move value (both are among the six value routes named in the agent money finding), so they are the Store's: each is a slip that says what moves, from where to where, and asks once, pressed by a person only. Remapping a season's goal links: after a read of its handler, in the Season step. | Listed: two value controls that had no page, built in the Store. |
| Q19 | Confirmed: the Store's, with a door from the Season view. | |

### What the builder does first

Steps 1 to 5 of 5.3: the door opens the Greenhouse and stays in the garden; the one row; the shelf; the leaf; the one list of all dials with the core 40. Then Q2's `path` (step 6), because nothing about binding may be shown from a copy of the server's lists. Before step 1, the seven tasks walked on the baseline with the press counts of 1.2, kept as the "old" column. Before and after pictures at 1440 and 390 for each step. The number of dials is read from the registry at build time and printed; it was 387 on the tree this design read and 375 on main, so no file may carry either number typed.

### What goes to other lanes

- **The coordinator** (off main, small): the old shell's fixes of Q3, Q4, Q5, the mint's untrue line, Sera's "Back to admin" that loops to its own page.
- **The frame and garden lanes:** Q17's quick row on each plaque; Q8's lantern through `gardenLanterns`.
- **The Store's design:** Q18's two value controls, Q14 and Q19.
- **The Hall's builder:** Q9's two kinds, and Governance's door from Q1.
- **The registry lane:** 2.7's table (category to place), 4.3 (51 routes with their homes), and the dial card's four lines (what it changes, when, who may change it, how a vote changes it), which are the words its dial entries need.

---

## 8. Rye's ruling on the shelf (28 Nov)

He saw the first mock-up of the shelf, whose tiles had no pictures, beside today's Module Library. His words: "I want the module cards from before to carry over with their images and summary text on the card."

So 2.3's tiles are today's module cards: each module shows its picture, its name and its one or two line summary, with its state in words on the card. The four rows, the Next card and the count line stand. Where a module has no painting today, its coloured card with a glyph stays. The page follows the skeleton in `showing\PASS-2.md`: the work takes two thirds and the side panel (Find anything and Scarlet) the other third. The builder has this.

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 6 are the design, section 7 is the overseer's first round and section 8 is Rye's ruling on the shelf; where a line below differs from section 7, this section governs.

### Rye's answers

| Q | His answer | What the builder does |
|---|---|---|
| no. 1 (Greenhouse Q10) | "Yes with stewards holding all powers - until they pass them off" (28 Nov, coordinator session) | A holder who is not an admin gets a Greenhouse that shows only the dials and places they hold. This agrees with section 7, Q10, including its test that a holder's Greenhouse makes no request that returns what they could not read today. It still lands as its own pull request on his word in the coordinator's session. |
| no. 35 (Greenhouse Q7, Q1) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Both readings are confirmed, as section 7 asked (Q7) and as the table shown to him (Q1). "Under scaffolding" means a module chosen and waiting on answers before it can run, and the shelf invents no list of modules the platform has not built. Governance (56) is reached from the Hall, and the other game controls from the places 2.7 names. This agrees with section 7. |

### Still open, with the suggestion he will see

None. Both questions of this design are answered above.

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.3), and first on a phone as a one line block, "Ask me what a dial does." (2.13). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar. Section 8 already says the page follows the skeleton; this adds nothing to it.
- **Two thirds for the work.** The left rail (Find a dial, the season card, Waiting on the village) and the 48rem reading column stay inside the two thirds. "Find a dial" stays in the rail; it is not the side panel's Find anything.
- **Free text.** These use the shared growing text box with voice: the proposal's title and "Why the village should make this change" on Propose to the village, any dial that takes words, the words boxes inside a module's own panels, and Scarlet's own box. Dials that take numbers, keys or codes take no voice.
- **Pictures.** Module cards are ruled in section 8 and are not repeated here. Beyond them, photo reports on the Living places leaf keep the member's photo, Where the land is keeps the land's picture from above and its outline, and each place's painting sits small beside its name.
- **Full panel.** "What this does" and "Who is told" stay in full on moving a module to Members or Everyone and on go live (people see it), Propose to the village, Open the village vote, and deleting a photo in a report (it cannot be undone).
- **One line with "more".** A dial's Save on the bar (with Put it back), the Off and Preview rungs, Remove on a season (nothing saves until Save), and Hide it or Keep it on a photo report.
- **Rooms.** The row keeps Shelf, Dials, Season and Changes; the rooms Quests, Season shapes, What this village is for, Circles and map, Where the land is and Housing move behind "More rooms" at the end of the one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.
