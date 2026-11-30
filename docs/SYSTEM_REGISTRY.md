# The system registry: design note

Status: design, with the coordinator's four decisions taken on 28 Nov 2026 (below). Slice 2 (pull request #1930)
builds the generator, its words and its CI check; slice 3 adds the rule to `CLAUDE.md` and `CONTRIBUTING.md`. The
counts in "Why" were measured on main at release 1.4.9 (`5b9e670c`); every count is a moment, and the generator is
the measurement of now. Paths that slice 2 creates are written plainly here, because the doc link guard resolves
every backticked path against this branch.

## Why

The lead, 28 Nov 2026: the whole system "needs to be registered in a place that bots can easily read, know how they
all relate, and can understand the whole game and system", with CI holding it so that every new function or module
"is logged here in a easy to navigate way for robots".

The lead widened it the same evening (relayed by the Admin Garden overseer): one knowledge base holding two maps.
First, the journey to launch, "everything that's required to launch the village", every setting, function and step,
with learning from real village setups built onto it later. Second, "every admin function, every setting, every game
mechanic, every piece that agents are going to be interacting with", so that when a person asks for a change, the
agents, Sera and Scarlet "know exactly where to go, how to find the right settings, and what to change", kept current
by a CI check as anything new is added.

The readers are the guide (Scarlet), the role and pay helper (Sera) and connector agents. Today each of them learns
the platform from a different partial list, and the partial lists disagree:

- The registry of admin acts (`shared/adminActs.ts`) holds 827 acts and names 266 distinct routes. The server
  registers 1,435 routes under `/api/`. The frame and Scarlet lane read every route an admin can reach on the
  train 148 tip and found 206 real admin functions with no act, 46 settings with no full home, and about 20 routes
  no page calls.
- Three faults in train 148 came from new admin controls that were never registered. Each lane's own tests passed;
  the composed tree failed.
- Powers have two lists (`shared/capabilities.ts` with 59 keys, `server/lib/capabilityRegistry.ts` with 35 entries
  and hand-declared routes). Ballot subjects have one list, of the 13 that carry a threshold floor
  (`shared/ballotSubjects.ts`); a subject with no floor is allowed by design, so no list names every subject a
  ballot can be opened on.

The registry is ONE place that says, for every thing a person or a bot can meet: what it is, where a person finds it,
who may use it, whether an agent may do it, prepare it or must leave it to a person, what it reads and changes, who
is told, whether it moves value, and what it relates to.

## One source of truth

The registry is GENERATED. It is never typed beside the catalogs it reads, so CI can prove it is current. It reads:

- the registry of acts (`shared/adminActs.ts`) for every admin act, its place, power, route, fields, consequence line
  and guide tier;
- the dial table (`shared/gameVariables.ts`), the module table (`shared/modules.ts`), the power gate
  (`shared/capabilities.ts`) and the other catalogs named below;
- the server's own route registrations, read with the TypeScript parser the way `shared/adminActs.test.ts` reads them;
- the road lane's requirement view, once it is on main: one resolver over launch requirements, setup seeds, module
  needs and wizard fields that puts each on exactly one stone of the road;
- the garden scoreboard's inputs, once it is on main (it is on the frame lane's branch today), so the registry and
  the scoreboard read the code one way and cannot disagree.

The only hand-written part is words where no catalog has any, and a short list of rules (below). Both are checked
against the code.

## The rules this registry never breaks

1. It DESCRIBES. It is never a gate, exactly as `shared/adminActs.ts` already says of itself. Nothing on the server
   may decide access by reading it: every route keeps its own door, and the one capability gate
   (`shared/capabilities.ts`) stays the only place a power is decided. A bot that reads "who may use it" is reading
   a description of a door, not the door.
2. It holds no member data and no secret. The generator reads source files and nothing else: it opens no database
   connection and reads no environment variable, and the check runs it with an empty environment to prove that. A
   sealed key is registered by its slot's name, never by a value.

## What is registered

