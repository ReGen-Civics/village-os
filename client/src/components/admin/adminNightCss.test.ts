/** adminNight.css: the old rooms' fixed gray classes, moved onto the sheet's tokens, so they follow Admin's look (adminLook.ts). */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

describe("the old rooms' classes follow the look", () => {
  it("moves white slabs onto the sheet colours", () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, "adminNight.css"), "utf8");
    expect(css).toContain(".admin-root.sheet-night .bg-white");
    expect(css).toContain("background-color: var(--card)");
    expect(css).toContain("color: var(--foreground)");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  /* ---------- What the rooms and the places really draw: their imports, followed ---------- */

  const css = fs.readFileSync(path.join(import.meta.dirname, "adminNight.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const index = fs.readFileSync(path.join(import.meta.dirname, "../../index.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const src = path.resolve(import.meta.dirname, "..", "..");
  const has = (f: string) => fs.existsSync(path.join(src, f));
  const code = (f: string) => fs.readFileSync(path.join(src, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(?<!:)\/\/[^\n]*/g, "");
  const cache = new Map<string, { text: string; deps: string[] }>();
  const file = (f: string) => {
    let known = cache.get(f);
    if (!known) {
      const text = code(f);
      const deps = Array.from(text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g), (m) => (m[1].startsWith("@/") ? m[1].slice(2) : m[1].startsWith(".") ? path.posix.join(path.posix.dirname(f), m[1]) : ""))
        .flatMap((b) => [`${b}.tsx`, `${b}.ts`, `${b}/index.ts`, b].filter((p) => /\.tsx?$/.test(p) && has(p)).slice(0, 1));
      cache.set(f, (known = { text, deps }));
    }
    return known;
  };
  /** Everything a set of files draws. `stop` ends the walk at what is not theirs. */
  const drawnBy = (roots: string[], stop: RegExp) => {
    const seen = new Set<string>();
    const queue = [...roots];
    for (let f = queue.pop(); f; f = queue.pop()) {
      if (seen.has(f) || (stop.test(f) && !roots.includes(f))) continue;
      seen.add(f);
      queue.push(...file(f).deps);
    }
    return Array.from(seen);
  };
  /** The site's own frame, which Admin draws nothing of; its language button wears one look everywhere. */
  const SITE = "(?:components/(?:Layout|NotificationBell|MicButton)\\.tsx|i18n/LanguagePicker\\.tsx|/test/|\\.test\\.)";
  const admin = fs.readdirSync(import.meta.dirname, { withFileTypes: true });
  const places = admin.filter((e) => e.isDirectory() && has(`components/admin/${e.name}/panel.tsx`)).map((e) => e.name);
  const rooms = drawnBy(["pages/Admin.tsx", ...admin.filter((e) => /^[A-Z]\w*\.tsx$/.test(e.name)).map((e) => `components/admin/${e.name}`)], new RegExp(`^pages/|components/admin/(?:garden|${places.join("|")}|dock|search)[A-Za-z]*/|${SITE}`));
  const views = drawnBy([...places.map((p) => `components/admin/${p}/panel.tsx`), "components/admin/gardenMount/AdminGardenShell.tsx", "components/admin/AdminHelperHost.tsx"], new RegExp(`^pages/|${SITE}`));

  /** Each class the files use that `is` matches, with one file that uses it. */
  const used = (files: string[], is: RegExp) => {
    const out = new Map<string, string>();
    // A thin veil of white (`bg-white/10`) lightens whatever is under it, so it is right on the night as it is.
    for (const f of files) for (const m of file(f).text.matchAll(is)) if (!out.has(m[1]) && !/^bg-white\/(?:5|10|15|20)$/.test(m[1])) out.set(m[1], f);
    return out;
  };
  const HUE = "(?:gray|stone|red|orange|amber|yellow|green|emerald|sky|blue|violet|purple)";
  const cls = (body: string) => new RegExp(`(?<![\\w:/-])((?:hover:|focus:|disabled:|focus-visible:)?(?:${body})(?:/\\d+)?)(?![\\w/-])`, "g");
  /** Paints that are light or dark by themselves: a pale ground, a dark ink, a pale edge, and the brand's colour as an edge or a ring. */
  const FIXED = cls(`bg-(?:white|sage-light|amber-light|aqua-light|${HUE}-(?:50|100|200))|text-(?:${HUE}-(?:500|600|700|800|900|950)|teal-deep)|(?:border|divide)-(?:${HUE}-(?:50|100|200|300)|teal-deep)|ring-(?:${HUE}-(?:200|300)|teal-deep)`);
  /** The look's own class must follow it whole (`.bg-gray-50` is not `.bg-gray-50\/50`), state and all. */
  const spelled = (c: string) => `.${c.replace(/[:/]/g, (x) => `\\${x}`)}`;
  const movedBy = (sheet: string, c: string) => {
    const state = /^(hover|focus|disabled|focus-visible):/.exec(c)?.[1];
    return sheet.split(`${spelled(c)}${state ? `:${state}` : ""}`).slice(1).some((after) => /^[\s,){]/.test(after));
  };
  /** The site's dark rules write a state once, after their list (`:is(.a, .b):hover:not(...)`). */
  const movedBySite = (c: string) => siteDark.split(spelled(c)).slice(1).some((after) => /^(?:[\s,){]|:not\()/.test(after));
  /** The rules that reach a place's own page: adminNight.css where it names `.garden`, and the site's dark rules. */
  const inPlaces = Array.from(css.matchAll(/:is\(\.admin-root\.sheet-night, \.garden\)[^{]*\{/g), (m) => m[0]).join("\n");
  const siteDark = Array.from(index.matchAll(/:root:is\(\[data-scheme="dark"\][^{]*\{/g), (m) => m[0]).join("\n");

  it("follows the imports (a walk that found little would pass everything)", () => {
    expect(rooms.length).toBeGreaterThan(400);
    expect(views.length).toBeGreaterThan(600);
    // The three that slipped past a list of folders: a money warning, a quest's price, a picture in the identity pack.
    expect(rooms).toEqual(expect.arrayContaining(["components/valuation/QuestEnginePrice.tsx", "components/IdentityPackPanel.tsx"]));
    expect(views).toContain("components/modules/ConsentCard.tsx");
  });

  it("moves every light paint and every dark ink in the old rooms, at rest, under a hand, shut, and with the keyboard on it", () => {
    const found = used(rooms, FIXED);
    expect(found.size).toBeGreaterThan(60);
    expect(Array.from(found).filter(([c]) => !movedBy(css, c)).map(([c, f]) => `${c} (${f})`)).toEqual([]);
  });

  it("leaves no dark ink, no unseen ring and no pale wash in a place's own page at night", () => {
    const found = used(views, FIXED);
    expect(found.size).toBeGreaterThan(60);
    expect(Array.from(found).filter(([c]) => !movedBy(inPlaces, c) && !movedBySite(c)).map(([c, f]) => `${c} (${f})`)).toEqual([]);
  });

  it("CONTROL: a paint nobody moves is named, and a longer class never stands in for a shorter one", () => {
    expect(movedBy(css, "text-amber-950")).toBe(true);
    expect(movedBy(css, "text-pink-700")).toBe(false);
    expect(movedBy(".x .bg-gray-50\\/50 {", "bg-gray-50")).toBe(false);
    expect(movedBy(".x .bg-gray-50\\/50 {", "bg-gray-50/50")).toBe(true);
    expect(movedBy(".x .hover\\:bg-red-50:hover {", "hover:bg-red-50")).toBe(true);
    expect(movedBy(".x .hover\\:bg-red-50 {", "hover:bg-red-50")).toBe(false);
  });

  it("leaves a code sample its dark block, green on near-black: only a near-black button takes the look's gold", () => {
    expect(css).toContain(".admin-root.sheet-night .bg-gray-900:not(.text-green-300)");
    expect(css).not.toMatch(/\.sheet-night \.bg-gray-900\s*[,{]/);
    // CONTROL: the rooms draw both, a sample and a button.
    const slabs = rooms.flatMap((f) => Array.from(file(f).text.matchAll(/["'`][^"'`]*(?<![\w-])bg-gray-900(?![\w/-])[^"'`]*["'`]/g), (m) => m[0]));
    expect(slabs.some((c) => c.includes("text-green-300"))).toBe(true);
    expect(slabs.some((c) => !c.includes("text-green-300"))).toBe(true);
  });

  it("colours a link with the look's own accent, which no village's colour turns pale on cream", () => {
    const rule = /\.admin-root\.sheet-night \.text-teal-deep,[^{]*\{([^}]*)\}/.exec(css)![1];
    expect(rule.trim()).toBe("color: var(--ring);");
  });

  /**
   * A DIALOG IS A SAND PAGE HELD UP IN THE NIGHT (index.css, "DIALOGUE IS SAND"): at night its words are the day's ink. One
   * that wears the garden's own ground keeps that ground, which is dark, so it has to say it is a scene, or its words are
   * dark on dark. Read tag by tag, in every part Admin draws.
   */
  it("every dialog that stands on the garden's own ground says it is a scene, so its words are the night's", () => {
    const parts = Array.from(new Set([...rooms, ...views])).filter((f) => f.endsWith(".tsx"));
    const onGarden: string[] = [];
    let dialogs = 0;
    for (const f of parts) {
      if (!/dialog/.test(file(f).text)) continue;
      const tree = ts.createSourceFile(f, fs.readFileSync(path.join(src, f), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const see = (n: ts.Node) => {
        if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
          const attr = (name: string) => n.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name)?.getText() ?? "";
          if (/["'](alert)?dialog["']/.test(attr("role")) || attr("data-dialogue")) {
            dialogs += 1;
            if (/\b(?:garden|kit-panel|kit-page|kit-side)\b/.test(attr("className")) && !attr("data-scene")) onGarden.push(`${f}:${tree.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
          }
        }
        ts.forEachChild(n, see);
      };
      see(tree);
    }
    expect(dialogs).toBeGreaterThan(8);
    expect(onGarden).toEqual([]);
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
