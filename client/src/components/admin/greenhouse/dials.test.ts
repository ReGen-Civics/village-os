/**
 * THE ONE LIST OF EVERY DIAL (design GREENHOUSE.md, 2.6, 4.4 and step 5 of 5.3).
 *
 * Every count here is read from the registry on the day the test runs, never typed: the list holds every key of
 * VARIABLES_BY_KEY exactly once, and each owned dial is on each owner's leaf exactly once. A plain question finds a dial
 * a module owns, which Game Mechanics' search cannot. No file in this folder types a dial count. The save writes
 * through Game Mechanics' own route.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VARIABLES_BY_KEY, applyTimingOf, ringOf } from "@shared/gameVariables";
import { MODULES, modulesOwning } from "@shared/modules";
import { FIRST_CATEGORIES } from "@/components/admin/VariablesTab";
import { cardPath, dialsByKind, findDials, flattenDials, interimPath, type DialRow, type VariablesAnswer } from "./dials";
import { saveDials } from "./dialSave";

/** The variables answer as the server builds it (server/index.ts, GET /api/admin/variables): every dial, by category. */
function answerFromRegistry(): VariablesAnswer {
  const all: DialRow[] = Object.values(VARIABLES_BY_KEY).map((v) => ({ ...v, value: v.default, isDefault: true, ring: ringOf(v), applyTiming: applyTimingOf(v), modules: modulesOwning(v.key) }) as DialRow);
  const by: Record<string, DialRow[]> = {};
  for (const v of all) (by[v.category] ??= []).push(v);
  return {
    categories: Object.entries(by).map(([name, variables]) => ({ name, variables })),
    moduleSettings: MODULES.map((m) => ({ id: m.id, name: m.name, core: !!m.core, keys: all.filter((v) => v.modules!.includes(m.id)).map((v) => v.key) })).filter((m) => m.keys.length > 0),
  };
}

const registryKeys = Object.keys(VARIABLES_BY_KEY);
const FOLDER = path.resolve(__dirname);
const sources = fs.readdirSync(FOLDER).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f));

describe("every dial in the registry is in the one list exactly once", () => {
  const answer = answerFromRegistry();
  const dials = flattenDials(answer);

  it("the list, read kind by kind, holds every key once", () => {
    const listed = dialsByKind(dials).flatMap(([, list]) => list.map((d) => d.key));
    expect(listed.length).toBe(registryKeys.length);
    expect(new Set(listed).size).toBe(registryKeys.length);
    expect(listed.slice().sort()).toEqual(registryKeys.slice().sort());
  });

  it("owned and core modules' dials are in it, and each is on each owner's leaf once", () => {
    const owned = dials.filter((d) => d.modules!.length > 0);
    expect(owned.length).toBeGreaterThan(0);
    const core = new Set(MODULES.filter((m) => m.core).map((m) => m.id));
    expect(owned.some((d) => d.modules!.some((id) => core.has(id)))).toBe(true);
    for (const m of MODULES) {
      const leaf = dials.filter((d) => d.modules!.includes(m.id)).map((d) => d.key);
      expect(new Set(leaf).size, m.id).toBe(leaf.length);
      expect(leaf.slice().sort(), m.id).toEqual(registryKeys.filter((k) => modulesOwning(k).includes(m.id)).sort());
    }
  });

  it("a dial sent twice is listed once", () => {
    const first = answer.categories![0];
    const doubled = { ...answer, categories: [...answer.categories!, { name: first.name, variables: first.variables.slice(0, 1) }] };
    expect(flattenDials(doubled).length).toBe(registryKeys.length);
  });
});

describe("found by plain question", () => {
  const answer = answerFromRegistry();
  const dials = flattenDials(answer);
  const names = new Map(answer.moduleSettings!.map((m) => [m.id, m.name]));
  /** Game Mechanics' own search (VariablesTab.tsx): every word must match, over the dials no module owns. */
  const oldSearch = (q: string) => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    return dials.filter((v) => !(v.modules ?? []).length).filter((v) => terms.every((t) => [v.label, v.key, v.description, v.category, v.unit ?? "", v.value ?? ""].join(" ").toLowerCase().includes(t)));
  };

  it("finds a dial a module owns, which the old page's search does not", () => {
    const key = "comms.retention_months";
    expect(modulesOwning(key).length).toBeGreaterThan(0);
    const q = "how long is the record of each email kept";
    expect(findDials(q, dials, names)[0]?.key).toBe(key);
    expect(oldSearch(q).map((d) => d.key)).not.toContain(key);
  });

  it("finds a dial by the name of the module that owns it", () => {
    const owned = dials.find((d) => d.modules!.includes("comms"))!;
    expect(findDials(names.get("comms")!, dials, names).map((d) => d.key)).toContain(owned.key);
  });

  it("answers the design's question with the vouches dial", () => {
    expect(findDials("how many vouches does joining take", dials, names)[0]?.key).toBe("membership.vouches_required");
  });

  it("an empty question finds nothing, and never hides a dial", () => {
    expect(findDials("  ", dials, names)).toEqual([]);
  });
});

