/**
 * EVERY SCRIPT THE IMAGE SHIPS RUNS ALONE (30 Nov 2026).
 *
 * The published image carries a script beside nothing but its packages (Dockerfile: `COPY --from=build
 * /app/scripts/<file> ./scripts/<file>`), and a village's deploy runs it from a checkout that may carry
 * only scripts/. 1.4.23 never reached the first village because the browser smoke read shared/ there and
 * crashed on ENOENT (#2041 fixed that step and tests it). This holds the general rule for whatever the
 * image ships, read from the Dockerfile itself, so a second shipped script cannot skip it: copied alone
 * into an empty folder with only node_modules beside it, the script loads, and it imports no file of its
 * own, because there is none beside it.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const made: string[] = [];
afterAll(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});

/** The scripts the runtime image copies in, as repository paths, read from the Dockerfile's own COPY lines. */
export function scriptsTheImageShips(dockerfile: string): string[] {
  const out: string[] = [];
  for (const line of dockerfile.split("\n")) {
    const m = /^\s*COPY\s+--from=\S+\s+\/app\/(scripts\/\S+)\s+\.\/scripts\/\S+\s*$/.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

/** Relative module specifiers a script imports, statically or dynamically: in the image nothing is beside it. */
export function relativeImports(src: string): string[] {
  const out: string[] = [];
  const re = /(?:^|\n)\s*(?:import|export)\s[^"'`;]*?from\s*["'](\.{1,2}\/[^"']+)["']|import\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)|^\s*import\s*["'](\.{1,2}\/[^"']+)["']/gm;
  for (const m of src.matchAll(re)) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

/** Load a script's text alone in an empty folder with only node_modules beside it, as the image holds it. */
function loadAlone(name: string, text: string): { ok: boolean; stderr: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "image-script-"));
  made.push(dir);
  fs.mkdirSync(path.join(dir, "scripts"));
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "dir");
  const file = path.join(dir, "scripts", path.basename(name));
  fs.writeFileSync(file, text);
  // A loader file beside it with one static import: the script loads as the image would load it, and runs no main.
  const loader = path.join(dir, "load.mjs");
  fs.writeFileSync(loader, `import "./scripts/${path.basename(name)}";\n`);
  const r = spawnSync(process.execPath, [loader], {
    cwd: dir,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, NODE_OPTIONS: "" },
  });
  return { ok: r.status === 0, stderr: `${r.stderr ?? ""}${r.error ? String(r.error) : ""}` };
}

const SHIPPED = scriptsTheImageShips(fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8"));

describe("the scripts the image ships", () => {
  it("are read from the Dockerfile, and today that is the browser smoke", () => {
    expect(SHIPPED).toContain("scripts/browser-smoke.mjs");
    expect(scriptsTheImageShips("COPY --from=build /app/scripts/a.mjs ./scripts/a.mjs\nCOPY --from=build /app/dist ./dist\nCOPY . .")).toEqual(["scripts/a.mjs"]);
  });

  for (const rel of SHIPPED) {
    it(`${rel} imports no file of its own`, () => {
      expect(relativeImports(fs.readFileSync(path.join(ROOT, rel), "utf8"))).toEqual([]);
    });

    it(`${rel} loads alone, with only node_modules beside it`, () => {
      const r = loadAlone(rel, fs.readFileSync(path.join(ROOT, rel), "utf8"));
      expect(r.stderr).not.toMatch(/ENOENT|Cannot find module|ERR_MODULE_NOT_FOUND/);
      expect(r.ok, r.stderr).toBe(true);
    });
  }

  it("CONTROL: a script that reads shared/ when it loads fails alone, and one that imports a neighbour is named", () => {
    const readsShared = `import fs from "node:fs";\nexport const list = fs.readFileSync(new URL("../shared/gardenArt.ts", import.meta.url), "utf8");\n`;
    const r = loadAlone("reads-shared.mjs", readsShared);
    expect(r.ok).toBe(false);
    expect(r.stderr).toMatch(/ENOENT/);
    expect(relativeImports(`import { x } from "./lib/helper.mjs";\nconst y = await import("../shared/y.ts");\nimport "./side.mjs";\n`)).toEqual(["./lib/helper.mjs", "../shared/y.ts", "./side.mjs"]);
    expect(relativeImports(`import fs from "node:fs";\nimport { chromium } from "playwright";\n`)).toEqual([]);
  });
});
