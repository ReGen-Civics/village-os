/**
 * The shell's font preloads follow the village's theme (shared/themeFaces.ts): the build leaves a table of its
 * bundled faces, and the server turns it into links for the theme's heading and body faces.
 */
import { describe, expect, it } from "vitest";
import { FACE_TABLE_META, faceKey, faceTable, faceTableContent, ownFaces, themeFamilies, withThemeFaces } from "./themeFaces";

const FILES = [
  "assets/index-abc.js",
  "assets/cormorant-garamond-latin-wght-italic-B2yMzq_N.woff2",
  "assets/cormorant-garamond-latin-wght-normal-WVVDUwyw.woff2",
  "assets/jost-latin-wght-normal-C6yg3U-d.woff2",
  "assets/kalam-latin-400-normal-LQHJwsyK.woff2",
  "assets/kalam-latin-700-normal-BYM-QM_h.woff2",
  "assets/marcellus-latin-400-normal-DQzbbZTB.woff2",
];
const TABLE = faceTable(FILES);
const BUILD_LINK = '<link rel="preload" as="font" type="font/woff2" href="/assets/marcellus-latin-400-normal-DQzbbZTB.woff2" crossorigin="anonymous">';
const shell = (table = TABLE) =>
  `<!doctype html>\n<html lang="en">\n  <head>\n    <meta name="${FACE_TABLE_META}" content="${faceTableContent(table)}">\n    ${BUILD_LINK}\n    <meta charset="UTF-8" />\n    <link rel="stylesheet" href="/api/brand/theme.css" />\n  </head>\n  <body></body>\n</html>`;
const theme = (display: string | null, body: string | null, extra = "") =>
  `${extra}:root:root {\n${display ? `  --font-display: ${display};\n` : ""}${body ? `  --font-body: ${body};\n` : ""}}`;
const preloads = (html: string) => Array.from(html.matchAll(/<link rel="preload" as="font"[^>]*href="([^"]*)"[^>]*>/g)).map((m) => m[1]);

describe("faceTable", () => {
  it("names one upright file per family: the one covering every weight, else the regular cut", () => {
    expect(TABLE).toEqual({
      "cormorant-garamond": "/assets/cormorant-garamond-latin-wght-normal-WVVDUwyw.woff2",
      jost: "/assets/jost-latin-wght-normal-C6yg3U-d.woff2",
      kalam: "/assets/kalam-latin-400-normal-LQHJwsyK.woff2",
      marcellus: "/assets/marcellus-latin-400-normal-DQzbbZTB.woff2",
    });
  });

  it("puts the build's base in front", () => {
    expect(faceTable(["assets/jost-latin-wght-normal-C6yg3U-d.woff2"], "/app/")).toEqual({ jost: "/app/assets/jost-latin-wght-normal-C6yg3U-d.woff2" });
  });

  it("spells a family the way its file does", () => {
    expect(faceKey("Cormorant Garamond")).toBe("cormorant-garamond");
    expect(faceKey(" Jost ")).toBe("jost");
  });
});

describe("themeFamilies and ownFaces", () => {
  it("reads the first family of the heading and the body stack", () => {
    expect(themeFamilies(theme('"Cormorant Garamond", Georgia, serif', '"Jost", -apple-system, sans-serif'))).toEqual({ display: "Cormorant Garamond", body: "Jost" });
    expect(themeFamilies(theme(null, "system-ui, sans-serif"))).toEqual({ display: null, body: "system-ui" });
    expect(themeFamilies("")).toEqual({ display: null, body: null });
  });

  it("reads a village's own woff2 faces, and no other format", () => {
    const css =
      '@font-face {\n  font-family: "Hollow Oak";\n  src: url("https://media.example.test/oak.woff2") format("woff2");\n  font-weight: 100 900;\n  font-display: swap;\n}\n' +
      '@font-face {\n  font-family: "Old Oak";\n  src: url("https://media.example.test/old.ttf") format("truetype");\n  font-weight: 400;\n  font-display: swap;\n}';
    expect(Array.from(ownFaces(css))).toEqual([["Hollow Oak", "https://media.example.test/oak.woff2"]]);
  });
});

describe("withThemeFaces", () => {
  it("preloads the theme's heading and body faces in place of the build's default", () => {
    const out = withThemeFaces(shell(), theme('"Cormorant Garamond", Georgia, serif', '"Jost", sans-serif'));
    expect(preloads(out)).toEqual(["/assets/cormorant-garamond-latin-wght-normal-WVVDUwyw.woff2", "/assets/jost-latin-wght-normal-C6yg3U-d.woff2"]);
    expect(out).not.toContain(FACE_TABLE_META);
    // Everything else in the shell is as it was.
    expect(out.replace(/[ \t]*<link rel="preload" as="font"[^>]*>\n/g, "")).toBe(shell().replace(/[ \t]*<meta name="village-faces"[^>]*>\n/, "").replace(`    ${BUILD_LINK}\n`, ""));
  });

  it("keeps the build's link for a village with no heading face of its own, and takes the table out", () => {
    for (const css of ["", theme(null, '"Jost", sans-serif')]) {
      const out = withThemeFaces(shell(), css);
      expect(preloads(out)).toEqual(["/assets/marcellus-latin-400-normal-DQzbbZTB.woff2"]);
      expect(out).not.toContain(FACE_TABLE_META);
    }
  });

  it("keeps the build's link when the theme's heading face is that face", () => {
    expect(preloads(withThemeFaces(shell(), theme('"Marcellus", Georgia, serif', '"Jost", sans-serif')))).toEqual([
      "/assets/marcellus-latin-400-normal-DQzbbZTB.woff2",
      "/assets/jost-latin-wght-normal-C6yg3U-d.woff2",
    ]);
  });

  it("names one link when the heading and the body are the same face", () => {
    expect(preloads(withThemeFaces(shell(), theme('"Jost", sans-serif', '"Jost", sans-serif')))).toEqual(["/assets/jost-latin-wght-normal-C6yg3U-d.woff2"]);
  });

  it("preloads nothing for a face neither the build nor the village holds, and drops the default it will not draw with", () => {
    expect(preloads(withThemeFaces(shell(), theme('"Fraunces", serif', "system-ui, sans-serif")))).toEqual([]);
  });

  it("preloads a village's own uploaded face from where the village keeps it", () => {
    const own = '@font-face {\n  font-family: "Hollow Oak";\n  src: url("https://media.example.test/oak.woff2?a=1&b=2") format("woff2");\n  font-weight: 100 900;\n  font-display: swap;\n}\n';
    const out = withThemeFaces(shell(), theme('"Hollow Oak", Georgia, serif', '"Jost", sans-serif', own));
    expect(preloads(out)).toEqual(["https://media.example.test/oak.woff2?a=1&amp;b=2", "/assets/jost-latin-wght-normal-C6yg3U-d.woff2"]);
  });

  it("leaves a shell with no table exactly as it was", () => {
    const old = shell().replace(/[ \t]*<meta name="village-faces"[^>]*>\n/, "");
    expect(withThemeFaces(old, theme('"Jost", sans-serif', '"Jost", sans-serif'))).toBe(old);
  });

  it("does not write it twice", () => {
    const css = theme('"Cormorant Garamond", Georgia, serif', '"Jost", sans-serif');
    const once = withThemeFaces(shell(), css);
    expect(withThemeFaces(once, css)).toBe(once);
  });
});
