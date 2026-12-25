/**
 * THE SYSTEM REGISTRY: one place where a bot (the guide, Sera, a connector agent) reads how the whole system works.
 *
 *   npx tsx scripts/registry/build.ts              write docs/registry/ (the docs bot does this after every merge)
 *   npx tsx scripts/registry/build.ts --check      the pull request check: read everything, write nothing, fail on
 *                                                  any problem below. With GENERATED_DOCS_MODE=strict (the docs bot,
 *                                                  after it has written) it also fails when docs/registry/ differs
 *                                                  from what the code makes.
 *   npx tsx scripts/registry/build.ts --prune      take off the debt list every name that has words now or is gone,
 *                                                  and drop hand words a catalog now covers. It never adds a name.
 *   npx tsx scripts/registry/build.ts --fix        rewrite the words files in their one shape (sorted, one per line)
 *   npx tsx scripts/registry/build.ts --undescribed   list what has no words yet, by kind
 *
 * The design is docs/SYSTEM_REGISTRY.md. In short: every item is READ from the code (sources.ts) and only words a
 * catalog does not hold are written by hand, in scripts/registry/words/<kind>.json. The debt list
 * (scripts/registry/debt.json) names what had no words on the day the registry began; it only shrinks.
 *
 * A pull request never commits docs/registry/: main owns it, like the other generated docs
 * (scripts/lib/generatedDocs.mjs), so two lanes that each add a route cannot conflict on it.
 *
 * WHAT THE CHECK REFUSES (the numbers are the design note's):
 *   1  an item with no words that is not on the debt list
 *   2  hand words naming an id the code no longer has
 *   3  a debt name that has words now, or no longer exists
 *   4  a relation whose far end the registry does not hold
 *   5  a source read below its floor (a broken reader, never a pass)
 *   6  a route or a job whose path or name the reader cannot resolve
 *   7  a file under client/ that imports the registry or this generator
 *   8  (strict mode only) docs/registry/ differs from what the code makes
 *   9  the environment reaching the output: this file empties process.env before it loads anything
 *  10  a rule naming a file or a test that does not exist
 *   -  a words file not in its one shape (run --fix)
 *
 * It holds no member data and no secret, and it is never a gate: nothing on the server may decide access by reading
 * it.
 */
import fs from "node:fs";
import path from "node:path";
import { SEEDS } from "../../shared/guilds";
import { ROAD_STONE_IDS, ceibaViewPath, stoneOfLaunchRow, stoneOfNeed, stoneOfSeed, type RoadStoneId } from "../../shared/roadStones";

