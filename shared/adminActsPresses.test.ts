/**
 * ACTS A PERSON PRESSES, HELD TO THEIR HANDLERS (the overseer, 28 Nov 2026).
 *
 * An act that is itself the press says so as data (`personPresses`, with `because`), says who is told when it goes
 * out (`tells`) and what it can move on the ledger (`moves`). None of that is taken on trust. This file reads the
 * server's own source and holds every such line to it:
 *
 *   THE READER   starts at the act's route handler and follows every plain call it makes: to a function declared in
 *                the same file, or to one that file imports (through re-exports). It never matches a bare name across
 *                the whole server. In everything it can reach it collects the notices sent (by their `type`), the
 *                ledger postings (`postTransfer`, `postTransferPair`, by their `source`), the email sent
 *                (`post(commsPostOffice, …)`, `sendEmail`), and contacts sent to the outside mailing list service.
 *
 *   ITS LIMITS   it does not follow a call through an injected object (`deps.x()`), a method, or a function passed as
 *                a value. A notifier called through one (`deps.notify`) is still read, by its name. So it can miss a
 *                send hidden behind an injected dependency, and it never invents one.
 *
 *   THE WALK, BY HANDLER   the older walk (shared/adminActs.test.ts) finds an act that moves value by what the two
 *                lists say about its ROUTE. A sweep inside a handler is on no list. So this file walks every write
 *                act by its HANDLER: an act whose handler can reach a ledger posting moves value, whatever its path
 *                reads like, and it is a person's alone.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  ADMIN_ACTS,
  PERSON_ONLY_LISTS,
  PERSON_PRESSES_KEY,
  PERSON_PRESSES_WORDS,
  PRESS_REASONS,
  actCard,
  actClass,
  actPath,
  actReason,
  adminAct,
  type AdminAct,
  type PersonOnlyLists,
} from "./adminActs";
import { DIAL_ROUTE, SECRET_ROUTE } from "./adminActs/derived";
import { TODAYS_RULES, buildAdvice, buildProposal, type GuideRules } from "./adminHelper";
import { readGuideFiling } from "../server/lib/guideFiling";
import { PRESS_FORECASTS } from "../server/lib/guidePress";

// ── The reader ─────────────────────────────────────────────────────────────

const ROOT = path.resolve(__dirname, "..");
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");

interface Fn {
  file: string;
  node: ts.Node;
}
interface Via {
  from: string;
  name: string;
}
interface FileFacts {
  declared: Map<string, Fn[]>;
  consts: Map<string, string>;
  imports: Map<string, Via>;
  reexports: Map<string, Via>;
  stars: string[];
}

const FILES = new Map<string, FileFacts | null>();
const HANDLERS = new Map<string, Fn & { text: string }>();
const METHODS = new Set(["get", "post", "put", "patch", "delete"]);

function resolveModule(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(from), spec);
  for (const cand of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) if (fs.existsSync(cand)) return cand;
  return null;
}

/** What one file declares, imports and hands on, read once. */
function facts(file: string): FileFacts | null {
  if (FILES.has(file)) return FILES.get(file)!;
  if (!fs.existsSync(file)) {
    FILES.set(file, null);
    return null;
  }
  const out: FileFacts = { declared: new Map(), consts: new Map(), imports: new Map(), reexports: new Map(), stars: [] };
  FILES.set(file, out);
  const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const add = (name: string, node: ts.Node) => out.declared.set(name, [...(out.declared.get(name) ?? []), { file, node }]);
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const from = resolveModule(file, node.moduleSpecifier.text);
      const named = node.importClause?.namedBindings;
      if (from && named && ts.isNamedImports(named)) for (const el of named.elements) out.imports.set(el.name.text, { from, name: (el.propertyName ?? el.name).text });
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const from = resolveModule(file, node.moduleSpecifier.text);
      if (from && node.exportClause && ts.isNamedExports(node.exportClause)) for (const el of node.exportClause.elements) out.reexports.set(el.name.text, { from, name: (el.propertyName ?? el.name).text });
      else if (from && !node.exportClause) out.stars.push(from);
    }
    if (ts.isFunctionDeclaration(node) && node.name && node.body) add(node.name.text, node);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const init = node.initializer;
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) add(node.name.text, init);
      else if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) out.consts.set(node.name.text, init.text);
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && METHODS.has(node.expression.name.text) && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text.startsWith("/api/")) {
      HANDLERS.set(`${node.expression.name.text.toUpperCase()} ${node.arguments[0].text}`, { file, node, text: node.getText(sf) });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** The functions a plain call to `name` in `file` means: ones declared in that file, or the one it imports under that name. */
function resolveFn(file: string, name: string, depth = 0): Fn[] {
  const f = facts(file);
  if (!f || depth > 6) return [];
  const here = f.declared.get(name);
  if (here?.length) return here;
  const via = f.imports.get(name) ?? f.reexports.get(name);
  if (via) return resolveFn(via.from, via.name, depth + 1);
  for (const star of f.stars) {
    const found = resolveFn(star, name, depth + 1);
    if (found.length) return found;
  }
  return [];
}

/** The text of a constant a file names: declared there, or imported. Undefined when it is not a plain string. */
function resolveConst(file: string, name: string, depth = 0): string | undefined {
  const f = facts(file);
  if (!f || depth > 6) return undefined;
  if (f.consts.has(name)) return f.consts.get(name);
  const via = f.imports.get(name) ?? f.reexports.get(name);
  if (via) return resolveConst(via.from, via.name, depth + 1);
  for (const star of f.stars) {
    const found = resolveConst(star, name, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(full));
    else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts")) out.push(full);
  }
  return out.sort();
}
for (const file of [path.join(ROOT, "server", "index.ts"), ...listFiles(path.join(ROOT, "server", "routes"))]) facts(file);

/** The functions that send a notice. One called through an injected object (`deps.notify`) is read by its name too. */
const NOTIFIERS = new Set(["notify", "notifyAdmins", "notifyRoll", "insertNotification"]);
/** The functions that post to the ledger. */
const POSTERS = new Set(["postTransfer", "postTransferPair"]);
/** The door is not the act: what a gate does when somebody passes it is the same for every act behind it. */
const DOORS = new Set(["guardCapability", "isAdmin", "authedUser", "mayLook", "moduleGate", "isJourney"]);

interface Reads {
  notices: string[];
  ledger: string[];
  email: boolean;
  contacts: boolean;
  calls: string[];
}

const READ = new Map<ts.Node, Reads>();

/** What one function's own text does, and the plain calls it makes. */
function read(node: ts.Node, file: string): Reads {
  const known = READ.get(node);
  if (known) return known;
  const out: Reads = { notices: [], ledger: [], email: false, contacts: false, calls: [] };
  const calls = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const plain = ts.isIdentifier(n.expression) ? n.expression.text : null;
      const prop = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : null;
      const callee = plain ?? prop;
      if (callee && NOTIFIERS.has(callee)) {
        let found = false;
        for (const arg of n.arguments) {
          if (!ts.isObjectLiteralExpression(arg)) continue;
          for (const p of arg.properties) {
            if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "type") {
              found = true;
              out.notices.push(ts.isStringLiteral(p.initializer) || ts.isNoSubstitutionTemplateLiteral(p.initializer) ? p.initializer.text : `?${p.initializer.getText().slice(0, 50)}`);
            } else if (ts.isShorthandPropertyAssignment(p) && p.name.text === "type") {
              found = true;
              out.notices.push("?type");
            }
          }
        }
        if (!found && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
          out.notices.push(n.arguments[0].text);
          found = true;
        }
        if (!found) out.notices.push(`?${callee}(${n.arguments.map((a) => a.getText().slice(0, 24)).join(", ")})`);
      } else if (plain && !DOORS.has(plain)) calls.add(plain);
      if (plain && POSTERS.has(plain)) {
        const arg = n.arguments.find((x): x is ts.ObjectLiteralExpression => ts.isObjectLiteralExpression(x));
        const source = arg?.properties.find((x) => (ts.isPropertyAssignment(x) || ts.isShorthandPropertyAssignment(x)) && ts.isIdentifier(x.name) && x.name.text === "source");
        if (source && ts.isPropertyAssignment(source)) {
          const init = source.initializer;
          if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) out.ledger.push(init.text);
          else if (ts.isIdentifier(init)) out.ledger.push(resolveConst(file, init.text) ?? `?${init.text}`);
          else out.ledger.push(`?${init.getText().replace(/\s+/g, " ").slice(0, 40)}`);
        } else out.ledger.push(source ? "?source" : "?");
      }
      if ((plain === "post" && n.arguments[0]?.getText() === "commsPostOffice") || callee === "sendEmail") out.email = true;
      if (n.arguments[0]?.getText() === "`${BREVO}/contacts`") out.contacts = true;
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  out.calls = [...calls];
  READ.set(node, out);
  return out;
}

