/**
 * THE SYSTEM REGISTRY'S MODEL: what one entry is, how the words are chosen, and what the check refuses.
 *
 * Pure: no I/O, no clock, no environment. `sources.ts` reads the code into items, `build.ts` reads the words and the
 * debt list off disk and writes the output; everything that decides lives here, so the self-test can hand it
 * fixtures and watch each rule fail for the reason it claims.
 *
 * The design is docs/SYSTEM_REGISTRY.md. The two rules it never breaks: it DESCRIBES and is never a gate (nothing on
 * the server may decide access by reading it), and it holds no member data and no secret (it is made from source
 * files alone).
 */

export const KINDS = [
  "module",
  "page",
  "route",
  "setting",
  "power",
  "act",
  "notice",
  "vote",
  "job",
  "tool",
  "rule",
  "stone",
  "requirement",
  "step",
] as const;
export type Kind = (typeof KINDS)[number];

/** The relation names, each with what it joins and where it is read from. The entry file carries this table. */
export const RELATIONS = {
  "needs-module": "the module that must be on for it to work",
  "asks-power": "a power its door hands the one capability gate",
  "holder-passes": "a power whose holder passes this door beside an admin (server/lib/operatorRoutes.ts)",
  calls: "a route it calls",
  "lives-on": "the page a person finds it on",
  "reads-setting": "a setting its code names by key",
  "sends-notice": "a kind of notice its code sends, which says who is told",
  "opens-vote": "a vote subject it opens a ballot on",
  "carries-out": "what runs when the vote carries",
  "depends-on": "a module it needs (shared/modules.ts `requires`)",
  "needs-step": "a setup step the module asks for",
  changes: "a setting it writes",
  opens: "a route the power is declared to open (server/lib/capabilityRegistry.ts)",
  "on-stone": "the stone of the road it sits on",
  "done-at": "the page where a person does it",
  fills: "a setting the step fills",
  "enforced-by": "a file that enforces the rule",
  "tested-by": "a test that proves the rule",
} as const;
export type RelName = keyof typeof RELATIONS;

export interface Rel {
  rel: RelName;
  to: string;
}

export interface Inbound {
  rel: RelName;
  from: string;
}

/** What an agent may do with it, computed by the functions that give an admin act its class (shared/adminActs.ts). */
export interface AgentTier {
  tier: "reads" | "prepares" | "person-only";
  /** The list and rule that made it a person's alone. */
  list?: string;
  rule?: string;
  why?: string;
}

/** The money lists of shared/valueRoutes.ts. Each route that moves value sits in exactly one. */
export type ValueList = "closed-now" | "awaiting-instruction-check" | "opened-by-ruling";

/**
 * Where an entry's word on value comes from. For a route the one source is shared/valueRoutes.ts: its derived table
 * (read off the handlers), the routes a person decided, and the three money lists. The registry's own scan only
 * cross-checks that table. For a job, which those lists do not cover, the registry's scan is the source.
 */
export interface ValueFacts {
  /** The file or reader the word comes from. */
  from: string;
  moves: boolean;
  /** For a route: read off its handler (VALUE_ROUTES_DERIVED), or decided by a person (VALUE_DECIDED_BY_HAND). */
  decided?: "from-the-handler" | "by-a-person";
  /** The calls from the handler or job to the ledger posting. */
  chain?: string;
  /** Where a person decided it: the file and line, and why. */
  at?: string;
  why?: string;
  /** The one money list that holds the route. */
  list?: ValueList;
  /** What that list means for an agent today, in a sentence. It describes the connector and decides nothing. */
  forAgents?: string;
  /** For a route a dated ruling opened: who ruled and when, the ruling's words, and the question for the founder. */
  ruling?: string;
  rulingWords?: string;
  forTheFounder?: string;
}

/**
 * The parts of shared/valueRoutes.ts the registry reads, handed in so this file stays pure and the self-test can hand
 * in fixtures: the table read off the handlers, the routes a person decided, the routes a ruling opened, and the three
 * money lists in their order.
 */