// Rule 9. Empty the environment BEFORE any catalog loads, so nothing a catalog reads from it can reach the output.
const KEEP = new Set(["PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "windir", "ComSpec", "HOME", "USERPROFILE", "TEMP", "TMP", "TMPDIR", "GENERATED_DOCS_MODE", "NODE_OPTIONS"]);
for (const k of Object.keys(process.env)) if (!KEEP.has(k)) delete process.env[k];

const { ROOT, readAll, KIND_ORDER, ledgerDoors } = await import("./sources");
const { assemble, areaText, debtText, findIndex, floorProblems, wordsText, KINDS, RELATIONS } = await import("./model");
type Words = import("./model").Words;
type Entry = import("./model").Entry;
type Item = import("./model").Item;
type Problem = import("./model").Problem;
type Kind = import("./model").Kind;

const args = new Set(process.argv.slice(2));
// `--out <dir>` writes somewhere else, for a person reading the output on a lane without touching main's folder.
const outAt = process.argv.indexOf("--out");
const OUT = outAt !== -1 && process.argv[outAt + 1] ? path.resolve(process.argv[outAt + 1]) : path.join(ROOT, "docs", "registry");
const HERE = path.join(ROOT, "scripts", "registry");
const WORDS_DIR = path.join(HERE, "words");
const DEBT_FILE = path.join(HERE, "debt.json");
const strict = process.env.GENERATED_DOCS_MODE === "strict";

const WORDS_ABOUT: Record<string, string> = {
  route: "Hand-written words for routes no catalog describes. A route an admin act calls takes the act's words instead.",
  page: "Hand-written words for pages the find table (shared/findPages.ts) does not describe.",
  setting: "Hand-written words for settings with no catalog line: app_config documents and module configuration.",
  vote: "Hand-written words for vote subjects: what the vote decides and what runs when it carries.",
  job: "Hand-written words for scheduled jobs: what each does by itself, and what it never does.",
  rule: "The rules that never bend, each tied to the code and the test that enforce it.",
  step: "Hand-written words for setup steps with no catalog line.",
};
const wordsAbout = (kind: string) => WORDS_ABOUT[kind] ?? `Hand-written words for ${kind} entries no catalog describes.`;
const DEBT_ABOUT =
  "The names that had no words on the day the registry began (28 Nov 2026). It only shrinks: give one words in scripts/registry/words/<kind>.json and run `npx tsx scripts/registry/build.ts --prune`. Nothing adds a name here except a person, by hand, where a reviewer sees it arrive.";

// ── Read the hand-kept files ───────────────────────────────────────────────

const problems: Problem[] = [];
const words: Record<string, Words> = {};
const wordsFiles: { kind: string; file: string; about: string; words: Record<string, Words> }[] = [];
for (const name of fs.existsSync(WORDS_DIR) ? fs.readdirSync(WORDS_DIR).filter((f) => f.endsWith(".json")).sort() : []) {
  const kind = name.replace(/\.json$/, "");
  const file = path.join(WORDS_DIR, name);
  const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  let parsed: { about?: string; words?: Record<string, Words> };
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    problems.push({ rule: "words file", id: `scripts/registry/words/${name}`, what: `not JSON: ${(e as Error).message}` });
    continue;
  }
  if (!(KINDS as readonly string[]).includes(kind)) problems.push({ rule: "words file", id: `scripts/registry/words/${name}`, what: `no kind is called "${kind}"` });
  const w = parsed.words ?? {};
  for (const [id, entry] of Object.entries(w)) {
    if (!id.startsWith(`${kind}:`)) problems.push({ rule: "words file", id, what: `is in words/${name}, which holds only ${kind}: ids` });
    if (!entry || typeof entry.description !== "string") problems.push({ rule: "words file", id, what: "has no description" });
    words[id] = entry;
  }
  const about = parsed.about ?? wordsAbout(kind);
  if (wordsText(about, w) !== text && !args.has("--fix")) problems.push({ rule: "words file", id: `scripts/registry/words/${name}`, what: "is not in its one shape (sorted, one entry per line): run `npx tsx scripts/registry/build.ts --fix`" });
  wordsFiles.push({ kind, file, about, words: w });
}
const debt: string[] = fs.existsSync(DEBT_FILE) ? (JSON.parse(fs.readFileSync(DEBT_FILE, "utf8")) as { names: string[] }).names : [];

// ── Read the code ──────────────────────────────────────────────────────────

const read = readAll();
const items: Item[] = [...read.items];
// A rule exists only as words: the hand file is its catalog. Its files and tests are checked on disk (rule 10).
for (const [id, w] of Object.entries(words)) {
  if (!id.startsWith("rule:")) continue;
  items.push({ id, kind: "rule", title: w.title ?? id.slice(5), relations: [], source: "scripts/registry/words/rule.json" });
  for (const f of [...(w.enforcedBy ?? []), ...(w.testedBy ?? [])]) {
    if (!fs.existsSync(path.join(ROOT, f))) problems.push({ rule: "10 rule names a missing file", id, what: `${f} does not exist` });
  }
}
for (const u of read.unread) problems.push({ rule: "6 unreadable", id: u.file, what: u.what });
problems.push(
  ...floorProblems(read.counts, {
    route: 1200,
    "route under /api/": 1200,
    act: 700,
    module: 30,
    page: 120,
    power: 50,
    notice: 100,
    setting: 350,
    job: 50,
    tool: 25,
    requirement: 30,
    step: 50,
    vote: 10,
  }),
);

const result = assemble(items, words, debt);
problems.push(...result.problems);

// Rule 5, value. A route's word comes from shared/valueRoutes.ts, and the registry's own scan of each handler is held
// against that file's derived table: a disagreement either way fails, and so does a value route in no money list or
// in two (sources.ts, valueProblems). The canaries hold the result: routes known to move value must read yes, and
// known reads must not. Six of these were found on 28 Nov 2026 to slip the connector's money rule, which was then a
// pattern on the path alone; a registry that stops seeing them is broken, whatever its totals say.
problems.push(...read.valueProblems);
const VALUE_CANARIES = [
  "route:POST /api/admin/library/adjust",
  "route:POST /api/admin/library/sweep",
  "route:POST /api/admin/stays/adjust",
  "route:POST /api/admin/stays/post-nights",
  "route:POST /api/admin/org-redemptions/:id/confirm",
  "route:POST /api/admin/org-redemptions/:id/refuse",
  "route:POST /api/admin/quest-claims/:id/owed/pay",
];
const STILL_CANARIES = ["route:GET /health", "route:GET /api/platform/info"];
const entryById = new Map(result.entries.map((e) => [e.id, e]));
for (const id of VALUE_CANARIES) {
  const e = entryById.get(id);
  if (!e) problems.push({ rule: "5 value canary", id, what: "a route known to move value is gone: name another one here" });
  else if (e.movesValue !== "yes") problems.push({ rule: "5 value canary", id, what: "moves value, and the registry no longer says so" });
}
for (const id of STILL_CANARIES) {
  const e = entryById.get(id);
  if (e && e.movesValue === "yes") problems.push({ rule: "5 value canary", id, what: "only reads, and the registry says it moves value" });
}
if (ledgerDoors().size < 3) problems.push({ rule: "5 floor", id: "server/lib/ledger.ts", what: `read ${ledgerDoors().size} posting function(s); postTransfer, postTransferPair and postTransferOn are three` });

// Rule 7: nothing under client/ imports the registry or this generator, so the bundle cannot grow by it.
const CLIENT = path.join(ROOT, "client");
const FORBIDDEN = [path.join(ROOT, "docs", "registry"), HERE];
const walkClient = (d: string): string[] =>
  fs.existsSync(d)
    ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "node_modules" ? [] : walkClient(path.join(d, e.name))) : /\.(ts|tsx|js|jsx|mjs)$/.test(e.name) ? [path.join(d, e.name)] : []))
    : [];
