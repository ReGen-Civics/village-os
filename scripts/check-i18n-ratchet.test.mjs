/**
 * The hardcoded-English ratchet's own test (internal spec i18n, US6.1, §8 R13, R14).
 *
 * Unit cases run `copyHits` on small sources; the end-to-end cases spawn the
 * real script against a scratch tree with its own baseline, never this repo.
 *
 * Run: node scripts/check-i18n-ratchet.test.mjs
 */
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copyHits } from "./check-i18n-ratchet.mjs";

const SCRIPT = fileURLToPath(new URL("./check-i18n-ratchet.mjs", import.meta.url));
let run = 0;
const check = (name, fn) => { fn(); run += 1; console.log(`  PASS  ${name}`); };
const kinds = (src) => copyHits(src, "x.tsx").map((h) => h.kind);

check("JSX text with letters counts once per element, however it is split", () => {
  assert.deepEqual(kinds(`export const A = () => <p>Hello there {name}, welcome back</p>;`), ["jsx-text"]);
  assert.deepEqual(kinds(`export const A = () => <div><p>One</p><p>Two</p></div>;`), ["jsx-text", "jsx-text"]);
});

check("punctuation, numbers and whitespace alone are not copy", () => {
  assert.deepEqual(kinds(`export const A = () => <p>{a} · {b} / 12 — ( )</p>;`), []);
});

check("copy props count; class names, ids and test hooks do not", () => {
  assert.deepEqual(kinds(`export const A = () => <input placeholder="Your name" aria-label="Name" title="Name" alt="x y" />;`), ["prop", "prop", "prop", "prop"]);
  assert.deepEqual(kinds(`export const A = () => <div className="flex gap-2" id="main" data-testid="Big Box" href="/a b" />;`), []);
});

check("a template literal sentence counts once, not once per piece", () => {
  assert.deepEqual(kinds("export const A = ({n}) => <b aria-label={`Your account, ${n} and more`} />;"), ["prop"]);
});

check("toast, confirm and alert messages count", () => {
  assert.deepEqual(kinds(`toast.success("Saved your work"); toast("Done"); window.confirm("Delete it?"); alert("Oops"); toast.error(err.message);`), ["call", "call", "call", "call"]);
});

check("English plural hacks count (R14)", () => {
  assert.deepEqual(kinds('const s = `${n} vote${n === 1 ? "" : "s"}`;'), ["plural-hack"]);
});

check("anything inside Lingui macros is translated, so it does not count", () => {
  const src = `import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
const M = msg\`Saved\`;
export const A = () => { const { t } = useLingui(); return <p title={t\`Close menu\`}><Trans>Hello <b>there</b> {name}</Trans></p>; };`;
  assert.deepEqual(kinds(src), []);
});

check("a Trans that is NOT the Lingui one gives no exemption", () => {
  const src = `import { Trans } from "./elsewhere";
export const A = () => <p><Trans>Hello there</Trans></p>;`;
  assert.deepEqual(kinds(src), ["jsx-text"]);
});

check("an i18n-ok waiver on the line or the line above exempts one hit", () => {
  assert.deepEqual(kinds(`export const A = () => <p>Village OS</p>; // i18n-ok: product name`), []);
  assert.deepEqual(kinds(`// i18n-ok: product name\nexport const A = () => <p>Village OS</p>;`), []);
});

check("t called at module scope is flagged: it never switches language (R13)", () => {
  const src = `import { t } from "@lingui/core/macro";\nconst LABEL = t\`Save\`;`;
  assert.deepEqual(kinds(src), ["module-scope-t"]);
});

check("English held in a constant counts where it is written (7 Dec 2026)", () => {
  assert.deepEqual(kinds(`export const NAV = [{ key: "about", label: "About", icon: Info }];`), ["constant"]);
  assert.deepEqual(kinds(`const f = (ok) => ok ? "Saved your work" : "That did not save";`), ["constant", "constant"]);
  assert.deepEqual(kinds(`function g(s) { switch (s) { case "open": return "Still open"; default: return "Closed for now"; } }`), ["constant", "constant"]);
  assert.deepEqual(kinds(`setError("Could not reach the village."); throw new Error("The draft did not save");`), ["constant", "constant"]);
  assert.deepEqual(kinds("const x = [`Asked ${when}`, `${n} members online`];"), ["constant", "constant"]);
});

