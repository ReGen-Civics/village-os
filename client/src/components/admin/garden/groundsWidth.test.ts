/**
 * THE GROUNDS NEVER COLLAPSE TO NOTHING (28 Nov 2026). Mounted in a host whose column is a flex column, the map drew
 * every building 0 wide: a size container has no width of its own content, and an item with auto side margins in a
 * flex column is not stretched. The Grounds carry their own width, so no parent can collapse them.
 *
 * jsdom lays nothing out, so this reads the rule itself. The same rule was measured in Chromium inside a flex column
 * (the pull request says how).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = ["gardenScope.css", "garden.css"].map((f) => readFileSync(path.resolve(__dirname, f), "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of the first top-level rule for exactly this selector. */
function block(selector: string): string {
  const at = css.search(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`));
  if (at < 0) throw new Error(`garden.css has no ${selector} rule`);
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
}

describe("the Grounds carry their own width", () => {
  it("fill their room whatever the parent, up to the one-screen bound", () => {
    const g = block(".gd-grounds");
    expect(g).toMatch(/(^|;|\s)width:\s*100%/);
    expect(g).toMatch(/min-width:\s*min\(100%,\s*20rem\)/);
    // The bound and the centring stay: filling the room never makes the map taller than the window allows.
    expect(g).toMatch(/max-width:\s*max\(38rem/);
    // The floor is the width the map is drawn at, so a short window still gets the whole map on one screen.
    expect(css).toMatch(/@container \(min-width: 38rem\)/);
    expect(g).toMatch(/margin-inline:\s*auto/);
  });
});