for (const f of walkClient(CLIENT)) {
  const text = fs.readFileSync(f, "utf8");
  for (const m of text.matchAll(/(?:from\s*|import\s*\(\s*)["']([^"']+)["']/g)) {
    if (!m[1].startsWith(".")) continue;
    const target = path.resolve(path.dirname(f), m[1]);
    if (FORBIDDEN.some((d) => target === d || target.startsWith(d + path.sep))) problems.push({ rule: "7 client imports the registry", id: path.relative(ROOT, f).split(path.sep).join("/"), what: `imports ${m[1]}; the registry is read from disk, never bundled` });
  }
}

// ── Build the output ───────────────────────────────────────────────────────

const FILE_OF: Record<Kind, string> = {
  module: "modules.json",
  page: "pages.json",
  route: "routes.json",
  setting: "settings.json",
  power: "powers.json",
  act: "acts.json",
  notice: "notices.json",
  vote: "votes.json",
  job: "jobs.json",
  tool: "tools.json",
  rule: "rules.json",
  stone: "stones.json",
  requirement: "requirements.json",
  step: "steps.json",
};
const ID_FORM: Record<Kind, string> = {
  module: "module:<id>",
  page: "page:<pattern>",
  route: "route:<METHOD> <path>",
  setting: "setting:<plane>.<key>, plane one of dial, key, doc, module",
  power: "power:<capability key>",
  act: "act:<admin act id>",
  notice: "notice:<type>",
  vote: "vote:<subject_type>",
  job: "job:<name>",
  tool: "tool:<connector tool name>",
  rule: "rule:<id>",
  stone: "stone:<id>",
  requirement: "requirement:<id>",
  step: "step:<source>.<id>, source one of seed, need",
};
const SOURCE_OF: Record<Kind, string> = {
  module: "MODULES in shared/modules.ts",
  page: "the Route patterns in client/src/App.tsx, named by shared/pageTitles.ts and described by shared/findPages.ts",
  route: "every registration in server/index.ts and server/routes/, read with the TypeScript parser",
  setting: "dials (shared/gameVariables.ts), sealed keys (the setup seeds in shared/guilds.ts), app_config documents and module configuration (named by literal in the server)",
  power: "ALL_CAPABILITIES in shared/capabilities.ts, with each power's consequence line (shared/draftKinds.ts)",
  act: "ADMIN_ACTS in shared/adminActs.ts",
  notice: "NOTIFICATION_KINDS in shared/notificationKinds.ts, with words from shared/notificationKindWords.ts",
  vote: "every subject a ballot can be opened on: shared/ballotSubjects.ts, shared/governanceKinds.ts, and each subject the code names",
  job: "every registerJob(...) in the server",
  tool: "MCP_TOOLS in server/lib/agentMcp.ts",
  rule: "scripts/registry/words/rule.json (hand-written, each tied to code and a test)",
  stone: "shared/roadStones.ts, as launch.json walks it; a stone has no entry of its own yet",
  requirement: "LAUNCH_REQUIREMENTS in shared/launchRequirements.ts",
  step: "setup seeds (shared/guilds.ts) and module needs (shared/setupNeeds.ts, through shared/modules.ts)",
};

const entries = result.entries;
// The value routes by money list, for the index's warnings: counted from the entries, never typed.
const valueRoutes = entries.filter((e) => e.kind === "route" && e.movesValue === "yes");
const inList = (l: string) => valueRoutes.filter((e) => e.value?.list === l);
const awaitingPrepares = inList("awaiting-instruction-check").filter((e) => e.agent?.tier === "prepares");
const readsThatPost = entries.filter((e) => e.movesValue === "yes" && e.agent?.tier === "reads");
const byKind = new Map<Kind, Entry[]>();
for (const k of KIND_ORDER) byKind.set(k, []);
for (const e of entries) byKind.get(e.kind)!.push(e);

const outputs = new Map<string, string>();
const DESCRIBES =
  "This registry DESCRIBES the system. It is never a gate: every route keeps its own door, and the one capability gate (shared/capabilities.ts) is the only place a power is decided. It is made from source files alone and holds no member data and no secret.";

for (const k of KIND_ORDER) {
  const list = byKind.get(k)!;
  outputs.set(FILE_OF[k], areaText({ about: `Every ${k} entry. ${DESCRIBES}`, kind: k, idForm: ID_FORM[k], source: SOURCE_OF[k], count: list.length }, list));
}

const places = new Map<string, string[]>();
for (const e of entries) if (e.place) (places.get(e.place) ?? places.set(e.place, []).get(e.place)!).push(e.id);
outputs.set("places.json", areaText({ about: "The Admin Garden's places (shared/adminTabs.ts), each with the acts that live there. Open acts.json for any id." }, [...places.keys()].sort().map((p) => ({ place: p, acts: places.get(p)!.sort() }))));

/**
 * THE JOURNEY TO LAUNCH, as a village walks it: the fourteen stones in their order (shared/roadStones.ts), each with the
 * requirements and the setup steps that sit on it. Which stone an item sits on is that file's one answer, so this list
 * and the road a founder sees cannot disagree.
 */
const rowOfSeed = new Map(SEEDS.map((s) => [s.id, s.launchRequirement ?? null]));
const stoneOf = (e: Entry): RoadStoneId => {
  const id = e.id.slice(e.id.indexOf(":") + 1);
  if (e.kind === "requirement") return stoneOfLaunchRow({ id, group: String(e.facts?.group ?? "") }).stone;
  if (id.startsWith("seed.")) return stoneOfSeed({ id: id.slice(5), launchRequirement: rowOfSeed.get(id.slice(5)) }).stone;
  const [, moduleId, ...need] = id.split(".");
  return stoneOfNeed(moduleId, need.join(".")).stone;
};
const onTheRoad = [...byKind.get("requirement")!, ...byKind.get("step")!].map((e) => ({ id: e.id, kind: e.kind, stone: stoneOf(e) }));
const idsOn = (stone: RoadStoneId, kind: Kind) => onTheRoad.filter((e) => e.stone === stone && e.kind === kind).map((e) => e.id).sort();
outputs.set(
  "launch.json",
  areaText(
    {
      about: "The journey to launch: the fourteen stones in the order a village walks them (shared/roadStones.ts), each with its page in the Ceiba, the requirements that sit on it and the setup steps that do.",
      stones: ROAD_STONE_IDS.length,
    },
    ROAD_STONE_IDS.map((stone, i) => ({ stone, order: i + 1, page: ceibaViewPath(stone), requirements: idsOn(stone, "requirement"), steps: idsOn(stone, "step") })),
  ),
);

const find = findIndex(entries);
outputs.set("find.json", areaText({ about: "Every word in an entry's title and synonyms, to the ids it names. Start here when a person asks for something in their own words." }, Object.entries(find).map(([word, ids]) => ({ word, ids }))));

outputs.set(
  "views/moves-value.json",
  areaText(
    { about: `Every route and job that can move value. A route's word is shared/valueRoutes.ts: its table read off the handlers, the routes a person decided, and the one money list that holds each route (closed-now, awaiting-instruction-check, opened-by-ruling). The registry's own scan cross-checks that table, and the check fails where the two disagree. A job's word is the registry's scan, which follows each call to the declaration it names, through imports, to the ledger's doors in server/lib/ledger.ts: ${[...ledgerDoors()].sort().join(", ")}. Anything not here is not-seen, never proven safe.` },
    entries.filter((e) => e.movesValue === "yes").map((e) => ({ id: e.id, title: e.title, ...(e.value?.list ? { list: e.value.list } : {}), ...(e.value?.chain ? { chain: e.value.chain } : {}), ...(e.movesValueWhy ? { why: e.movesValueWhy } : {}) })),
  ),
);
outputs.set(
  "views/person-only.json",
  areaText(
    { about: "Every entry an agent must leave to a person, with the list and the rule that say so (computed as shared/adminActs.ts computes an act's class)." },
    entries.filter((e) => e.agent?.tier === "person-only").map((e) => ({ id: e.id, title: e.title, list: e.agent!.list, rule: e.agent!.rule, why: e.agent!.why })),
  ),
);

const undescribedBy: Record<string, number> = {};
for (const id of result.undescribed) {
  const k = id.slice(0, id.indexOf(":"));
  undescribedBy[k] = (undescribedBy[k] ?? 0) + 1;
}
const index = {
  about: "The system registry of this village platform: what every part is, where a person finds it, who may use it, what an agent may do with it, what it reads and changes, who is told, whether it moves value, and how it relates to the rest. Generated from the code by scripts/registry/build.ts; main writes it after every merge.",
  rules: [DESCRIBES, "\"who\" describes a door. \"agent\" says what an agent may do: reads, prepares (a person presses), or person-only. \"movesValue\" is yes or not-seen, and not-seen never means safe."],
  howToRead: [
    "Open the area file for the kind of thing the question is about (below). Each entry is one line, so a search for an id returns the whole entry.",
    "Start from find.json when a person asks in their own words, from places.json for the Admin Garden, and from launch.json for the journey to launch.",
    "Follow relations by id. Every id resolves: the check fails a pull request whose relations do not.",
  ],
  kinds: Object.fromEntries(KIND_ORDER.map((k) => [k, { file: FILE_OF[k], idForm: ID_FORM[k], source: SOURCE_OF[k], count: byKind.get(k)!.length, withoutWords: undescribedBy[k] ?? 0 }])),
  views: { "find.json": "words to ids", "places.json": "the Admin Garden by place", "launch.json": "the journey to launch", "views/moves-value.json": "everything that reaches the ledger", "views/person-only.json": "everything an agent leaves to a person" },
  relations: RELATIONS,
  fields: {
    id: "the address, never changed once shipped",
    title: "a short name",
    description: "plain words; null while the entry is on the debt list",
    words: "where the description came from: catalog:<file>, hand, imported (not yet checked by a person), or none",
    synonyms: "words a person would type for it",
    findAt: "where a person finds it",
    who: "who may use it, as a description of its door, and where that was read from",
    measured: "the status each of six people got from the built server (server/permissionMatrix.snapshot.json)",
    agent: "what an agent may do with it",
    movesValue: "yes when it can move value (for a route, shared/valueRoutes.ts says so; for a job, its code reaches the ledger); not-seen otherwise",
    value: "where the word on value comes from, the chain of calls to the ledger, and for a route the one money list that holds it, with what that list means for an agent today",
    relations: "links to other entries, by id",
    inbound: "the links other entries make to this one",
    source: "the file that owns it",
    facts: "what its catalog says beside the words",
  },
  notYetSources: read.notYetSources,
  warnings: [
    `${valueRoutes.length} route(s) can move value (shared/valueRoutes.ts). ${inList("closed-now").length} are closed now: the connector's money rule names them, so each is a person's act. ${inList("opened-by-ruling").length} were opened to an agent by a dated ruling, each with the founder's question where nothing keeps the value branch shut. ${inList("awaiting-instruction-check").length} await the recorded-instruction check, which is not built: each is kept as the connector had it, and ${awaitingPrepares.length} of those read "prepares" today. The registry describes and gates nothing.`,
    `${readsThatPost.length} read(s) (GET) also show a path to the ledger. A read that posts value would be a defect; each chain is in value.chain for a person to check.`,
  ],
};
outputs.set("index.json", JSON.stringify(index, null, 1) + "\n");

// ── Act on the mode ────────────────────────────────────────────────────────

function writeAll() {
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const [name, text] of outputs) {
    const f = path.join(OUT, name);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
}

function onDisk(): Map<string, string> {
  const out = new Map<string, string>();
  const visit = (d: string) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) visit(f);
      else out.set(path.relative(OUT, f).split(path.sep).join("/"), fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n"));
    }
  };
  visit(OUT);
  return out;
}

