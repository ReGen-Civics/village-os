// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { adminRootClass, readAdminNight, writeAdminNight, ADMIN_NIGHT_KEY } from "./adminNight";

beforeEach(() => localStorage.clear());

describe("admin night look", () => {
  it("stays off until someone turns it on, and remembers the choice", () => {
    expect(readAdminNight()).toBe(false);
    expect(adminRootClass(false)).not.toContain("sheet-night");
    writeAdminNight(true);
    expect(localStorage.getItem(ADMIN_NIGHT_KEY)).toBe("1");
    expect(readAdminNight()).toBe(true);
    expect(adminRootClass(true)).toContain("sheet-night");
    writeAdminNight(false);
    expect(readAdminNight()).toBe(false);
  });

  it("moves white slabs onto the sheet colours", () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, "adminNight.css"), "utf8");
    expect(css).toContain(".admin-root.sheet-night .bg-white");
    expect(css).toContain("background-color: var(--card)");
    expect(css).toContain("color: var(--foreground)");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("gives the night checkbox a size, in the base layer so a size class still wins", () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, "adminNight.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // The night rule drops the browser's own box; without a width it draws as its two borders.
    expect(css).toMatch(/\.admin-root\.sheet-night input\[type="checkbox"\] \{[^}]*appearance: none/);
    const layered = css.match(/@layer base \{\s*\.admin-root\.sheet-night input\[type="checkbox"\] \{([^}]*)\}/);
    expect(layered?.[1]).toMatch(/width: 1\.25rem/);
    expect(layered?.[1]).toMatch(/height: 1\.25rem/);
    expect(layered?.[1]).toMatch(/flex-shrink: 0/);
    // Control: outside the layer no rule sets a checkbox width, which would beat a Tailwind size class.
    const outside = css.replace(/@layer base \{[\s\S]*?\}\s*\}/g, "");
    expect(outside).not.toMatch(/input\[type="checkbox"\] \{[^}]*width/);
  });
});
