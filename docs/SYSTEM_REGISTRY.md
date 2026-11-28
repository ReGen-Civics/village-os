# The system registry: design note

Status: design for review (slice 1 of 3). Nothing in this note is built yet. Slice 2 builds the generator, its
output and its CI check; slice 3 adds the rule to `CLAUDE.md` and `CONTRIBUTING.md`. Every count below was measured
on main at release 1.4.9 (`5b9e670c`), and every count is a moment: the generator is the measurement of now.

## Why

The lead, 28 Nov 2026: the whole system "needs to be registered in a place that bots can easily read, know how they
all relate, and can understand the whole game and system", with CI holding it so that every new function or module
"is logged here in a easy to navigate way for robots".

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

The registry is ONE place that says, for every thing a person or a bot can meet: what it is, who may use it, what it
reads and writes, whether it moves value, and what it relates to.

## The rule this registry never breaks

It DESCRIBES. It is never a gate, exactly as `shared/adminActs.ts` already says of itself. Nothing on the server may
decide access by reading it: every route keeps its own door, and the one capability gate (`shared/capabilities.ts`)
stays the only place a power is decided. A bot that reads "who may use it" is reading a description of a door, not
the door.

## What is registered

Ten kinds. The first eight are the ones the lead's lane brief names; jobs and connector tools are added because a bot
cannot understand the system without the things that run with no person pressing anything.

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

**Money-moving routes are a facet, not a kind.** A route, act or job carries `movesValue`, and the generator also
writes one view file that lists every value-moving entry, so a bot can read the whole list at once. The facet is
derived (see "Value" below), never typed.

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
| brand identity | `setting:brand.<field>` | the identity fields in `shared/gameConfig.ts` |

## The fields of one entry

| Field | Meaning | Derived or written |
|---|---|---|
| `id` | the address, from the table above. Never changes once shipped. | derived |
| `kind` | one of the ten kinds | derived |
| `title` | a short name | from the owning catalog where it has one |
| `description` | plain words: what it does and why a person would use it | from the owning catalog, else hand-written |
| `words` | where the description came from: a catalog (`catalog:<file>`), the hand file, or an import still to be checked | derived |
| `who` | who may use it, as a description of its door: a power, "admin", "founder", "member", "signed-in", "anyone", and the module it needs on | derived from the handler, the act or the page table |
| `measured` | for a route the permission matrix probes: the status each of its six people got | read from `server/permissionMatrix.snapshot.json` |
| `reads`, `writes` | the settings, documents, notices, votes and value it reads or writes, as ids | derived, heuristic, with the limit stated in the entry |
| `movesValue` | `yes`, `no` or `unknown` (unknown is reported as possibly moving value) | derived |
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
| `called-from` | route to page | a search of `client/src` for the path (heuristic: a path built at run time is not seen) |
| `reads-setting` | route, job, module to setting | dial keys and document names the handler names by literal, three helper calls deep |
| `sends-notice` | route, job to notice | the notice types the handler hands `server/lib/notify.ts` |
| `opens-vote` | route to vote | the `subject_type` the handler opens a ballot with |
| `carries-out` | vote to route or act | what runs when the vote carries (`KIND_FOR_SUBJECT` in `shared/governanceKinds.ts`, then hand words) |
| `depends-on` | module to module | the module graph `assertModuleGraph` checks |

## Value

`movesValue` is read from the call graph: a handler (or job) whose code reaches `postTransfer` or
`postTransferPair` (`server/lib/ledger.ts`), following helpers across files, is `yes`. A call the scan cannot follow
is `unknown`, never `no`, because a derived list that defaults to "safe" fails open. The connector's money rule is a
pattern on the path today, and on 28 Nov six value-moving admin routes were found that it does not match. The same
scan is what the approved money-rule fix needs, so whichever lane lands first owns it and the other reuses it.

A hand-written `movesValue` is allowed only as a stricter word: a person may mark a route `yes` where the scan sees
nothing (and must say why), and may never mark `no` where the scan says `yes`.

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

The hand file is one JSON file per area under the registry folder, keyed by id, one entry per line, sorted. It is
kept apart from the code on purpose: words written beside each route in `server/index.ts` would raise that file's
size ratchet (`scripts/check-server-index-size.mjs` counts comment lines), and no baseline may rise.

## The check, in both directions

One script, run in the `verify` job of `ci.yml`. It fails:

1. when an item the code has carries no description and is not on the debt list;
2. when a hand-written entry names an id the code no longer has (stale words: move or delete them);
3. when a name on the debt list now has words, or no longer exists (the list only shrinks; a prune step drops
   names, and nothing ever adds one except a person, by hand, where a reviewer sees it arrive);