const summary = `System registry: ${entries.length} entries (${KIND_ORDER.map((k) => `${byKind.get(k)!.length} ${k}`).join(", ")}); ${result.undescribed.length} on the debt list, ${result.shadowed.length} hand word(s) a catalog now covers.`;

if (args.has("--fix")) {
  for (const w of wordsFiles) fs.writeFileSync(w.file, wordsText(w.about, w.words));
  console.log(`Rewrote ${wordsFiles.length} words file(s) in their one shape.`);
}

if (args.has("--init-debt")) {
  if (fs.existsSync(DEBT_FILE)) {
    console.error("REFUSED: scripts/registry/debt.json exists. The debt list is written once; after that only --prune changes it.");
    process.exit(1);
  }
  fs.writeFileSync(DEBT_FILE, debtText(DEBT_ABOUT, result.undescribed));
  console.log(`Wrote scripts/registry/debt.json with ${result.undescribed.length} name(s).`);
  process.exit(0);
}

if (args.has("--prune")) {
  const keep = new Set(result.undescribed);
  const left = debt.filter((n) => keep.has(n));
  fs.writeFileSync(DEBT_FILE, debtText(DEBT_ABOUT, left));
  let dropped = 0;
  for (const w of wordsFiles) {
    for (const id of result.shadowed) if (w.words[id]) {
      delete w.words[id];
      dropped++;
    }
    fs.writeFileSync(w.file, wordsText(w.about, w.words));
  }
  console.log(`Debt list: ${debt.length - left.length} name(s) dropped, none added (${left.length} left). Hand words a catalog now covers: ${dropped} dropped.`);
  process.exit(0);
}

