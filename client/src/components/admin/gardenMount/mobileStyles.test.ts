/**
 * What the mobile audit of 7 Dec 2026 fixed in the stylesheets, held in place. Each rule here was measured broken in
 * WebKit at 390 px on Village OS 1.4.51: the kit's foot floated 65 px above the bottom on every garden page, a place's
 * rows stacked into columns of buttons above the page, and the Gate's board drew 477 px wide.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(path.resolve(__dirname, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const mount = read("gardenMount.css");
const gate = read("../gate/gate.css");
const garden = read("../garden/garden.css");

describe("the garden on /admin, on a phone", () => {
  it("has no tab bar's height under it: the kit's foot stands on the bottom of the screen", () => {
    expect(mount).toMatch(/\[data-admin-garden\],\s*:root:has\(\[data-admin-garden\]\)\s*\{\s*--tabbar-h:\s*0px;\s*\}/);
  });

  it("draws every place's rows as one line that scrolls sideways under 768 px, a row with More rooms included", () => {
    const phone = mount.slice(mount.indexOf("@media (max-width: 47.99rem)"));
    expect(phone).toMatch(/:is\(\[data-garden-place\], \[data-garden-place-head\]\) > nav \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/);
    // Control: no exception left for a row holding a fold, which kept the Fire, the Store and the Tower wrapping.
    expect(mount).not.toContain(":has(> details)");
  });

  it("puts the pages beside Admin and the moved rooms on ONE sideways line under the rooms on a phone", () => {
    const phone = mount.slice(mount.indexOf("@media (max-width: 47.99rem)"));
    expect(phone).toMatch(/> \[data-garden-beside\] \{[^}]*flex-direction: row;[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/);
    expect(phone).toMatch(/> \[data-garden-beside\] > nav \{ flex: none; flex-wrap: nowrap; \}/);
  });

  it("leaves garden.css to its container rules: none of this went there", () => {
    expect(garden).not.toContain("--tabbar-h");
    expect(garden).not.toContain("47.99rem");
  });
});

describe("the Gate's board, on a phone", () => {
  it("holds its one column to the box, so a long role name in the Role filter cannot widen the board", () => {
    expect(gate).toMatch(/\.gate-coming \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
    expect(gate).toMatch(/\.gate-filter-block \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
    expect(gate).toMatch(/\.gate-filter select \{[^}]*max-width: 100%;[^}]*min-width: 0;/);
  });

  it("keeps the filter chip's rules to the chip row, off the card face's small chips", () => {
    expect(gate).toMatch(/\.gate-chips > \.gate-chip \{[^}]*padding: 0 0 0 0\.75rem;/);
    // CONTROL: no bare `.gate-chip { padding: 0 0 0 ...` that would reach the face's chips again.
    expect(gate).not.toMatch(/(^|\n)\.gate-chip \{[^}]*padding: 0 0 0/);
  });

  it("keeps a chip's label on one line while its select gives way: \"Role\" broke into \"Ro\" and \"le\" at 390 px", () => {
    expect(gate).toMatch(/\.gate-chips > \.gate-chip > span \{[^}]*flex: none;[^}]*white-space: nowrap;/);
  });
});

describe("a place's rail, stacked above the work under 1024 px", () => {
  const shell = readFileSync(path.resolve(__dirname, "AdminGardenShell.tsx"), "utf8");
  it("takes the gutter on its right as well as its left, and drops the right one once it sits beside the work", () => {
    // Measured at 360 px in Chromium: the Greenhouse rail's search field ran to the screen's edge, its voice button 8 px past it.
    expect(shell).toMatch(/className="\[&_\.kit-rail\]:px-4 sm:\[&_\.kit-rail\]:px-6 lg:\[&_\.kit-rail\]:pr-0 lg:\[&_\.kit-rail\]:pt-6"/);
  });
});
