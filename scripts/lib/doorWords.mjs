/**
 * THE DOOR'S OWN WORDS (24 Dec 2026). A whole language is two megabytes, and a first visitor who stands outside the
 * portal entrance reads about three hundred of its thirty thousand sentences. So the build writes those beside the whole
 * (`dist/i18n/door/<locale>.json`), the page's own script asks for them with the page (client/index.html), and the rest
 * of the language comes after the first view.
 *
 * WHICH SENTENCES is read from the build itself, never from a list by hand: the files the page gives a visitor outside,
 * as its own two scripts ask for them, and every message id those files name.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

/** What client/src/lib/routePreload.ts asks a browser for when the page says its visitor stands outside: its script, run. */
export function askedForOutside(script) {
  const asked = [];
  const link = () => Object.defineProperty({}, "href", { set: (v) => asked.push(v) });
  const doc = { documentElement: { getAttribute: () => "outside" }, createElement: link, head: { appendChild: () => {} } };
  // In a sandbox that holds only what it reads.
  vm.runInNewContext(script, { document: doc, localStorage: { getItem: () => null }, location: { pathname: "/" } });
  return asked;
}

/** The scripts of a first visitor's page outside the entrance, with everything they import. */
export function doorFiles(publicDir) {
  const read = (file) => fs.readFileSync(path.join(publicDir, file), "utf8");
  const own = [...read("index.html").matchAll(/(?:src|href)="\/(assets\/[\w.-]+\.js)"/g)].map((m) => m[1]);
  const preload = own.find((f) => /\/route-preload-[\w-]+\.js$/.test(f));
  if (!preload) throw new Error("door words: index.html names no route-preload script, so the entrance's files are not known");
  const asked = askedForOutside(read(preload)).map((f) => f.replace(/^\//, ""));
  const files = new Set();
  const take = (file) => {
    if (files.has(file) || !file.endsWith(".js")) return;
    files.add(file);
    for (const m of read(file).matchAll(/(?:\bfrom|\bimport)\s*"\.\/([\w.-]+\.js)"/g)) take(`assets/${m[1]}`);
  };
  [...own, ...asked].forEach(take);
  return [...files];
}

/** The ids of every message those files name (Lingui's own six characters). */
export function doorMessageIds(publicDir) {
  const ids = new Set();
  for (const file of doorFiles(publicDir)) {
    for (const m of fs.readFileSync(path.join(publicDir, file), "utf8").matchAll(/\bid:"([A-Za-z0-9_-]{6})"/g)) ids.add(m[1]);
  }
  return [...ids].sort();
}

/** Writes `door/ids.json`, for the server, and `door/<locale>.json` beside each whole catalog in `outDir`. */
export function writeDoorWords(publicDir, outDir, locales) {
  const ids = doorMessageIds(publicDir);
  const dir = path.join(outDir, "door");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "ids.json"), JSON.stringify(ids));
  for (const locale of locales) {
    const { messages, version } = JSON.parse(fs.readFileSync(path.join(outDir, `${locale}.json`), "utf8"));
    const kept = Object.fromEntries(ids.filter((id) => Object.hasOwn(messages, id)).map((id) => [id, messages[id]]));
    fs.writeFileSync(path.join(dir, `${locale}.json`), JSON.stringify({ locale, version, messages: kept }));
  }
  return ids.length;
}
