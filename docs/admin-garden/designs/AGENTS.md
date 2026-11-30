# The Dovecote: every agent act, who directed it, and the power to use agents

Design only. Written 28 Nov 2026 from `wt-garden-built5` at `1f9973e7` (train 150's tree with the garden mounted, read only), the money fix at `origin/wt/frame-money-floor` (`shared/valueRoutes.ts`), the registry's rulings at `origin/wt/frame-route-homes` (`shared/adminActs/ruled.ts`), the steward powers lane's model at `origin/wt/stewards-hold-powers` (`docs/POWER_SOURCES.md`), `design\SPRING.md` (its 1.2, 2.5, Q5, Q7, Q11, Q14 and every settled answer), `showing\PASS-2.md`, the end of `showing\RELEASE-1.md`, `lanes\VOICE.md`, and `QUESTIONS-FOR-RYE.md` items 18 to 23 and 44.

The request, verbatim (Rye, 28 Nov 2026): "Any account with agent permissions to act on the Game (currently only founders/stewards and the Game Role that I hold in Ops) But this is a power "Agent powers" in admin. We need a new Section for all agent actions and who directed them in the new "Agent" section in admin that would have all the admin powers, who holds them, ability to assign them, their history, and anything else you think this new section should have".

Rules this design keeps: it changes no permission by itself and adds no gate; every change of that kind is named in section 4 and waits for Rye's word in the coordinator's session. Nothing here widens what an agent may reach. An agent moves value only when a person expressly tells it to, with the instruction and its source recorded, and until the recorded-instruction check exists no path for that is drawn. No AI selects, ranks, scores or recommends applicants. Scarlet never presses send, and never edits her own settings or any agent's. Agents never gain a power through a title or a badge. A key's value is never shown; a saved integration key keeps its last four characters as today, and an agent token shows its name and prefix as Your agent does, never its value. With `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: as SPRING.md. One press or one typed entry is one step; picking from a list is two; "Old" is today's admin with the garden off, from `/admin` Home; "Garden now" starts on the grounds; "New" starts on the grounds and uses the plaque's quick row.

What the section is, in one line: **what software did in the village, on whose word, what it may and may never do, who may have it act for them, and how to stop it.**

---

## 1. Today, honestly

### 1.1 What "an agent" is in the code

SPRING.md 1.2 found three meanings. I checked each at this head:

1. **An agent account.** `users.is_agent` (migration 0321), set by `PUT /api/admin/players/:id/agent` (`server/routes/agentAccounts.ts:67`), refused when the account holds a role or a power (`:75`). It gets nothing from a role or a badge (`capabilityCtx`, `server/index.ts:3272-3316`), and seven keys read as the village's for it (`AGENT_NEVER_KEYS`, `server/index.ts:3270`). If it is an admin it may mint the `admin` scope; if not, only Sera's `sera.undoable` (`server/lib/agentTokens.ts:59-66,167-168`).
2. **A person's own connector.** A member's token from Your agent (`POST /api/agent/tokens`, `server/index.ts:7098-7114`), 24 scopes (`AGENT_SCOPES`, `agentTokens.ts:93`). It acts as its holder: every admin call is dispatched with the holder's own session (`asHolder`, `server/routes/agentMcp.ts:179`), so the holder's own route gates run after the agent's rules. With the `admin` scope it reaches `admin_request`: the shared path list, the shipped reads (`shared/agentAdmin.ts:77-103`), and, for one role only, full access and reads open (`agentAdmin.ts:530-579`).
3. **Sera's agent.** Kind 1 without admin.

**Which one Rye's sentence covers.** "Agent permissions to act on the Game ... in admin" is the `admin` scope: kind 1 with admin, and kind 2 with the `admin` scope, full access included. A member's connector with member scopes also acts on the Game, as that member and within their own powers; it is named in the section and is not what "Agent powers" gives.

### 1.2 Who may have an agent act for them today, and by what rule

The rule is one line: **only a holder `isAdmin` admits may mint the `admin` scope** (`adminAllowed: holderIsAdmin`, `server/index.ts:7101-7104`). `isAdmin` (`server/index.ts:1977-1995`) admits:

- an account whose role is `admin` or `founder` (`userIsAdmin`, `:1973-1975`);
- a live holding of a power group that carries admin access (`roles.grants_admin`, 0307; `server/lib/groupAdmin.ts:1-25,49-60`): Rye's 31 Oct ruling, "admin access only, for Founders Circle and steward roles". This is what "stewards" means here today: the Steward Circle group, not the steward title the steward powers lane is building.

**The Game Role he holds in Ops** is the full-access switch: one ROLE named in Admin (`PUT /api/admin/agent-accounts/full-access`, `agentAccounts.ts:175`), reaching only a token whose holder holds a live seat in it at the moment of the call (`holdsLiveSeat`, `server/repos/agentAccounts.ts:210`). It works through `admin_request`, so that holder must also be an admin to hold the `admin` scope at all.

**Where the code does not match his sentence:**

- **M1. It is not a power.** No capability key exists for it. It follows admin access, so nobody can be given it alone, taken off it alone, listed as holding it, or traced in a history. `shared/capabilities.ts` holds `org.seatAgent` ("Seat and unseat the software agents that hold roles", `:74,378`), which is about seating agents, not using one.
- **M2. Plain admins hold it too.** Every account with the `admin` role, founder or not, steward or not.
- **M3. "Stewards" is a group, not a title.** A steward without the Steward Circle's admin group cannot mint the scope; a member of an admin group who is not a steward can.
- **M4. Full access is one role, and it needs admin besides.** A seat in the role without admin access gives an agent nothing in admin.
- **M5. Every member may connect an agent** with member scopes and act on the Game as themselves. True to "it can do only what they may", and outside his list.

### 1.3 Where an agent's acts are recorded, and who can read them

| Record | Written by | What it holds | What it lacks | Read by |
|---|---|---|---|---|
| `agent_actions` (0321, `drizzle/0321_agents_in_the_village.sql:47-65`) | `recordAgentAction` (`server/repos/agentAccounts.ts:110`), from `admin_request` (`server/lib/agentMcp.ts:823-836`) and Sera's tools (`server/lib/seraAgent.ts:99,284`) | the token, `actor_user_id` (the token's holder: the agent account, or the person whose connector it is), scope, tool, method, path, subject, a hash of what was asked, state `done`, `refused`, `asked` or `undone` | the words asked, who told it, from where, why a refusal happened | `GET /api/admin/agent-actions` (`agentAccounts.ts:199`, `isAdmin`, filters by scope only, 100 newest); the only page reading it asks for Sera's scope (`SeraActionsPanel.tsx` on a person's list) |
| `health_events`, kind `agent_mcp` | every connector write tool (`server/routes/agentMcp.ts:243-252`) | a machine line: tool, token prefix, "written", "refused" or "asked", `actorKind: "agent"` | the same | `GET /api/admin/audit`, the 200 newest admin events, no page (SPRING D1) |
| `health_events`, kind `audit`, lead approved writes | `recordLeadApproval` (`server/lib/agentLeadApproval.ts:121-139`), before the write | what was written, the approver's name **as the agent typed it**, their words, the summary the agent gave | any proof a person confirmed in the app | `GET /api/admin/agent-approvals`, the last 50 (`ApprovedWritesPanel.tsx`) |
| `health_events`, kind `audit`, full access writes | `recordFullAccessWrite` (`server/lib/agentFullAccess.ts:76-78`), before the write | method, path, summary, recipients of a send, approver and note as typed | the same | the audit read only |

So: **"for whom" is recorded** (the holder), **"directed by" is recorded only as words the agent typed**, and only for approved and full-access writes. The confirm token proves a second call happened; it does not record who said yes.

### 1.4 How an agent is stopped today

- **Sign out everywhere** on its card in Players (`POST /api/admin/users/:id/revoke-sessions`, `server/index.ts:8442-8449`): bumps the account's token version and ends every agent token, inbox, own model key and calendar address (`endAgentReach`, `agentTokens.ts:447`). It is not held: anyone who signs in as the account can mint a new key the same minute (SPRING C6, Q5).
- **The holder revokes a token** on Your agent (`DELETE /api/agent/tokens/:id`).
- **Mark as a person's account again** also ends the tokens, and lets the account hold roles, which is the opposite of a stop.
- Rye ruled a held stop on 28 Nov: "22. Let's go with yes" (no new key and no sign-in until a person lifts it, built by the steward powers lane after the steward model). Not built at this head.

### 1.5 The tasks today

| Task | Old (garden off) | Steps | Garden now | Steps |
|---|---|---|---|---|
| (t1) See what agents did, and for whom | Players, scroll to Approved agent writes: only approved writes; every other act and every refusal is on no page | 1, partial | Gate, Players, then as old | 2, partial |
| (t2) Give an account the ability to use an agent | make them an admin: Players, open the card, Access, choose admin, Save (gives the whole admin panel, M2); or full access for a role: Players, open the Role list, choose, Save, OK | 5 | + Gate | 6 |
| (t3) Limit what an agent may reach | Players, scroll, open a group, Edit, change, Done, Save; one list for every agent | 6 | + Gate | 7 |
| (t4) Stop one agent now | Players, find its card, Sign out everywhere, OK; not held | 3 | + Gate | 4 |
| (t5) Find who told an agent to do one thing | only for an approved write, as the agent typed it; scan the last 50 | 1, partial; otherwise dead end | + Gate | 2, partial |

---

## 2. The section

### 2.1 Where it lives

| Candidate | What it gives | What it costs |
|---|---|---|
| (a) views inside the Spring | no new place, no art; SPRING 2.5 already drew the shelf | reads as a tab in health, two presses from the grounds by the door and one by the quick row, under a lantern that also means "the database"; the opposite of "a new Section" |
| (b) opened from Scarlet, in the side panel and from her figure | one press from every screen | puts the controls Scarlet must never touch (any agent's settings, the stop, the power) inside her own panel; the panel is a third of the width, too narrow for a record with five filters; a person cannot tell her acts from the controls over her |
| (c) an eleventh place | one press from the grounds; its own lantern; its own address; reads as its own section | one painting on the night map, one plaque, a lantern slot and a place on the grounds' layout; its own lazy chunk, measured into the admin ceiling |

**Recommended: (c), an eleventh place, "the Dovecote"**: the birds that carry a message on someone's word and come home. It is the only one that reads as a section, keeps the controls apart from the guide, and puts "what agents did" where a founder looks. Scarlet's panel and her figure carry one door to it ("What agents did"), which costs nothing and is a door, never a copy. Q1.

Built under Release 2's contract, so moving between (a) and (c) is only the door: `client/src/components/admin/dovecote/place.ts` with `views: did, powers, may, agents, history`, `first: "did"`, subtitle "What agents did, and on whose word"; `panel.tsx` draws each view; the address is `/admin?place=dovecote&view=<view>` with Release 3's parameters (`&agent=<id>`, `&who=<id>`, `&act=<id>`). Nothing goes in `adminNavGroups` or `shared/adminTabs.ts`. With the garden off, the address lands on `?tab=players`, where today's agent panel is.

**What moves out of SPRING.md, and what stays.** Moves here whole: section 2.5 (the approval of AI agents, the shelf, Mark, Stop it, full access, reads open, the path list editor, approved writes, Sera's Undo, the door to the Hall's inbox), its words in 2.16 (Agents lede to Self confirmed write), its tests in `spring.c.agents`, and its rows H7 and H8. Stays in the Spring: Now's N7 and N8 as status lines that open this place (N7 no longer lights the Spring's lantern: one fact, one lantern); the Record keeps agents' rows marked as agents', each with a door here; Connections keeps every key. The Spring's "Agents" pill becomes a door pill to the Dovecote.

### 2.2 The layout (PASS-2)

Two thirds for the work, the side panel in the right third with Find anything above Scarlet, on every view. A narrow left rail holds the filters of the view that has them. One row of views: **What agents did**, **Agent powers**, **What agents may do**, **Each agent**, **History**. The place's painting sits small by its name; every person named shows a face or initials. On a phone, one column, filters behind "Filter", the view's main act (Stop it, Give) in the thumb dock above the "Ask Scarlet or find anything" bar. The full "What this does / Who is told" panel stands above Give, Take away, Pass on, Stop it, Lift the stop, Save the agents' list, Mark and Record the approval; every other act gets one line with "more".

### 2.3 What agents did (arrival)

**On screen.** The lede, then one row per act, newest first, from a merge by time of `GET /api/admin/agent-actions` (every scope, `limit` raised to the route's own cap), `GET /api/admin/agent-approvals`, and the `agent_mcp` and agent `audit` lines of `GET /api/admin/audit`. Each row is one line and a quiet second line:

- "20 Nov, 14:02. Ops agent changed a member's task board, for Rye. Directed by Rye, in chat: "yes, turn hers on"." (an approved write: holder, approver and words from the record)
- "20 Nov, 13:40. Ops agent tried to change a member's admin access, for Rye. A guard stopped it: a member's admin flag, sign in and sessions are always a person's act." (a refusal: the `ALWAYS_A_PERSON` words for the path, `shared/agentAdmin.ts:242-324`, read by the same `alwaysAPerson` the server uses)
- "19 Nov, 09:10. Sera's agent suggested a task, for the village. Undo until 19 Dec."
- Second line: the kind (Read, Prepared, Pressed, Refused, Undone), the place it touched, and **Open it**, which opens the thing in its place (a person in the Gate, a dial in the Greenhouse, a letter in the Tower). A path with no known place opens the act's line in the Spring's Record.

**Directed by, honestly.** Each row says one of three things, never a guess: "Directed by {name}, in chat: "{words}"." where the record holds the approver and words, with the agent's own caveat kept ("The agent says {name} approved it. No person confirmed it in the app."); "Directed by {holder}: it acts only as them." for a person's connector with no approval record; "Not recorded. The connector records no instruction for this kind of act yet." for everything else. When the recorded-instruction design lands (section 4) a row gains the source: "from a chat", "from a letter", "from a scheduled task", with its time and when it lapses.

**Told to move value.** A filter chip, drawn and disabled until the server carries the record (Rye, item 19: "Yes, those places"): "An agent never moves value on its own. When a person tells one to, the instruction and who gave it are listed here." Scarlet's prepared money figures are not agent acts and are not here; a person pressed them (2.8).

**The rail.** By agent (chips), By person (typed: for whom or directed by), By place (the ten places and "No place"), By kind (Read, Prepared, Pressed, Refused, Undone), By time (Today, This week, This moon, two dates). The count line: "12 of the 300 newest agent acts." Filters change what is shown, never what is kept.

**States.**

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Lede | Frame | Everything software did in the village, newest first: for whom, on whose word, and what a guard stopped. | What agents did. |
| Empty | Waiting on others | No agent has acted yet. | No agent acts. |
| Filter finds nothing | Waiting on others | No act for Jess among the 300 newest. | None for Jess. |
| Loading | Frame | Reading what agents did. | Reading. |
| Failed | Alert | What agents did didn't load. Reload to try again. | Didn't load. Retry. |
| Refused | Block | Opens to admins. Ask a founder to open it for you. | Admins only. |
| Not recorded | Waiting on others | Not recorded. The connector records no instruction for this kind of act yet. | Not recorded. |

### 2.4 Agent powers (who may use agents)

**The power itself.** Rye's name for it, "Agent powers", becomes one capability in the one model: proposed key `agent.powers`, label "Have an agent act for you in admin", consequence "Your agent may call the admin paths agents may use, as you, never beyond what you may do yourself." It is defined in `shared/capabilities.ts` as every power is (the union, `CAPABILITY_LABELS` `:347`, `TRANSFERABLE` `:575`, `BADGE_GRANTABLE` `:1187`, and the lists the "capability is five edits" note names). Adding it is the steward powers lane's, and making the mint ask it is a permission change (P1, section 4).

**On screen.** One panel at reading width:

- "{n} people may have an agent act for them in admin." Then one row per holder, read from the model's one read (`holdersOf("agent.powers")`, POWER_SOURCES 2.2): face, name, and each source in words: "as a founder (title), since 2 Sep", "through the Operations role, until the season ends", "given by Rye, until 31 Jan". A holder by two sources shows both, and keeps it while either stands.
- Full access sits under its role's row, in the Ledger kind, with today's warning sentence (`AgentFullAccessPanel.tsx`), Reads open beneath it, and the Anchor Circle notice said.
- **Nothing stuck.** When no named holder remains, the panel's first line is the Ledger line "Nobody named holds Agent powers. It falls to the stewards by default." (POWER_SOURCES 2.6, `byDefault`), and the lantern lights. Before a season ends: "After 20 Mar nobody named holds this." from the same read.

**Acts, each through the model's own doors, each saying its consequence before the press:**

- **Give**: a person (typed, then choose), a source (a direct grant, or a role's list through `power.assign`), an end date or none, a reason (the growing box, with voice). Above it: "{name}'s agent may call every path on the agents' list as {name}, from now on. It never does more than {name} may." Ask: "Give Agent powers to {name}? Their agent can act for them at once." · **Yes, give it** · **Not yet**.
- **Pass on**: for a steward holding it by title, POWER_SOURCES 2.5, the receiver written in the same act.
- **Take away**: "Take Agent powers from {name}? Their agent's admin keys end now. Nothing it already did is undone." · **Yes, take it away** · **Not yet**. The server ends the holder's `admin` scope tokens as `endAgentReach` does today for the agent's reach only (P2).
- The account of an agent can hold none of this: Give refuses an agent account by name (POWER_SOURCES 2.9), and the picker never lists one.

**States.** Empty: "Nobody may have an agent act for them yet. Give the power to the first person." (Missing, fillable). Refused for a reader who may see but not give: "Giving Agent powers opens to whoever holds the power to assign it: Rye, Jess." (Block). Before P1 lands, the panel draws today's truth in the Frame kind: "Today every admin may have an agent act for them. This becomes its own power when Rye says yes." with the admin list as holders and no Give.

### 2.5 What agents may do

**Three shelves**, read as data from the money fix's lists and the connector's rules, each row in plain words from the registry (section 4), each with the ruling that put it there:

1. **Never: a person's alone.** The `ALWAYS_A_PERSON` rules (`shared/agentAdmin.ts:242-324`) said once each, the seven money keys an agent account can never hold ("It never pays, mints, approves pay or a moon's settlement, or uses the veto."), `CLOSED_NOW` (`shared/valueRoutes.ts`, the six admin routes and the vote, Rye 28 Nov), the registry's `RULED_PERSON_ONLY` ("No AI selects, ranks, scores or recommends applicants.") and `ARRIVES_PERSON_ONLY` ("Arrives person-only, awaiting Rye's ruling"). Score cards and recusals stay closed (item 23).
2. **Only on a recorded instruction.** `AWAITING_INSTRUCTION_CHECK`, grouped by place (62 routes at this head), with the shelf's own line: "These move value. An agent may do them only when a person expressly tells it to, and the instruction and its source are recorded. Until that record exists, each stays as the connector's rules decide today." and each route's state today in one word (Refused today, Open today). Item 21's circles, season roll and gatherings sit here once the design moves them.
3. **Open by ruling.** `OPENED_BY_RULING`, each with its ruling quoted ("For my role only (ops) I should have the power for agents to just about everything for me ...", the lead, 20 Nov 2026) and what keeps the value branch shut, or its question for the founder; then the shared path list (`agent-admin-paths`) and the shipped reads, each with who confirms a write.

**Per holder.** Choose a holder: "What Rye's agent may do for Rye": the shelves crossed with Rye's own powers (`powersOf(userId)`, POWER_SOURCES 2.2) and his full-access standing. Every row the holder cannot do themselves reads "Rye can't do this, so his agent can't either." Stated once at the top: **"An agent never does more than the person it acts for."** True in code, because every call runs as the holder (`asHolder`). Narrowing one holder's agent to fewer paths is new and later (Q6).

**Change what agents may reach**: SPRING 2.5's path list editor, moved whole: the change line before Save, the self confirmed write named first, one ask, no Done. Moving a route between shelves is never a press here: it is code, on Rye's word (P4).

States: Failed "What agents may do didn't load. Reload to try again."; while the money fix is not on main the shelves draw from `ALWAYS_A_PERSON` alone and say "The money lists arrive with the money fix."

### 2.6 Each agent

One card per agent account, then the full-access connector, then a closing card for members' own connectors. In the order accounts were marked. Each card:

| Part | What it says | Read |
|---|---|---|
| Who it is | name, "Agent account", admin or Sera's kind, marked by whom and when | agent accounts, players, audit |
| Its holder | "Answers to Rye." when a holder is named; until the holder link exists (Q5): "Marked by Rye on 3 Nov. No holder is named yet." | the mark's audit line |
| Keys and sessions | per live key: its name, prefix, scopes in words, made, last used, expires; "No live key." when none; never a value | `agentsWithReach` (`server/repos/agentAccounts.ts:177`) gives scopes today; names and dates need a read (P5) |
| Stop it | the line, the ask, the result, as SPRING 2.5 | `revoke-sessions` |
| Held stop | once built: "Stopped by Jess on 28 Nov: "it kept retrying a refused path". It gets no new key and cannot sign in until a person lifts the stop." and **Lift the stop** | the steward lane's stop record |
| What it did | its last five acts, then **All it did** (What agents did, filtered) | as 2.3 |
| Value it moved | "None. An agent cannot move value." until item 19's record exists | none |

Lift the stop asks: "Lift the stop on {name}? It can make a key and sign in again at once." · **Yes, lift it** · **Not yet**. An agent account can never lift a stop, its own or another's. Mark and It is a person's account again stay as SPRING 2.5.

### 2.7 History

Every give, pass on, take away, lapse, stop and lift, newest first, one line each: "28 Nov, 21:04. Rye gave Agent powers to Jess, until 31 Jan: "covering Ops while I travel"." Read from `power_events` filtered to `agent.powers` (POWER_SOURCES 2.10) and the stop record, merged with the audit lines of today's agent acts (marks, path list saves, full access on or off, reads open, the approval of AI agents). Until `power_events` exists: "History of Agent powers starts when it becomes its own power. Earlier changes to agents are below." with today's audit lines. Empty: "Nothing has changed yet." (Waiting on others).

### 2.8 Also in the section

| Addition | Why, in one line | When |
|---|---|---|
| The village's approval of AI agents, at the top of Agent powers | it opens applicants' words to every agent and Scarlet, so it belongs where agents are governed (moved from SPRING 2.5; Rye records it himself on the live village) | now |
| A test run: "Would this be allowed?" | choose a holder and a path, and read the decision `adminRequestDecision` gives, with its words, without calling anything; labelled "The server decides at the call." | now |
| Repeated refusals | a guard stopping one agent three times in a day lights the lantern with "A guard stopped Ops agent 3 times today." | now |
| A weekly line for founders, "What agents did this week" | read on the Fire's Since you were last here (section 5) | later |
| Scarlet's prepared acts beside agents' acts | the person pressed them, but "Prepared by Scarlet" belongs in the same record (Rye's item 7) | later |
| Export of the record | a downloadable list of agent acts; it names people, so it waits for Rye (Q8) | later |
| Letters an agent sent with permission | each send listed with its "sent automatically" small print (item 20), door to the Tower | later, with item 20 |

### 2.9 The lantern

Two states, no number. Lit exactly when `gardenNeeds` (FIRE.md 2.3) holds a row with `place: "dovecote"`, from a new input `agents`, read by the person as themselves:

- a guard refused an agent act since this person last opened the place (kept in `gardenMemory`; with none, the last 7 days);
- an agent was stopped by someone else since then, or a held stop waits for a person to lift it;
- Agent powers has no named holder (the model's `byDefault`), once P1 lands.

Not lit by an ordinary act, a Sera act inside its Undo window, or a letter draft (the Tower's). A failed read lights it with the Alert line. Declared in `place.ts` as data when the shell's lantern contract lands (RELEASE-1, Release 2 item 6); until then no lantern of its own.

### 2.10 Scarlet in the Dovecote

She reads as the person, never more. She may explain a row ("A guard stopped it because changing someone's admin access is always a person's act. Nothing changed."), open a row's thing, filter the record, and run the test run's read for the person. She prepares nothing here and presses nothing: no Give, Take away, Pass on, Stop it, Lift, Save, Mark, Record or Undo; her own settings and any agent's are on her never list. Asked: "That one's yours. I've opened it. I don't change agents, their powers or my own settings." (Brief: "Yours to do. Opened it.") Words inside a record (an approval note, a summary) are data she may quote as recorded.

---

## 3. The same tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (t1) See what agents did, and for whom | Dovecote | 1; for one person, + type the name: 2 | 1, partial | 2, partial | better: every act and every refusal |
| (t2) Give a person the ability to use an agent | quick row Agent powers, Give, type the name, choose, Give it, Yes | 6 | 5 (and it gives the whole admin panel) | 6 | **one more than old, deliberately**: it widens what an agent may do, so it asks once |
| (t3) Limit what an agent may reach | quick row What agents may do, open a group, Edit, change, Save, Yes | 6 | 6 | 7 | equal: the ask is paid for by dropping Done |
| (t4) Stop one agent now | quick row Each agent, Stop it, Yes | 3 | 3, not held | 4 | equal, and once built it holds |
| (t5) Find who told an agent to do one thing | Dovecote, the row | 1 to 2 | 1, partial, else dead end | 2, partial | better, and honest where nothing is recorded |
| Lift a stop | Each agent, Lift the stop, Yes | 3 | none | none | new; the ask is deliberate: it widens |
| Take Agent powers away | Agent powers, Take away, Yes | 3 | 5 (remove admin) | 6 | better |

Named exceptions: Give and Lift the stop each ask once because each widens what an agent may do; Take away and Stop it ask once because their effect cannot be undone by the same press. Every other ask replaces a browser dialog today has.

---

## 4. What it needs from other lanes

| From | What | Why |
|---|---|---|
| Steward powers lane | `agent.powers` in the one model: its key, sources (title, role, grant; never a badge until Q4), `holdersOf`, `powersOf`, `byDefault`; `power_events` for it; the held stop for an agent account (no new key, no sign in, who stopped, why, who lifted) with its read; the agent mask on every write and on the counter (POWER_SOURCES 2.9) | the section reads one model and defines none |
| Frame lane | the money fix's three lists exported as data (`CLOSED_NOW`, `AWAITING_INSTRUCTION_CHECK`, `OPENED_BY_RULING` with their words) on main; the recorded-instruction design, whose record carries: who gave it, to which agent, the words, the source (chat, letter, scheduled task, with its id), the time, what it authorised (route, subject, amount ceiling where value moves), when it lapses, and the hash binding it to the call; "Prepared by Scarlet" on a person's pressed slip; the shared kit | 2.3, 2.5, 2.8 |
| Registry lane | each route's plain words and its place, readable by path, so a shelf row and a record row never show a raw path | 2.3, 2.5 |
| Garden lane | the eleventh place: its painting, plaque, grounds slot, lantern input, and the door in Scarlet's panel and on her figure | 2.1, 2.9 |
| Spring builder | drop 2.5 from the Spring's build, keep N7 and N8 as doors, the Agents pill as a door | 2.1 |

**Permission changes, each its own pull request, landing only on Rye's word in the coordinator's session:**

- **P1.** `agent.powers` exists and the `admin` scope mint asks the one gate for it in place of `isAdmin`. First landing seeds every holder as today (admins and founders by title, the admin groups by role), proven by the steward lane's proof tool with a diff of zero.
- **P2.** Giving, passing on and taking away Agent powers, and who may do each (Q3); taking it away ends that holder's `admin` scope keys.
- **P3.** The held stop: a new refusal at mint and at sign in for a stopped agent account.
- **P4.** Opening or closing a route to agents: moving a route between shelves, or between `CLOSED_NOW`, the instruction check and `OPENED_BY_RULING`. Editing the shared path list stays today's admin act, with its new ask.
- **P5.** New reads: token names and dates for agent accounts and for connectors holding the `admin` scope; the deeper agent actions read with filters by actor, subject and time (read only, `isAdmin`, the same shape as SPRING Q2).
- **P6.** The recorded-instruction check itself, and every route it opens.

---

## 5. How the plan improves

1. **"Asked for by" everywhere an agent acted.** Every slip and record row in every place carries "Asked for by {name}, {source}, {date}" when an agent made or carried the act, from the same record, so the Store, Tower, Gate and Hall never draw an agent's act as a person's.
2. **Scarlet in the same record.** A slip Scarlet prepared and a person pressed records "Prepared by Scarlet, asked for by {name} in chat", and appears in What agents did under the kind Prepared: one record of software in the village, hers included.
3. **The Fire's "Since you were last here" includes agents.** One line, "Agents acted 14 times since you were here; a guard stopped one twice.", opening the Dovecote filtered to that time.
4. **The scoreboard's "Three ways" is read here.** Its count of what a person, Scarlet and an agent may each do is drawn on What agents may do as the shelves, so the scoreboard and the section cannot disagree.
5. **The Gate's person sheet says it.** "Agent powers: held through the Operations role. Their agent acted 3 times this week." with a door here.
6. **One stop, everywhere.** Sign out everywhere on a person's sheet says, for an agent account, "This is how an agent is stopped. Stop it in the Dovecote holds the stop."

---

## 6. Build order

Each step leaves the section working; the first three need no server work.

1. **The place opens.** `dovecote/place.ts`, `panel.tsx`, the door from Spring's pill and from Scarlet's panel; What agents did over `GET /api/admin/agent-actions` with no scope (a read that exists and no admin page shows), merged with approvals and the audit's agent lines; the 2.3 states.
2. **Each agent and Stop it**, moved from SPRING 2.5 with its words and tests; Mark; full access; reads open; Sera's Undo.
3. **What agents may do** from `ALWAYS_A_PERSON` and the path list editor; then the money shelves once the money fix is on main; the test run.
4. **Agent powers, read only**: today's truth (every admin) in the Frame line; the approval of AI agents at its top.
5. **The lantern** through `gardenNeeds`, once the shell's lantern contract lands.
6. **After P1 and P2**: holders by source, Give, Pass on, Take away, nothing stuck; then History from `power_events`.
7. **After P3**: the held stop and Lift the stop.
8. **After P5 and P6**: keys and dates on cards, deeper filters, and "Directed by" with its source on every row.
9. Phone, Spanish fragments, the voice and design gates on every file.

**Tests** (browser tests on a local server and the local database only, the garden on and off, presses counted, the record checked):

- **An agent account reads nothing new.** With an agent account's session (both kinds), every read the section calls answers exactly what it answered before this design (the same status and body as a recorded baseline), and the section draws its Block line.
- **An agent cannot give the power.** Give, Pass on and Take away as an agent account, and through its connector by `admin_request`, are refused by name; `agent.powers` never appears in an agent account's sources from a title or a badge.
- **An agent cannot lift its own stop**, or any stop, by page, by connector or by signing in again.
- **No value, no secret.** No page, toast, log line, record row or Scarlet context in the run holds a token's value; a saved integration key's last four characters appear only where they do today.
- **Directed by is never invented.** A seeded act with no approval reads "Not recorded"; an approved one reads the agent's caveat.
- **Shelves match the lists.** Every route in the three lists and every `ALWAYS_A_PERSON` rule appears once, on the right shelf.
- **The test run matches the server.** For a seeded set of paths, the preview's answer equals the connector's answer at the call.
- **Nothing changed with the garden off**, and the permission matrix snapshot is identical until each P lands.

---

## 7. Questions for Rye

1. **Where does it live: an eleventh place, "the Dovecote", with a door from Scarlet's panel?** Suggested: yes. Until then: built in its own folder at `place=dovecote`, opened from the Spring's quick row and Scarlet's panel, with no building on the map.
2. **Make "Agent powers" its own power (`agent.powers`), held as today by every admin and founder at first, so nobody gains or loses it on the day it lands?** Suggested: yes. Until then: every admin may have an agent act for them, and the section says so.
3. **Who may give or take it away?** Suggested: a founder before launch, a steward who holds it by title, and after launch the steward model's own path, with the highest village vote over all. Until then: no Give is drawn.
4. **May a badge carry Agent powers?** Suggested: no; a title, a role or a direct grant only. Until then: not badge grantable.
5. **Should every agent account name a person it answers to?** Suggested: yes, a holder set when it is marked, shown on its card and on every act "for the village". Until then: "Marked by {name}. No holder is named yet."
6. **Should a holder be able to narrow their own agent to fewer paths than the shared list?** Suggested: later, after the recorded-instruction check. Until then: one shared list, said so.
7. **"All the admin powers, who holds them, ability to assign them": did you mean every power is assigned here, or the agent side of each?** Suggested: the agent side here, with every power's holders and assigning kept in the Gate's powers view, one home, and a door each way. Until then: built as suggested.
8. **An export of the agent record?** Suggested: later, admins only, each export recorded. Until then: none.
9. **Do the 62 routes on the instruction shelf stay as they are today until the check exists?** Suggested: yes, each listed by name with its state today. Until then: as today.

---

## 8. The checklist the overseer signs

- [ ] One press from the grounds; reads as its own section; its lantern is lit exactly by 2.9 through `gardenNeeds`.
- [ ] What agents did lists every act and every refusal, newest first, each saying what, which agent, for whom and directed by whom, or "Not recorded"; no direction is invented.
- [ ] Each row opens the thing it touched in its own place.
- [ ] Agent powers shows every holder by source and until when, through the steward lane's one read; a power held by nobody is flagged.
- [ ] Give, Pass on, Take away, Stop it and Lift say their consequence before the press and ask once.
- [ ] What agents may do shows the three shelves from the money fix's lists, each with its ruling, and per holder never more than the holder may do.
- [ ] Each agent shows its keys as set or not, last used, never a value; Stop it is one press and one ask.
- [ ] History lists every give, pass on, take away, lapse, stop and lift with who and when.
- [ ] Scarlet explains and opens, prepares nothing and presses nothing here.
- [ ] An agent account reads nothing new, cannot assign the power, cannot lift a stop: tested.
- [ ] No permission changed by this design; P1 to P6 each wait for Rye's word; the permission matrix is identical until then.
- [ ] Every task in section 3 takes no more presses than old except the named asks.
- [ ] SPRING 2.5 is built here and not twice; the Spring keeps its doors.
- [ ] Works at 390 wide, targets 44px, tokens only on the night look; with the garden off nothing changes.

---

## The overseer's first round (28 Nov)

Read against the four gates. The design is approved as the answer to Rye's request, with one change of emphasis: almost everything that makes this section more than a reader is a permission change, so the section is built in two halves.

**Built now, because it changes no permission and needs no new server work** (its build order's first three steps): the record of what agents did, read from the record that exists today and that no admin page shows; each agent with its holder, its keys and sessions as set or not set, and "Stop it" over the existing route with one ask; and the three shelves of what an agent may do, in plain words, read from the money fix's lists. These are built as views that can sit in the Spring and move to their own place without change, so they do not wait on where the section lives.

**Waits for Rye's word in the coordinator's session**, each in its own pull request: "Agent powers" as its own power; who may give it and take it away; the held stop; any route moving between the three shelves; the new reads; the recorded-instruction check.

His nine questions are on the questions page as items 46 to 54, each with the design's suggestion. My own view on the first: an eleventh place is right, for the reason the design gives (the controls over agents should not live inside the guide's own panel), and it costs one new painting and a spot on the map, so the views are built to move.

What goes to other lanes: the steward powers lane (the power in the one model, its history, the held stop); the frame lane (the money fix's three lists as data; the recorded-instruction record: who, to which agent, the words, the source, the time, what it authorised, when it lapses); the registry lane (each route's plain words); the garden lane (an eleventh place, if he says yes).

---

## Rye's answers (28 Nov, in the coordinator's session)

| Q | His answer | What the builder does |
|---|---|---|
| 1 (page no. 46) | "Actually can you have it be an animal grounds the "Macaw Nest" in a large tree - since Scarlet lives there. You can make the painting icon to match the rest." | The section is THE MACAW NEST, an eleventh place, in a large tree, where Scarlet lives. Place key `nest`. Wherever this design says "the Dovecote", read "the Macaw Nest". A painting is made to match the other ten. |
| 2 (47) | "yes" | "Agent powers" becomes its own power, seeded so nobody gains or loses it on the day. Its own pull request, on his word in the coordinator's session. |
| 3 (48) | "Not the highest village vote, I suggest tier 2, but also the roles that are responsible for the org (the ops roles that I hold have these powers too and the Tech lead (roles rick are holding) have these powers to start." | DIFFERS from the design's suggestion. Giving and taking it is by a tier 2 village vote, not the highest. From the start it is held by founders before launch, stewards by title, and the organisation's responsible roles: the Ops roles and the Tech lead roles. Stored documents name the roles, never the people; the coordinator confirms from the org chart which roles are the Tech lead's. |
| 4 (49) | the suggestion stands | No badge carries it. |
| 5 (50) | the suggestion stands | Every agent account names the one person it answers to. |
| 6 (51) | the suggestion stands | Narrowing one agent's reach comes later. |
| 7 (52) | the suggestion stands | The Macaw Nest holds the agent side; all powers stay in the Gate, with a door each way. |
| 8 (53) | the suggestion stands | An export of the record comes later, admins only, each export recorded. |
| 9 (54) | "NO leave them open to agents." | DIFFERS from the design and from the overseer's page, which suggested they stay closed. The 62 routes marked for a recorded instruction STAY OPEN to agents, as they are today. Nothing in the money fix or this section closes them. The middle shelf says what is true: open to an agent today, and marked for a recorded instruction when that exists. |
