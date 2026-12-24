/** The door's words are the ones in the files a visitor outside is given, and no others (scripts/lib/doorWords.mjs). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "tsx/esm/api";
import { askedForOutside, doorFiles, doorMessageIds, writeDoorWords } from "./lib/doorWords.mjs";

register();
const { routePreloadScript } = await import("../client/src/lib/routePreload.ts");

/** A small build: the shell, the entrance and a page behind it, each with a sentence, and the page's real preload script. */
function build() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "door-words-"));
  const out = { public: path.join(dir, "public"), i18n: path.join(dir, "i18n") };
  fs.mkdirSync(path.join(out.public, "assets"), { recursive: true });
  fs.mkdirSync(out.i18n, { recursive: true });
  const script = routePreloadScript({ files: ["assets/Page-1.js", "assets/Entrance-1.js"], routes: [["^/$", [0]]], entrance: [1] }, "/");
  const files = {
    "index.html": '<script type="module" src="/assets/index-1.js"></script><link rel="modulepreload" href="/assets/shell-1.js"><script async src="/assets/route-preload-1.js"></script>',
    "assets/route-preload-1.js": script,
    "assets/index-1.js": 'import"./shell-1.js";import("./later-1.js")',
    "assets/shell-1.js": 'const a={id:"SHELL1",message:["Menu"]}',
    "assets/later-1.js": 'const a={id:"LATER1"}',
    "assets/Entrance-1.js": 'import{a}from"./glass-1.js";t({id:"DOOR_1",message:["Come in"]})',
    "assets/glass-1.js": 'export const a={id:"DOOR-2"}',
    "assets/Page-1.js": 'const p={id:"BEHIND"}',
  };
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(out.public, name), text);
  return out;
}

test("the page's own preload script says which files a visitor outside is given", () => {
  const { public: dir } = build();
  assert.deepEqual(askedForOutside(fs.readFileSync(path.join(dir, "assets/route-preload-1.js"), "utf8")), ["/assets/Entrance-1.js"]);
  assert.deepEqual(doorFiles(dir).sort(), ["Entrance-1", "glass-1", "index-1", "route-preload-1", "shell-1"].map((f) => `assets/${f}.js`));
});

test("the door's catalog holds the shell's and the entrance's sentences, and nothing from behind it or for later", () => {
  const { public: dir, i18n } = build();
  assert.deepEqual(doorMessageIds(dir), ["DOOR-2", "DOOR_1", "SHELL1"]);
  fs.writeFileSync(path.join(i18n, "es.json"), JSON.stringify({ locale: "es", version: "v1", unreviewed: [], messages: { DOOR_1: ["Entre"], SHELL1: ["Menú"], BEHIND: ["Atrás"], LATER1: ["Luego"] } }));
  writeDoorWords(dir, i18n, ["es"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(i18n, "door/es.json"), "utf8")), { locale: "es", version: "v1", messages: { DOOR_1: ["Entre"], SHELL1: ["Menú"] } });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(i18n, "door/ids.json"), "utf8")), ["DOOR-2", "DOOR_1", "SHELL1"]);
});

test("a build whose page names no preload script stops, and never writes an empty door", () => {
  const { public: dir } = build();
  fs.writeFileSync(path.join(dir, "index.html"), '<script type="module" src="/assets/index-1.js"></script>');
  assert.throws(() => doorFiles(dir), /names no route-preload script/);
});
