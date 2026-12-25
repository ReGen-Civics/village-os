/**
 * Small files that always load together are one file (./ridesTogether.ts). This reads the source, so it needs no build: the
 * table names real files, once each, and keeps the garden's apart from the members'; a small module every page loads joins the
 * rest by itself; and a stylesheet that loads with the whole garden speaks only of its own room.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { KEEPS_ITS_OWN_SHEET, RIDES_TOGETHER, builtName, everyViewChunk, ridesWith, type Rider } from "./ridesTogether";

const ROOT = process.cwd();
const ADMIN = "client/src/components/admin";
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
const named = Object.values(RIDES_TOGETHER).flat();

describe("the table of small files that load together", () => {
  it("names files that exist, each of them once", () => {
    for (const file of [...named, ...Object.keys(KEEPS_ITS_OWN_SHEET)]) expect(fs.existsSync(path.join(ROOT, file)), `${file} is gone: take its line out of ridesTogether.ts`).toBe(true);
    expect(new Set(named).size).toBe(named.length);
  });

  it("finds a module on either slash, and leaves its neighbours alone", () => {
    for (const [chunk, files] of Object.entries(RIDES_TOGETHER)) for (const file of files) expect(ridesWith(`C:/repo/${file}`), file).toBe(chunk);
    expect(ridesWith("C:\\repo\\shared\\voiceNotes.ts")).toBe("keyset-ProposeARole");
    expect(ridesWith("/repo/shared/voiceNotes.ts?used")).toBe("keyset-ProposeARole");
    for (const id of ["/repo/shared/voiceNotesOld.ts", "/repo/client/src/shared/voiceNotes.ts", "/repo/node_modules/pkg/shared/voiceNotes.ts", "\0vite/preload-helper.js"]) expect(ridesWith(id), id).toBeUndefined();
  });

  it("never puts the garden's code and a member's in one file", () => {
    const garden = (file: string) => file.startsWith(`${ADMIN}/`) || file.startsWith("shared/garden");
    for (const [chunk, files] of Object.entries(RIDES_TOGETHER)) expect(new Set(files.map(garden)).size, chunk).toBe(1);
  });

  it("is asked last by the build, after every group rule", () => {
    expect(read("vite.config.ts")).toMatch(/baseChunkOf\([^)]*\) \?\? keySetPlan\([^)]*\)\.get\(id\) \?\? ridesWith\(id\);/);
  });
});

describe("what every front door loads is one file, and what the strip adds is another", () => {
  // Each module with who imports it. The moon reads a table of its own; the strip's own part is imported through an index.
  const code = "const x = 1; export { x };";
  const modules: Record<string, Rider & { set?: string }> = {
    moon: { set: "Doors", importers: ["home", "roles", "strip"], code },
    moonTable: { set: "Doors", importers: ["moon"], code },
    path: { set: "Strip", importers: ["strip", "profile"], code: 'import { a } from "./a"; export { b } from "./b"; export const c = a;' },
    pathWords: { set: "Strip", importers: ["path"], code },
    styles: { set: "Strip", importers: ["path", "stripPart"], code: "" },
    index: { set: "Strip", importers: ["strip", "roles"], code: 'export { default as Moon, moonFor } from "./Moon";\n// and the shapes\nexport * from "./shapes";\n' },
    printedIndex: { set: "Strip", importers: ["strip", "roles"], code: 'export{default as Moon}from"./Moon";export*from"./shapes";' },
    stripPart: { set: "Strip", importers: ["index"], code },
    strip: { set: "Strip", importers: [], code },
    twoPages: { importers: ["home", "roles"], code },
  };
  const chunkOf = (id: string): string | undefined => everyViewChunk(id, (m) => modules[m]?.set, (m) => modules[m] ?? null, chunkOf);

  it("takes a shared module and what only it imports, never the strip's own part or an index that ships nothing", () => {
    const placed = Object.fromEntries(Object.keys(modules).flatMap((id) => (chunkOf(id) ? [[id, chunkOf(id)]] : [])));
    expect(placed).toEqual({ moon: "keyset-Doors", moonTable: "keyset-Doors", path: "keyset-Strip", pathWords: "keyset-Strip", styles: "keyset-Strip" });
  });

  it("takes the tenth small module as it took the first, with no line written for it", () => {
    for (let n = 1; n <= 10; n++) modules[`small${n}`] = { set: "Doors", importers: ["home", "roles"], code };
    expect(Object.keys(modules).filter((id) => id.startsWith("small") && chunkOf(id) === "keyset-Doors")).toHaveLength(10);
  });

  it("keeps the two apart, because a visitor at the front door is shown no strip", () => {
    // The day this changes, the two files can be one; while it holds, one file is 10 KB gzipped more for that visitor.
    expect(read("client/src/components/NextStepTrail.tsx")).toContain('export const VISITOR_QUIET = new Set(["/"]);');
    expect(read("vite.config.ts")).toContain("doors === EVERY_DOOR ||");
  });
});

describe("the built name of a file the front doors share", () => {
  const spec = JSON.parse(read("scripts/route-first-view.json")) as { everyPage: string[]; routes: Array<{ page: string }> };
  const pages = [...spec.routes.map((r) => r.page), ...spec.everyPage].map((p) => path.basename(p, ".tsx"));

  it("says each page by the shortest start no other shares, and leaves every other name alone", () => {
    const five = ["Home", "ProposeARole", "Roles", "RootLine", "StewardJourney"];
    expect(builtName("keyset-Home-ProposeARole-Roles", five)).toBe("keyset-HPRol");
    expect(builtName("keyset-RootLine", five)).toBe("keyset-Roo");
    expect(builtName("smalls", five)).toBe("smalls");
    expect(builtName(undefined, five)).toBeUndefined();
    // A page whose whole name starts another's still ends.
    expect(builtName("keyset-Home", ["Home", "HomeAgain"])).toBe("keyset-Home");
  });

  it("gives every set of the real front doors a name of its own", () => {
    const sets = Array.from({ length: 2 ** pages.length - 1 }, (_, n) => pages.filter((_p, i) => (n + 1) & (1 << i)).sort());
    expect(new Set(sets.map((set) => builtName(`keyset-${set.join("-")}`, pages))).size).toBe(sets.length);
  });
});

/** A stylesheet without its comments and spare spaces, about what the build ships. */
const shipped = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
const sheetsIn = (folder: string) => (fs.existsSync(path.join(ROOT, ADMIN, folder)) ? fs.readdirSync(path.join(ROOT, ADMIN, folder)).filter((f) => f.endsWith(".css")).map((f) => `${ADMIN}/${folder}/${f}`) : []);

