/** adminNight.css: the old rooms' fixed gray classes, moved onto the sheet's tokens, so they follow Admin's look (adminLook.ts). */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("the old rooms' classes follow the look", () => {
  it("moves white slabs onto the sheet colours", () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, "adminNight.css"), "utf8");
    expect(css).toContain(".admin-root.sheet-night .bg-white");
    expect(css).toContain("background-color: var(--card)");
    expect(css).toContain("color: var(--foreground)");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  /** Every room's source: Admin.tsx and the components it draws. */
  const css = fs.readFileSync(path.join(import.meta.dirname, "adminNight.css"), "utf8");
  const src = path.resolve(import.meta.dirname, "..", "..");
  const rooms = [path.join(src, "pages", "Admin.tsx")];
  for (const dir of ["components/admin", "components/power"]) for (const f of fs.readdirSync(path.join(src, dir), { recursive: true }) as string[]) if (/\.tsx$/.test(f) && !/\.test\./.test(f)) rooms.push(path.join(src, dir, f));
  const escaped = (c: string) => `.${c.replace(/[\\:/]/g, "\\$&")}`;

  it("moves every pale wash and every dark ink a room rests in, whichever village shows it", () => {
    const used = new Set<string>();
    for (const f of rooms) for (const m of fs.readFileSync(f, "utf8").matchAll(/(?<![\w:/-])(bg-(?:white|sage-light|(?:gray|stone|red|amber|yellow|green|emerald|sky|blue|violet|purple)-(?:50|100|200))(?:\/\d+)?|text-(?:gray|stone|red|amber|yellow|green|emerald|teal|sky|blue|violet|purple)-(?:[5-9]00|950))(?![\w/-])/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThan(30);
    // The look's own class must follow it whole: `.bg-gray-50` is not `.bg-gray-50\\/50`.
    const kept = Array.from(used).filter((c) => !new RegExp(`${escaped(c).replace(/[.\\/]/g, "\\$&")}(?=[\\s,){])`).test(css));
    expect(kept).toEqual([]);
  });

  it("moves what a control turns to under a hand, or shut, as well as how it rests", () => {
    const used = new Set<string>();
    // Every light paint a state can bring: white, the pale steps of any hue, the brand's washes and its darker fill.
    for (const f of rooms) for (const m of fs.readFileSync(f, "utf8").matchAll(/(?<![\w-])((?:hover|disabled):bg-(?:white|teal-deep(?:-dark|\/\d+)|[a-z]+-(?:50|100|200)|gray-800|amber\/\d+))(?![\w/-])/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThan(8);
    const kept = Array.from(used).filter((c) => !css.includes(`${escaped(c)}:${c.split(":")[0]}`));
    expect(kept).toEqual([]);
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