check("a constant that is data, plumbing or already Lingui does not count", () => {
  assert.deepEqual(kinds(`const a = { className: "Big Box", type: "Primary", href: "/a" }; const b = x === "Beginner"; fetch("/api/Things"); const c = obj["Some Key"];`), []);
  const lingui = `import { msg } from "@lingui/core/macro";
const m = msg({ message: "Open the door", context: "door" }); const n = i18n._(msg\`Shut it\`);`;
  assert.deepEqual(kinds(lingui), []);
  assert.deepEqual(kinds("const css = `${base} font-display text-xl`; const id = \"Some_Constant\"; const k = \"GET\";"), []);
  assert.deepEqual(kinds(`// i18n-ok: stored difficulty value
const D = ["Beginner", "Intermediate"];`), []);
});

check("the copy-prop and toast hits are not counted twice as constants", () => {
  assert.deepEqual(kinds(`export const A = () => <input placeholder={ok ? "Your name" : "Their name"} />; toast.error("Nope, not now");`), ["prop", "call"]);
});

function tree(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-ratchet-"));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}
const runOn = (dir, ...args) => spawnSync(process.execPath, [SCRIPT, "--root", dir, ...args], { encoding: "utf8" });

check("macro-literal: a word the macro cannot translate, inside a <Trans> branch", () => {
  const src = `import { Trans } from "@lingui/react/macro";
export const A = ({ on }) => <p><Trans context="x">Heating is {on ? "on" : "off"} now</Trans></p>;`;
  assert.deepEqual(kinds(src), ["macro-literal", "macro-literal"]);
  const ok = `import { Trans } from "@lingui/react/macro";
export const A = ({ on }) => <p>{on ? <Trans context="x">Heating is on now</Trans> : <Trans context="x">Heating is off now</Trans>}</p>;`;
  assert.deepEqual(kinds(ok), []);
});

check("macro-literal: a plain {\" by \"} child of a <Trans> is text to the macro, so it is not a hit", () => {
  const src = `import { Trans } from "@lingui/react/macro";
export const A = ({ who }) => <p><Trans context="x">{" by "}{who}</Trans></p>;`;
  assert.deepEqual(kinds(src), []);
});

check("child-literal: a lower-case word rendered through a ternary or ||", () => {
  assert.deepEqual(kinds(`export const A = ({ ok }) => <p>{ok ? "set" : "not set"}</p>;`), ["child-literal", "child-literal"]);
  assert.deepEqual(kinds(`export const A = ({ n }) => <p>{n || "nobody yet"}</p>;`), ["child-literal"]);
  // a condition is not rendered, a class name is not words, a waiver stands
  assert.deepEqual(kinds(`export const A = ({ s }) => <p>{s === "open" ? <b>{s}</b> : null}</p>;`), []);
  assert.deepEqual(kinds(`export const A = ({ s }) => <p className={s ? "mt-2" : "mt-4"}>{s}</p>;`), []);
  assert.deepEqual(kinds(`// i18n-ok: a stored key
export const A = ({ ok }) => <p>{ok ? "set" : "unset"}</p>;`), []);
});

check("end to end: any hit fails, naming the file and line; a clean tree passes; test files are not scanned", () => {
  const clean = tree({ "client/src/pages/Home.tsx": `export const A = () => <p>{"1"}</p>;
` });
  const ok = runOn(clean);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /No hardcoded English/);
  const dir = tree({ "client/src/pages/Home.tsx": `export const A = () => <p>Old text</p>;
export const B = () => <p>Hello there</p>;
`, "client/src/Home.test.tsx": `<p>Test words</p>` });
  const r = runOn(dir);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /2 hardcoded English string\(s\) in 1 file/);
  assert.match(r.stdout + r.stderr, /Home\.tsx:1/);
  assert.match(r.stdout + r.stderr, /Home\.tsx:2/);
  assert.doesNotMatch(r.stdout + r.stderr, /Home\.test\.tsx/);
});

check("end to end: there is no baseline to raise and no flag that writes one", () => {
  const dir = tree({ "client/src/A.tsx": `export const A = () => <p>One thing</p>;
` });
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(dir, "scripts", "i18n-ratchet-baseline.json"), JSON.stringify({ "client/src/A.tsx": 5 }));
  const r = runOn(dir, "--update-baseline", "--force");
  assert.equal(r.status, 1, "a leftover baseline file absorbs nothing, and the flag does nothing");
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "scripts/i18n-ratchet-baseline.json"), "utf8"))["client/src/A.tsx"], 5, "the script never writes one");
});

console.log(`check-i18n-ratchet: ${run} checks passed`);
