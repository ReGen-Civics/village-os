/**
 * The text-box ratchet, run for real against a fixture (docs/TEXT_BOXES.md).
 *
 * Proves the gate goes red on a new raw box, that a box wrapped in VoiceArea or drawn by the standard's own files is
 * not counted, that the exempt types and the waiver hold, that the members' side and the admin side are counted
 * apart, and that `--update-baseline` only ever lowers: a fall in one file never pays for a rise in another, and a
 * fall on the admin side never pays for a rise on the members' side.
 *
 * The script takes `--root` and `--baseline`, so this never reads or writes the repository's own files.
 *
 * Run: node scripts/check-text-boxes.test.mjs
 */
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { inputKind, scanSource } from "./check-text-boxes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, "check-text-boxes.mjs");
let checks = 0;
const ok = (cond, label) => {
  assert.ok(cond, label);
  checks += 1;
};

// THE SCANNER, on sources.
{
  const boxes = (src, file = "client/src/pages/Fixture.tsx") => scanSource(src, file).boxes;
  const counted = (src, file) => boxes(src, file).filter((b) => b.counted).length;
  ok(counted(`export const A = () => <textarea value="" onChange={() => {}} />;`) === 1, "a raw textarea counts");
  ok(counted(`export const A = () => <VoiceArea value="" onValue={() => {}}><textarea /></VoiceArea>;`) === 0, "a textarea inside VoiceArea is the standard");
  ok(counted(`export const A = () => <textarea />;`, "client/src/components/form/GrowingTextField.tsx") === 0, "the standard's own file is its home");
  ok(counted(`export const A = () => <input value="" />;`) === 1, "an input with no type takes words and counts");
  ok(counted(`export const A = () => <input type="search" />;`) === 1, "a search box counts (a small mic belongs there)");
  for (const t of ["password", "email", "url", "number", "tel", "date", "checkbox", "radio", "file", "range", "color", "hidden"]) {
    ok(counted(`export const A = () => <input type="${t}" />;`) === 0, `type ${t} is exempt`);
  }
  ok(counted(`export const A = () => <input inputMode="decimal" />;`) === 0, "inputMode decimal is exempt");
  ok(counted(`export const A = () => <input autoComplete="one-time-code" />;`) === 0, "a one-time code is exempt");
  ok(counted(`export const A = () => <input readOnly value="x" />;`) === 0, "a read-only field is exempt");
  ok(counted(`export const A = ({ s }) => <input type={s ? "text" : "password"} />;`) === 0, "a show-or-hide password is exempt");
  ok(counted(`export const A = ({ k }) => <input type={k} />;`) === 1, "a type the script cannot read counts");
  ok(counted(`export const A = () => <input type="text" name="hp" tabIndex={-1} autoComplete="off" />;`) === 0, "a honeypot is exempt");
  ok(counted(`export const A = () => <input tabIndex={-1} />;`) === 1, "tabIndex -1 alone is not a honeypot");
  ok(counted(`export const A = () => <input maxLength={3} />;`) === 0, "a three-letter code is exempt");
  ok(counted(`export const A = () => <input maxLength={40} />;`) === 1, "a forty-character name is not");
  ok(counted(`export const A = () => (\n  // textbox-ok: a hex colour, never spoken\n  <input value="#fff" />\n);`) === 0, "a waiver on the line above holds");
  ok(counted(`export const A = () => <input /* textbox-ok: a slug */ value="a-b" />;`) === 0, "a waiver on the tag holds");
  ok(counted(`export const A = () => <input /* textbox-ok: */ value="a-b" />;`) === 1, "a waiver with no reason does not");
  ok(counted(`// <textarea /> in a comment\nexport const A = () => <p>{"<textarea>"}</p>;`) === 0, "a comment or a string is never a box");
  const dialog = boxes(`export const A = () => <Dialog><DialogContent><textarea /></DialogContent></Dialog>;`)[0];
  ok(dialog.panel === true, "a box in a dialog is marked as in a panel");
  ok(inputKind(scanSourceAttrs(`<input type="text" />`)) === "words", "inputKind reads a literal type");
}

