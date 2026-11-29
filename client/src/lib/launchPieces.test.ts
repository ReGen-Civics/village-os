/**
 * The launch journey's five shared pieces ride one file (./launchPieces.ts). This reads the source, so it needs no
 * build: the five exist, the rule names exactly them, the road and a member page both reach each one (the reason the
 * group exists), and only the pages that draw them import them statically.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LAUNCH_PIECE_FILES, LAUNCH_PIECE_PAGE, isLaunchPiece } from "./launchPieces";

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
    // The old launch page rides with them; the setup game, which draws one, does not.
    expect(isLaunchPiece(path.join(SRC, LAUNCH_PIECE_PAGE))).toBe(true);
    expect(isLaunchPiece(path.join(SRC, "pages", "SetupGame.tsx"))).toBe(false);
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
});