interface Reach {
  notices: string[];
  ledger: string[];
  leaves: string[];
  /** The path the reader took to each thing it found, for a failure message a person can follow. */
  trail: string[];
}

/** Everything a handler can reach by plain calls, from its own registration. */
function reach(start: Fn): Reach {
  const notices = new Set<string>();
  const ledger = new Set<string>();
  const leaves = new Set<string>();
  const trail: string[] = [];
  const seen = new Set<ts.Node>();
  const walk = (node: ts.Node, file: string, by: string) => {
    if (seen.has(node)) return;
    seen.add(node);
    const r = read(node, file);
    for (const n of r.notices) {
      if (!notices.has(n)) trail.push(`notice ${n} <- ${by}`);
      notices.add(n);
    }
    for (const l of r.ledger) {
      if (!ledger.has(l)) trail.push(`ledger ${l} <- ${by}`);
      ledger.add(l);
    }
    if (r.email && !leaves.has("email")) trail.push(`email <- ${by}`);
    if (r.email) leaves.add("email");
    if (r.contacts && !leaves.has("contacts")) trail.push(`contacts <- ${by}`);
    if (r.contacts) leaves.add("contacts");
    for (const c of r.calls) for (const fn of resolveFn(file, c)) walk(fn.node, fn.file, `${by} > ${c} (${rel(fn.file)})`);
  };
  walk(start.node, start.file, "handler");
  return { notices: [...notices].sort(), ledger: [...ledger].sort(), leaves: [...leaves].sort(), trail };
}