function scanSourceAttrs(jsx) {
  // A tiny helper: the attributes of the first element, for inputKind.
  const sf = ts.createSourceFile("x.tsx", `const a = ${jsx};`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found = null;
  const visit = (n) => {
    if (!found && (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n))) found = n.attributes;
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

// THE GATE AND THE RATCHET, on a fixture tree.
const root = fs.mkdtempSync(path.join(os.tmpdir(), "text-box-ratchet-"));
const baselinePath = path.join(root, "baseline.json");
const put = (rel, boxes) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (boxes === null) fs.rmSync(file, { force: true });
  else fs.writeFileSync(file, `export default function P() {\n  return (\n    <div>\n${Array.from({ length: boxes }, (_, i) => `      <textarea aria-label="box ${i}" />`).join("\n")}\n    </div>\n  );\n}\n`);
};
const run = (...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, "--root", root, "--baseline", baselinePath, ...args], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const recorded = () => JSON.parse(fs.readFileSync(baselinePath, "utf8"));
const is = (label, r, code, said) => {
  assert.strictEqual(r.code, code, `${label}: expected exit ${code}, got ${r.code}\n${r.out.slice(-900)}`);
  if (said) assert.match(r.out, said, `${label}: the output does not say ${said}`);
  checks += 1;
};

try {
  // main.tsx draws the members' page; the admin page is only in the admin zone.
  fs.mkdirSync(path.join(root, "client", "src"), { recursive: true });
  fs.writeFileSync(path.join(root, "client", "src", "main.tsx"), `import "./pages/Member";\nconst Admin = () => import("./pages/Admin");\n`);
  put("client/src/pages/Member.tsx", 3);
  put("client/src/pages/Admin.tsx", 2);
  is("with no baseline the gate fails on every raw box", run(), 1, /Member\.tsx/);
  is("the first baseline is written", run("--update-baseline"), 0, /members' side 3 textareas and 0 inputs, admin side 2 and 0/);
  assert.deepStrictEqual(recorded().member.textareas, { "client/src/pages/Member.tsx": 3 });
  assert.deepStrictEqual(recorded().admin.textareas, { "client/src/pages/Admin.tsx": 2 });
  is("the tree at its baseline passes", run(), 0, /Text-box guard passed/);

  put("client/src/pages/Fresh.tsx", 1);
  fs.appendFileSync(path.join(root, "client", "src", "main.tsx"), `import "./pages/Fresh";\n`);
  is("a NEW file with a raw box fails the gate", run(), 1, /Fresh\.tsx: 1 raw textareas outside the standard \(members' side\)/);

  // A fall elsewhere does not let --update-baseline record the new file.
  put("client/src/pages/Member.tsx", 1);
  const before = recorded();
  is("a fall elsewhere buys no new file", run("--update-baseline"), 1, /refusing to write.*Fresh\.tsx: 1 textareas, the baseline allows 0/s);
  assert.deepStrictEqual(recorded(), before, "the refused write left the baseline as it was");

  put("client/src/pages/Fresh.tsx", null);
  is("a pure fall is recorded", run("--update-baseline"), 0, /members' side 1 textareas/);
  assert.deepStrictEqual(recorded().member.textareas, { "client/src/pages/Member.tsx": 1 });

  // The admin side falls by two; the members' side may not rise on it.
  put("client/src/pages/Admin.tsx", 0);
  put("client/src/pages/Member.tsx", 2);
  is("a fall on the admin side does not pay for a rise on the members' side", run("--update-baseline"), 1, /refusing to raise.*member textareas: 2, recorded 1/s);
  is("and the gate fails on it", run(), 1, /Member\.tsx/);

  // An input on the members' side counts as an input, apart from the textareas.
  put("client/src/pages/Member.tsx", 1);
  fs.writeFileSync(path.join(root, "client", "src", "pages", "Line.tsx"), `export const L = () => <input aria-label="Name" />;\n`);
  fs.appendFileSync(path.join(root, "client", "src", "main.tsx"), `import "./pages/Line";\n`);
  is("a new word input fails as an input", run(), 1, /Line\.tsx: 1 raw inputs outside the standard/);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`ok  text-box ratchet: ${checks} checks; exempt types, the waiver, VoiceArea and the homes hold; the two sides are counted apart and only ever fall`);