4. when a relation points at an id the registry does not hold;
5. when a source parses to less than its floor (so an empty parse cannot pass, the floor the acts test already
   keeps);
6. when a route registration names its path through something the generator cannot resolve to a literal;
7. when any file under `client/` imports the registry folder or the generator;
8. when the checked-in output differs from what the generator writes, in the mode the coordinator chooses below.

**The debt list.** Today about 1,169 routes under `/api/` have no act, and so no description from a catalog. They
start on a debt list of names (the pattern the garden scoreboard's ratchet uses: names, never a count, so a newcomer
cannot hide behind somebody else's fix). A new route, module, page, setting, power, notice, vote or job born after
the list was written fails CI until it has words. The list never grows.

## Where it lives

```
registry/
  index.json          the entry file (generated)
  modules.json        one file per area (generated), one entry per line
  pages.json
  routes/<family>.json   routes split by the first segment after /api/, so no file is too long to read whole
  settings.json
  powers.json
  acts.json
  notices.json
  votes.json
  jobs.json
  tools.json
  views/moves-value.json   every entry whose movesValue is yes or unknown
  words/<area>.json   the hand-written descriptions, the only files a lane edits
  debt.json           the names still waiting for words
scripts/registry/     the generator and the check, run with tsx
```

The folder sits at the repository root, outside `client/`, `shared/` and `server/`. Nothing imports it: the
generator writes JSON, and a reader opens the files. So the client bundle cannot grow (check 7 holds that), and the
server bundle does not either. The generator lives under `scripts/`, which the client build never reads.

## How a bot reads it

1. Open the entry file. It says what each kind is, the id forms, the relation names and what each means, the count
   of each kind, the area files with one line each, and the rule that this is a description and never a gate.
2. Open the one area file the question needs. Every entry is one line, so a search for an id returns the whole entry,
   and a diff shows one line per changed entry.
3. Follow `relations` by id into other areas. Every id resolves, because the check holds it.

Typical questions and where they land: "what does this button do" (acts), "who can do this" (`who` and `measured`),
"what changes if this vote carries" (votes, `carries-out`), "does this move money" (the value view), "what is this
dial for and who may change it" (settings).

The output carries no date and no commit, so the same code always writes the same bytes. A reader that needs the
version asks the server's `/api/platform/info`.

## Decisions for the coordinator before slice 2

1. **Who commits the generated output.** The house rule since 2026-11-09 is that main owns generated files
   (`GENERATED_FILES` in `scripts/lib/generatedDocs.mjs`): a pull request commits none of them, and the docs bot
   regenerates them after every merge, because committing them made every landing conflict every open pull request.
   The registry's output changes whenever a route or a dial lands, so it has the same shape.
   - Recommended: the output joins `GENERATED_FILES`. A pull request commits only its hand-written words. On a pull
     request the check runs in PR mode (the generator must run, checks 1 to 7 must hold). The bot runs the strict
     mode (output equals generator) before it pushes, and holds a red tree back, as it does for the other generated
     files. This is the "fails when stale" check, placed where it cannot conflict.
   - The other way: every pull request commits the output and CI fails when it is stale. Simpler, and it brings
     back the conflicts the bot was made to end: two lanes that each add a route both rewrite the entry file's
     counts.
2. **The frame lane's 409 route titles.** That lane read 409 unclaimed routes from their handlers and wrote a title
   and a home for each. Importing them as hand words, marked as not yet checked by a person, would take the debt
   list from about 1,169 to about 760 on day one. Import them, or start empty?
3. **Jobs and connector tools.** Not in the brief's list; included above because a bot cannot understand the system
   without them. Keep, or leave for later?

## Later (slice 4, not now)

Serving the registry to the guide, Sera and connector agents is the frame and Scarlet lane's, coordinated with this
one. What it needs from here: the folder copied into the image (the `Dockerfile` copies only the docs the server
opens), one read route behind the admin door, and the reader's own view (the guide says only what the reader may
see, the way admin search already asks the gate per reader).

## What it cannot see

- A route whose path is built at run time from something other than a constant. Check 6 refuses those by name.
- Which page calls a route, where the client builds the path from pieces. `called-from` is marked heuristic.
- `reads` and `writes` beyond what a handler names by literal, three helper calls deep. The entry says so.
- Who may use a route, beyond what its handler's text says. The permission matrix measures 518 admin and launch
  routes; every other `who` is read, not measured.
- Whether a description is true. Words are claims a person checks; an imported line says it is unchecked.