describe("the garden's small stylesheets", () => {
  it("ride together, or say why not: a new room's few rules cost no file of their own", () => {
    const SMALL = 2500;
    for (const folder of ["dock", "gardenMount", "gardenOutside", ...GARDEN_PLACE_KEYS]) {
      const sheets = sheetsIn(folder);
      if (sheets.reduce((n, f) => n + shipped(f).length, 0) >= SMALL) continue;
      for (const sheet of sheets) {
        const placed = named.includes(sheet) !== sheet in KEEPS_ITS_OWN_SHEET;
        expect(placed, `${sheet} is small and has a file of its own, 4 KB of the size budget. Add it to "garden-rooms" in ridesTogether.ts, or to KEEPS_ITS_OWN_SHEET with the reason`).toBe(true);
      }
    }
  });

  /** Every class and data attribute a selector needs, what stands in :not() left out. */
  const marksOf = (selector: string) => Array.from(selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "").matchAll(/\.([a-zA-Z][\w-]*)|\[(data-[\w-]+)/g), (m) => m[1] ?? m[2]);
  const selectorsOf = (sheet: string) => Array.from(shipped(sheet).matchAll(/(?:^|[{};])\s*(?![\s@])([^{};]+)\{/g), (m) => m[1].trim()).flatMap((list) => list.split(/,(?![^()]*\))/)).map((s) => s.trim());
  const sources = (() => {
    const out: Array<[string, string]> = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(e.name) && !/\.test\./.test(e.name)) out.push([path.relative(ROOT, full).replace(/\\/g, "/"), fs.readFileSync(full, "utf8")]);
      }
    };
    walk(path.join(ROOT, "client", "src"));
    return out;
  })();
  const drawnOnlyIn = (mark: string, folder: string) => !sources.some(([file, text]) => !file.startsWith(`${folder}/`) && new RegExp(`(?<![\\w-])${mark}(?![\\w-])`).test(text));

  it("loaded with the whole garden, each rule of a room still finds only its own room", () => {
    const mount = `${ADMIN}/gardenMount/gardenMount.css`;
    for (const sheet of [...RIDES_TOGETHER["garden-rooms"].filter((f) => f !== mount), `${ADMIN}/dock/dock.css`]) {
      const selectors = selectorsOf(sheet);
      expect(selectors.length, sheet).toBeGreaterThan(0);
      for (const selector of selectors) {
        expect(marksOf(selector).some((mark) => drawnOnlyIn(mark, path.posix.dirname(sheet))), `${sheet}: "${selector}" can match outside its own room, so it may not load with the garden`).toBe(true);
      }
    }
    // The shell's own sheet speaks of the shell, and the member's garden, which can open a room without the shell, draws none of it.
    const shell = /data-admin-garden|data-garden-place|gd-desk/;
    for (const selector of selectorsOf(mount)) expect(selector).toMatch(shell);
    expect(read(`${ADMIN}/gardenMount/MemberGarden.tsx`)).not.toMatch(shell);
  });

  it("and the Greenhouse's does not, which is why it stays out", () => {
    const [sheet] = Object.keys(KEEPS_ITS_OWN_SHEET);
    expect(selectorsOf(sheet).filter((s) => !marksOf(s).some((mark) => drawnOnlyIn(mark, path.posix.dirname(sheet))))).not.toEqual([]);
  });
});