describe("the path line before the press, from facts the client already has", () => {
  const d = (over: Partial<DialRow>): DialRow => ({ key: "x.y", label: "X", category: "Village", type: "integer", value: "1", default: "1", ...over });
  const meta = (k: string) => k === "governance.vote_days";
  it("names the host, the founders and the vote rules, and otherwise says it is said on save", () => {
    expect(interimPath(d({ movedToSecret: "s" }), { launched: false, isMetaSetting: meta })).toBe("host");
    expect(interimPath(d({ ring: "founder" }), { launched: false, isMetaSetting: meta })).toBe("founders");
    expect(interimPath(d({ key: "governance.vote_days" }), { launched: false, isMetaSetting: meta })).toBe("binds");
    expect(interimPath(d({ key: "governance.vote_days" }), { launched: true, isMetaSetting: meta })).toBe("said-on-save");
    expect(interimPath(d({ ring: "founder" }), { launched: null, isMetaSetting: meta })).toBe("said-on-save");
    expect(interimPath(d({}), { launched: false, isMetaSetting: meta })).toBe("said-on-save");
  });
});

describe("the path line from the server's own path (step 6)", () => {
  const d = (over: Partial<DialRow>): DialRow => ({ key: "x.y", label: "X", category: "Village", type: "integer", value: "1", default: "1", ...over });
  const opts = { launched: false, isMetaSetting: () => true };
  it("says what the write decides, and falls back to the interim reading without it", () => {
    expect(cardPath(d({ path: "yours" }), opts)).toBe("yours");
    expect(cardPath(d({ path: "yours-until-launch" }), opts)).toBe("binds");
    expect(cardPath(d({ path: "village" }), opts)).toBe("village");
    expect(cardPath(d({ path: "held" }), opts)).toBe("held");
    expect(cardPath(d({ path: "deployment" }), opts)).toBe("host");
    expect(cardPath(d({ path: "yours", movedToSecret: "s" }), opts)).toBe("host");
    expect(cardPath(d({ ring: "founder" }), opts)).toBe(interimPath(d({ ring: "founder" }), opts));
  });
});

describe("no file in the Greenhouse types what the registry counts", () => {
  const all = Object.values(VARIABLES_BY_KEY);
  const owned = all.filter((v) => modulesOwning(v.key).length > 0).length;
  // Today's counts and the two the design was written against (387 on its tree, 375 on main).
  const counts = new Set([all.length, owned, all.length - owned, 387, 375, 222, 165]);
  it("carries no dial count in its source", () => {
    for (const f of sources) {
      const text = fs.readFileSync(path.join(FOLDER, f), "utf8");
      for (const n of counts) expect(new RegExp(`(?<![\\w.])${n}(?![\\w.])`).test(text), `${f} types ${n}`).toBe(false);
    }
  });
});

describe("every category name the Greenhouse uses is the registry's own", () => {
  const categories = new Set(Object.values(VARIABLES_BY_KEY).map((v) => v.category));
  const loose = (s: string) => s.replace(/&/g, "and").replace(/\s+/g, " ").trim();
  const byLoose = new Map(Array.from(categories, (c) => [loose(c), c]));
  it("names only categories the registry holds, by their exact strings", () => {
    for (const c of FIRST_CATEGORIES) expect(categories.has(c), c).toBe(true);
    for (const f of sources) {
      const text = fs.readFileSync(path.join(FOLDER, f), "utf8");
      for (const m of Array.from(text.matchAll(/"([^"\n]{3,40})"/g))) {
        const near = byLoose.get(loose(m[1]));
        if (near) expect(m[1], `${f}: "${m[1]}"`).toBe(near);
      }
    }
  });
});

describe("the save bar writes through the existing route", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("one PUT per changed dial to /api/admin/variables/:key, with the typed value", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    }));
    const dials: DialRow[] = [
      { key: "comms.retention_months", label: "Mail record", category: "Email and reminders", type: "integer", value: "12", default: "12" },
      { key: "gratitude.pool_per_cycle", label: "Pool", category: "Gratitude", type: "integer", value: "100", default: "100" },
      { key: "membership.vouches_required", label: "Vouches", category: "Membership", type: "integer", value: "2", default: "2" },
    ];
    const out = await saveDials("tok", dials, { "comms.retention_months": "6", "gratitude.pool_per_cycle": "100", "membership.vouches_required": "3" });
    expect(out.result.ok).toBe(true);
    expect(calls.map((c) => [c.url, c.init.method, c.init.body])).toEqual([
      ["/api/admin/variables/comms.retention_months", "PUT", JSON.stringify({ value: "6" })],
      ["/api/admin/variables/membership.vouches_required", "PUT", JSON.stringify({ value: "3" })],
    ]);
    expect(new Headers(calls[0].init.headers).get("Authorization")).toBe("Bearer tok");
  });

  it("a refused dial keeps its place and says the server's words", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Too high" }), { status: 400 })));
    const dials: DialRow[] = [{ key: "a.b", label: "A", category: "Village", type: "integer", value: "1", default: "1" }];
    const out = await saveDials("tok", dials, { "a.b": "9" });
    expect(out.result.ok).toBe(false);
    expect(out.failedKeys.has("a.b")).toBe(true);
  });
});
