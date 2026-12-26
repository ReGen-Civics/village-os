/**
 * The launch journey's five shared pieces ride one file (./launchPieces.ts). This reads the source, so it needs no
 * build: the five exist, the rule names exactly them, the road and a member page both reach each one (the reason the
 * group exists), and only the pages that draw them import them statically.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LAUNCH_LIST_FILES, LAUNCH_PIECE_FILES, isLaunchPiece } from "./launchPieces";

const SRC = path.join(process.cwd(), "client", "src");
const COMPONENTS = path.join(SRC, "components");
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), "utf8");
const spec = (f: string) => `@/components/${f.replace(/\.tsx$/, "")}`;

function sources(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(e.name) && !/\.test\./.test(e.name)) out.set(path.relative(SRC, full).replace(/\\/g, "/"), fs.readFileSync(full, "utf8"));
    }
  };
  walk(SRC);
  return out;
}

describe("the launch journey's shared pieces ride one file", () => {
  it("names five files that exist, and only them", () => {
    for (const f of LAUNCH_PIECE_FILES) expect(fs.existsSync(path.join(COMPONENTS, f)), f).toBe(true);
    for (const f of LAUNCH_PIECE_FILES) expect(isLaunchPiece(path.join(COMPONENTS, f))).toBe(true);
    expect(isLaunchPiece(`${path.join(COMPONENTS, "journey", "TestRun.tsx")}?used`)).toBe(true);
    expect(isLaunchPiece(path.join(COMPONENTS, "journey", "EconomicsView.tsx"))).toBe(false);
    expect(isLaunchPiece(path.join(COMPONENTS, "canvas", "CanvasViewer.tsx"))).toBe(false);
  });

  it("holds the launch vote's list too, which no member page imports outright", () => {
    for (const f of LAUNCH_LIST_FILES) {
      expect(fs.existsSync(path.join(COMPONENTS, f)), f).toBe(true);
      expect(isLaunchPiece(path.join(COMPONENTS, f)), f).toBe(true);
      const name = path.basename(f).replace(/\.tsx?$/, "");
      const statics = Array.from(sources())
        .filter(([file, text]) => !LAUNCH_LIST_FILES.some((x) => file === `components/${x}`) && new RegExp(`from\\s+["'][^"']*/${name}["']`).test(text))
        .map(([file]) => file);
      // The road's own files, which only an admin page loads. A member page asks for the list when it is wanted.
      for (const file of statics) expect(file, `${file} imports ${name}`).toMatch(/^components\/road\//);
    }
    expect(read("pages/Decision.tsx")).toContain('import("@/components/road/LaunchListOnVote")');
    expect(read("pages/JourneyToLaunch.tsx")).toContain('import("@/components/road/launchListWords")');
  });

  it("each is reached lazily by the road and by a member page too, which is why they share a group", () => {
    const road = read("components/road/StoneControls.tsx") + read("components/road/RoadDock.tsx");
    const member = read("pages/JourneyToLaunch.tsx") + read("pages/SetupGame.tsx");
    const lazily = (text: string, f: string) => text.includes(`import("${spec(f)}")`);
    const any = (text: string, f: string) => text.includes(`"${spec(f)}"`);
    for (const f of LAUNCH_PIECE_FILES) {
      expect(lazily(road, f), `the road reaches ${f} lazily`).toBe(true);
      expect(any(member, f), `a member page reaches ${f}`).toBe(true);
    }
  });

  it("only the pages that draw them import them statically, and those pages are routes of their own", () => {
    const statics: string[] = [];
    for (const [file, text] of sources()) {
      for (const f of LAUNCH_PIECE_FILES) {
        const s = spec(f).replace(/[/]/g, "\\/");
        if (new RegExp(`from\\s+["']${s}["']`).test(text)) statics.push(`${file} -> ${f}`);
      }
    }
    // The two old pages draw the pieces, and the dock's launch guide (admin) wraps one. Each is a lazily routed page
    // or admin code, so the group is fetched with the page that draws it, never on a first view.
    expect(statics.sort()).toEqual([
      "components/admin/dock/JourneyGuide.tsx -> journey/LaunchGuide.tsx",
      "pages/JourneyToLaunch.tsx -> canvas/CanvasView.tsx",
      "pages/JourneyToLaunch.tsx -> governance/HandOverPowers.tsx",
      "pages/JourneyToLaunch.tsx -> journey/LaunchGuide.tsx",
      "pages/JourneyToLaunch.tsx -> journey/TestRun.tsx",
      "pages/SetupGame.tsx -> setupGame/WaitingKeys.tsx",
    ]);
  });

  it("holds no admin code: nothing the five reach statically lives in the admin folder or on the admin-on-member list", () => {
    const listed = new Set<string>((JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts", "admin-on-member.json"), "utf8")).modules ?? []) as string[]);
    const resolve = (from: string, spec: string): string | null => {
      const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
      if (!base) return null;
      for (const ext of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext;
      return null;
    };
    const STATIC = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/g;
    const reached = new Set<string>();
    const stack = LAUNCH_PIECE_FILES.map((f) => path.join(COMPONENTS, f));
    while (stack.length) {
      const file = stack.pop() as string;
      if (reached.has(file)) continue;
      reached.add(file);
      for (const m of fs.readFileSync(file, "utf8").matchAll(STATIC)) {
        if (/^import\s+type\s/.test(m[0].trim())) continue;
        const next = resolve(file, m[1]);
        if (next) stack.push(next);
      }
    }
    const rel = Array.from(reached).map((f) => path.relative(process.cwd(), f).replace(/\\/g, "/"));
    expect(rel.length).toBeGreaterThan(LAUNCH_PIECE_FILES.length);
    // Two plain fetch helpers from the admin folder ride in, through WaitingKeys, as they rode the setup game's own file on
    // train 150. Both are on the shrink-only admin-on-member list already, and member files outside the group and the road
    // import each directly, so the group adds no admin code to any member's fetch. Nothing else from the folder rides.
    const fromAdmin = rel.filter((f) => f.startsWith("client/src/components/admin/") || listed.has(f)).sort();
    expect(fromAdmin).toEqual(["client/src/components/admin/adminApi.ts", "client/src/components/admin/comms/commsSettingsApi.ts"]);
    for (const f of fromAdmin) expect(listed.has(f), `${f} is on the list already`).toBe(true);
    const pieces = new Set(LAUNCH_PIECE_FILES.map((f) => `components/${f}`));
    for (const helper of fromAdmin) {
      const name = helper.replace("client/src/", "@/").replace(/\.ts$/, "");
      const members = Array.from(sources())
        .filter(([file, text]) => !file.startsWith("components/admin/") && !file.startsWith("components/road/") && !file.startsWith("pages/Admin") && !pieces.has(file) && text.includes(`"${name}"`))
        .map(([file]) => file);
      expect(members.length, `${helper} is imported by a member file outside the group`).toBeGreaterThan(0);
    }
  });
});