export interface ValueTables {
  file: string;
  derived: Readonly<Record<string, string>>;
  byHand: readonly { route: string; moves: boolean; at: string; why: string }[];
  ruled: readonly { route: string; ruling: string; words: string; why: string; forTheFounder?: string }[];
  lists: ReadonlyArray<readonly [ValueList, readonly string[]]>;
}

/** What each money list means for an agent today. Each describes the connector as it stands and decides nothing. */
export const FOR_AGENTS: Record<ValueList, string> = {
  "closed-now": "The connector's money rule names this route (CLOSED_NOW), so it is always a person's act.",
  "awaiting-instruction-check":
    "Kept as the connector had it before the money fix, which agent.tier gives. The recorded-instruction check that will cover every value route is not built yet, so nothing asks an agent for a recorded instruction today.",
  "opened-by-ruling": "A dated ruling opened this route to an agent; ruling, rulingWords and why say where value moves and what keeps it shut.",
};

/** The money lists that hold a route, in their order. Exactly one is right; the check says so when it is not. */
export function listsHolding(key: string, t: ValueTables): ValueList[] {
  return t.lists.filter(([, keys]) => keys.includes(key)).map(([name]) => name);
}

/** A route's word on value from the tables, or nothing when they name the route nowhere. */
export function valueOfRoute(key: string, t: ValueTables): ValueFacts | undefined {
  const hand = t.byHand.find((d) => d.route === key);
  const derived = Object.prototype.hasOwnProperty.call(t.derived, key) ? t.derived[key] : undefined;
  if (!hand && derived === undefined) return undefined;
  const moves = hand ? hand.moves : true;
  const v: ValueFacts = hand
    ? { from: t.file, moves, decided: "by-a-person", at: hand.at, why: hand.why }
    : { from: t.file, moves, decided: "from-the-handler", chain: derived };
  if (!moves) return v;
  const [list] = listsHolding(key, t);
  if (list) {
    v.list = list;
    v.forAgents = FOR_AGENTS[list];
  }
  const r = t.ruled.find((o) => o.route === key);
  if (r) {
    v.ruling = r.ruling;
    v.rulingWords = r.words;
    v.why = r.why;
    if (r.forTheFounder) v.forTheFounder = r.forTheFounder;
  }
  return v;
}

/**
 * THE CROSS-CHECK. The registry's own scan of each handler (`scanned`: route key to its chain, or null where the scan
 * finds none), set beside the derived table: a route one reader sees reach the ledger and the other does not is a
 * disagreement, and the check fails on it, because one of the two readers has gone wrong. A route a person decided is
 * left to that person, except where they said it moves nothing and the scan finds a way to the ledger. Every route
 * that moves value sits in exactly one money list, and a list names only routes that move value.
 */
export function valueProblems(scanned: ReadonlyMap<string, readonly string[] | null>, t: ValueTables): Problem[] {
  const out: Problem[] = [];
  const id = (key: string) => `route:${key}`;
  const hand = new Map(t.byHand.map((d) => [d.route, d]));
  const derives = (key: string) => Object.prototype.hasOwnProperty.call(t.derived, key);
  for (const key of Object.keys(t.derived)) {
    if (!scanned.has(key)) out.push({ rule: "5 value cross-check", id: id(key), what: `${t.file} derives this route and the registry reads no such route` });
    else if (!scanned.get(key) && !hand.has(key)) out.push({ rule: "5 value cross-check", id: id(key), what: `${t.file} derives a way to the ledger (${t.derived[key]}) and the registry's scan finds none` });
  }
  for (const [key, chain] of scanned) {
    if (!chain) continue;
    const h = hand.get(key);
    if (h && !h.moves) out.push({ rule: "5 value cross-check", id: id(key), what: `a person decided it moves nothing (${h.at}) and the registry's scan finds a way to the ledger: ${chain.join(" > ")}` });
    else if (!h && !derives(key)) out.push({ rule: "5 value cross-check", id: id(key), what: `the registry's scan finds a way to the ledger (${chain.join(" > ")}) and ${t.file} does not derive it` });
  }
  for (const d of t.byHand) if (!scanned.has(d.route)) out.push({ rule: "5 value cross-check", id: id(d.route), what: `${t.file} decides this route by hand and the registry reads no such route` });
  const moving = new Set([...Object.keys(t.derived), ...t.byHand.filter((d) => d.moves).map((d) => d.route)]);
  for (const key of [...moving].sort()) {
    const lists = listsHolding(key, t);
    if (lists.length !== 1)
      out.push({ rule: "5 value list", id: id(key), what: lists.length ? `moves value and sits in ${lists.length} money lists (${lists.join(", ")}); it belongs in one` : `moves value and sits in no money list of ${t.file}` });
  }
  for (const [name, keys] of t.lists) for (const key of keys) if (!moving.has(key)) out.push({ rule: "5 value list", id: id(key), what: `the ${name} list names it and ${t.file} does not find that it moves value` });
  return out;
}

