// @vitest-environment jsdom
/**
 * EVERY NOTICE OPENS SOMETHING (24 Dec 2026). A notice in somebody's bell, or its email, is a press on one address. This
 * walks every address the server can put in one and holds it to a page the site draws: a path the router knows, and inside
 * Admin a room or a building's view that is there.
 *
 * WHERE IT LOOKS. Every site address written in a server file that sends notices, wherever it stands in that file, so a
 * constant four lines above, a small helper or a table of links is read like the notice itself; and the link builders those
 * files import (`openProposalHref`, `TASK_BOARD_PATH`). A value put into an address is read as `…`.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "@shared/adminTabs";
import { LEFT_ADMIN, MOVED_TABS } from "./adminTabAliases";
import { OUTSIDE_TAB } from "./gardenOutside/outsideAddress";
import { hasView } from "./gardenMount/placeKit";

const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

/** Paths in those files that no notice opens, each with what it is. A line goes when its path does. */
const NOT_PAGES: Readonly<Record<string, string>> = {
  "/admin/": "the start of an address, to compare with",
  "/bootstrap": "a path under /api/admin",
};

/** The pages the router draws or forwards, as patterns. */
const PAGES = Array.from(read("client/src/App.tsx").matchAll(/path="([^"]+)"/g), (m) => new RegExp(`^${m[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/:[A-Za-z]+/g, "[^/]+")}$`));

/** What is wrong with an address, or null when it opens something. */
function dead(address: string): string | null {
  const [, whole, search = ""] = /^([^?#]*)(\?[^#]*)?/.exec(address)!;
  // `/profile…`: what follows a whole word is a query or an anchor put in later. `/roles/…` is a page's own name.
  const pathname = whole.replace(/([^/])…+/g, "$1");
  if (!PAGES.some((p) => p.test(pathname))) return "no page has this path";
  if (pathname !== "/admin") return null;
  const q = new URLSearchParams(search);
  const tab = q.get("tab") ?? "";
  if (tab && !tab.includes("…") && tab !== OUTSIDE_TAB && !(tab in MOVED_TABS) && !(tab in LEFT_ADMIN) && !ADMIN_TABS.some((t) => t.key === tab)) return "Admin has no such room";
  const place = q.get("place") ?? "";
  if (place && !place.includes("…") && !hasView(place as Parameters<typeof hasView>[0], q.get("view") ?? "")) return "that building has no such view";
  return null;
}

/* ---------- Reading the code ---------- */

const serverFiles = (dir = "server"): string[] => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? serverFiles(`${dir}/${e.name}`) : /\.ts$/.test(e.name) && !/\.(test|spec|d)\.ts$/.test(e.name) ? [`${dir}/${e.name}`] : []));
const trees = new Map<string, ts.SourceFile>();
const tree = (file: string) => trees.get(file) ?? trees.set(file, ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true)).get(file)!;

/** The file an import names, when it is one of ours. */
function fileOf(from: string, spec: string): string | null {
  const base = spec.startsWith("@shared/") ? `shared/${spec.slice(8)}` : spec.startsWith(".") ? path.posix.join(path.posix.dirname(from), spec) : null;
  return base ? [`${base}.ts`, `${base}/index.ts`].find((f) => fs.existsSync(path.join(ROOT, f))) ?? null : null;
}

/** The site address a literal holds, or null: not an address, a file, or a path the server itself answers. */
function addressIn(n: ts.Node): string | null {
  const text = ts.isStringLiteralLike(n) ? n.text : ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => `…${s.literal.text}`).join("") : "";
  if (!/^\/[a-z]/.test(text) || /\s/.test(text) || /^\/api\b/.test(text) || /\{\*|\.[a-z]+$/.test(text)) return null;
  const call = n.parent;
  return ts.isCallExpression(call) && call.arguments[0] === n && /\.(get|post|put|patch|delete|use|all)$/.test(call.expression.getText()) ? null : text;
}

const found = new Map<string, string[]>();
const take = (root: ts.Node, file: string) => {
  const see = (n: ts.Node) => {
    const address = addressIn(n);
    if (address) found.set(address, [...(found.get(address) ?? []), `${file}:${tree(file).getLineAndCharacterOfPosition(n.getStart()).line + 1}`]);
    ts.forEachChild(n, see);
  };
  see(root);
};

const senders = serverFiles().filter((f) => /\bnotify|dedupeKey/.test(read(f)));
for (const file of senders) take(tree(file), file);
/** Each link builder a sender imports, once: only its own definition is read. */
const builders = new Set(senders.flatMap((file) => tree(file).statements.flatMap((s) => {
  if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || !s.importClause?.namedBindings || !ts.isNamedImports(s.importClause.namedBindings)) return [];
  const from = fileOf(file, s.moduleSpecifier.text);
  return from && !senders.includes(from) ? s.importClause.namedBindings.elements.map((e) => (e.propertyName ?? e.name).text).filter((n) => /(Href|Link|Path|LINKS?|PATH)$/.test(n)).map((n) => `${from}|${n}`) : [];
})));
for (const [file, name] of Array.from(builders, (b) => b.split("|"))) {
  for (const s of tree(file).statements) {
    const defines = ts.isFunctionDeclaration(s) ? s.name?.text === name : ts.isVariableStatement(s) && s.declarationList.declarations.some((d) => d.name.getText() === name);
    if (defines) take(s, file);
  }
}

describe("every address the server can put in a notice", () => {
  it("is found (a walk that found none would pass everything)", () => {
    expect(senders.length).toBeGreaterThan(150);
    expect(found.size).toBeGreaterThan(90);
    // One of each: written in the notice, in a constant above it, in a helper another file holds.
    for (const address of ["/admin?tab=failures", "/admin?place=store&view=crowdpool", "/open-proposals/…"]) expect(Array.from(found.keys()), address).toContain(address);
  });

  it("opens a page the site draws, and inside Admin a room or a view that is there", () => {
    const lost = Array.from(found).filter(([a]) => !(a in NOT_PAGES)).flatMap(([a, at]) => { const why = dead(a); return why ? [`${a}: ${why} (${at.join(", ")})`] : []; });
    expect(lost).toEqual([]);
    for (const p of Object.keys(NOT_PAGES)) expect(found.has(p), `${p} is still written there`).toBe(true);
  });

  it("CONTROL: an address that opens nothing is named, whichever part of it is wrong", () => {
    expect(dead("/admin/nowhere?view=crowdpool")).toBe("no page has this path");
    expect(dead("/admin?tab=nowhere")).toBe("Admin has no such room");
    expect(dead("/admin?place=store&view=nowhere")).toBe("that building has no such view");
    for (const good of ["/admin?place=store&view=crowdpool", "/admin?tab=exits-admin", "/profile…", "/roles/…", "/profile#my-moon"]) expect(dead(good), good).toBeNull();
  });

  it("the crowdpool's notices open the Store's Crowdpool, and a departure and a stay open their own pages", () => {
    const from = (address: string) => (found.get(address) ?? []).map((at) => at.replace(/:\d+$/, ""));
    expect(from("/admin?place=store&view=crowdpool")).toEqual(expect.arrayContaining(["server/lib/crowdpoolJobs.ts", "server/lib/crowdpoolLots.ts"]));
    expect(from("/admin?tab=exits-admin")).toContain("server/routes/exits.ts");
    expect(from("/admin?tab=stays-admin")).toContain("server/routes/stays.ts");
  });
});