Fourteen kinds, in two maps. The system map's first eight kinds are the ones the lane brief names; jobs and connector
tools are added because a bot cannot understand the system without the things that run with no person pressing
anything, and rules because a bot asked "can we sell tokens for money" must find the answer in one place.

| Kind | Id form | Today | Source of truth (derived) |
|---|---|---:|---|
| module | `module:<id>` | 39 (4 core) | `MODULES` in `shared/modules.ts` |
| page | `page:<pattern>` | 159 | the `Route` patterns in `client/src/App.tsx` |
| route | `route:<METHOD> <path>` | 1,459 literal | every registration in `server/index.ts` and under `server/routes/`, read with the TypeScript parser |
| setting | `setting:<plane>.<key>` | 385 dials, 25 keys, 14 documents | the five config planes (below) |
| power | `power:<key>` | 59 | `ALL_CAPABILITIES` in `shared/capabilities.ts` |
| act | `act:<id>` | 827 | `ADMIN_ACTS` in `shared/adminActs.ts` (ids already frozen in `shared/adminActs/frozenIds.ts`) |
| notice | `notice:<type>` | 137 | `NOTIFICATION_KINDS` in `shared/notificationKinds.ts` |
| vote | `vote:<subject_type>` | 13 with floors, more without | every subject the server opens a ballot on, read where it opens them; floors from `SUBJECT_THRESHOLDS` in `shared/ballotSubjects.ts` |
| job | `job:<name>` | 75 calls | every `registerJob(...)` (`server/lib/scheduler.ts`) |
| tool | `tool:<name>` | about 20 | the connector's tool table (`server/lib/agentMcp.ts`) |
| rule | `rule:<id>` | to write | hand-written: each non-negotiable invariant in `CLAUDE.md` (fiat flows in only, the ledger sums to zero, caps fail closed), tied to the code and the test that enforce it |

**The launch map** is the same registry read along the road. Its kinds:

| Kind | Id form | Today | Source of truth (derived) |
|---|---|---:|---|
| stone | `stone:<id>` | 14 | the road lane's requirement view (the stones are in the plan, not yet in code) |
| requirement | `requirement:<id>` | 36 | `LAUNCH_REQUIREMENTS` in `shared/launchRequirements.ts`: its title, why it matters, its severity, what proves it (its `checkKey`, checked in `server/lib/launch.ts`) and where it is fixed |
| step | `step:<source>.<id>` | 36 seeds, 28 module needs, the wizard's steps and fields | setup seeds (`shared/guilds.ts`), module needs (`shared/setupNeeds.ts`), wizard steps and fields, each as the requirement view places it |

Every requirement and step relates to its stone (`on-stone`), to the settings it fills, to the act or page where it
is done (`done-at`) and to what proves it (`proved-by`). A bot asked "what is left before we can launch" reads the
stones in order, and a bot asked "where do I set the currency" lands on the same setting from either map.

The learning layer (what real village setups teach: which steps took longest, which were skipped, which questions
came up) is built onto this map later. The lead asked for it to be taken up in about a month, so around late
December 2026.

**Money-moving routes are a facet, not a kind.** A route or job carries `movesValue`, and the generator also writes
one view file that lists every value-moving entry, so a bot can read the whole list at once. The facet comes from the
code (see "Value" below), never typed beside it.

**What "function" means here.** A function is something a person or a bot can do (an act, a route, a tool) or
something the platform does by itself (a job). A TypeScript function is not an entry: there are thousands, they are
not what a bot needs, and a registry that lists them would be noise nobody keeps.

**Settings, by plane** (the five planes in `CLAUDE.md`):