const routeKey = (a: AdminAct) => `${a.route!.method} ${a.route!.path}`;
const REACHED = new Map<string, Reach>();
function reachOf(a: AdminAct): Reach {
  const key = routeKey(a);
  let got = REACHED.get(key);
  if (!got) {
    const h = HANDLERS.get(key);
    expect(h, `${a.id}: the server registers ${key}`).toBeTruthy();
    got = reach(h!);
    REACHED.set(key, got);
  }
  return got;
}

/** One function of a server file, as written, by its name. */
function functionText(file: string, name: string): string {
  facts(path.join(ROOT, file));
  const found = FILES.get(path.join(ROOT, file))?.declared.get(name)?.[0];
  return found ? found.node.getText() : "";
}

const RULE_SETS: Array<[string, GuideRules]> = [
  ["the rules as they always were", TODAYS_RULES],
  ["money dials open", { wide: true, moneyDials: true }],
  ["money dials closed", { wide: true, moneyDials: false }],
];

// ── Acts a person presses ──────────────────────────────────────────────────

describe("an act a person presses", () => {
  const pressed = ADMIN_ACTS.filter((a) => a.personPresses);

  /** The seven the coordinator named on 28 Nov 2026, the two publishes before them, and the two other doors that can retire a circle. */
  const PRESSED = [
    "ceiba.requirement.confirm",
    "ceiba.vote.start",
    "comms.test-email",
    "gate.org.edit-circle",
    "gate.visitors.sync",
    "greenhouse.calls.publish",
    "greenhouse.shapes.roll",
    "hall.org-drafts.publish",
    "hall.org-drafts.revert",
    "tower.journeys.test-step",
    "tower.words.test",
  ];

  it("is said as data on the entry, with its kind, who is told and what it can move, and survives a JSON round trip", () => {
    expect(pressed.map((a) => a.id).sort()).toEqual(PRESSED);
    for (const a of pressed) {
      expect(a.personPresses, a.id).toBe(true);
      expect(Object.keys(PRESS_REASONS), a.id).toContain(a.because);
      expect(JSON.parse(JSON.stringify(a)), a.id).toEqual(a);
      expect(a.tells?.line.length ?? 0, a.id).toBeGreaterThan(15);
      expect(a.moves, a.id).toBeTruthy();
      expect(actCard(a).tells, a.id).toBe(a.tells!.line);
      expect(actCard(a).moves, a.id).toBe(a.moves!.line ?? "");
    }
    // No other act carries a kind, a telling or a ledger line, and a card for one has none.
    expect(ADMIN_ACTS.filter((a) => (a.tells || a.moves || a.because) && !a.personPresses).map((a) => a.id)).toEqual([]);
    expect(actCard(adminAct("library.faqs.add")!).tells).toBe("");
    expect(actCard(adminAct("library.faqs.add")!).moves).toBe("");
    // One sentence a kind, each its own, each ending on who presses.
    const words = Object.values(PRESS_REASONS).map((r) => r.words);
    expect(new Set(words).size).toBe(words.length);
    expect(new Set(Object.values(PRESS_REASONS).map((r) => r.key)).size).toBe(words.length);
    for (const w of words) expect(w).toMatch(/and the guide never does\.$/);
    expect(PRESS_REASONS.publishing).toEqual({ key: PERSON_PRESSES_KEY, words: PERSON_PRESSES_WORDS });
  });

  /**
   * A list that names an act gives the reason first: the field never renames a stronger refusal. These are the pressed
   * acts a list already holds, each with the rule that names it. Every other pressed act is held by its field alone.
   */
  const HELD_BY_A_LIST: Readonly<Record<string, string>> = {};

  it("is a person's alone under every rule set, by its own kind's sentence unless a list already names it", () => {
    for (const a of pressed) {
      const bare = actReason({ ...a, personPresses: undefined });
      expect(bare ? `${bare.list}:${bare.key}` : null, `${a.id}: what the lists alone say`).toBe(HELD_BY_A_LIST[a.id] ?? null);
      for (const [name, rules] of RULE_SETS) {
        expect(actClass(a, PERSON_ONLY_LISTS, rules), `${name}: ${a.id}`).toBe("person-only");
        expect(actCard(a, PERSON_ONLY_LISTS, rules).actClass, `${name}: ${a.id}`).toBe("person-only");
        const reason = actReason(a, PERSON_ONLY_LISTS, rules);
        if (bare) expect(reason, `${name}: ${a.id}`).toEqual(bare);
        else expect(reason, `${name}: ${a.id}`).toEqual({ list: "person_presses", ...PRESS_REASONS[a.because!] });
      }
      // The field is what holds it where no list does: the lists leave the same route to be prepared.
      if (!bare) expect(actClass({ ...a, personPresses: undefined }), a.id).toBe("prepare");
    }
    for (const id of Object.keys(HELD_BY_A_LIST)) expect(PRESSED, id).toContain(id);
    // A list that names an act gives the reason first.
    const minted = adminAct("store.mint.approve")!;
    expect(actReason({ ...minted, personPresses: true, because: "sending" })).toEqual(actReason(minted));
    // And it follows the lists like every other reason: with every list empty it is still a person's press.
    const empty: PersonOnlyLists = { always: [], neverProposed: () => null, variableNever: () => null, proposalRefusal: () => null };
    for (const a of pressed) expect(actReason(a, empty), a.id).toEqual({ list: "person_presses", ...PRESS_REASONS[a.because!] });
  });

  it("names exactly the notices its handler can send, what it sends out of the village, and the ledger postings it can reach", () => {
    for (const a of pressed) {
      const got = reachOf(a);
      const why = `${a.id}\n  ${got.trail.join("\n  ")}`;
      expect(got.notices, `a notice the handler sends and the line does not name, or one it names and the handler does not send: ${why}`).toEqual([...a.tells!.notices].sort());
      expect(got.leaves, `what the handler sends out of the village: ${why}`).toEqual([...(a.tells!.leaves ?? [])].sort());
      expect(got.ledger, `the ledger postings the handler can reach: ${why}`).toEqual([...a.moves!.sources].sort());
    }
  });

  it("a test email goes to the address of the person who presses it, and to nobody else", () => {
    for (const id of ["comms.test-email", "tower.journeys.test-step", "tower.words.test"]) {
      const text = HANDLERS.get(routeKey(adminAct(id)!))!.text;
      const own = /const (\w+) = String\(user\?\.email \?\? ""\)\.trim\(\);/.exec(text);
      expect(own, `${id}: the address is read from the signed-in person`).toBeTruthy();
      const sends = Array.from(text.matchAll(/\bpost\(commsPostOffice, \{[\s\S]*?\bto: \{ email: (\w+),/g), (m) => m[1]);
      expect(sends, id).toEqual([own![1]]);
      expect(adminAct(id)!.tells!.line, id).toContain("to the address of the person who presses it");
    }
    // The journey step is sent with sample values, and the words are the editor's own, as each line says.
    expect(HANDLERS.get(routeKey(adminAct("tower.journeys.test-step")!))!.text).toContain("sampleValues(");
    expect(HANDLERS.get(routeKey(adminAct("tower.words.test")!))!.text).toContain("previewDraft(key, req.body)");
  });

  it("the mailing list sync sends contact details and no email, to at most 200 visitors who asked", () => {
    const text = HANDLERS.get(routeKey(adminAct("gate.visitors.sync")!))!.text;
    expect(text).toContain("unsyncedOptedIn(deps.getPool(), 200)");
    const sync = functionText("server/lib/portalSync.ts", "syncToBrevo");
    for (const sent of ["email: e.email", "FIRSTNAME: first", "LASTNAME: last", "PORTAL_INTEREST: e.interest", "WHATSAPP: e.whatsapp"]) expect(sync, sent).toContain(sent);
    const line = adminAct("gate.visitors.sync")!.tells!.line;
    for (const said of ["no email goes out", "up to 200 visitors who asked for updates", "mailing list service", "WhatsApp number where they gave one"]) expect(line).toContain(said);
  });

  it("says nothing about a post the handler does not make, and names the ones it does", () => {
    const publish = HANDLERS.get(routeKey(adminAct("hall.org-drafts.publish")!))!.text + functionText("server/lib/orgDraftDecide.ts", "publishOrgDraft");
    // The org chart draft: the people it seats are told, and nothing is posted anywhere.
    expect(publish).toContain("publishOrgDraft(");
    expect(publish).toContain("for (const st of r.seated)");
    expect(publish).not.toMatch(/forum_threads|moduleActivity\(|sendEmail|sendMail/);
    const call = HANDLERS.get(routeKey(adminAct("greenhouse.calls.publish")!))!.text + functionText("server/lib/forum.ts", "onThreadCreated") + functionText("server/lib/forum.ts", "processMentions");
    // The call's write-up: a forum thread under the publisher's own name, one Pulse line, and the two notices.
    expect(call).toContain("INSERT INTO forum_threads");
    expect(call).toContain("authorId: admin.id");
    expect(call).toContain('moduleActivity("automation"');
    expect(call).not.toMatch(/sendEmail|sendMail/);
    const line = adminAct("greenhouse.calls.publish")!.tells!.line;
    for (const said of ["forum thread under the publisher's own name", "the village Pulse shows", "Each member the write-up mentions gets a notice", "each holder of a role a suggested task names", "Nobody else gets a notice."]) expect(line).toContain(said);
    // The launch vote: the roll is told, except the founder who opens it, and the Pulse says the village is deciding.
    const vote = HANDLERS.get(routeKey(adminAct("ceiba.vote.start")!))!.text;
    expect(vote).toMatch(/notifyRoll\([\s\S]*?type: "ballot_opened"[\s\S]*?except: \[user\.id\]/);
    expect(vote).toContain('addActivity("governance"');
    expect(vote).toContain("The village is deciding whether to start its Game");
  });

  it("a publish that retires a circle runs the dormancy hook, and a revert never does: undoing brings nothing back", () => {
    const publish = functionText("server/lib/orgDraftDecide.ts", "publishOrgDraft");
    expect(publish).toContain("applyCircleStatusChanges(deps.pool, r.circleMoves, actorUserId, listBudgets)");
    expect(reachOf(adminAct("hall.org-drafts.publish")!).ledger).toEqual(["circle_treasury_dormant"]);
    // The revert: no posting it can reach, no hook, and the two things it does to a circle's status.
    const revert = adminAct("hall.org-drafts.revert")!;
    expect(reachOf(revert).ledger).toEqual([]);
    const handler = HANDLERS.get(routeKey(revert))!.text;
    const undo = functionText("server/lib/orgDrafts.ts", "revertDraft");
    expect(handler).toContain("revertDraft(");
    for (const text of [handler, undo]) expect(text).not.toMatch(/applyCircleStatusChanges|onCircleStatusChange|sweepDormantCircle|postTransfer/);
    // A circle the draft retired gets back the status it held, and nothing else is written for it.
    expect(undo).toMatch(/c\.op === "rest_circle"\) \{[\s\S]{0,400}UPDATE circles SET status = \? WHERE id = \?", \[String\(c\.beforeJson\.status\)/);
    // A circle the draft created is set dormant by hand, past the hook that sweeps a dormant circle.
    expect(undo).toMatch(/c\.op === "create_circle"\) \{[\s\S]{0,900}UPDATE circles SET status = 'dormant' WHERE id = \?/);
    for (const said of ["Reverting moves nothing on the ledger.", "what was swept out of it does not come back", "A circle the draft created goes dormant and keeps what it holds."]) expect(revert.moves!.line).toContain(said);
  });

  it("prints who presses what, and why", () => {
    const lines = ["", `Acts a person presses: ${pressed.length}`];
    for (const a of [...pressed].sort((x, y) => x.id.localeCompare(y.id))) {
      const r = actReason(a)!;
      const got = reachOf(a);
      lines.push(`  ${a.id}  (${a.route!.method} ${a.route!.path})`);
      lines.push(`    why      ${r.list}:${r.key}  ${r.words}`);
      lines.push(`    notices  ${got.notices.join(", ") || "none"}    leaves the village: ${got.leaves.join(", ") || "nothing"}    ledger: ${got.ledger.join(", ") || "nothing"}`);
      lines.push(`    tells    ${a.tells!.line}`);
      if (a.moves!.line) lines.push(`    moves    ${a.moves!.line}`);
    }
    lines.push("");
    console.log(lines.join("\n"));
    expect(lines.length).toBeGreaterThan(pressed.length * 4);
  });
});

// ── The walk, by handler ───────────────────────────────────────────────────

describe("THE WALK, BY HANDLER: an act whose handler can reach a ledger posting", () => {
  const filledPath = (a: AdminAct) => (actPath(a) ?? "").replace(/:[A-Za-z][A-Za-z0-9]*/g, "x");
  /** Every write act with a handler of its own. A dial and a key share one door each, walked by the dial tests and the secrets rule. */
  const writes = ADMIN_ACTS.filter((a) => a.route && a.route.method !== "GET" && a.route.path !== DIAL_ROUTE && a.route.path !== SECRET_ROUTE);
  const moving = writes.filter((a) => HANDLERS.has(routeKey(a)) && reachOf(a).ledger.length > 0);

  /**
   * HELD FOR A RULING, BY NAME (reported to the coordinator, 28 Nov 2026). Four acts whose handler can reach a posting
   * and whose class is still "prepare": no list names their route, and nobody has ruled that they are a press. Each
   * moves value only on one branch (an accepted form with a reward, a gift taken in, a refund when an event changes).
   * Neither of the guide's roads can make a card for any of them, which the test below holds. They are named here so
   * a fifth cannot join them unseen, and so that marking one takes it off this list.
   */
  const HELD_FOR_A_RULING: Readonly<Record<string, readonly string[]>> = {
    // Taking a gift into the library mints its credit to the giver.
    "greenhouse.library.intake": ["library_intake"],
    // hall.forms.set-status (accepting a form that carries a reward mints it) was held here until main put it under
    // NEVER_PROPOSED "members" (a member's own record is changed by a person): it is person-only under every rule set now.
    // Changing or removing an event refunds the seats people paid for.
    "tower.calendar.edit-event": ["event_seat_refund"],
    "tower.calendar.remove-event": ["event_seat_refund"],
  };

  it("reads every write act's handler, and finds the ones the route lists cannot see", () => {
    const unread = writes.filter((a) => !HANDLERS.has(routeKey(a))).map((a) => a.id);
    expect(unread, "a write act whose route the reader did not find").toEqual([]);
    expect(writes.length).toBeGreaterThan(250);
    expect(moving.length).toBeGreaterThanOrEqual(19);
    // The mint, a payout and a budget line are found by their handlers too, so the reader sees what the lists see.
    for (const id of ["store.mint.approve", "hall.org-drafts.publish", "gate.org.edit-circle", "greenhouse.shapes.roll"]) expect(moving.map((a) => a.id), id).toContain(id);
  });

  it("is a person's alone under every rule set, all but the three held for a ruling", () => {
    const loose = moving.filter((a) => actClass(a) === "prepare").map((a) => a.id).sort();
    expect(loose).toEqual(Object.keys(HELD_FOR_A_RULING).sort());
    for (const a of moving) {
      if (HELD_FOR_A_RULING[a.id]) continue;
      for (const [name, rules] of RULE_SETS) expect(actClass(a, PERSON_ONLY_LISTS, rules), `${name}: ${a.id} reaches ${reachOf(a).ledger.join(", ")}`).toBe("person-only");
    }
    for (const [id, sources] of Object.entries(HELD_FOR_A_RULING)) expect(reachOf(adminAct(id)!).ledger, id).toEqual(sources);
  });

  it("THE RETIREMENT PATH: every act that can sweep a dormant circle is a person's press, and says what it sweeps", () => {
    const sweeping = moving.filter((a) => reachOf(a).ledger.includes("circle_treasury_dormant")).map((a) => a.id).sort();
    expect(sweeping).toEqual(["gate.org.edit-circle", "greenhouse.shapes.roll", "hall.org-drafts.publish"]);
    for (const id of sweeping) {
      const a = adminAct(id)!;
      expect(a.personPresses, id).toBe(true);
      expect(a.moves!.sources, id).toEqual(["circle_treasury_dormant"]);
      for (const [name, rules] of RULE_SETS) expect(actReason(a, PERSON_ONLY_LISTS, rules)?.list, `${name}: ${id}`).toBe("person_presses");
    }
    // The publish types no amount and no destination: both are read when a person asks (server/lib/guidePress.ts).
    expect(adminAct("hall.org-drafts.publish")!.moves!.line).toBeUndefined();
    // So no press that can sweep is ever shown without a line: each either reads the sweep when asked, or types a line
    // that is true of every press of it. The publish is the one that reads it.
    for (const id of sweeping) expect(!!PRESS_FORECASTS[id] || !!adminAct(id)!.moves!.line, id).toBe(true);
    expect(Object.keys(PRESS_FORECASTS)).toEqual(["hall.org-drafts.publish"]);
    // The guide's part ends at the draft: the only road that reaches a publish is a person opening the page.
    expect(actClass(adminAct("hall.org-drafts.withdraw")!)).toBe("prepare");
  });

  it("neither of the guide's roads can make a card for any act that can reach the ledger, the four held ones included", () => {
    for (const [name, rules] of RULE_SETS) {
      for (const a of moving) {
        const where = `${name}: ${a.id}`;
        const p = filledPath(a);
        for (const key of [a.id, a.route!.path, p, `${a.route!.method} ${p}`]) {
          const built = buildProposal({ key, value: "1", why: "the walk" }, () => undefined, rules);
          expect(built?.ok ?? false, `${where} as ${key}`).toBe(false);
          expect(buildAdvice({ key, value: "1", why: "the walk" }, () => undefined, rules), `${where} as ${key}`).toBeNull();
        }
        const filed = readGuideFiling({ kind: "setting", target: { method: a.route!.method, path: p }, body: {}, summary: "the walk" });
        expect(filed === null || filed.ok === false, `${where}: ${JSON.stringify(filed)}`).toBe(true);
      }
    }
  });

  it("prints the acts that can reach the ledger, with what each reaches", () => {
    const lines = ["", `Write acts whose handler can reach a ledger posting: ${moving.length} of ${writes.length}`];
    for (const a of [...moving].sort((x, y) => x.id.localeCompare(y.id))) {
      const r = actReason(a);
      lines.push(`  ${actClass(a).padEnd(12)}${(r ? `${r.list}:${r.key}` : "-").padEnd(36)}${a.id}  [${reachOf(a).ledger.join(", ")}]`);
    }
    lines.push("");
    console.log(lines.join("\n"));
    expect(moving.length).toBeGreaterThan(0);
  });
});