if (args.has("--undescribed")) {
  const byIdEntry = new Map(entries.map((e) => [e.id, e]));
  for (const id of result.undescribed) {
    const e = byIdEntry.get(id);
    console.log([id, e?.source ?? "", e?.facts ? JSON.stringify(e.facts) : ""].join("\t"));
  }
  process.exit(0);
}

if (args.has("--check")) {
  if (strict) {
    const want = new Map([...outputs].map(([k, v]) => [k, v]));
    const have = onDisk();
    const differ = [...new Set([...want.keys(), ...have.keys()])].filter((k) => want.get(k) !== have.get(k)).sort();
    for (const f of differ) problems.push({ rule: "8 stale output", id: `docs/registry/${f}`, what: have.has(f) ? (want.has(f) ? "differs from what the code makes" : "is not something the generator writes") : "is missing" });
  }
  console.log(summary);
  if (problems.length) {
    const byRule = new Map<string, Problem[]>();
    for (const p of problems) (byRule.get(p.rule) ?? byRule.set(p.rule, []).get(p.rule)!).push(p);
    console.error(`\nSystem registry check FAILED: ${problems.length} problem(s).`);
    for (const [r, ps] of [...byRule].sort()) {
      console.error(`\n[${r}] ${ps.length}`);
      for (const p of ps.slice(0, 40)) console.error(`  ${p.id}: ${p.what}`);
      if (ps.length > 40) console.error(`  ... and ${ps.length - 40} more`);
    }
    console.error("\nThe design and the rules: docs/SYSTEM_REGISTRY.md. Words go in scripts/registry/words/<kind>.json.");
    process.exit(1);
  }
  console.log(strict ? "System registry check passed (strict: docs/registry/ equals what the code makes)." : "System registry check passed. docs/registry/ is main's: this pull request does not write it.");
  process.exit(0);
}

if (problems.length) {
  console.error(`${summary}\nNot written: ${problems.length} problem(s). Run with --check to list them.`);
  process.exit(1);
}
writeAll();
console.log(`${summary}\nWrote docs/registry/ (${outputs.size} files).`);