/** Who may use it, as a DESCRIPTION of its door. Never read as a gate. */
export interface Who {
  /** "admin", "founder", "member", "signed-in", "anyone", a capability key, or "not read" where nothing in the handler said. */
  door: string;
  powers?: string[];
  holder?: string;
  module?: string;
  /** Where the door was read from: an act's own `power`, the handler's text, or a page table. */
  readFrom: string;
}

export interface Item {
  id: string;
  kind: Kind;
  title: string;
  /** The catalog's own words, where it has any. Hand words never replace these. */
  catalogDescription?: string;
  /** The file whose catalog gave the words. */
  catalogFile?: string;
  synonyms?: string[];
  findAt?: string;
  who?: Who;
  measured?: Record<string, number>;
  agent?: AgentTier;
  movesValue?: "yes" | "not-seen";
  value?: ValueFacts;
  relations: Rel[];
  source?: string;
  status?: "live" | "partial" | "held";
  /** Kind-specific facts read from the catalog: a dial's type and bounds, a requirement's severity, a job's interval. */
  facts?: Record<string, unknown>;
  /** The admin place it lives in, for the places view. */
  place?: string;
}

/** One hand-written entry in scripts/registry/words/<kind>.json. */
export interface Words {
  title?: string;
  description: string;
  /** Present when the words came in from somewhere else and a person has not yet checked them. */
  imported?: string;
  /** Hand-kept relations, checked like any other. */
  relations?: Rel[];
  /**
   * A stricter word on value, for a job only: a person may say a job moves value where the scan sees nothing, and must
   * say why. A route's value has its one home in shared/valueRoutes.ts (VALUE_DECIDED_BY_HAND), and words refuse it.
   */
  movesValue?: { yes: true; why: string };
  /** For rules: the files and tests that enforce it. */
  enforcedBy?: string[];
  testedBy?: string[];
}

export interface Entry {
  id: string;
  kind: Kind;
  title: string;
  description: string | null;
  /** Where the description came from: `catalog:<file>`, `hand`, `imported`, or `none` while it is on the debt list. */
  words: string;
  synonyms?: string[];
  findAt?: string;
  who?: Who;
  measured?: Record<string, number>;
  agent?: AgentTier;
  movesValue?: "yes" | "not-seen";
  movesValueWhy?: string;
  value?: ValueFacts;
  relations: Rel[];
  inbound: Inbound[];
  source?: string;
  status?: string;
  place?: string;
  facts?: Record<string, unknown>;
}

export interface Problem {
  /** Which rule of the check (docs/SYSTEM_REGISTRY.md, "The check"). */
  rule: string;
  id: string;
  what: string;
}

