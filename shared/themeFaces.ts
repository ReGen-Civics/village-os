/**
 * PRELOAD THE FACES THIS VILLAGE'S THEME USES (page speed, 18 Dec 2026).
 *
 * The build preloads one face, the sheet's default heading face, because the hashed file cannot be named in
 * index.html by hand (vite.config.ts, `preloadDisplayFace`). A village whose theme names its own heading and body
 * faces never draws with that file, so every first visit fetched about 15 KB it did not use, at high priority, and
 * met its real faces late: the browser asks for a face only once the stylesheet has parsed and some text needs it,
 * so the first screen was painted in a fallback face and changed a moment later.
 *
 * The build cannot know a village's theme, and the server cannot know the build's hashed file names. So the build
 * leaves a table in the shell, one inert `<meta>` naming each bundled upright face and its file, and the server,
 * which knows the theme, turns it into preload links for the heading and the body face as it sends the page
 * (server/routes/brandTheme.ts). A village with no theme of its own keeps the build's one link, as before. A
 * shell served without the server (a static copy) carries an unread `<meta>` and the build's one link.
 *
 * Pure, so the build's half and the server's half are tested against each other without either running.
 */

/** The `<meta name>` the build leaves its table of bundled faces in. */
export const FACE_TABLE_META = "village-faces";

/** A bundled upright Latin face: its family in the file's spelling, and whether the file covers every weight. */
const BUNDLED_FACE = /(?:^|\/)([a-z0-9-]+)-latin-(wght|400)-normal-[\w-]+\.woff2$/;

/** "Cormorant Garamond" -> "cormorant-garamond", the spelling a bundled face's file uses. */
export function faceKey(family: string): string {
  return family.trim().toLowerCase().replace(/\s+/g, "-");
}

/**
 * The table for a build's files: family key -> address. One file per family: the one that covers every weight
 * when there is one, else the regular weight. Italics and other weights of a static family are left out, since
 * the first screen's text is upright.
 */
export function faceTable(files: readonly string[], base = "/"): Record<string, string> {
  const table: Record<string, string> = {};
  const variable = new Set<string>();
  for (const file of [...files].sort()) {
    const m = BUNDLED_FACE.exec(file);
    if (!m) continue;
    const [, family, cut] = m;
    if (cut === "wght") variable.add(family);
    else if (variable.has(family) || table[family]) continue;
    table[family] = base + file;
  }
  return table;
}

/** The table as the `content` of its `<meta>`: `family=address` pairs. Addresses are build-written paths. */
export function faceTableContent(table: Record<string, string>): string {
  return Object.keys(table)
    .sort()
    .map((k) => `${k}=${table[k]}`)
    .join(",");
}

const META = new RegExp(`[ \\t]*<meta\\b[^>]*\\bname="${FACE_TABLE_META}"[^>]*>\\n?`, "i");
const FONT_PRELOAD = /[ \t]*<link\b[^>]*\bas="font"[^>]*>\n?/gi;

const attr = (tag: string, name: string): string | null => new RegExp(`\\b${name}="([^"]*)"`, "i").exec(tag)?.[1] ?? null;
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The first family of a stack: `"Cormorant Garamond", Georgia, serif` -> `Cormorant Garamond`. */
function firstFamily(stack: string | undefined): string | null {
  const first = stack?.split(",")[0]?.trim().replace(/^["']|["']$/g, "").trim();
  return first ? first : null;
}

/** The theme's heading and body faces, read from the stylesheet the theme built (server/lib/themeCss.ts). */
export function themeFamilies(css: string): { display: string | null; body: string | null } {
  const of = (name: string) => firstFamily(new RegExp(`--font-${name}:\\s*([^;]+);`).exec(css)?.[1]);
  return { display: of("display"), body: of("body") };
}

/** The village's own uploaded faces in that stylesheet, woff2 only: family -> address. */
export function ownFaces(css: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of Array.from(css.matchAll(/@font-face\s*\{[^}]*?font-family:\s*"([^"]+)";[^}]*?src:\s*url\("([^"]+)"\)\s*format\("woff2"\)[^}]*\}/g))) {
    if (!out.has(m[1])) out.set(m[1], m[2]);
  }
  return out;
}

/**
 * The shell with its font preloads matched to the theme whose stylesheet is `css`.
 *
 * The table's `<meta>` always comes out. With a theme that names a heading face, the links become that face and
 * the body face, wherever the build or the village's own upload has a woff2 for them, and a build-written link
 * for any other face goes. With no heading face in the theme the shell's own link stays, since the sheet's
 * default face is then the one that draws.
 */
export function withThemeFaces(html: string, css: string): string {
  if (typeof html !== "string") return html;
  const meta = META.exec(html);
  if (!meta) return html;
  const table = new Map<string, string>();
  for (const pair of (attr(meta[0], "content") ?? "").split(",")) {
    const at = pair.indexOf("=");
    if (at > 0) table.set(pair.slice(0, at), pair.slice(at + 1));
  }
  const { display, body } = themeFamilies(css ?? "");
  if (!display) return html.replace(META, "");
  const own = ownFaces(css);
  const wanted: string[] = [];
  for (const family of [display, body]) {
    const href = family ? (own.get(family) ?? table.get(faceKey(family))) : undefined;
    if (href && !wanted.includes(href)) wanted.push(href);
  }
  const indent = /^[ \t]*/.exec(meta[0])?.[0] ?? "";
  const links = wanted.map((href) => `${indent}<link rel="preload" as="font" type="font/woff2" href="${esc(href)}" crossorigin="anonymous">\n`).join("");
  // Function replacers throughout: an address is never read as a replacement pattern.
  return html.replace(FONT_PRELOAD, (tag) => (attr(tag, "rel") === "preload" ? "" : tag)).replace(META, () => links);
}