| Plane | Id | Derived from |
|---|---|---|
| dials | `setting:dial.<key>` | `VARIABLES` in `shared/gameVariables.ts` (all 385 carry a description) |
| sealed keys | `setting:key.<slot>` | the setup seeds' `village-secret` handles in `shared/guilds.ts` |
| documents | `setting:doc.<name>` | every `dbDocument(pool, "<name>")` the server names by literal |
| module config | `setting:module.<id>` | one entry per module whose code reads `moduleConfig(id)` (`server/lib/modules.ts`) |
| brand identity | `setting:brand.<field>` | not yet a source: `shared/gameConfig.ts` holds the identity fields as one nested object with no list a reader can walk |

## The fields of one entry

| Field | Meaning | Derived or written |
|---|---|---|
| `id` | the address, from the table above. Never changes once shipped. | derived |
| `kind` | one of the fourteen kinds | derived |
| `title` | a short name | from the owning catalog where it has one |
| `description` | plain words: what it does and why a person would use it | from the owning catalog, else hand-written |
| `words` | where the description came from: a catalog (`catalog:<file>`), the hand file, or an import still to be checked | derived |
| `synonyms` | the words a person would type for it | from the owning catalog (admin search's synonyms, the find table) |
| `findAt` | where a person finds it: the page, the tab or the address | from the act's address (`actHref`), the page, the requirement's `fixAt` |
| `who` | who may use it, as a description of its door: a power, "admin", "founder", "member", "signed-in", "anyone", and the module it needs on | derived from the handler, the act or the page table |
| `agent` | what an agent may do with it: `reads`, `prepares` (fills the control or files a proposal, a person presses) or `person-only`, with the list and rule that decided | computed by the same functions that give an act its class (`actClass`, `actReason` in `shared/adminActs.ts`), applied to every route, not only to acts |
| `measured` | for a route the permission matrix probes: the status each of its six people got | read from `server/permissionMatrix.snapshot.json` |
| `reads`, `writes` | the settings, documents, notices, votes and value it reads or changes, as ids; the notices it sends say who is told | derived, heuristic, with the limit stated in the entry |
| `movesValue` | `yes` or `not-seen`, which never means safe | for a route, `shared/valueRoutes.ts`; for a job, the registry's scan |
| `value` | where that word came from, the chain of calls to the ledger, and for a route the one money list that holds it, with what that list means for an agent today | the same |
| `relations` | typed links to other entries, both directions | derived |
| `source` | the file that owns it (a file, never a line: a line number goes stale on every edit) | derived |
| `status` | `live`, `partial` (registered, not finished) or `held` | derived where the catalog says so |

Example, one line of the routes file (values illustrative):

```
{"id":"route:POST /api/admin/stays/adjust","kind":"route","title":"Adjust a guest's stay credits","description":"...","words":"hand","who":{"power":"admin","module":"stays"},"movesValue":"yes","relations":[{"rel":"needs-module","to":"module:stays"},{"rel":"called-from","to":"page:/admin"}],"source":"server/routes/stays.ts","status":"live"}
```

## Relations

Every relation is stored on both of its ends (the far end carries it as an inbound link), so a bot reading one entry
sees everything that touches it. Each end must exist; a relation to an id the registry does not hold fails the check.

| Relation | From, to | Derived from |
|---|---|---|
| `needs-module` | route, page, act, notice to module | `requireModule(...)` in the handler, the page table's module, `actModule` |
| `asks-power` | route, act, page to power | the key the handler hands the gate, the act's `power`, the page table's `anyOf` |
| `holder-passes` | route to power | `ROUTE_POWERS` in `server/lib/operatorRoutes.ts` |
| `calls` | act to route | the act's `route` |
| `lives-on` | act to page | the act's tab or path |
| `changes` | act to setting | a dial's act and a sealed key's act |
| `opens` | power to route | the routes `server/lib/capabilityRegistry.ts` declares for the power |
| `needs-step` | module to step | the module's setup seeds and setup needs |
| `reads-setting` | route, job, module to setting | dial keys and document names the handler names by literal, three helper calls deep |
| `sends-notice` | route, job to notice | the notice types the handler hands `server/lib/notify.ts` |
| `opens-vote` | route to vote | the `subject_type` the handler opens a ballot with |
| `carries-out` | vote to route or act | not built yet: today a vote's words say what runs when it carries, and its `governanceKind` (`KIND_FOR_SUBJECT` in `shared/governanceKinds.ts`) is a fact |
| `depends-on` | module to module | the module graph `assertModuleGraph` checks |
| `on-stone` | requirement, step to stone | the requirement view, when it is on main |
| `done-at` | requirement, step to page | the requirement's `fixAt`, the need's `fixAt` |
| `fills` | step to setting | the seed's handles, the wizard field's key |
| `enforced-by`, `tested-by` | rule to file | hand-written, and the check proves each file exists |

A route's callers in the client are a fact (`facts.calledFrom`, client files whose literals name its path), not a
relation: a path built at run time is not seen, and a file is not an entry. What proves a requirement is a fact too
(`facts.provedBy`, its `checkKey`).

## Value

A route's word on value has one source: `shared/valueRoutes.ts`, the money fix's lists (train 150). Its table
`VALUE_ROUTES_DERIVED` is read off the handlers by `scripts/value-routes.ts` and held to them by
`server/valueRoutes.test.ts`. `VALUE_DECIDED_BY_HAND` holds the routes a person read because a call went through a
table or a hook no scan resolves. And each route that moves value sits in exactly one money list:

| List | What the entry says it means for an agent today |
|---|---|
| `closed-now` | the connector's money rule names it, so it is always a person's act |
| `opened-by-ruling` | a dated ruling opened it to an agent; the entry carries the ruling, its words, where value moves, and the founder's question where nothing keeps the value branch shut |
| `awaiting-instruction-check` | kept as the connector had it before the money fix, which `agent.tier` gives. The recorded-instruction check that will cover every value route is not built, so the entry never says an agent needs a recorded instruction (the lead, 28 Nov 2026: "NO leave them open to agents.") |

Each such entry carries `value`: where the word came from, the chain of calls, the list, and that list's sentence for
agents. The index's warnings count the routes in each list, and the value view lists them all.

The registry's own scan stays, as a cross-check. The ledger's doors are read from the ledger itself: every function
`server/lib/ledger.ts` exports whose name starts with `post` (`postTransfer`, `postTransferPair`, `postTransferOn`
and the named legs beside them). A hand list of two went stale before slice 2 was finished: `postTransferOn` carries
the org redemptions and the quest owed pay. Each call in a handler (or job) is followed to the declaration it names:
in its own file, through the import it came from, or, for a method, only where one declaration in the code has that
name and the name is not a built-in one like `reverse`. The check fails where the scan and the derived table
disagree in either direction, where a person said a route moves nothing and the scan finds the ledger behind it, and
where a value route sits in no money list or in two. Two readers that disagree mean one of them has gone wrong, so
neither is trusted over the other until a person reads the chain.

A job's word on value is the registry's scan, because the lists cover routes only. Its entry carries the chain, and
anything the scan does not reach is `not-seen`, never `no`: a derived list that defaults to "safe" fails open. A
hand-written `movesValue` is allowed only on a job and only as a stricter word: a person may mark it `yes` where the
scan sees nothing, and must say why. Hand words on a route's value fail the check, because that word lives in
`VALUE_DECIDED_BY_HAND`. Seven routes known to move value are canaries in the check, and two known reads must never
read `yes`.

## Derived and hand-written

Derived wherever the code already knows. The hand-written part is small, sits in one place, and is checked against
the code in both directions.

| Kind | Description comes from | Hand-written |
|---|---|---|
| module | `description` in `shared/modules.ts` | nothing |
| page | the tab name (`shared/pageTitles.ts`) and the find table's line (`shared/findPages.ts`) | words for a page neither table describes |
| route | the act that calls it; else the power's `surface`; else the hand file | words for every route no act claims |
| setting | a dial's own description; a key's seed; a document's hand words | documents, module config, brand fields |
| power | the label and the consequence line (`CAPABILITY_LABELS`, `CAPABILITY_CONSEQUENCE` in `shared/draftKinds.ts`) | nothing |
| act | the act's own `title` and `help` | nothing (the acts already have them) |
| notice | its blurb (`shared/notificationKindWords.ts`) | nothing |
| vote | its thresholds and kind | what the vote decides and what runs when it carries |
| job | none today | one line per job |
| tool | the tool's own description | nothing |
| rule | none: invariants are prose today | each rule, with the file and test that enforce it |
| stone | the requirement view | nothing |
| requirement | its `title` and `why` | nothing |
| step | the seed's, need's or field's own title | words for a step that has none |

The hand file is one JSON file per kind, scripts/registry/words/<kind>.json, keyed by id, one entry per line, sorted
(`--fix` puts it in that shape, and the check refuses any other). Words that came from somewhere else carry an
`imported` line saying where and that a person has not checked them yet. It is kept apart from the code on purpose: words written beside each route in `server/index.ts` would raise that file's
size ratchet (`scripts/check-server-index-size.mjs` counts comment lines), and no baseline may rise.

## The check, in both directions

One script, run in the `verify` job of `ci.yml`, in seconds (it parses the sources once, as the acts test does). It
fails:

1. when an item the code has carries no description and is not on the debt list;
2. when a hand-written entry names an id the code no longer has (stale words: move or delete them);
3. when a name on the debt list now has words, or no longer exists (the list only shrinks; a prune step drops
   names, and nothing ever adds one except a person, by hand, where a reviewer sees it arrive);
4. when a relation points at an id the registry does not hold;
5. when a source parses to less than its floor (so an empty parse cannot pass, the floor the acts test already
   keeps); when the registry's scan and `shared/valueRoutes.ts` disagree on a route, a value route sits in no money
   list or in two, or hand words mark a route's value; or when a route known to move value stops reading `yes`, or a
   known read starts;
6. when a route registration names its path through something the generator cannot resolve to a literal;
7. when any file under `client/` imports the registry folder or the generator;
8. in strict mode only (the docs bot, after it has written): when the folder on main differs from what the code
   makes. A pull request never fails on stale output (the coordinator's decision 1);
9. when the generator, run with an empty environment, reads anything but source files;
10. when a rule names a file or a test that does not exist.

**The debt list.** On 28 Nov, after the imports below, 969 routes had no words. They start on a debt list of names
(scripts/registry/debt.json), the pattern the garden scoreboard's ratchet uses: names, never a count, so a newcomer
cannot hide behind somebody else's fix. A new route, module, page, setting, power, notice, vote or job born after
the list was written fails CI until it has words. The list never grows.

**Beside the scoreboard, never instead of it.** The scoreboard holds whether each act, route and setting has a HOME
(an act, a place, a path by a vote). The registry holds whether each one has WORDS a bot can read. They are two
questions, so they are two lists, and the registry's list uses the scoreboard's ratchet code once that is on main
rather than a second copy of it. When the frame lane gives a route an act, the route gets the act's words and leaves
the registry's debt list in the same change.

## Where it lives

```
docs/registry/          generated: main owns it, the docs bot writes it after every merge, a pull request never does
  index.json            the entry file: the kinds, the id forms, the fields, the relations, the views, the warnings
  modules.json          one file per kind, one entry per line
  pages.json  routes.json  settings.json  powers.json  acts.json  notices.json
  votes.json  jobs.json  tools.json  rules.json  stones.json  requirements.json  steps.json
  launch.json           the journey to launch: requirements by group and steps by source until the stones land
  find.json             every word in a title or synonym, to the ids it names
  places.json           the Admin Garden's places, each with its acts
  views/moves-value.json   every route and job that can move value, with its money list and its chain
  views/person-only.json   every entry an agent leaves to a person, with the rule that says so
scripts/registry/       the generator (build.ts), the reader (sources.ts), the model (model.ts), its self-test
  words/<kind>.json     the hand-written words, the only registry files a lane edits
  debt.json             the names still waiting for words; it only shrinks
```

The generated folder is one entry of a new kind, `tree`, in `GENERATED_FILES` (`scripts/lib/generatedDocs.mjs`), so
the untouched guard refuses a pull request that edits any file in it, `ci.yml`'s push `paths-ignore` skips a bot
commit that touches only it, and `.github/workflows/generated-docs.yml` regenerates it, reruns it for idempotence and
checks it strictly before it pushes. Nothing imports either folder: the generator writes JSON, and a reader opens
the files. So neither bundle can grow by it (check 7 holds that for the client).

Commands: `npx tsx scripts/registry/build.ts --check` (the pull request check), `--prune` (shrink the debt list),
`--fix` (put the words files in their shape), `--undescribed` (what has no words yet), `--out <dir>` (write a copy
somewhere to read it on a lane).

## How a bot reads it

1. Open the entry file. It says what each kind is, the id forms, the relation names and what each means, the count
   of each kind, the area files with one line each, and the rule that this is a description and never a gate.
2. Open the one area file the question needs. Every entry is one line, so a search for an id returns the whole entry,
   and a diff shows one line per changed entry.
3. Follow `relations` by id into other areas. Every id resolves, because the check holds it.

Three ways in, so a bot can start from whatever the person said:

- **By question.** The find index maps each word a person would type (from every entry's title and synonyms) to the
  ids it names. "How do I change the currency" finds the setting, the act that writes it, the page where a person
  does it, and the launch step that first asks for it.
- **By place.** The places file walks the Admin Garden (the Fire, the Hall, the Gate and the rest, from
  `shared/adminTabs.ts`), each place with its acts and settings.
- **By the road.** The launch file walks the fourteen stones in order, each with what is required, what proves it and
  where it is done.

Typical questions and where they land: "what does this button do" (acts), "who can do this" (`who` and `measured`),
"may I do this for them" (`agent`), "what changes if this vote carries" (votes, `carries-out`), "does this move
money" (the value view), "what is this dial for and who may change it" (settings), "what is left before launch"
(the launch file).

The output carries no date and no commit, so the same code always writes the same bytes. A reader that needs the
version asks the server's `/api/platform/info`.

## Decisions (the coordinator, 28 Nov 2026)

1. **Generated output: the docs bot commits it on main**, the same as the other generated docs. Lanes never commit
   it. The pull request check fails when something new has no hand-kept description or relation; it does not fail
   on stale generated output. Bots read the copy on main.
2. **The frame lane's route titles: imported** as the starting set of hand-kept descriptions, marked as imported, and
   treated like any other description. Slice 2 also imported agent-written words for pages, settings, jobs and vote
   subjects, marked the same way.
3. **Jobs, connector tools and rules: kept.** Agents need those most.
4. **Land against main as it is now.** Each source joins the generator when it lands on main (the scoreboard, the
   route homes, the road lane's requirements). Until then the entry file lists it as not yet a source, and nothing
   fails for its absence.

The learning layer is scheduled by the Admin Garden overseer for 28 Dec 2026.

## Later (slice 4, not now)

Serving the registry to the guide, Sera and connector agents is the frame and Scarlet lane's, coordinated with this
one. What it needs from here: the folder copied into the image (the `Dockerfile` copies only the docs the server
opens), one stable read address a bot can open, and the reader's own view (the guide says only what the reader may
see, the way admin search already asks the gate per reader). Until then a connector agent can read the same files
from the public repository.

## What it cannot see

- A route whose path is built at run time from something other than a constant. Check 6 refuses those by name.
- Which page calls a route, where the client builds the path from pieces. `called-from` is marked heuristic.
- `reads` and `writes` beyond what a handler names by literal, three helper calls deep. The entry says so.
- Who may use a route, beyond what its handler's text says. The permission matrix measures 518 admin and launch
  routes; every other `who` is read, not measured.
- Whether a description is true. Words are claims a person checks; an imported line says it is unchecked.
