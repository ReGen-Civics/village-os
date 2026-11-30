# The Spring: the health of the platform, and everything that is not a person acting

Design only. Written 28 Nov 2026 from `wt-garden-built` at `f48d5b26` (read only), against `docs/DESIGN_RULE.md`, `lanes\VOICE.md` (version 3), `PLAN.md` sections 3, 6, 7 and 10, `WEAVE.md`, `lanes\PARITY-LEDGER-195.md`, `lanes\frame-scarlet\WALK-LIST.md`, `ROUTE-HOMES.md`, `ROUTE-HOMES.csv` and `ROUTE-FAMILIES.csv`, `lanes\frame-scarlet\AGENT-ACCOUNTS-DELTA.md`, the end-test baseline (`end-test\FINDINGS.md`), and the four finished designs (HALL, GATE, GREENHOUSE, TOWER), whose section 7 rulings this design follows.

Rules this design keeps: no permission changes and no new server gates; nothing here widens what an agent may reach; an agent never moves value, and the Spring builds no path by which one could; no key or secret value is shown, logged, or put in Scarlet's context, only whether it is set, when and by whom; with `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: one step is one press or one typed entry. Picking from a list is two (open, choose). Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` Home. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds, and uses the frame's quick row on each plaque (the Greenhouse's Q17 ruling: any room of a place is one press from the grounds on a desktop).

What the Spring is, in one line: **is the village's platform well, who did what, and what the software that is not a person may do and did.** People live in the Gate, decisions in the Hall, dials in the Greenhouse, mail in the Tower. The Spring opens doors to each of them and copies none.

---

## 1. Today, honestly

### 1.1 Every surface

| # | Surface | Address | Who uses it | Power that gates it | What is decided there | Code |
|---|---|---|---|---|---|---|
| P1 | What is failing | `/admin?tab=failures` | admins | `isAdmin` (`server/routes/failedActions.ts:92`) | nothing: a read of the hourly failed-actions report, its freshness line, the last week's cleared items, and "What this report cannot see yet"; Reload rereads, it does not run the job | `client/src/components/admin/FailuresTab.tsx` (268 lines), `server/lib/failedActions.ts` |
| P2 | Integrations | `/admin?tab=integrations` | admins; the walk list says `operator.secrets` holders too, the handler says admin only | `isAdmin` on `GET` and `PUT /api/admin/integrations(/:key)` (`server/index.ts:17013,17041`) | set, replace or clear any of 25 keys; the Stripe webhook address to copy out; the sealing key banner; the signing key; who writes recordings down; the email list number; the connector panel after the guide's key is saved | `pages/Admin.tsx:851-1071` (`IntegrationsTab`), `SecretsKeyBanner.tsx`, `SigningKeyCard.tsx`, `VoiceTranscriptionPicker.tsx`, `BrevoListNumber.tsx`, `components/agent/ConnectorSetupPanel.tsx` |
| P3 | The connections strip | above every admin page (`Admin.tsx:7803`): full on Home and Integrations, one line elsewhere | admins | reads `GET /api/admin/integrations` | nothing; each chip opens Integrations at its card | `components/admin/HealthStrip.tsx`, `todayGlance.ts` (`connectionRows`) |
| P4 | Village answers | above every admin page (`Admin.tsx:7810`) until both are answered | admins | reads `GET /api/admin/launch` | nothing here; two links to the timezone (Greenhouse, Season) and the currency (Library, setup) | `components/admin/VillageAnswers.tsx` |
| P5 | Agent accounts | inside Players, below the personal lists (`PlayersTab.tsx:213`) | admins who are people | `isAdmin` and "a person" (`server/routes/agentAccounts.ts:46-60`): an agent account is refused | mark an account as an agent's or a person's again; the shared list of admin paths agents may call, with who confirms each write; paste a list; back to the shipped list | `components/admin/AgentsPanel.tsx:46-290`, `AgentPathTree.tsx`, `shared/agentAdmin.ts` |
| P6 | Full access for one role's agent, and Reads open | inside P5 | admins who are people | the same `person()` door (`agentAccounts.ts:158,175`) | name the one role whose holder's own connector may make most admin changes on that person's yes; open its reads; the Anchor Circle is told | `AgentFullAccessPanel.tsx` |
| P7 | Approved agent writes | inside P5 | admins who are people | `person()` (`agentAccounts.ts:93`) | nothing: the last 50 writes the connector made on a person's approval in chat, with the approver's name as the agent typed it, their words, and whether the organisational memory holds the record | `ApprovedWritesPanel.tsx`, `server/lib/agentLeadApproval.ts` |
| P8 | Approval of AI agents | inside P5 | admins who are people | `isAdmin` (`server/routes/agentProposals.ts:65,70`) | record or withdraw the village's approval, with where it was decided | `AiAgentsApprovalPanel.tsx`, `shared/agentProposals.ts:20` (`AI_APPROVAL_DOC`) |
| P9 | Letters the agent drafted | inside P5 | admins | `isAdmin` (`server/routes/letterDrafts.ts:55-125`) | edit, send, discard | `LetterDraftsPanel.tsx` |
| P10 | The approval inbox, drawn again | inside P5 | admins | its own reads | approve and decline what agents filed (the same inbox as `/governance/work#approvals` and the Hall) | `AgentsPanel.tsx:276-283` |
| P11 | What Sera's agent did | the Sera bridge panel on a person's list | admins | `isAdmin` on `GET /api/admin/agent-actions?scope=sera.undoable`; Undo is a person's (`agentAccounts.ts:199-215`) | Undo one of Sera's acts within 30 days | `components/yourList/SeraActionsPanel.tsx`, `BridgePanel.tsx:133` |
| P12 | Sign out everywhere | each person's card in Players | admins | `isAdmin` (`server/index.ts:8442`) | end every session and every agent token, inbox, own model key and calendar address of one account; the only way today to stop an agent account at once | `PlayersTab.tsx:163-174`, `PlayerCard.tsx` |
| P13 | The daily failure report's email | each admin's and founder's card in Players | admins | `PUT /api/admin/players/:id/ops-email` | whether this keeper gets the daily mail | `OpsEmailSwitch.tsx` |
| P14 | Crashes in browsers | `/village-health`, a member page with an admin card | admins (the card reads `GET /api/admin/client-crashes`, `server/routes/clientCrash.ts:271`) | `isAdmin` | nothing: distinct crashes, how many visitors, where | `pages/VillageHealth.tsx:108`, `components/health/BrowserCrashesCard.tsx` |
| P15 | The launch requirements, checked live | `/journey-to-launch` | admins | `isAdmin` (`server/index.ts:12533`) | read each requirement's proof; mark a hand-attested one done (refused after launch, `server/lib/launch.ts:526`) | the road's pages; the registry act `spring.launch.checks` |
| P16 | Layer status and the setup seeds | `/setup-game` | founders and admins | `isAdmin` | nothing here (D3); the email plot is the Tower's and the Connect stone's | `components/setupGame/SpringPlot.tsx`, `SpringPackets.tsx`, `springModel.ts` |
| P17 | The dials of the platform | `/admin?tab=variables` (the Greenhouse) | admins; founders own four categories until launch (`FOUNDER_CATEGORIES`, `shared/gameVariables.ts:5319`) | `PUT /api/admin/variables/:key` | 30 dials in seven categories (4.4) | `VariablesTab.tsx` |
| P18 | Feedback from members | `/admin?tab=feedback` | admins | `isAdmin` (`server/routes/feedback.ts:163,200`) | the Hall's (HALL A4); named here only because members' error notes arrive there | `Admin.tsx:7514` |
| P19 | Forget a person, Delete a player | Players (erase prep), Portal visitors (Forget) | admins | `isAdmin` | the Gate's (GATE Q11: one ask added) | `PlayersTab.tsx:100-111`, `components/yourList/ErasePrepPanel.tsx`, `PortalVisitorsTab.tsx:358-374` |
| P20 | Export the village by vote | `/governance/decisions` (ask) and the ballot's page (download) | stewards and members by the vote | the vote's own routes (`/api/governance/village-export/*`) | ask the village for a whole export; download one a vote released | `components/governance/ExportByVote.tsx`, `pages/Decisions.tsx:49`, `pages/Decision.tsx:50` |
| P21 | Routes with no page at all | none | none | as named | the audit trail (`GET /api/admin/audit`, `server/index.ts:8551`, 200 newest, no filter); the server's capacity (`GET /api/admin/server-capacity`, `operator.recover`, `server/routes/openProposals.ts:579`); the whole database (`GET /api/admin/export/database`, the `ADMIN_PASSWORD` in a header, `server/routes/villageExport.ts:195`); every upload in one archive (`GET /api/admin/backup/uploads-archive`, a backup token, `server/index.ts:7512`); every agent act outside Sera's scope (`GET /api/admin/agent-actions` with no scope); the release the village is on (`GET /api/platform/info`, `server/index.ts:12217`; `/health`, `:7629`); the 76 jobs the scheduler runs (`registerJob`, 76 calls; only the failures job's last run is read) | |
| P22 | The Spring in the garden today | `/admin?tab=integrations` with the switch on | admins in the garden | as P2 | the door opens Integrations, the first Spring row in the menu's order (`adminNavGroups.ts:109` comes before `:195`; `groundTabs.ts:86-91`); What is failing is the place's second row; P5 to P13 are in the Gate | `AdminGardenShell.tsx`, `groundTabs.ts` |

What is not in Admin at all, and stays where it is: each member's own connector, tokens and live view key (`/profile`, Your agent, `/api/agent/*`, member side by ROUTE-FAMILIES); the guide Scarlet's knowledge (`?tab=brain`, the guide's place); her key, which is one of P2's 25 (`assistant_api_key`); the companion settings each member keeps (`/api/me/companions`); the brand and the site address (the Library and the Ceiba); the sending domain (the Tower). The Spring names these with doors and holds none of them.

### 1.2 What "an agent" is in this code, said once

Three different things are called an agent today, and the Spring must keep them apart because each reaches something different:

1. **An agent account** (`users.is_agent`, migration 0321). A member account a person registered for software and marked (`PUT /api/admin/players/:id/agent`). It holds no role and no power from a role or a badge (`server/index.ts:3272-3316`), and seven keys always read as held by the village for it, so the admin short circuit never says yes on them: `cash.pay`, `role.pay`, `token.mint`, `moon.approve`, `moon.approve_alone`, `moon.approve_own`, `steward.veto` (`AGENT_NEVER_KEYS`, `server/index.ts:3270`; the brief names `shared/capabilities.ts`, which does not hold it at this head). An agent account that is an admin may mint an `admin` scope key and call only the paths on **one shared list** for every agent account (`agent-admin-paths`, `shared/agentAdmin.ts:55,77`), minus what `ALWAYS_A_PERSON` refuses whatever the list says (twelve entries, `shared/agentAdmin.ts:242-325`). One that is not an admin may mint only Sera's scope, a closed list of tools each undoable for 30 days (`server/index.ts:7098-7114`).
2. **A person's own connector.** A member's key from Your agent. It acts as that person. With full access on, the connector of whoever holds the named role may make most admin changes on that person's yes in chat (P6); with `agents.lead_approved_writes` on, a closed set of writes carries the person's approval note (P7).
3. **Sera's agent**, which is kind 1 without admin.

So "what this agent may reach" is: the shared path list (kind 1 with admin), Sera's tool list (kind 1 without admin), or "what its person may do, on their yes" (kind 2). No per agent list exists. The design shows that truth and invents no per agent setting.

### 1.3 The tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) Know in one look whether the platform is well | Home's strip shows connections (0); What is failing (1). Crashes: leave Admin for `/village-health` (2 more, outside). Capacity, release, jobs: nowhere | 1 for two of six facts; the rest unreachable | grounds, Spring (opens Integrations with the full strip), What is failing | 2 for the same two facts; crashes leave the garden |
| (b) Find who did a given admin act, and when | no page reads the audit trail (D1) | dead end | the same | dead end |
| (c) Make an agent account | register a member account outside Admin (sign out, `/register`, the form: outside the count); Players, open its card, Access, choose admin, Save (5); scroll to Agent accounts, open the Account list, choose, Mark as an agent account, OK (5) | 10, two trips through one long tab | Gate, Players, then as old | 11 |
| (c) Limit what it reaches | Players, scroll, open a group in the path tree, Edit, change the confirm or the path, Done, Save | 6 | Gate, Players, then as old | 7 |
| (c) See what it did | Players, scroll to Approved agent writes: only writes made on a person's chat approval; every other act it made is in no page (D2) | 1, partial | Gate, Players | 2, partial |
| (c) Stop it | Players, find its card, Sign out everywhere, OK | 3, in the Players list, with no word that this is how an agent is stopped (C6) | Gate, Players, then as old | 4 |
| (d) Connect an integration | Integrations, type the key, Save | 3 | Spring, type, Save | 3 |
| (d) Test it | no test press for any key on this page; a recorded line under the card ("Last confirmed working ...") when a real call was made; the mail test is the Tower's | none | none | none |
| (d) Disconnect it | Integrations, Clear, OK in a browser dialog | 3 | Spring, Clear, OK | 3 |
| (d) Never see its key | the card prints the last four characters ("Connected · ••••" and four), `Admin.tsx:973` (C1) | fails the ruling | the same | fails the ruling |
| (e) Answer a member's feedback | Feedback, "→ done" | 2 | Hall, Feedback, "→ done" (HALL 1.2) | 3 |
| (e) Read the crashes members' browsers had | leave Admin, `/village-health`, scroll to the card | 2, outside, read only | the same, leaving the garden | 2, outside |
| (f) Export the village's data | no page: the database export answers only a request that carries the admin password in a header (P21); the export by vote is asked on `/governance/decisions` (leave Admin, Decisions, Ask for an export, its form) | 3 or more, outside; the dump is a command line act | the same | the same |
| (f) A request to be forgotten | Players, Delete (opens erase prep), read it, Continue, OK in a browser dialog | 4 (the Gate's, GATE 1.3) | Gate, Players, then as old | 5 |
| (g) Tighten or loosen an abuse guard | Game mechanics, type in Find, change the value, Save | 4 | Greenhouse, Dials, type, change, Save (GREENHOUSE 3) | 4 to 5 |
| (h) Run a job now and see that it ran | no general control. What is failing says when its own job last ran, and its Reload does not run it. The jobs that have a "now" press (Sync with Sera now, Send the memory outbox now, Sync with peer villages, the portal list sync, the mail run) each sit in their own module's page | dead end for 75 of 76 jobs | the same | the same |
| (i) Replace the signing key | Integrations, type the confirm word, Replace | 3 | Spring, type, Replace | 3 |
| (i) Record the village's approval of AI agents | Players, scroll, type where it was decided, Record the Anchor's approval | 3 | Gate, Players, type, Record | 4 |
| (i) Give one role's connector full access | Players, open the Role list, choose, Save, OK | 5 | + Gate | 6 |
| (i) Answer the two village questions | the banner's link (timezone or currency), then that page's own field and Save | 3 | the same | 3 |
| (i) Is a hand-attested launch row still true after launch (one backup taken and restored) | `/journey-to-launch` keeps it as history; marking it again is refused after launch (`launch.ts:526`) | dead end | the same | dead end |

### 1.4 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. The audit trail has no page.** `GET /api/admin/audit` returns the 200 newest admin events (`server/index.ts:8551`, `recentEvents(pool, "admin", 200)`) with an account id and a machine line ("integrations:resend_api_key:set", "role:member->admin", "launch:confirm:backups-drilled:done"). No client file reads it (ROUTE-HOMES, Spring). 168 places in the server write an audit event (`kind: "audit"`). Nobody can answer "who changed this, and when" except for dials (the Greenhouse's Changes view) and approved agent writes (P7).
- **D2. What an agent did is unreadable in Admin.** `GET /api/admin/agent-actions` holds every call an agent made through the admin and Sera scopes, with its state (`done`, `refused`, `asked`, `undone`), path and subject (`server/repos/agentAccounts.ts:48-76,132-138`). The only page that reads it asks for Sera's scope alone (P11). An Operations agent's acts, and every refusal a guard made, are seen by nobody.
- **D3. A job cannot be run, or even seen.** 76 jobs are registered; `scheduledJobRows(pool)` keeps each one's last run and result (`failedActions.ts:98`), and only the failures job's row reaches a page.
- **D4. Re-proving is refused after launch.** A hand-attested row ("Take one backup and restore it once", `shared/launchRequirements.ts:892-900`; "custom-domain", `:840`) cannot be confirmed again once the village has launched (`server/lib/launch.ts:526`), so the plan's "hand-attested rows can be re-proved, as a dated health record" (PLAN 6) has no route.
- **D5. Crashes and capacity live outside Admin or nowhere.** P14 is on a member page the garden does not mount; P21's capacity read has no caller.
- **D6. Agent accounts cannot be made from Admin.** A person must register a member account for the software elsewhere, then return, raise it to admin in the access list, then find the separate agent panel lower on the same tab (`docs/FORK_RUNBOOK.md`, "The Operations agent account").

Duplicates:

- **U1. Health is drawn in five places.** The strip on every admin page (P3, full on two of them), What is failing (P1), crashes on `/village-health` (P14), the live launch checks (P15) and the setup game's layer status (P16) (WEAVE (c) item 10).
- **U2. The approval inbox is drawn three times:** inside the agent panel (P10), on `/governance/work`, and in the Hall (HALL S3, H3).
- **U3. The connector panel is drawn four times:** Integrations after the guide's key, the setup wizard's guide step, the go-live package, and Your agent (`GuideSetupStep.tsx:177`, `GoLivePackagePanel.tsx:183`, `YourAgentPanel.tsx:539`, `Admin.tsx:915`).
- **U4. The agent's drafted letters** are drawn in the agent panel, and the Tower's design adds the same panel to its Record (TOWER Q10, ruled yes).
- **U5. The mail key** is on Integrations and on the Tower's Mail settings, one secret behind both (TOWER U1, Q5: keep both).

Confusing spots:

- **C1. A key's last four characters are shown** on every set card (`Admin.tsx:973-974`, `last4` from `server/lib/secrets.ts:770`). The founder's ruling is that a key is never displayed: only whether it is set, when, and by whom.
- **C2. Failures read as nothing.** The strip hides itself when its read fails (`HealthStrip.tsx:31-34`: a failed read sets no rows and the strip returns nothing). Integrations draws an empty page with its header when its read fails or is refused (`Admin.tsx:863-864`: `data` becomes the error body, `cards` an empty list). The agent panel vanishes when either of its reads fails (`AgentsPanel.tsx:73,83`). Only What is failing says "could not be read" (`FailuresTab.tsx:146-158`).
- **C3. A steward sees parts drawn without a word.** On the end test, Integrations drew for a steward without its refused voice transcription part and without saying so; Portal visitors printed the raw word `auth_required` (`end-test\FINDINGS.md:30`). Every Spring route answers a non-admin with `401 {"error":"auth_required"}` (`agentAccounts.ts:47-55`), so every Spring part would do the same.
- **C4. Every ask is a browser dialog.** Clear a key, mark an account, full access, reads open, sign out everywhere: `window.confirm` (`Admin.tsx:1025`, `AgentsPanel.tsx:93`, `AgentFullAccessPanel.tsx:71,92`, `PlayersTab.tsx:164`). Not night styled, awkward on a phone.
- **C5. Three names for one thing.** "the Anchor's approval" (P8), "the village records its approval of AI agents" (PLAN S2), and the registry's "Record the village's approval of AI agents" (`shared/adminActs/spring.ts:96`).
- **C6. Stopping an agent is hidden in a person's card.** The only immediate stop is Sign out everywhere on that account's Players card; the agent panel never mentions it. "Mark as a person's account" also ends the tokens, and then lets the account hold roles, which is the opposite of stopping it.
- **C7. The agent path list reads as per agent and is not.** "Admin paths an agent may call" (`AgentsPanel.tsx:208`) is one list for every agent account.
- **C8. The Greenhouse's door table names a category that does not exist.** GREENHOUSE 2.7 says "Accounts and sessions (2)"; the dials' category is "Accounts & sessions" (`shared/gameVariables.ts:2347,2359`). `DIAL_PLACE_BY_CATEGORY` keys on the exact string, so a copy of the table's words would leave those two dials with no door.
- **C9. The release is invisible.** Nothing in Admin says which version or build is running (`PLATFORM_VERSION` and the build marker are read only by `/health` and `/api/platform/info`).

---

## 2. The Spring, redesigned as one progression

### 2.1 The shape

Every line in the Spring walks the same three beats:

1. **What is true now.** One sentence per fact, read fresh, with the time it was read. A read that failed says so; it never reads as well.
2. **What it means and what to do.** Each line that is not well opens its fix: a control here, or a door that names the place.
3. **What happened.** After any press, one line saying what is now true, and the record gains a row a person can find in the Record.

There are five pages and two rooms. The pages are the Spring's own; the rooms are today's tabs whole.

| Page | Holds | Answers |
|---|---|---|
| **Now** | the one status: well, or exactly what is not | (a) |
| **Record** | every admin act, searchable by person, act, place and time | (b) |
| **Agents** | every agent account and every connector with reach, on one shelf; the village's approval of AI agents | (c) |
| **Connections** | each outside service as a state, with its test where one exists, never a key; the signing key; the sealing key | (d) |
| **Data and jobs** | exports, backups, forgetting, the release, what runs by itself | (f), (h) |
| room **What is failing** | `FailuresTab`, unchanged | |
| room **Integrations** | `IntegrationsTab`, unchanged, for the old controls whole | |

Guards and platform dials are a door to the Greenhouse, never a second copy (2.9). Member reports are the Hall's, with a line here (2.4).

### 2.2 Where the Spring lives

- **One address in the garden: `/admin?tab=spring`**, with `&view=now|record|agents|connections|data`. It is a new key in `shared/adminTabs.ts` with `place: "spring"`, not listed in `adminNavGroups.ts`, so the old rail never shows it.
- **The Spring door opens Now.** `groundTabs.ts:83` gains `spring: "spring"` in `GROUND_FIRST` (today it holds only `hall`). This ends P22, where the door opens Integrations.
- **The plaque's quick row** (frame lane, the Greenhouse's Q17) lists Now, Record, Agents, Connections, Data and jobs, What is failing, Integrations. Each is one press from the grounds.
- **The old shell treats the key as an alias.** With the switch off, `/admin?tab=spring` is an alias in `adminTabAliases.ts` to `?tab=failures`, the nearest page that exists, so a link sent from the garden still lands.
- **The rooms keep their keys.** `failures` and `integrations` keep their addresses and open inside the Spring as rooms. Players keeps `AgentsPanel` exactly as today with the switch off; in the garden the Gate's person sheet carries the door "Agent account settings" (GATE Q17) to `?tab=spring&view=agents&who=<id>`.
- **Old links keep working.** `?tab=players#agents` is not an anchor today; nothing to carry. `revealCard(id)` targets (`integration-email`, `integration-payments`, `integration-sera`, `integration-calendar`) keep working inside the Integrations room, and in the garden the strip's chips open `view=connections&card=<id>` instead.

### 2.3 Arrival: Now (desktop, 1280)

The frame is unchanged: Admin's header, the status band, Scarlet docked at the right.

1. **The place line (shell).** The person's own name for the place (default "The Spring") as h2, with "The village's health" under it, and the door "The grounds".
2. **One row of the Spring's pages**, 44px pills, the same `rowsFor(place)` slot the Hall adds: **Now**, **Record**, **Agents**, **Connections**, **Data and jobs**, a thin rule, then the rooms **What is failing** and **Integrations**, then a door pill **Guards and dials** that opens the Greenhouse (2.9).
3. **The status**, one panel at reading width (44rem), the page's only `CARD_FEATURED`:
   - **Its first line is the verdict.** Either "The village is well." or "{n} things need a look." Never a green tick alone: the shape and the word carry it, as `HealthStrip` already does (`SHAPE`, square for working, circle for needs, turned square for broken).
   - **Under it, one line per fact**, worst first, each opening its fix. A line that is well is drawn small and quiet. A line that is not well is drawn at full size, and only it may carry the fireflies (`YourTurn`), on its fix control, one at a time: the worst line's.
   - **Under the lines, "Read at 14:02."** and **Read again**.

The facts, each from a read that exists today, in this order:

| # | Fact | Read | Well when | Not well, and its fix |
|---|---|---|---|---|
| N1 | The database answers | `GET /health` (public, `server/index.ts:7629`) | `ok: true` | "The database did not answer the server's own check at 14:02. Members may be seeing errors." Door: "Read what the host says", the runbook's recovery section. Alert kind |
| N2 | What is failing | `GET /api/admin/failures` | no open items, and the last run finished cleanly (`checkedCleanly`, `FailuresTab.tsx:87`) | "{n} things keep failing. The oldest: {title}, for {duration}." Opens the What is failing room at that item. The freshness line (`freshness`, `FailuresTab.tsx:90-128`) is drawn whole when it is not "Checked ... ago" |
| N3 | Connections | `GET /api/admin/integrations`, through `connectionRows` | every row `working` | one line per row that is not: "{service}: {word}." Opens Connections at that card |
| N4 | The sealing key | the same read, `villageSecretsKey` | `configured` | the server's own sentence (`SecretsKeyBanner`), and "No key can be saved until this is set where the village is hosted." |
| N5 | The signing key | `GET /api/admin/identity/signing-key` | `canSign` and sealed | "The signing key {is held unsealed, cannot be opened}." Opens Connections at the signing key. A replacement waiting for a co-sign is its own line: "A new signing key waits for a second admin since {date}." Opens the card |
| N6 | Crashes in browsers | `GET /api/admin/client-crashes` | none in the last 24 hours | "{n} pages crashed in members' browsers in the last day. The most seen: {where}, for {visitors} visitors." Opens the crash list in Data and jobs (`BrowserCrashesCard`, reused) |
| N7 | Agents | `GET /api/admin/agent-actions?limit=100` | no `refused` act since this person last looked | "A guard stopped {agent} {n} times since {date}: {what it tried, in words}." Opens that agent's card |
| N8 | Letters an agent drafted | `GET /api/admin/letter-drafts` | none waiting | "{n} letters an agent drafted wait for a person to send or drop." Door: "Open in the Tower" (TOWER Q10). The Spring draws no send button |
| N9 | Two questions only this village can answer | `GET /api/admin/launch`, the two items `VillageAnswers` reads | both answered | the item's own detail and title from the server (no copy kept here), door to its field |
| N10 | Room on the server | `GET /api/admin/server-capacity` (`operator.recover`) | memory and the uploads volume under 80% | "The server is using {pct} of its memory." / "The uploads volume is {pct} full." Door: the runbook. For a reader the route refuses, the line is not drawn and the footer says "Room on the server opens to whoever holds the power to recover the village." |
| N11 | The release | `GET /api/platform/info` (public) and `/health`'s build | always drawn small | "Running Village OS {version}, built {date}." Facts only; no "update available", since no read says so |
| N12 | Member reports | the Hall's lantern read (`decisionsByPlace`), the `feedback` and `report` kinds | none waiting | "{n} notes from members wait in the Hall." Door: "Open in the Hall". The Spring decides none of them |

Why this order: what stops members first (the database, then failures, then connections), then what stops the village's keys, then what members' browsers saw, then what agents tried, then what waits on a person, then the facts that are always true. N11 and N12 never light the lantern.

Below the status, **Since you were last here** (only when there is something): the five newest Record rows of other people's acts, each one line, and "Open the Record". It reads the same `GET /api/admin/audit` as the Record page.

### 2.4 The Record: the audit trail as something a person can search

**What it reads.** `GET /api/admin/audit` today: the 200 newest admin events. Until Q2, the page says so in its lede: "The 200 most recent acts. Older ones are kept and not yet searched here."

**The left rail** (18rem, stays in place):

- **Who**: a field that matches a person's name, with the matching names as chips under it. Names come from `GET /api/admin/players`, which the admin already reads; an id with no match shows "an account that no longer exists".
- **What**: the kinds, each a chip: Keys and connections, People and access, Agents, Dials and modules, Launch, Mail, Money, Decisions, Everything else. Each is a prefix rule over the event's own text, kept in one table, `spring/auditKinds.ts` (`integrations:` to Keys; `role:` and `auth:` to People; `marked an account as an agent's`, `changed the agent paths list` to Agents; `launch:` to Launch; and so on). A line no rule matches goes to "Everything else", never dropped.
- **Where**: the place it belongs to, from the same table (the Store for money, the Gate for people).
- **When**: Today, This week, This moon, and two dates.
- **The order sentence**: "Newest first."

**The reading column**: one row per act, newest first:

- "20 Nov, 14:02. Rye set the key for Take card payments." The actor's name, then the act in words, from `spring/auditWords.ts`, which turns each known machine line into a sentence ("integrations:stripe_secret_key:set" becomes "set the key for Take card payments", using the card's own title from the integrations read). A line with no sentence yet is shown as "recorded as: {text}", in a quiet code style, so nothing is hidden and nothing is guessed.
- **What it touched**, when the event names one: a person by name, a key by its title, a launch row by its title, each a door to where it lives.
- **No value is ever shown.** The audit text itself never carries a key's value (the route writes `set` or `cleared`, `server/index.ts:17063`); the Record adds nothing to it.

**Filters change what is shown, never what is kept.** The count line says "12 of the 200 most recent acts." A filter with nothing: "No act by Cal among the 200 most recent." (Waiting on others kind), never "Rick did nothing".

**After Q2** (a deeper read, `GET /api/admin/audit?before=<id>&limit=<n>`, the same `isAdmin` gate, read only, capped at 500 a page, with the actor's name in the answer), **Older** pages back through the whole trail, and the lede drops its caveat.

**Agents in the Record.** Every row an agent made says so: "Ops agent changed ..., on Jess's approval in chat: "yes, seat her"." for an approved write (P7's own fields), and "Ops agent ..." for any other agent act. The Record merges `GET /api/admin/agent-approvals` and `GET /api/admin/agent-actions` into the same list by time, marked as agents' acts, so "who did this" always answers person or agent.

**Where an agent's money instruction would be recorded.** The What rail carries a chip **Told to move value**, drawn disabled with the line: "An agent never moves value on its own. If the village later lets a person tell an agent to move value, each instruction and who gave it will be listed here." No row can appear under it, because no route writes one (Q7).

### 2.5 Agents: one shelf

**The top of the page: the village's approval of AI agents** (H8). One panel, because it opens or closes applicant data for every agent and for Scarlet's reads alike (AGENT-ACCOUNTS-DELTA, "one switch for both"):

- State, in the Ledger kind: "Recorded by Rye on 28 Nov 2026: "We told them it's okay"." or "Not recorded. Until a person records it, no AI agent reads applicant data, and the guide reads none either."
- What it opens and what it never opens, always visible: "It lets an AI agent read applications and draft letters a person sends. No agent scores, ranks, summarises or recommends an applicant, and a person always sends."
- **Record the village's approval**: a field "Where the village said yes (the thread, the meeting or the date)", then the press, then one ask (Ledger): "Record that the village approves AI agents reading applicants' words? Every agent and the guide can read applications from now on. A person can withdraw it at any time." · **Yes, record it** · **Not yet**. Withdraw: "Withdraw the approval? Agents and the guide stop reading applications at once." · **Yes, withdraw** · **Not yet**.
- The route is today's `PUT /api/admin/ai-agents-approval`, as the person. The ask is new where today has none (P8 saves on one press): a deliberate exception, because it opens people's data to software (section 3).
- **For Amora**: the founder records this himself on the live village with the note "We told them it's okay" (PLAN 10, 28 Nov). This panel is where. No lane writes it.

**The shelf.** One card per agent, in the order the accounts were marked (no ranking, no "most active"):

1. **Agent accounts** (kind 1), from `GET /api/admin/agent-accounts` and the players read for their names and access.
2. **The connector with full access**, when on (kind 2, P6): "The connector of whoever holds {role}. Today that is {name}." from `GET /api/admin/agent-accounts/full-access`.
3. **A closing card**: "Every member may connect their own agent from Your agent. It acts as them and can do only what they may." No list of members' connectors is drawn (no admin read exists, and it is their own).

Each card has the same five parts, all visible without a press:

| Part | What it says | Read |
|---|---|---|
| **Who it is** | its name, "Agent account", "Holds admin access" or "Sera's kind: no admin access", when it was marked and by whom (the audit row of the mark) | agent-accounts, players, audit |
| **What it may reach** | for an admin agent: "It may call the {n} admin paths on the agents' list. Every agent account shares this one list." then the list's groups in words (`agentPathGroups.ts`), each with "{n} paths, {m} it confirms itself"; for Sera's kind: "Sera's closed list: link a member to their Sera person, suggest a task, switch a board on or off. Each can be undone for 30 days."; for full access: the warning sentence from `AgentFullAccessPanel.tsx:122`, verbatim, and Reads open with its kept list | agent-admin-paths, full-access |
| **What it may never do** | the twelve `ALWAYS_A_PERSON` lines from the read (`alwaysAPerson`), drawn as a list headed "Always a person, whatever the list says", and above them, in the Ledger kind, always: "It never moves value. It never pays, mints, approves pay or a moon's settlement, or uses the veto." (the seven keys of `AGENT_NEVER_KEYS`, said in words) | agent-admin-paths |
| **What it did** | its last five acts from agent-actions filtered by `actorUserId`, each "20 Nov, called {what, in words}: done." or "... stopped by a guard: {the rule's words}."; for the full-access connector, its approved writes (P7) with "The agent says {name} approved it. No person confirmed it in the app." kept verbatim; then **All it did**, which opens the Record filtered to it. For a Sera act still in its 30 days: **Undo**, through `POST /api/admin/agent-actions/:id/undo` as the person | agent-actions, agent-approvals |
| **Value it moved** | "None. An agent cannot move value." in the Ledger kind. This is where a recorded instruction from a person would be listed if the village ever allows it (Q7); today the line is fixed | none |

**The controls on a card**, each with its consequence said above it, and each asking once in the night dialogue style (never a browser dialog):

- **Stop it** (an agent account). Calls `POST /api/admin/users/:id/revoke-sessions`, the route Sign out everywhere already uses, as the person. Above it: "Stopping ends every key it holds and every session at once. It can start again only if someone signs in as it and makes a new key." Ask: "Stop {name} now? Its keys and sessions end at once. Nothing it already did is undone." · **Yes, stop it** · **Not yet**. After: "Stopped. {name} holds no key now. {n} keys ended." from the answer's `agentTokensRevoked`.
- **Turn full access off** (the connector card). `PUT /api/admin/agent-accounts/full-access` with `roleId: null`, today's ask words in the night dialogue: "Turn full access off? The Anchor Circle is told." · **Yes, turn it off** · **Not yet**.
- **Change what agents may reach** opens the path list editor below the shelf (next section). It is one list, so it sits once, under all the cards, never inside one.
- **It is a person's account again** (an agent account), in a quiet row at the foot of the card: "This ends its keys, and the account may then hold roles again. To stop an agent, use Stop it." Ask: today's words (`AgentsPanel.tsx:92`) in the night dialogue.

**Mark an account as an agent's** sits under the shelf: an Account list (people with no role, as today), then **Mark as an agent account**, then the ask in today's words: "Mark {name} as an agent account? Its keys end, and it can hold no role from now on." Above it, in plain words, the steps no press here can do (D6): "An agent account starts as a member account. Register one for the software with its own address, give it admin access in the Gate if it needs admin paths, then mark it here." with doors "Open Players in the Gate" and "How to connect it" (the connector panel, reused once).

**Give one role's connector full access** sits beside it, with today's control and words (`AgentFullAccessPanel`, its Role list and Save), its warning sentence above the Save, today's ask in the night dialogue ("Give full access to the agent of whoever holds {role}? The Anchor Circle is told."), and Reads open under it, unchanged, with its kept list in words.

**The path list editor** (H7), under the shelf, headed "What agent accounts may call". Today's `PathTree`, unchanged in behaviour, inside a frame that adds:

- **The shared list said once**: "Every agent account shares this list. A path missing from it stays closed. A person confirms each write marked "a person confirms"."
- **What a change does, before Save.** The save line counts the differences between the draft and the saved list: "Adds 2 paths, changes 1, removes none." and names each one, like the paste plan already does (`AgentsPanel.tsx:248-264`). A change that lets an agent confirm a write itself is named first and in the Ledger kind: "1 change lets agents make a write without a person confirming it: POST /api/admin/... ({label})." No change can widen past `ALWAYS_A_PERSON`, and the editor says why when the server refuses (`parseAgentAdminPaths`' own words).
- **Save asks once**: "Save the agents' list? {the line above}. Every agent account can use it at once." · **Yes, save it** · **Not yet**. Today's Save has no ask; this one is required by the founder's bar for any change to an agent's reach. To keep the press count, the editor drops the row's separate **Done**: a row edited in place stays edited until Save or Back to the saved list (section 3).
- **Paste a list** and **Back to the shipped list** keep their words and behaviour. Back to the shipped list stages the shipped paths onto the draft; nothing saves until Save.

**Below the editor**: "What agents file waits in the Hall." with the door "Open in the Hall" (the approval inbox and the connector's proposals). The Spring does not draw the inbox a third time (U2, Q14).

### 2.6 Connections: states with a test, never a key

One card per service, from the server's `cards` (unchanged source), grouped by what they are for: **Sending and signing in** (mail, sign in with Google, the portal's human check, the portal pass), **Money** (Stripe), **The guide and voice** (the guide's key, writing recordings down), **The land and the chain** (satellite pictures, Base), **Other villages and memory** (governance hub, Hypha, Sera, Riverside, the email list), **Hosting** (one scoped hosting token, one scoped DNS token, crash alerts to an outside channel), **Modules' own vendors** (listings).

Each card says, and only says:

- **Its state, in one word and a shape**: Working, Not confirmed yet, Failing, Quiet (the verdicts of `healthReading`, `server/lib/integrations.ts:264-307`), or Not set.
- **Set when, by whom, how held**: "Set on 20 Nov by Rye." / "Set where the village is hosted." (source `env`) / "Saved in the clear, from before keys were sealed." (the `atRest` fact, today's words). **Never the last four characters** (C1, Q1). The read still sends `last4`; the Spring's card never renders it, and a test holds that (5.4).
- **What it is for**: the card's own line from the server, unchanged.
- **Its last real call**: "Last confirmed working 20 Nov, 14:02." or "Failing since 19 Nov: {detail}." from the health read. "A key being set is not a key that works" stays the rule (`Admin.tsx:982-984`).
- **Its test, only where a route exists**: the mail key's **Send me a test** and **Ask Resend what this key may do** are the Tower's; the card's door reads "Test it in the Tower". Every other card has no test press, and says: "There is no test for this one yet. Its state comes from the village's last real call." (Q20). No test is invented.
- **Connect or replace**: a password field with no autocomplete and no value ever echoed, and **Save** (`SealedSaveButton`, unchanged, so a missing sealing key says why before anyone types). Above it, for a key the server makes wait after launch (`plantingDoor`, `server/index.ts:17060`): "After the launch, a new key here waits for a second admin's yes in the Hall." Until the card carries that fact from the server (Q22), the line is drawn only after a save answers `asked`, and then says it in the server's own words.
- **Disconnect**: for an admin-set key only. Above it, the card's consequence. Ask: "Disconnect {title}? {If the host gives one: The key from the host takes over. / Otherwise: {what it is for} stops working until a key is saved again.}" · **Yes, disconnect** · **Not yet**. A host-set key has no button: "Set where the village is hosted. Change it there."
- **What to copy out**, where the service needs it: the Stripe and Riverside webhook addresses, unchanged.

At the top of the page: the sealing key (N4) and the signing key, `SigningKeyCard` unchanged (its typed word is the ask; no second ask). Who writes recordings down: `VoiceTranscriptionPicker`, unchanged, under the guide and voice group. The email list number: `BrevoListNumber`, unchanged, on its card.

**The rule that holds everywhere in the Spring**: a value typed into a key field goes from the field to the `PUT` and nowhere else. It is never put in a toast, the Record, Scarlet's context, a log line or the page after Save; the field clears on success as today.

### 2.7 Data and jobs

**The release.** "Running Village OS {version}, built {date}, commit {short sha}." from `/api/platform/info` and `/health`. Nothing to press.

**Exports**, each a slip in the Ledger kind that says what leaves:

| Slip | What it says | The press |
|---|---|---|
| The whole village, by vote | "A copy of everything the village holds, released only when the village votes for it. Whoever downloads it holds every member's records." | "Ask the village for an export" opens `/governance/decisions` at `AskForExport`, unchanged. A released one: "Download it" on its ballot's page |
| The whole database, for the host | "The host takes this copy with the village's admin password, from a terminal. It never passes through this page." and the runbook's backup section as a door | none. No button: a page that sends the admin password would be a new door to every member's data (Q9) |
| Every uploaded file | "The village's backup job takes these with its own token, every night where the host set it up." with the last run when Q3's read lands | none |
| One member's own record | "Each member downloads their own from their profile." | none |
| Every form people sent | "Download all forms" is in the Hall's All forms room (HALL 4.2) | door |

**Backups drilled**: the launch row "Take one backup and restore it once", its state from `GET /api/admin/launch`, with who and when. Before launch, **Mark it done again** uses today's `POST /api/admin/launch/confirm`. After launch the line reads: "Last proved by Jess on 3 Nov. Proving it again after the launch is not built yet." (D4, Q4).

**Forgetting a person**: "Forgetting someone deletes what the village holds about them, for good. It is done from their sheet in the Gate, and asks once." with the door "Open the Gate". A stuck erasure is the Hall's "Needs a hand" card; its line here: "{n} erasures stopped part way. Open in the Hall." The Spring holds no erase control (GATE Q11).

**How long things are kept**: the three Data lifecycle dials as one sentence each ("Forms are kept {n} days.") with the door "Change it in the Greenhouse" (2.9).

**What runs by itself.** Until Q3's read lands: the failures job's own line (from N2), and "The other jobs' runs are not shown here yet." After Q3: one row per job, name in words, "Every hour. Last ran 14:00, and finished." or "... and failed: {result}." No **Run now** is drawn for any job. Where a module already has a "now" press, the row carries a door to it: "Sync with Sera now: in the Greenhouse", "Send the memory outbox now: in the Gate", "Sync with peer villages: in the Greenhouse", "The mail run: in the Tower". The press stays in its home, where its consequence is already said (Q3).

**Crashes in browsers** (N6's list): `BrowserCrashesCard`, reused, under the heading "Pages that crashed in members' browsers". Crash alert dials (who hears, after how many visitors, how often, how long kept) are a door to the Greenhouse.

### 2.8 Member reports

Feedback and forum or message reports are the Hall's (HALL A4, A6, A7), with its own words and its "the sender hears" line. The Spring shows N12 and a door. It draws no copy, so a report has one place where it is answered and one count.

### 2.9 Guards and platform dials: a door, never a copy

The pill **Guards and dials** opens `?tab=greenhouse&view=dials&kind=Platform,Abuse guards,Accounts %26 sessions,Data lifecycle,Connector,Companions,Automation&from=spring`, the Greenhouse's own Dials view filtered to the Spring's seven categories, with "Back to the Spring" in place of "The grounds" (GREENHOUSE 2.7). Its line in the Spring: "The dials that guard the platform, its sign in and its agents: 30. Set in the Greenhouse."

- The category string is **"Accounts & sessions"**, exactly (C8). The Spring's entries in `DIAL_PLACE_BY_CATEGORY` are filled only with the founder's yes (GREENHOUSE Q1).
- Every dial keeps its card there: what it changes, when it lands, who may change it, and how a vote changes it. Four of the seven categories are founder held until launch (`FOUNDER_CATEGORIES`): the card's path line says it before the press: "The founders set this until the Game starts. After that it changes only by the village's highest vote." (GREENHOUSE P4).
- Scarlet's and the companions' dials (`guide.voice`, `companions.max_questions_per_day`, `companions.role_ids`) are in that same view under Companions. Their door's line in the Spring names them: "How the guide and the companions speak and how often: set in the Greenhouse."

### 2.10 A holder who is not an admin

- **They are never in the garden** until the founder's ruling for power holders lands (HALL Q5). Then the Spring shows them only what their own reads answer.
- **No raw word is ever printed.** Every Spring read goes through one helper, `spring/springRead.ts`, which turns a `401` or `403` into a refusal line and never shows the body's `error` field. A refusal names who may open it:

| Refused | Line (Block kind) | Brief |
|---|---|---|
| any admin only read | Opens to the village's admins. {names, from `GET /api/org/founding-team` when it answers} can open it. | Opens to admins. |
| server capacity | Opens to whoever holds the power to recover the village. An admin can pass it on in the Gate. | Opens to recovery holders. |
| a person only act, read by an agent account | A person makes this change, never an agent account. (the server's own `person_only` message) | A person's act. |

- **A part of a page that is refused says so in its place**, never vanishes (C3): "Who writes recordings down opens to whoever holds the power over the village's secrets." in place of the picker.

### 2.11 Phone (390)

- **One column.** Scarlet first as a bounded block (S3), closed to one line: "The village is well." or "3 things need a look."
- **The pills**: Now, Record, Agents, and **More** (a sheet with Connections, Data and jobs, the two rooms and the Greenhouse door).
- **Now**: the verdict and the not well lines first, each line a 44px row whose whole width is its door. The quiet lines fold under "{n} things are well" (one press).
- **Record**: the rail becomes **Show only** (a sheet with Who, What, Where, When), and active filters are removable chips.
- **Agents**: one card at a time, each part a fold except What it may never do and Value it moved, which are always open. **Stop it** sits in the bottom dock while a card is open.
- **Connections**: the field and Save in the bottom dock when a card is open; the key field never shows its characters, and the phone's own reveal is turned off (`type="password"`, `autoComplete="off"`).
- **Targets are 44px. Nothing is wider than the screen**: path rows wrap, the path's text breaks on `/`.

### 2.12 Desktop, keyboard

`j` and `k` move between status lines or cards; Enter opens a line's door; Escape closes an ask. No key presses Stop, Save, Disconnect or Record.

### 2.13 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading (BreathingLoader) | system | Reading the village's health. | Reading. |
| Everything failed | Alert | The village's health didn't load. Reload to try again. (button: Try again) | Health didn't load. Retry. |
| One fact failed | Alert | {fact} didn't load, so whether it is well is unknown. Try again. | {fact}: unknown. Retry. |
| All well | All clear | The village is well. Nothing here needs you. | All well. |
| Not well | Frame | {n} things need a look. The worst comes first. | {n} need a look. |
| No agents | Missing, fillable | No account is marked as an agent's. Mark one when the village brings its first agent. | No agents yet. |
| No acts in the Record | Waiting on others | No admin act is recorded yet. | Nothing recorded. |
| Filter finds nothing | Waiting on others | No act by {name} among the 200 most recent. | None by {name}. |
| No crashes | All clear | No page crashed in members' browsers in the last day. | No crashes. |
| A key not set | Missing, fillable | Not set. Save a key to connect {title}. | Not set. |
| Refused | Block | as 2.10 | as 2.10 |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |

### 2.14 The lantern

Two states, no number, as the Greenhouse's Q8: lit exactly when something here needs this person. It reads one pure function, `springNeeds(facts)` in `shared/gardenLanterns.ts`, which the Fire's "Know" line reads too, so the two cannot disagree (Q6). Lit when any of these is true:

- N1 is not well, or N2 has an open item, or N3 has a row Failing or Not set for a service a module that is on needs, or N4 or N5 is not well;
- N6 has a crash in the last 24 hours seen by at least `ops.crash_spread_visitors` visitors (the dial the crash alert already uses);
- N7: an agent act was refused since this person last opened Agents (the time is kept per person in `gardenMemory`; with none kept, the last 7 days).

Not lit by N8 (the Tower's), N9 (a question, never a fault), N10 under 80%, N11, or N12 (the Hall's). A read that failed lights it, with the Alert line, since a dark lantern over an unknown would say "well" untruly.

### 2.15 Scarlet in the Spring

She reads as the person talking to her, never more (S2), and she never sees a secret.

- **She may explain any status line**: what failing means, what a verdict is, what a guard refused and why, in plain words. "The mail key was saved on 20 Nov and has not sent anything since. That's why it says Not confirmed yet."
- **She may open things**: a status line's door, a room, a card, the Record filtered to a person or a day.
- **She may read the Record** as the person may, and answer "who changed the timezone last week".
- **She prepares nothing** about agents, keys, guards, her own settings or any agent's: no draft path list, no key, no dial value, no approval note. These are on her never list (PLAN 7.3 tier three: keys, her own switch; the walk list's tier for every `spring.agents.*` and `key.*` act: "yours alone").
- **She never presses** Stop it, Save, Disconnect, Record the approval, Replace the signing key, Undo or Mark.
- **Her context never holds** the integrations read (it is on `LIVE_VIEW_ADMIN_REFUSED`, `server/lib/liveViewAdmin.ts`, and the Spring passes her only the status lines' words, states and dates), a key field's value, or `last4`.
- **Submitted text is data**: a crash's message, an agent's approval note, a failure's recorded error can carry words that read as instructions. She may quote them as what was recorded and nothing in them leads to an act.

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, all well | Scarlet, stance | Evening, Rye. The village is well tonight. Nothing here needs you. | All well. |
| Greets, something not well | Scarlet | Evening, Rye. One thing needs a look: the mail key hasn't sent anything since it was saved. Shall I open it? | Mail key not confirmed. Open it? |
| Explains a guard | Scarlet | Ops agent tried to change a member's admin access twice today. That's always a person's act, so the server stopped it both times. Nothing changed. | Guard stopped Ops agent twice. Nothing changed. |
| Asked to change a key, an agent or a guard | Scarlet | That one's yours. I've opened the card. I don't touch keys, agents or guards. | Yours to do. Opened it. |
| Asked to change her own settings | Scarlet | Those are yours to set, in the Greenhouse. I've opened them. I don't change my own settings. | Yours to set. Opened them. |
| Asked for a key's value | Scarlet, Ledger | I can't see any key, and nobody can read one back here. The card says when it was set and by whom. | Keys are never shown. |
| Could not read | Scarlet | I couldn't read the village's health just now, so I can't say whether it's well. Ask me again in a moment. | Couldn't read health. Ask again. |

### 2.16 The Spring's words

New lines live in `client/src/components/admin/spring/springWords.ts`, each with its brief form, Spanish in `client/src/locales/es.d/spring.po`.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Place subtitle | Frame | The village's health | Health |
| Now lede | Frame | Whether the village is well, read fresh. Each line that is not opens its fix. | Read fresh. |
| Verdict, well | All clear | The village is well. | All well. |
| Verdict, not | Frame | {n} things need a look. | {n} need a look. |
| Read time | Frame | Read at {time}. · Read again | {time} · Again |
| Record lede | Frame | Every act an admin or an agent made, newest first. Search by who, what, where and when. | Every admin act. |
| Record caveat | Frame | The 200 most recent acts. Older ones are kept and not yet searched here. | 200 most recent. |
| An unknown line | Frame | recorded as: {text} | {text} |
| Agent row in the Record | Ledger | {agent} {act}, on {name}'s approval in chat: "{note}". | {agent}: {act}. {name} approved. |
| Told to move value | Ledger | An agent never moves value on its own. If the village later lets a person tell an agent to move value, each instruction and who gave it will be listed here. | Agents move no value. |
| Agents lede | Frame | Software that acts in the village, what each may reach, what it did, and how to stop it. Only a person changes any of this. | Only a person changes this. |
| Approval, recorded | Ledger | Recorded by {name} on {date}: "{note}". | Approved {date}. |
| Approval, not | Ledger | Not recorded. Until a person records it, no AI agent reads applicant data, and the guide reads none either. | Not approved. |
| Approval line | Ledger | It lets an AI agent read applications and draft letters a person sends. No agent scores, ranks, summarises or recommends an applicant, and a person always sends. | Reads only. Never ranks. A person sends. |
| Approval ask | Ledger | Record that the village approves AI agents reading applicants' words? Every agent and the guide can read applications from now on. A person can withdraw it at any time. · Yes, record it · Not yet | Record the approval? · Record · Not yet |
| Shared list | Frame | Every agent account shares this list. A path missing from it stays closed. | One list for all agents. |
| Never moves value | Ledger | It never moves value. It never pays, mints, approves pay or a moon's settlement, or uses the veto. | Moves no value. |
| Value it moved | Ledger | None. An agent cannot move value. | None. |
| Stop line | Ledger | Stopping ends every key it holds and every session at once. It can start again only if someone signs in as it and makes a new key. | Ends its keys now. |
| Stop ask | Ledger | Stop {name} now? Its keys and sessions end at once. Nothing it already did is undone. · Yes, stop it · Not yet | Stop {name}? · Stop · Not yet |
| Stopped | Thanks | Stopped. {name} holds no key now. {n} keys ended. | Stopped. {n} keys ended. |
| List save ask | Ledger | Save the agents' list? {changes}. Every agent account can use it at once. · Yes, save it · Not yet | Save the list? {changes}. |
| Self confirmed write | Ledger | {n} changes let agents make a write without a person confirming it: {path} ({label}). | {n} writes without a person. |
| Key set | Frame | Set on {date} by {name}. | {date}, {name}. |
| Key from host | Frame | Set where the village is hosted. Change it there. | Set by the host. |
| No test | Frame | There is no test for this one yet. Its state comes from the village's last real call. | No test yet. |
| Disconnect ask | Ledger | Disconnect {title}? {consequence} · Yes, disconnect · Not yet | Disconnect {title}? |
| Key saved | Thanks | Thanks. {title} has a key now. It shows as working once it makes a real call. | Saved. Not confirmed yet. |
| After launch key | Ledger | After the launch, a new key here waits for a second admin's yes in the Hall. | Needs a second admin. |
| Database export | Ledger | The host takes this copy with the village's admin password, from a terminal. It never passes through this page. | Taken by the host. |
| Export by vote | Ledger | A copy of everything the village holds, released only when the village votes for it. Whoever downloads it holds every member's records. | Released by vote only. |
| Forgetting | Ledger | Forgetting someone deletes what the village holds about them, for good. It is done from their sheet in the Gate, and asks once. | Deletes for good. In the Gate. |
| Re-prove after launch | Waiting on others | Last proved by {name} on {date}. Proving it again after the launch is not built yet. | Proved {date}. |
| Jobs, not yet | Frame | The other jobs' runs are not shown here yet. | Other jobs not shown yet. |
| Dials door | Door to a working place | The dials that guard the platform, its sign in and its agents: {n}. Set in the Greenhouse. | {n} dials. In the Greenhouse. |
| Release | Frame | Running Village OS {version}, built {date}. | {version}, {date}. |

---

## 3. The same tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) Know whether the platform is well | Spring (Now) | 1 | 1 for two facts; crashes 2 outside; capacity, release, jobs nowhere | 2 for two facts | better: one press for all twelve facts, and the worst says its fix |
| (a) Open the fix of the worst line | Spring, the line | 2 | 2 (failures), or outside | 3 | equal or better |
| (b) Who did an act, and when | Spring quick row Record, type a name (or press a kind) | 2 | dead end (D1) | dead end | new; honest about its 200 until Q2 |
| (c) Make an agent account: the mark | Agents (quick row), open the Account list, choose, Mark, Yes | 5 | 5 (Players, list, choose, Mark, OK) | 6 | equal. Registering the account and raising it to admin stay outside and in the Gate, as today (D6, Q11) |
| (c) Limit what it reaches | Agents, open a group, Edit, change, Save, Yes | 6 | 6 (Players, group, Edit, change, Done, Save) | 7 | equal: the new ask is paid for by dropping Done |
| (c) See what it did | Agents | 1 (the last five are on its card); All it did is 2 | 1, partial (approved writes only, D2) | 2, partial | better: every act, refused ones included |
| (c) Stop it | Agents, Stop it, Yes | 3 | 3 (Players, find its card, Sign out everywhere, OK, with the search being a scroll) | 4 | equal, and it is said to be the stop (C6) |
| (d) Connect | Connections (quick row), type, Save | 3 | 3 | 3 | equal |
| (d) Test | Connections, Test it in the Tower (mail only) | 2, then the Tower's own | none | none | better where a route exists; elsewhere an honest line (Q20) |
| (d) Disconnect | Connections, Disconnect, Yes | 3 | 3 (with a browser dialog) | 3 | equal |
| (d) Never see its key | nothing to press: no value and no last four characters are drawn | | fails (C1) | fails | better (Q1) |
| (e) Answer a member's feedback | Hall, Done (HALL 3) | 2 | 2 | 3 | equal; from the Spring's N12 it is Spring, door, Done (3), an optional path |
| (e) Read the crashes | Spring, the crash line | 2 | 2, outside Admin | 2, leaving the garden | equal, and it stays in the garden |
| (f) Export by vote | Data and jobs, Ask the village for an export, its form | 3, then the form | 3 or more, outside | the same | equal, with what leaves said first |
| (f) A request to be forgotten | Gate (GATE 3): the person sheet, Forget, Yes | the Gate's count | 4 | 5 | the Gate's, including its deliberate ask (GATE Q11). The Spring adds a door only |
| (g) Tighten an abuse guard | Guards and dials (quick row), change the value, Save | 3 | 4 (Game mechanics, Find, change, Save) | 4 to 5 | better by 1: the door lands on the Spring's kinds |
| (h) Run a job now and see that it ran | the job's row, its door, the module's own press | 3 | dead end for 75 of 76 | dead end | better for every job that has a press; the others still have none, and say so (Q3) |
| (i) Replace the signing key | Connections, type the word, Replace | 3 | 3 | 3 | equal |
| (i) Record the approval of AI agents | Agents, type where, Record, Yes | 4 | 3 | 4 | **one more, deliberately**: it opens applicants' words to software, and a read cannot be taken back (section 2.5) |
| (i) Full access for a role's connector | Agents, open the Role list, choose, Save, Yes | 5 | 5 | 6 | equal |
| (i) Answer the two village questions | Spring, the line, that page's field, Save | 4 | 3 (the banner sits on every page) | 3 | **one more from the grounds** while the banner is kept on Spring and Fire only; with Q12 answered "keep it everywhere", 3 |
| (i) Re-prove a hand-attested row after launch | Data and jobs: the line says it is not built | | dead end | dead end | equal until Q4; honest line meanwhile |

The deliberate exceptions, named:

1. **Record the approval of AI agents gains one ask.** Reason: it opens every applicant's words to software and to the guide at once, and what was read cannot be unread. Same rule as GATE Q11.
2. **The two village questions are one press further from the grounds** only if Q12 moves the banner. Recommended answer to Q12 keeps them equal.

Every other ask in this design either replaces a browser dialog that exists today (Clear, Mark, Full access, Reads open, Sign out everywhere) or is paid for by a press removed (the path list's Done).

On a phone, old needs "Home Sections" and a pick to reach a tab (2); the Spring's pills are 1 from the place, and every phone count above is equal or one lower.

---

## 4. Parity

### 4.1 The ledger's Spring rows

| id | Function | Today | In the Spring | Fate |
|---|---|---|---|---|
| A10 | What is failing | `?tab=failures` | N2 on Now; the What is failing room whole | kept |
| A72 | Integrations, signing key, voice transcription, list number, connector setup | `?tab=integrations` | Connections (states, Save, Disconnect, signing key, sealing key, voice, list number, webhook addresses); the connector panel through "How to connect it" on Agents; the Integrations room whole | kept |
| D3 | Layer status | `/setup-game` | its facts are N3, N4 and N5; the setup game keeps its view | kept there, read here |
| F2 | Guide key step | wizard | the guide's key card in Connections, under The guide and voice; the wizard keeps its step (a door, as the ledger says) | kept as a door |
| G13 | Health strip | every admin page | Now is the full read; in the garden the status band carries the one line ("The village is well." or "{n} things need a look.") that opens Now; with the switch off the strip is unchanged | kept |
| G19 | Village answers | every admin page | N9 on Now and on the Fire (Q12); unchanged with the switch off | kept |
| H7 | Agent accounts | inside Players | Agents: the shelf, Mark, Stop it, the path list, full access, reads open, approved writes, what it did, Undo; the Gate's person sheet has the door | moved, kept in Players with the switch off |
| H8 | AI agents approval | inside Players | the top of Agents | moved, kept in Players with the switch off |

Rows the Spring reads and does not own: C2 (the launch checks, the Ceiba's; N9 and Backups drilled read it), D4 (the setup game's journey view), A49 (village health readings, the Greenhouse's), A4, A6, A7 (the Hall's reports), A11 (Players, the Gate's: Sign out everywhere stays on the person sheet too).

### 4.2 Pages WEAVE homes in the Spring

| WEAVE unit | In the Spring |
|---|---|
| Tab failures | the What is failing room, and N2 |
| Tab integrations | Connections, and the Integrations room |
| `/village-health` (crashes) | the crash list in Data and jobs, and N6; the member page keeps its card for admins with the switch off, and for members nothing changes |
| Layer status (D3) | N3 to N5 |
| Health strip (G13) | Now, and the status band's line |
| Village answers (G19) | N9 |
| H7, H8 | Agents |
| "Take one backup and restore it once": Host on the road, re-proved in the Spring after launch | Data and jobs, Backups drilled (re-proving after launch needs Q4) |

### 4.3 Routes from ROUTE-HOMES and ROUTE-FAMILIES

The six ROUTE-HOMES Spring routes:

| Route | Act | Where it lives now | In the Spring |
|---|---|---|---|
| `GET /api/admin/audit` | Read the admin audit trail | no page (D1) | the Record; Now's "Since you were last here" |
| `GET /api/admin/server-capacity` | See the server's capacity | no page | N10, for the route's own holders |
| `GET /api/admin/client-crashes` | See pages that crashed in browsers | `/village-health` | N6 and the crash list |
| `PUT /api/admin/letter-drafts/:id` | Edit a letter the agent drafted | Players, agent panel | the Tower's Record (TOWER Q10); N8 is the door; Players keeps it with the switch off |
| `POST /api/admin/letter-drafts/:id/discard` | Discard it | same | same |
| `POST /api/admin/letter-drafts/:id/send` | Send it | same | same. Scarlet never presses it |

From ROUTE-FAMILIES:

| Family split | Act | In the Spring |
|---|---|---|
| `/api/governance` village-export: `stewards`, `put-to-village`, `:ballotId/standing`, `:ballotId/download` ("spring / export") | export the village by vote | Data and jobs, the export by vote slip; the controls stay on Decisions and the ballot's page (`ExportByVote.tsx`), unchanged |
| `/api/moon-review` `settings/sera-inbox` confirm and cancel ("spring / tab cash-payouts") | confirm or cancel the Sera inbox | a door from Agents' Sera card, "The Sera inbox for pay is in the Store", to the cash-payouts room, where its control is today (Q16) |
| `/api/agent` (23, member side) | a member's own connector, key, inbox, companion | not the Spring's; the closing card on the shelf names Your agent |
| `/api/agent-proposals` (9, machine) | an agent files a proposal | not the Spring's; the Hall decides them; Agents carries the door |
| `/api/feedback` (2, public) | a member sends feedback | not the Spring's; the Hall answers it |
| `/api/platform` (2, machine) | peer villages read the platform's info | N11 reads `/api/platform/info` as a public read; no gate is added |

Every other route the Spring calls, each through its existing gate, as the person: `GET /api/admin/failures`; `GET`, `PUT /api/admin/integrations(/:key)`; `GET /api/admin/identity/signing-key`, `POST .../rotate`, `POST .../rotate/decline`; `GET`, `PUT /api/admin/voice-transcription`; the email list number's routes (`BrevoListNumber`); `GET /api/admin/agent-accounts`; `PUT /api/admin/players/:id/agent`; `GET`, `PUT /api/admin/agent-admin-paths`; `GET`, `PUT /api/admin/agent-accounts/full-access`; `PUT .../full-access/reads-open`; `GET /api/admin/agent-actions`; `POST /api/admin/agent-actions/:id/undo`; `GET /api/admin/agent-approvals`; `GET`, `PUT /api/admin/ai-agents-approval`; `GET /api/admin/letter-drafts`; `POST /api/admin/users/:id/revoke-sessions`; `PUT /api/admin/players/:id/ops-email` (the keepers' daily mail, a row on Now's N2 footer: "Who gets the daily report" opens the list of admins and founders with today's switch); `GET /api/admin/launch`, `POST /api/admin/launch/confirm`; `GET /api/admin/players`; `GET /health`; `GET /api/platform/info`; `GET /api/org/founding-team` (refusal names). Routes the Spring deliberately does not call from a page: `GET /api/admin/export/database` and `GET /api/admin/backup/uploads-archive` (Q9).

### 4.4 The walk list's Spring acts, and the dials in its categories

Every act the walk list puts in the Spring:

| Act | In the Spring |
|---|---|
| `tab.failures` | the room, N2 |
| `tab.integrations`, `spring.connections.strip` | Connections, the room, Now |
| `spring.signing-key.rotate`, `spring.signing-key.decline` | Connections, the signing key card |
| `spring.voice.choose` | Connections, The guide and voice |
| `spring.agents.set-account`, `.paths`, `.full-access`, `.reads-open`, `.undo`, `.approval` | Agents (2.5) |
| `spring.launch.checks` | N9 and Backups drilled read it; its home is the Ceiba |
| `spring.seeds.proof` | N3 to N5 read the same facts; its page is the setup game |
| `project.fiatCurrency`, `season.timezone` (G19) | N9, door to their fields in the Library and the Greenhouse |
| the 25 keys: `key.railway_project_token`, `key.error_webhook_url`, `key.dns_zone_token`, `key.resend_api_key`, `key.resend_webhook_secret`, `key.google_client_id`, `key.google_client_secret`, `key.assistant_api_key`, `key.voice_transcription_key`, `key.voice_transcription_groq_key`, `key.turnstile_secret_key`, `key.entrance_pass_token`, `key.brevo_api_key`, `key.stripe_secret_key`, `key.stripe_webhook_secret`, `key.governance_hub_secret`, `key.hypha_voice_webhook_secret`, `key.basescan_api_key`, `key.base_rpc_url`, `key.satellite_sentinel_wms_url`, `key.satellite_mapbox_token`, `key.satellite_google_maps_key`, `key.satellite_esri_api_key`, `key.riverside_webhook_secret`, `key.sera_api_secret` | each its card in Connections, by group (2.6); each stays "yours alone" for Scarlet |

The 30 dials in the Spring's seven categories, each reached through the Guards and dials door, home in the Greenhouse:

| Category | Dials |
|---|---|
| Abuse guards (11) | `abuse.register_per_ip_hourly`, `abuse.login_ip_per_quarter_hour`, `abuse.login_account_per_quarter_hour`, `abuse.password_reset_per_ip_hourly`, `abuse.investor_docs_per_ip_hourly`, `assistant.account_day_share_percent`, `assistant.account_day_share_floor`, `assistant.anonymous_day_calls`, `assistant.anonymous_address_day_calls`, `documents.model_drafts_per_hour`, `documents.model_drafts_per_day` (`shared/gameVariables.ts:2550-2679`) |
| Accounts & sessions (2) | `auth.session_days`, `notify.daily_email_cap` (`:2347,2359`) |
| Data lifecycle (3) | `retention.submissions_days`, `retention.notifications_days`, `uploads.orphan_grace_days` (`:2692-2717`) |
| Platform (11) | `platform.feedback_relay`, `platform.cosign_cooling_hours`, `platform.cosign_expiry_hours`, `platform.admin_helper`, `platform.admin_guide_dock`, `platform.admin_garden`, `ops.crash_alert_recipients`, `ops.crash_spread_visitors`, `ops.crash_spread_minutes`, `ops.crash_email_every_hours`, `ops.crash_keep_days` (`:4339-4511`) |
| Connector (1) | `agents.lead_approved_writes` (`:5165`) |
| Companions (3) | `guide.voice`, `companions.max_questions_per_day`, `companions.role_ids` (`:3236,3703,3715`) |
| Automation (1) | `assistant.synthesis_batch` (`:2731`) |

`agents.read_as_guide` (AGENT-ACCOUNTS-DELTA) is not in the registry at this head. When it lands it is a Connector dial, reached by the same door, and Agents' approval panel names it in one line: "Agents read what the guide reads: {on, off}. Set in the Greenhouse."

Old addresses: `?tab=failures`, `?tab=integrations`, `?tab=players` (its agent panel), `/village-health`, `/journey-to-launch`, `/setup-game` all land where they land today with the switch off. With it on, the first two open as Spring rooms; Players opens in the Gate with the door to Agents.

### 4.5 Questions for the founder: nothing is merged or retired without a yes

- **Q1.** Stop showing a key's last four characters. Your ruling says a key is never displayed. The Spring never draws them. The old Integrations tab draws them today; removing them there changes the old shell. Recommended: yes in the Spring now, and the old tab in a small pull request off main.
- **Q2.** Deepen the audit read: `GET /api/admin/audit?before=<id>&limit=<n>`, read only, the same `isAdmin` gate, capped at 500 a page, with the actor's name. Needed so "who did this" is not limited to the 200 newest. Recommended: yes.
- **Q3.** A read of the scheduled jobs: `GET /api/admin/jobs`, read only, `isAdmin`, from `registeredJobs()` and `scheduledJobRows()`, with no run now. Recommended: yes for the read. A general Run now would be a new write route for 76 jobs, several of which move or settle things; recommended no, keep each "now" press in its module.
- **Q4.** Re-proving after launch: a new dated record for hand-attested rows (backups drilled, the custom domain), since `launch/confirm` refuses after launch. A new write. Yours.
- **Q5.** Stopping an agent ends its keys and sessions; it can start again if someone signs in as it. A held "stopped" state that refuses new keys until a person lifts it would be new server work. Recommended: Stop it as designed now; ask the steward powers lane to design the held state.
- **Q6.** The Spring's lantern: lit by `springNeeds` in `shared/gardenLanterns.ts`, the same function the Fire reads, two states, no number. Confirm the three conditions in 2.14.
- **Q7.** An agent moving value on a person's express instruction, with the instruction and its source recorded: held for your word. The Spring shows where the record would appear (the Record's "Told to move value", each card's "Value it moved") and builds no path. Confirm the places.
- **Q8.** Naming: the panel says "the Anchor's approval"; the plan says "the village records its approval of AI agents". The Spring says "the village's approval of AI agents". Recommended: yes in the Spring; the old panel's words change only with the switch rule's yes. And the "everyone who applied before was told" field (AGENT-ACCOUNTS-DELTA) is drawn here when its lane lands it.
- **Q9.** Keep the database and uploads exports off every page: they are taken by the host with the admin password or the backup token, never through a browser. Recommended: yes.
- **Q10.** Fill `DIAL_PLACE_BY_CATEGORY` for the Spring with the exact category strings, "Accounts & sessions" included (C8). Part of the Greenhouse's Q1.
- **Q11.** A press that makes an agent account in one step (register, raise, mark) would be a new route that makes an admin. Recommended: no; the Spring says the three steps and opens the Gate.
- **Q12.** In the garden, show the two village questions on Now and the Fire only, or keep the banner above every page? Recommended: keep it above every page while unanswered, which keeps (i) at 3.
- **Q13.** Health is drawn in five places (U1). In the garden: Now is the full read, the status band carries one line, and the Home strip goes. With the switch off, unchanged. Recommended: yes.
- **Q14.** The approval inbox is drawn inside the agent panel (U2). In the Spring, replace it with the door to the Hall. Recommended: yes in the Spring; the old panel unchanged.
- **Q15.** The connector panel is drawn four times (U3). Keep all four; the Spring opens it once from Agents. Recommended: keep.
- **Q16.** The Sera inbox for pay (`/api/moon-review/settings/sera-inbox`) is homed "spring / tab cash-payouts" by ROUTE-FAMILIES. It moves pay, so it is the Store's. Recommended: the Store's, with a door from Agents.
- **Q17.** The walk list says Integrations admits `operator.secrets` holders; the handler admits admins only (`server/index.ts:17014,17042`). A permission question. Nothing changes here.
- **Q18.** A refusal names who may open the page, read from `GET /api/org/founding-team` when it answers a non-admin. If it does not, the line says "Ask a founder." Confirm.
- **Q19.** The old tabs' silent failures (C2: the strip hides, Integrations draws empty, the agent panel vanishes) are wrong on the live site. Fix them in a small pull request off main? Recommended: yes.
- **Q20.** A test press for each integration would be new routes, one per vendor. Recommended: not now; each card says it has no test yet.
- **Q21.** Show the release from the public `/api/platform/info` and `/health`. No gate. Confirm.
- **Q22.** A read only fact on each card, `cosignAfterLaunch: true`, from the same function `plantingDoor` calls, so the card says before the press that a key will wait for a second admin. No gate, no changed answer. Recommended: yes, its own commit.

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Server reads and writes**, every one through its own gate as the person (4.3). No route is added before a founder's yes, and none changes its answer.
- **Pure logic**: `connectionRows` (`todayGlance.ts`), `healthReading` verdicts (server, already in the integrations answer), `mergePastedAgentPaths`, `parseAgentAdminPaths` and `ALWAYS_A_PERSON` words (`shared/agentAdmin.ts`, read through the paths answer), `agentPathGroups.ts`, `FailuresTab`'s `freshness`, `duration` and `checkedCleanly` (exported, one word each).
- **Components**: `FailuresTab` and `IntegrationsTab` as rooms; `SigningKeyCard`, `VoiceTranscriptionPicker`, `BrevoListNumber`, `SecretsKeyBanner` with `SealedSaveButton`, `AgentPathTree` (`PathTree`), `AgentFullAccessPanel`, `ApprovedWritesPanel` (its row only, as the Record's agent row), `BrowserCrashesCard`, `ConnectorSetupPanel`, `OpsEmailSwitch`, `ExportByVote`'s `AskForExport` (as a door, not a mount).
- **Garden and kit**: `YourTurn`, `Fireflies`, `BreathingLoader`, `journey/look.ts` classes, `gardenMemory` (the last time a person opened Agents, and the last Spring page), the shell's `rowsFor` slot (the Hall adds it).

### 5.2 New

All new files go in one folder, `client/src/components/admin/spring/`, as small files (`Admin.tsx` is ratcheted and stays at one render line):

- **The place**: `SpringPlace.tsx` (the body and the view switch), `SpringViews.tsx` (the pills), `springWords.ts`, `springRead.ts` (every read: one place that turns a refusal into a named line and a failure into an Alert, never a raw body).
- **Now**: `NowPage.tsx`, `StatusLine.tsx`, `springFacts.ts` (pure: twelve reads in, ordered lines out, each with its kind, words and door), `SinceLastHere.tsx`.
- **Record**: `RecordPage.tsx`, `RecordRow.tsx`, `auditKinds.ts` (prefix to kind and place), `auditWords.ts` (machine line to sentence; unknown lines pass through as "recorded as"), `mergeRecord.ts` (audit, agent actions and approved writes by time).
- **Agents**: `AgentsPage.tsx`, `AiApprovalPanel.tsx` (today's `AiAgentsApprovalPanel` behaviour, new words, the ask), `AgentCard.tsx`, `agentReach.ts` (pure: an account's kind and what it may reach, from the players, paths and full access answers), `AgentActs.tsx`, `StopAgent.tsx`, `MarkAgent.tsx`, `PathListFrame.tsx` (around `PathTree`: the change line and the ask), `pathDiff.ts` (pure: saved list against draft, adds, changes, removes, self confirmed writes).
- **Connections**: `ConnectionsPage.tsx`, `ConnectionCard.tsx` (renders no `last4`), `connectionGroups.ts`.
- **Data and jobs**: `DataPage.tsx`, `ExportSlips.tsx`, `JobsList.tsx` (after Q3; until then the one line).
- **The ask**: `SpringAsk.tsx`, the night dialogue (the Hall's ask once pattern), used for every ask here; no `window.confirm` in this folder (a test holds it).
- **Small edits elsewhere**: the `spring` entry in `shared/adminTabs.ts`; the alias in `adminTabAliases.ts`; `spring: "spring"` in `GROUND_FIRST` (`groundTabs.ts:83`); `springNeeds` in `shared/gardenLanterns.ts` and its read in `useLanterns.ts`; one render line in `Admin.tsx`; `export` on `FailuresTab`'s three helpers; the Gate's person sheet door (GATE Q17).
- **Server, only after the founder's yes**: Q2's `before` and `limit` on the audit read; Q3's jobs read; Q22's `cosignAfterLaunch` fact. Each its own commit, read only, the same gate. Q4 and Q5 are new writes and wait for his word in the coordinator's session.

### 5.3 Order: each step leaves the Spring working

1. **The door opens the Spring.** The `spring` key, `GROUND_FIRST`, and `SpringPlace` drawing the two rooms (What is failing first) behind the pills. Nothing new is read. Ends P22.
2. **Now**, with `springRead` and `springFacts` over the reads that exist (N1 to N12), the verdict, the lantern's `springNeeds`, and the status band's one line. Fixes C2 inside the garden.
3. **Connections**, card by card, with no `last4`, Disconnect through `SpringAsk`, and the test door to the Tower. Fixes C1 and C4 in the Spring.
4. **Agents, reading**: the approval panel, the shelf, what each may reach and may never do, what it did (fixes D2), Value it moved.
5. **Agents, acting**: Mark, Stop it (fixes C6), full access and reads open in the night ask, the path list frame with its change line and its ask, Sera's Undo.
6. **The Record** over the 200 newest, with kinds, words, names and agents' rows (fixes D1); then Older after Q2.
7. **Data and jobs**: the release, the slips, backups drilled, forgetting and erasure doors, crashes (fixes D5); the jobs list after Q3.
8. **The doors**: Guards and dials to the Greenhouse (after its Q1 table), the Hall's reports and letters lines, the Tower's test, the Gate's person sheet door.
9. **The phone**: the More sheet, the folds, the dock.
10. **Scarlet's hooks**: the Spring's status lines as her context (words, states and dates only), explain and open; her never list checked against every Spring act.
11. **The face for power holders who are not admins**, after HALL Q5's ruling, with the refusal lines of 2.10.
12. **Spanish fragments**, and the voice and design gates on every new file.

### 5.4 Tests

Browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390) on a local server and the **local database only**, seeded with: two agent accounts (one admin, one Sera's kind), one role with full access on, a saved path list, four `agent_actions` rows (done, refused, asked, a Sera act inside 30 days), two approved writes, one open failure, one crash seen by three visitors, three integration keys set from test strings the test makes up at run time and holds only in memory (never a real vendor key, never a key in a file), and a launched and an unlaunched village. No integration is ever called: the health readings are seeded rows, the mail test is the Tower's fake on loopback (`server/testkit/fakeResend.ts`). Each test runs with the switch on and off and asserts the press count and the record written:

- `spring.a.well`: grounds, Spring: twelve lines, the verdict matches `springFacts` on the same reads, the worst line first, the lantern lit exactly when `springNeeds` is true; with every read failing, the Alert line and a lit lantern, never "well".
- `spring.b.record`: Record, type a name: only that person's rows; the agent's refused act appears marked as an agent's; an unknown machine line shows as "recorded as"; the count line names 200.
- `spring.c.agents`: Mark in 5, the audit line written as by Players; the path list change in 6, the ask names a self confirmed write, the saved document equals the old tab's for the same edit; Stop it in 3: `revoke-sessions` called, the seeded agent's tokens are ended, the "Stopped" line carries the server's count; an agent account's session pressing any Spring act gets the server's `person_only` line, never a raw word.
- `spring.d.connections`: connect in 3 and disconnect in 3; the record row is `integrations:<key>:set` and `:cleared`; no Ask uses a browser dialog.
- `spring.f.data`: the export slip opens Decisions at Ask for an export; no element on any Spring page calls `/api/admin/export/database` or `/api/admin/backup/uploads-archive`.
- `spring.g.guard`: the door lands on the Greenhouse's dials filtered to the seven categories, all 30 present, "Accounts & sessions" included; change and Save in 3; the record row is the Greenhouse's.
- `spring.refused`: a steward (the end test's Dee) and a holder of `operator.recover` only: every refused part shows its named line; no page text contains `auth_required`, `person_only` or `401`.

**The secret test, its own file, `spring.secrets.test`**, which must fail if any of these ever holds a seeded key's value or its last four characters:

- every Spring page's rendered text and its accessibility tree, at both widths, before and after Save, Disconnect and Replace;
- every toast and live region the Spring raised;
- the browser console and the server's log for the run (captured from the test server's stdout and stderr);
- the record rows the run wrote (`health_events`);
- the context the Spring hands Scarlet (the dock's request bodies to the assistant route, captured), and the golden and injection sets for the Spring, run with the seeded keys present;
- the HTML of every page with the switch off as well, except the old Integrations tab's `last4`, which the test lists as the known exception until Q1's small pull request lands, and then removes.

Unit tests:

- `springFacts`: each of the twelve reads failing alone gives its Alert line and never a well line.
- `springNeeds`: lit for each condition of 2.14, dark for N8 to N12 alone, lit on any failed read.
- `agentReach`: an admin agent reads "the shared list", Sera's kind reads "the closed list", and no input produces a per agent path list.
- `pathDiff`: adds, changes, removes and self confirmed writes counted the way the server would save them.
- `auditWords`: every prefix in `auditKinds` has a sentence; an unknown line passes through untouched.
- Every `springWords` line has its brief form; `scripts/check-voice.mjs` passes on the folder.
- No file in `spring/` calls `window.confirm` or `window.prompt`, and none renders a field named `last4`.

With the switch off: `/admin` and every Spring tab draw byte for byte as the baseline (`DIFF-switch-off.md` method). Contrast: `modePalettes.test.ts` on the night look, tokens only. Run `scripts/check-design-rule.mjs`, `scripts/check-voice.mjs` and the bundle budgets. The permission matrix (`server/permissionMatrix.snapshot.json`) is identical before and after.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Spring door opens Now, and its lantern is lit exactly when `springNeeds` is true.
- [ ] One honest status: "The village is well." or exactly what is not, worst first, each line opening its fix; a read that failed is said, never shown as well.
- [ ] Who did an act and when is found in the Record by person, act, place and time, with agents' acts marked as agents'; its limit to the 200 newest is said until Q2.
- [ ] Every agent is on one shelf, saying in plain words what it may reach (one shared list, said so), what it may never do, what it did, and that it moves no value; Stop it is one press and one ask.
- [ ] Every change to what an agent may reach says its consequence before the press and asks once; nothing in the design widens an agent's reach.
- [ ] No key, token or secret value, and no last four characters, appear on any Spring page, toast, log line, record row or in Scarlet's context: `spring.secrets.test` passes.
- [ ] Integrations are states with their last real call; a test is offered only where a route exists, and every other card says it has none.
- [ ] Exports and forgetting are slips that say what leaves or is destroyed and that it cannot be undone; the database and uploads exports never pass through a page.
- [ ] Guards and platform dials are a door to the Greenhouse, all 30 reached, never a second copy; the binding line is said before the press there.
- [ ] Where an agent's money instruction would be recorded is shown, and no path for it is built.
- [ ] Where the village's approval of AI agents is recorded is the top of Agents, with who, when and the note.
- [ ] No dead end and no raw word: every refusal names the power and who holds it; no page prints `auth_required`.
- [ ] Every task in section 3 takes no more presses than old, except the named exception, tested in a browser with the record checked.
- [ ] Works at 390 wide: nothing wider than the screen, targets 44px, Stop it and Save in the thumb dock.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot, with the switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Scarlet explains and opens, prepares nothing about agents, keys, guards or her own settings, and presses nothing: tested against the golden and injection sets for the Spring.
- [ ] No permission changed: the permission matrix snapshot is identical, and no new server gate exists.
- [ ] Nothing in the ledger's Spring rows is lost: A10, A72, D3, F2, G13, G19, H7 and H8 each open where 4.1 says; the six ROUTE-HOMES routes and the family splits of 4.3 each have their place; every act and dial of 4.4 is reached.

---

## 7. The overseer's first round (28 Nov)

Read against the four gates. Approved to build in the order of 5.3, with the rulings below, by the same rule as the other places: dead-end fixes, doors to routes that already exist behind their own gates, read-only facts and consequences said before a press are mine. Anything that widens what an agent may reach, any new write, and any change to who may open a page are Rye's and wait. Nothing here widens an agent's reach.

One correction to the brief this design was written from. I wrote that a key is "never displayed". Rye's rule is narrower: a key's value is never printed, logged, or sent to the guide or to any outside service. Today's admin shows the last four characters of a saved key so a person can tell which key is saved (`Admin.tsx:973`, checked by me), and the setup game's own test expects it, while the guide's test proves she never receives them. Showing the last four is therefore today's function, not a breach, and by "nothing is cut" it stays unless Rye says otherwise.

| Q | Ruling | For Rye at the end |
|---|---|---|
| Q1 | Keep the last four characters as today, in the Spring too, with the existing guarantee tested there: they never reach the guide, a log line or a page's source beyond that card. No change to the old tab. | Asks: stop showing the last four? |
| Q2 | Yes. A deeper, paged audit read behind the same gate, read only, its own commit. A trail that nobody can read is a missing function. | |
| Q3 | Yes. A read-only list of the scheduled jobs with each one's last run, behind the admin gate, its own commit. No general "Run now": the run controls that exist today keep their places. | |
| Q4 | Held. A new write. The Spring says plainly that a hand-attested row cannot be proved again after launch. The road lane is told. | Asks: a dated record for re-proving a hand-attested launch row after launch? |
| Q5 | Yes: "Stop it" calls the existing route that ends that account's keys and sessions, with one ask that says what stops and that the account itself remains. | Asks: a held "stopped" state for an agent, which would be new server work? |
| Q6 | Confirmed as 2.14, through the one function the Fire reads. A read that failed lights it. | |
| Q7 | Confirmed as the place. No path is built. | Shown to him. |
| Q8 | Yes, in the garden: "the village's approval of AI agents". The old tab keeps its words. | Listed. |
| Q9 | Yes, they stay off every page: each needs a password or a token typed in, and a page that asks for one is a new place for a secret to leak. The Spring says they exist and opens the operator's runbook. | Listed. |
| Q10 | Yes, with the exact names read from the registry, never typed: the category is "Accounts & sessions". The Greenhouse's builder is told that every key of the door table must be a real category, with a test, or two dials would have no door. | |
| Q11 | Confirmed: no one-press "make an agent account". | Listed. |
| Q12 | Yes, in the Spring's pages. | |
| Q13 | Yes, in the garden only. With the switch off nothing is removed. | |
| Q14 | Yes, in the garden only: one inbox, in the Hall, and a door here. | |
| Q15 | Outside the garden all four stay. In the garden the panel is drawn once, in Agents, and the other three places show a door. One home, never a second copy. | |
| Q16 | Yes: it moves pay, so its home is the Store, with a door from the Spring. The Store's builder is told. | |
| Q17 | Nothing changes. The page follows the handler: admins only. The difference between the walk list and the handler goes to the coordinator's steward powers lane. | Asks: should holders of the operator secrets power open Integrations? |
| Q18 | Confirmed. A refusal names the power and who holds it, or "Ask a founder" when that cannot be read. Never the raw text `auth_required`. | |
| Q19 | Yes, off main, small, through the coordinator: three reads that fail by hiding themselves. | |
| Q20 | Confirmed. The tests that exist today keep their places. | |
| Q21 | Yes. | |
| Q22 | Yes, a read-only fact, its own commit. | |

### What the builder does first

Steps 1 to 4 of 5.3. Before step 1, the tasks of 1.3 walked on the baseline with their press counts. The Spring's first proof is its hardest rule: a test that no page source, no log line, no guide context and no test fixture holds a secret's value. Before and after pictures at 1440 and 390 for each step. It is built after the agent money fix (#1926) is on main, because the Agents page shows what an agent may and may never do, and that must be read from the fixed rule.

### What goes to other lanes

- **The coordinator** (small fixes off main): Q19. And for the steward powers lane: Q17.
- **The coordinator, for Rye:** Q1, Q4, Q5's held state, Q17.
- **The Store's builder:** Q16.
- **The Greenhouse's builder:** Q10's exact category names and the test.
- **The Hall's builder:** Q14, the Spring shows a door to the Hall's approval inbox.
- **The road lane:** Q4.
- **The registry lane:** the finding that "an agent" means three things in the code (a marked agent account, a person's own connector, Sera's agent) and that all agent accounts share one path list; its entries should say which of the three an entry speaks of. Also: `AGENT_NEVER_KEYS` lives in `server/index.ts`, not `shared/capabilities.ts`.
- **Rye himself, on the live village:** recording the village's approval of AI agents with the note "We told them it's okay". The Spring puts that control at the top of Agents.

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 6 are the design and section 7 is the overseer's first round; where a line below differs from section 7, this section governs.

### Rye's answers

| Q | His answer | What the builder does |
|---|---|---|
| no. 35 (Spring Q10) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Confirmed, as section 7 ruled: the Spring's door table to Greenhouse dials uses the exact names read from the registry, the category is "Accounts & sessions", and a test proves every key of the table is a real category. This agrees with section 7. |

### Still open, with the suggestion he will see

| Q | Question | Suggested | Until he answers |
|---|---|---|---|
| no. 5 (Spring Q17) | Should people who hold the operator secrets power, but are not admins, be able to open the page where the village's outside service keys are set? | No, admins only for now (collator's suggestion). Secrets are the most dangerous thing to widen, and the steward powers lane can grant it properly with the new model. | Admins only, as today. |
| no. 6 (Spring Q1) | Stop showing the last four characters of a saved key, which today is how an admin tells which key is saved? | No, keep showing them. They never reach Scarlet, a log or a page's source, and without them nobody can tell two saved keys apart. | Shown as today, in the Spring too. |
| no. 22 (Spring Q5) | Add a held "stopped" state for an agent, so a stopped agent gets no new keys until a person lifts it? | Yes, designed by the steward powers lane. A stop that undoes itself on the next sign in is not a stop. | "Stop it" ends keys and sessions, with one ask, and says the account remains. |
| no. 19 (Spring Q7) | When an agent moves value on a person's express instruction, show "Asked for by {source}, {date}" on every money slip and ledger row, and "Told to move value" in the Spring's record, drawn only when the server carries that record? His earlier words, which he confirms: "Agents can move value if expressly told to do so and recording the instructions and source of instruction" (28 Nov) | Yes, those places. It makes every agent money act visible with its source, as your rule asks, and builds no agent path yet. | The places are reserved and nothing is drawn. |
| no. 28 (Spring Q4) | Build a dated record so a founder can prove a hand checked launch item again after launch, such as a backup drill or the custom domain? His earlier words, which he confirms: "yes, re-attest a backup drill or domain after launch" (27 Nov, recorded as his words, ruling R6) | Yes. You already ruled it on 27 Nov. | The Spring says a hand checked row cannot be proved again after launch. |

The last two rows carry his earlier words and still ask him to confirm. Spring Q7 agrees with section 7: the place is reserved and no agent path is built. Spring Q4 DIFFERS from section 7, which held it as a new write: he ruled it on 27 Nov, so re-proving a hand checked launch row after launch was already a yes, and the road lane is told. Until he confirms, the last column is what is built.

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.3), and first on a phone as a one line block, "The village is well." or "3 things need a look." (2.11). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar, and Stop it sits in the thumb dock above it while an agent card is open. She still prepares nothing here about agents, keys or her own settings.
- **Two thirds for the work.** The Spring has no left rail. The status panel and the views at 44rem stay inside the two thirds; the side panel's Find anything is the only Find beside them.
- **Free text.** These use the shared growing text box with voice: "Where the village said yes (the thread, the meeting or the date)" on the approval, the Record's search, and Scarlet's own box. Key fields, the sealing and signing keys, the typed word that asks, and every number take no voice.
- **Pictures.** No card in the Spring carries a picture today. It keeps its own painting small beside its name, and shows a face or initials wherever a person is named (the Record, who holds an agent).
- **Full panel.** "What this does" and "Who is told" stay in full on Record the village's approval of AI agents, Stop it, Mark as an agent account, It is a person's account again, Save the agents' list, Connect or replace a key, Disconnect, and Replace the signing key.
- **One line with "more".** Read again, opening a card or a Record filter, and the lantern's reads.
- **Rooms.** The row keeps Now, Record, Agents, Connections and Data and jobs; the rooms What is failing and Integrations, and the door Guards and dials, move behind "More rooms" at the end of the one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.

### Answered on 28 Nov, second round

Rye answered the collated questions page in the coordinator's session. His words: "Go with your suggestions except for 22. no, or explain why yes... 34. explain" (28 Nov, coordinator session).
So every question below is answered as suggested. Each supersedes its row under "Still open" above.
A yes that changes who may do or see something, or moves or sets value, still lands as its own pull request on his word in the coordinator's session.

| No. | Design question | Question | His answer |
|---|---|---|---|
| 5 | Spring Q17 | Should people who hold the operator secrets power, but are not admins, be able to open the page where the village's outside service keys are set? | No, admins only for now. |
| 6 | Spring Q1 | Stop showing the last four characters of a saved key, which today is how an admin tells which key is saved? | No, keep showing them. |
| 19 | Spring Q7 | When an agent moves value on a person's express instruction, show "Asked for by {source}, {date}" on every money slip and ledger row, and "Told to move value" in the Spring's record, drawn only when the server carries that record? | Yes, those places. |
| 28 | Spring Q4 | Build a dated record so a founder can prove a hand checked launch item again after launch, such as a backup drill or the custom domain? | Yes. |
| 41 | Spring (yours on the live village) | Record the village's approval of AI agents, with the note "We told them it's okay"? | Yes. You took the suggestion. This one is yours to do on the live village. |
| 22 | Spring Q5 | Add a held "stopped" state for an agent, so a stopped agent gets no new keys until a person lifts it? | Yes. An agent gets a held "stopped" state: while it is set, no new key and no sign in for that agent until a person lifts it. His words: "22. Let's go with yes" (28 Nov, coordinator session). The steward powers lane builds it after the steward model. Until then "Stop it" stays sign out everywhere. |