export interface Assembled {
  entries: Entry[];
  problems: Problem[];
  /** Hand words a catalog now describes: harmless, dropped by `--prune`. */
  shadowed: string[];
  /** Ids with no words, for the debt list. */
  undescribed: string[];
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const relKey = (r: Rel) => `${r.rel} ${r.to}`;

function uniqRels(rels: readonly Rel[]): Rel[] {
  const seen = new Map<string, Rel>();
  for (const r of rels) seen.set(relKey(r), r);
  return [...seen.values()].sort((a, b) => (relKey(a) < relKey(b) ? -1 : relKey(a) > relKey(b) ? 1 : 0));
}

/**
 * Put the items, the hand words and the debt list together and say what the check refuses.
 *
 *   1. an item with no description that is not on the debt list
 *   2. hand words naming an id the code no longer has
 *   3. a debt name that now has words, or no longer exists
 *   4. a relation whose far end the registry does not hold
 *
 * The catalog's words always win over hand words; hand words a catalog now covers are `shadowed`, never a failure,
 * because the lane that gives a route an act should not fail on another lane's words.
 */
export function assemble(items: readonly Item[], words: Readonly<Record<string, Words>>, debt: readonly string[]): Assembled {
  const problems: Problem[] = [];
  const shadowed: string[] = [];
  const undescribed: string[] = [];
  const ids = new Map<string, Item>();
  for (const it of items) {
    if (ids.has(it.id)) problems.push({ rule: "one entry per id", id: it.id, what: "two items in the code claim this id; the generator would drop one" });
    ids.set(it.id, it);
  }
  const debtSet = new Set(debt);

  for (const id of Object.keys(words)) {
    if (!ids.has(id)) problems.push({ rule: "2 stale words", id, what: "hand words name an id the code no longer has: move them to its new id or delete them" });
  }

  const entries: Entry[] = [];
  for (const it of [...ids.values()].sort(byId)) {
    const w = words[it.id];
    const fromCatalog = (it.catalogDescription ?? "").trim();
    let description: string | null = null;
    let source = "none";
    if (fromCatalog) {
      description = fromCatalog;
      source = `catalog:${it.catalogFile ?? "the code"}`;
      if (w) shadowed.push(it.id);
    } else if (w && w.description.trim()) {
      description = w.description.trim();
      source = w.imported ? "imported" : "hand";
    }
    if (!description) {
      undescribed.push(it.id);
      if (!debtSet.has(it.id)) problems.push({ rule: "1 needs words", id: it.id, what: `no catalog describes it and scripts/registry/words/${it.kind}.json has no entry for it` });
    } else if (debtSet.has(it.id)) {
      problems.push({ rule: "3 stale debt", id: it.id, what: "it has words now: run `npx tsx scripts/registry/build.ts --prune` to take it off the debt list" });
    }
    const rels = [...it.relations, ...(w?.relations ?? [])];
    for (const f of w?.enforcedBy ?? []) rels.push({ rel: "enforced-by", to: `file:${f}` });
    for (const f of w?.testedBy ?? []) rels.push({ rel: "tested-by", to: `file:${f}` });
    let movesValue = it.movesValue;
    let movesValueWhy: string | undefined;
    let value = it.value;
    if (w?.movesValue && it.kind === "route") {
      problems.push({ rule: "5 value has one home", id: it.id, what: "hand words mark a route's value: a route is decided in shared/valueRoutes.ts (VALUE_DECIDED_BY_HAND), so move it there" });
    } else if (w?.movesValue?.yes) {
      movesValue = "yes";
      movesValueWhy = w.movesValue.why;
      value = { from: "hand", moves: true, why: w.movesValue.why };
    }
    entries.push({
      id: it.id,
      kind: it.kind,
      title: (it.title || w?.title || it.id).trim(),
      description,
      words: source,
      ...(it.synonyms?.length ? { synonyms: it.synonyms } : {}),
      ...(it.findAt ? { findAt: it.findAt } : {}),
      ...(it.who ? { who: it.who } : {}),
      ...(it.measured ? { measured: it.measured } : {}),
      ...(it.agent ? { agent: it.agent } : {}),
      ...(movesValue ? { movesValue } : {}),
      ...(movesValueWhy ? { movesValueWhy } : {}),
      ...(value ? { value } : {}),
      relations: uniqRels(rels),
      inbound: [],
      ...(it.source ? { source: it.source } : {}),
      ...(it.status ? { status: it.status } : {}),
      ...(it.place ? { place: it.place } : {}),
      ...(it.facts && Object.keys(it.facts).length ? { facts: it.facts } : {}),
    });
  }

  for (const id of debtSet) {
    if (!ids.has(id)) problems.push({ rule: "3 stale debt", id, what: "the debt list names an id the code no longer has: run `--prune`" });
  }

  // Relations: both ends must exist. A `file:` end is checked by the caller against the disk.
  const byIdMap = new Map(entries.map((e) => [e.id, e]));
  for (const e of entries) {
    for (const r of e.relations) {
      if (r.to.startsWith("file:")) continue;
      const far = byIdMap.get(r.to);
      if (!far) {
        problems.push({ rule: "4 dangling relation", id: e.id, what: `${r.rel} points at ${r.to}, which the registry does not hold` });
        continue;
      }
      far.inbound.push({ rel: r.rel, from: e.id });
    }
  }
  for (const e of entries) e.inbound.sort((a, b) => (`${a.rel} ${a.from}` < `${b.rel} ${b.from}` ? -1 : 1));
  return { entries, problems, shadowed: shadowed.sort(), undescribed: undescribed.sort() };
}

/** Floors, so an empty or broken parse cannot pass: each source must find at least this many. */
export function floorProblems(counts: Readonly<Record<string, number>>, floors: Readonly<Record<string, number>>): Problem[] {
  const out: Problem[] = [];
  for (const [what, floor] of Object.entries(floors)) {
    const n = counts[what] ?? 0;
    if (n < floor) out.push({ rule: "5 floor", id: what, what: `read ${n}, below the floor of ${floor}: the reader is broken, not the code` });
  }
  return out;
}

// ── Writing ────────────────────────────────────────────────────────────────

/** One area file: a short header, then one entry per line, so a search returns a whole entry and a diff one line. */
export function areaText(header: Record<string, unknown>, entries: readonly unknown[]): string {
  const head = JSON.stringify(header);
  const body = entries.map((e) => JSON.stringify(e)).join(",\n");
  return `${head.slice(0, -1)},"entries":[\n${body}\n]}\n`;
}

/** A words file in its one canonical shape: sorted by id, one entry per line, so two lanes' additions merge cleanly. */
export function wordsText(about: string, words: Readonly<Record<string, Words>>): string {
  const keys = Object.keys(words).sort();
  const lines = keys.map((k) => `${JSON.stringify(k)}: ${JSON.stringify(words[k])}`);
  return `{\n"about": ${JSON.stringify(about)},\n"words": {\n${lines.join(",\n")}\n}\n}\n`;
}

/** The debt list in its one shape: sorted, one name per line. */
export function debtText(about: string, names: readonly string[]): string {
  const sorted = [...new Set(names)].sort();
  return `{\n"about": ${JSON.stringify(about)},\n"names": [\n${sorted.map((n) => JSON.stringify(n)).join(",\n")}\n]\n}\n`;
}

/** Words a person types, for the find index: lower case, letters and digits, no short or common words. */
const STOP = new Set(["the", "and", "for", "with", "from", "into", "that", "this", "its", "their", "one", "all", "any", "set", "see", "get", "api", "admin"]);
export function findWords(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)))];
}

/** The find index: every word in an entry's title and synonyms, to the ids it names. */
export function findIndex(entries: readonly Entry[]): Record<string, string[]> {
  const index = new Map<string, Set<string>>();
  for (const e of entries) {
    for (const w of findWords([e.title, ...(e.synonyms ?? [])].join(" "))) {
      if (!index.has(w)) index.set(w, new Set());
      index.get(w)!.add(e.id);
    }
  }
  return Object.fromEntries([...index.keys()].sort().map((w) => [w, [...index.get(w)!].sort()]));
}
