/**
 * WHERE server/index.ts MOUNTS THE CRAWLER'S TWO FILES (server/routes/searchEngines.ts).
 *
 * Read off the source, because what is held here is where the registration sits: Express matches in
 * registration order, so the two files answer only while they are mounted ahead of the static files and the
 * page senders. searchEngines.test.ts holds what the handlers answer.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const index = fs.readFileSync(path.join(__dirname, "..", "index.ts"), "utf8").replace(/\r\n/g, "\n");

/** Where an anchor sits in the file. It has to be there. */
const at = (anchor: string): number => {
  const i = index.indexOf(anchor);
  expect(i, anchor).toBeGreaterThan(-1);
  return i;
};

describe("the crawler's two files in server/index.ts", () => {
  it("are mounted with one import and one call", () => {
    expect(index).toMatch(/^import \{ register as registerSearchEngineRoutes \} from "\.\/routes\/searchEngines";$/m);
    expect(index.match(/^\s*registerSearchEngineRoutes\(app, /gm)).toHaveLength(1);
  });

  it("are registered nowhere else in that file", () => {
    expect(index).not.toMatch(/app\.get\(\s*["'`]\/robots\.txt/);
    expect(index).not.toMatch(/app\.get\(\s*["'`]\/sitemap\.xml/);
  });

  it("are mounted after compression and before the static files", () => {
    const mounted = at("registerSearchEngineRoutes(app, ");
    expect(mounted).toBeGreaterThan(at("app.use(compression());"));
    expect(mounted).toBeLessThan(at("app.use(express.static(staticPath"));
  });
});
