#!/usr/bin/env node
/**
 * THE TEXT-BOX RATCHET (the lead, 28 Nov 2026: "all text boxes should also have
 * the voice to text option across the whole site", and every dialogue box should
 * "expand with the text to a maximum of ~2/3 ... of the screen size").
 *
 * The standard is docs/TEXT_BOXES.md: a long box grows with its words to two
 * thirds of what is visible (half inside a panel or dialog), then scrolls inside,
 * and carries the voice button, which puts the words at the caret. A one-line
 * field carries the voice button as a small trailing button. The components that
 * ARE the standard are STANDARD_HOMES below; every page uses one of them.
 *
 * WHAT IT COUNTS, per file, in client/src (tests are exempt):
 *
 *   textareas  every raw `<textarea>` outside the standard's homes, unless it is
 *              the child of `<VoiceArea>` (which grows it and gives it the mic).
 *   inputs     every raw `<input>` that takes words: type text or search, no
 *              type at all, or a type the script cannot read (`type={kind}`).
 *
 * WHAT IT DOES NOT COUNT, because voice does not belong there (docs/TEXT_BOXES.md
 * gives the reasons): password, email, url, number, tel, the date and time types,
 * and every non-text type (checkbox, radio, file, range, color, hidden, the
 * buttons); an input whose `inputMode` is numeric, decimal, tel, email, url or
 * none; an `autoComplete` that names a credential, an address, a code or a number
 * (EXEMPT_AUTOCOMPLETE); a `readOnly` field; a show-or-hide password field
 * (`type={shown ? "text" : "password"}`); and a honeypot (`tabIndex={-1}` with
 * `autoComplete="off"`, the hidden field only a bot fills); and a field of four
 * characters or fewer (`maxLength={3}`: a currency, a type, initials).
 *
 * THE WAIVER. A box that genuinely needs no voice (a hex colour, a slug, a code
 * typed as text) takes `textbox-ok: <reason>` on its opening tag's lines or on
 * the line just above. The reason is required; waivers are counted and printed.
 *
 * TWO ZONES, COUNTED APART (the coordinator, 28 Nov 2026). The admin side
 * (zoneOf below: ADMIN_ZONE, and every file only an admin page reaches) is swept
 * by the garden builders as each place is built; the members' side by the
 * text-box lane. Each zone has its own totals, and a fall in one never pays for
 * a rise in the other.
 *
 * THE RATCHET is check-tailwind-palette.mjs's: a per-file baseline in
 * scripts/text-box-baseline.json that only falls, a write path that refuses any
 * file going up (a fall elsewhere buys nothing), and new files born at zero.
 *
 * Usage:
 *   node scripts/check-text-boxes.mjs                    # the gate
 *   node scripts/check-text-boxes.mjs --json             # counts, machine readable
 *   node scripts/check-text-boxes.mjs --audit            # every box, with what it does (JSON)
 *   node scripts/check-text-boxes.mjs --update-baseline  # only ever downward
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const flagValue = (name) => {
  const i = process.argv.indexOf(name);
  return i !== -1 ? process.argv[i + 1] : undefined;
};
// `--root` and `--baseline` exist for the self-test (check-text-boxes.test.mjs).
const ROOT = path.resolve(flagValue("--root") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const SCAN_ROOT = path.join(ROOT, "client", "src");
const BASELINE_PATH = flagValue("--baseline") ? path.resolve(flagValue("--baseline")) : path.join(ROOT, "scripts", "text-box-baseline.json");

const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");

/** The files that ARE the standard: their own `<textarea>` and `<input>` are the point. */
export const STANDARD_HOMES = [
  "client/src/components/form/GrowingTextField.tsx",
  // The full-screen view's own box, which writes through to the page's GrowingTextField.
  "client/src/components/form/FullScreenWriter.tsx",
  "client/src/components/form/GrowingField.tsx",
  "client/src/components/form/MicInput.tsx",
  "client/src/components/chat/ChatComposer.tsx",
  "client/src/components/journal/GrowingTextarea.tsx",
  // The meeting room's own box: grows to roomUi's TEXTBOX_MAX, carries the mic, speaks the room's keys.
  "client/src/components/sessions/GrowingText.tsx",
];

/**
 * THE ADMIN SIDE, counted apart from the members' side. Decided from the imports, never a hand-kept list of pages: a
 * file is on the admin side when it lives in ADMIN_ZONE, or when nothing a member's page loads reaches it except
 * through an ADMIN_ZONE file (client/src/main.tsx is the start, every static and lazy import is followed, and the walk
 * never enters ADMIN_ZONE). So a panel in components/ that only Admin draws counts as admin, and an admin helper a
 * member page imports counts as the members'.
 */
export const ADMIN_ZONE = ["client/src/pages/Admin.tsx", "client/src/pages/AdminReview.tsx", "client/src/components/admin/", "client/src/components/commandCentre/"];
const inAdminZone = (file) => ADMIN_ZONE.some((p) => file === p || (p.endsWith("/") && file.startsWith(p)));

const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
function resolveSpec(fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(ROOT, "client", "src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(path.join(ROOT, fromFile)), spec);
  else return null;
  for (const ext of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    const full = base + ext;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return rel(full);
  }
  return null;
}

/** Every client file a member's page can load, walked from client/src/main.tsx without entering ADMIN_ZONE. */
export function memberFiles() {
  const start = "client/src/main.tsx";
  const seen = new Set();
  if (!fs.existsSync(path.join(ROOT, start))) return null;
  const stack = [start];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f) || inAdminZone(f)) continue;
    seen.add(f);
    let src = "";
    try {
      src = fs.readFileSync(path.join(ROOT, f), "utf8");
    } catch {
      continue;
    }
    for (const m of src.matchAll(SPEC)) {
      const r = resolveSpec(f, m[1]);
      if (r && !seen.has(r)) stack.push(r);
    }
  }
  return seen;
}

let members = undefined;
/** "admin" or "member". With no main.tsx (a fixture), the zone alone decides. */
export function zoneOf(file) {
  if (members === undefined) members = memberFiles();
  if (inAdminZone(file)) return "admin";
  if (members && !members.has(file)) return "admin";
  return "member";
}

/** Components that wrap a raw `<textarea>` child and bring it up to the standard (grow and voice). */
export const STANDARD_WRAPPERS = ["VoiceArea"];

/** Components that are the standard, for the audit's "uses the standard" count. */
export const STANDARD_COMPONENTS = ["GrowingTextField", "GrowingField", "MicInput", "ChatComposer", "GrowingTextarea", "VoiceArea"];

/** Input types that take words. Every other type is a control, a number, a credential or a date. */
const WORD_TYPES = new Set(["text", "search"]);
/** Types where voice does not belong (docs/TEXT_BOXES.md, "Where voice is left out"). */
const NO_VOICE_TYPES = new Set(["password", "email", "url", "number", "tel", "date", "datetime-local", "time", "month", "week"]);
const CONTROL_TYPES = new Set(["checkbox", "radio", "file", "range", "color", "hidden", "submit", "button", "reset", "image"]);
const EXEMPT_INPUTMODE = new Set(["numeric", "decimal", "tel", "email", "url", "none"]);
export const EXEMPT_AUTOCOMPLETE = /^(?:one-time-code|email|username|current-password|new-password|tel(?:-.*)?|url|postal-code|cc-.*|bday(?:-.*)?|transaction-amount|street-address|address-line\d|address-level\d|country|webauthn)$/;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".tsx") && !/\.test\.tsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** An attribute's value: { kind: "absent" | "bare" | "literal" | "choice" | "dynamic", values: string[] }. */
function attr(attributes, name) {
  for (const p of attributes.properties) {
    if (!ts.isJsxAttribute(p) || p.name.getText() !== name) continue;
    const init = p.initializer;
    if (!init) return { kind: "bare", values: [] };
    if (ts.isStringLiteral(init)) return { kind: "literal", values: [init.text] };
    if (ts.isJsxExpression(init) && init.expression) {
      const lit = literalsOf(init.expression);
      if (lit) return { kind: lit.length === 1 ? "literal" : "choice", values: lit };
      if (init.expression.kind === ts.SyntaxKind.TrueKeyword) return { kind: "literal", values: ["true"] };
      if (init.expression.kind === ts.SyntaxKind.FalseKeyword) return { kind: "literal", values: ["false"] };
    }
    return { kind: "dynamic", values: [] };
  }
  return { kind: "absent", values: [] };
}

/** The string literals an expression can only be: `"a"`, `` `a` ``, `x ? "a" : "b"`. Null when anything else is possible. */
function literalsOf(e) {
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return [e.text];
  if (ts.isConditionalExpression(e)) {
    const a = literalsOf(e.whenTrue);
    const b = literalsOf(e.whenFalse);
    return a && b ? [...a, ...b] : null;
  }
  return null;
}

const hasSpread = (attributes) => attributes.properties.some((p) => ts.isJsxSpreadAttribute(p));

/** The JSX element names above a node, nearest first. */
function ancestorTags(node) {
  const out = [];
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxElement(p)) {
      out.push(p.openingElement.tagName.getText());
      const role = attr(p.openingElement.attributes, "role");
      if (role.values.includes("dialog") || role.values.includes("alertdialog")) out.push("[role=dialog]");
    }
  }
  return out;
}

const PANEL_TAG = /(?:Dialog|Sheet|Drawer|Modal|Popover|Panel)(?:Content)?$|^dialog$|^\[role=dialog\]$/;

/**
 * What an `<input>` is, for the count: "words" (counted), or the reason it is not.
 * Exported for the self-test.
 */
export function inputKind(attributes) {
  const type = attr(attributes, "type");
  const readOnly = attr(attributes, "readOnly");
  // A honeypot: kept off the keyboard path, never autofilled, so no person types in it and only a bot fills it.
  const tab = attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === "tabIndex");
  const auto0 = attr(attributes, "autoComplete");
  if (tab?.initializer && /^\{\s*-1\s*\}$/.test(tab.initializer.getText()) && auto0.values[0] === "off") return "trap";
  // Four characters or fewer is a code (a currency, a type, initials), never a sentence.
  const max = attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === "maxLength");
  const maxN = max?.initializer ? Number(max.initializer.getText().replace(/^\{\s*|\s*\}$/g, "")) : NaN;
  if (Number.isFinite(maxN) && maxN > 0 && maxN <= 4) return "code";
  if (readOnly.kind === "bare" || (readOnly.kind === "literal" && readOnly.values[0] === "true")) return "read-only";
  let types;
  if (type.kind === "absent") types = hasSpread(attributes) ? null : ["text"];
  else if (type.kind === "literal" || type.kind === "choice") types = type.values;
  else types = null;
  if (types && types.includes("password")) return "password";
  if (types && types.every((t) => CONTROL_TYPES.has(t))) return "control";
  if (types && types.every((t) => NO_VOICE_TYPES.has(t))) return types[0];
  const mode = attr(attributes, "inputMode");
  if (mode.kind === "literal" && EXEMPT_INPUTMODE.has(mode.values[0])) return `inputMode ${mode.values[0]}`;
  const auto = attr(attributes, "autoComplete");
  if (auto.kind === "literal" && auto.values[0].split(/\s+/).some((v) => EXEMPT_AUTOCOMPLETE.test(v))) return `autoComplete ${auto.values[0]}`;
  if (types && types.every((t) => WORD_TYPES.has(t) || NO_VOICE_TYPES.has(t) || CONTROL_TYPES.has(t))) {
    return types.includes("search") ? "search" : "words";
  }
  return "words";
}

/** `textbox-ok: <reason>`, the reason in words (a bare `textbox-ok:` waives nothing). */
const WAIVER = /textbox-ok:[ \t]*([A-Za-z][^*\n]{2,})/;

/** Every text box in one file. */
export function scanSource(source, file) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines = source.replace(/\r/g, "").split("\n");
  const home = STANDARD_HOMES.includes(file);
  // Whether the file draws its own voice button or grows a box by hand, for the audit.
  const ownMic = /<(?:MicButton|LazyMic)\b/.test(source);
  const ownGrow = /\.style\.height\s*=|scrollHeight/.test(source);
  const boxes = [];
  const standard = {};
  const uses = [];
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      if (STANDARD_COMPONENTS.includes(tag)) {
        standard[tag] = (standard[tag] ?? 0) + 1;
        const at = ancestorTags(ts.isJsxOpeningElement(node) ? node.parent : node);
        const micOff = node.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === "mic" && a.initializer?.getText() === "{false}");
        uses.push({ line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, tag, mic: !micOff || at.some((a) => STANDARD_WRAPPERS.includes(a)), panel: at.some((a) => PANEL_TAG.test(a)) || /(?:Dialog|Sheet|Modal|Drawer|Panel)\.tsx$/.test(file) });
      }
      if (tag === "textarea" || tag === "input") {
        const start = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
        const end = sf.getLineAndCharacterOfPosition(node.getEnd()).line;
        const span = lines.slice(Math.max(0, start - 1), end + 1).join("\n");
        const waiver = span.match(WAIVER)?.[1]?.trim() ?? null;
        const ancestors = ancestorTags(ts.isJsxOpeningElement(node) ? node.parent : node);
        const wrapped = ancestors.find((a) => STANDARD_WRAPPERS.includes(a)) ?? null;
        const kind = tag === "textarea" ? "long" : inputKind(node.attributes);
        const className = attr(node.attributes, "className");
        const cls = className.values.join(" ");
        const placeholder = attr(node.attributes, "placeholder").values[0] ?? "";
        const aria = attr(node.attributes, "aria-label").values[0] ?? "";
        const searchy = kind === "search" || /\bsearch|\bfind\b|\bfilter/i.test(`${placeholder} ${aria}`) || attr(node.attributes, "role").values.includes("searchbox");
        const counted = !home && !wrapped && (tag === "textarea" || kind === "words" || kind === "search");
        boxes.push({
          line: start + 1,
          tag,
          kind: tag === "input" && searchy && (kind === "words" || kind === "search") ? "search" : kind,
          counted: counted && !waiver,
          waiver,
          home,
          wrapped,
          panel: ancestors.some((a) => PANEL_TAG.test(a)) || /(?:Dialog|Sheet|Modal|Drawer|Panel)\.tsx$/.test(file),
          grows: home || Boolean(wrapped) || (tag === "textarea" && ownGrow),
          scrolls: tag === "textarea" ? !/\boverflow-hidden\b/.test(cls) : null,
          voice: home || Boolean(wrapped) || ownMic,
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { boxes, standard, uses };
}

/** Every file's boxes under client/src. */
export function scanTree(root = SCAN_ROOT) {
  const out = {};
  for (const full of walk(root).sort()) {
    const r = rel(full);
    out[r] = scanSource(fs.readFileSync(full, "utf8"), r);
  }
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();

function main() {
  const tree = scanTree();
  const zones = { member: { textareas: {}, inputs: {} }, admin: { textareas: {}, inputs: {} } };
  let waivers = 0;
  const details = {};
  for (const [file, { boxes }] of Object.entries(tree)) {
    const zone = zones[zoneOf(file)];
    for (const b of boxes) {
      if (b.waiver) waivers += 1;
      if (!b.counted) continue;
      const into = b.tag === "textarea" ? zone.textareas : zone.inputs;
      into[file] = (into[file] ?? 0) + 1;
      (details[file] ??= []).push(`${file}:${b.line}: <${b.tag}>${b.tag === "input" ? ` (${b.kind})` : ""}`);
    }
  }
  const sum = (m) => Object.values(m ?? {}).reduce((n, v) => n + v, 0);
  const totalsOf = (z) => ({
    member: { textareas: sum(z.member?.textareas), inputs: sum(z.member?.inputs) },
    admin: { textareas: sum(z.admin?.textareas), inputs: sum(z.admin?.inputs) },
  });
  const total = totalsOf(zones);
  const say = (t) => `members' side ${t.member.textareas} textareas and ${t.member.inputs} inputs, admin side ${t.admin.textareas} and ${t.admin.inputs}`;

  if (process.argv.includes("--audit")) {
    console.log(JSON.stringify(tree, null, 2));
    process.exit(0);
  }

  const readBaseline = () => (fs.existsSync(BASELINE_PATH) ? JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8")) : null);
  const KEYS = [
    ["member", "textareas"],
    ["member", "inputs"],
    ["admin", "textareas"],
    ["admin", "inputs"],
  ];

  if (process.argv.includes("--update-baseline")) {
    const baseline = readBaseline();
    const rising = [];
    const raised = [];
    if (baseline) {
      const was = totalsOf(baseline);
      for (const [zone, key] of KEYS) {
        const recorded = baseline[zone]?.[key] ?? {};
        if (total[zone][key] > was[zone][key]) raised.push(`${zone} ${key}: ${total[zone][key]}, recorded ${was[zone][key]}`);
        for (const [f, n] of Object.entries(zones[zone][key])) if (n > (recorded[f] ?? 0)) rising.push(`${f}: ${n} ${key}, the baseline allows ${recorded[f] ?? 0}`);
      }
    }
    if (raised.length) {
      console.error(
        `::error::refusing to raise the text-box baseline (${raised.join("; ")}). This number only ever falls. ` +
          `Use GrowingTextField for a long box and MicInput for a one-line field (docs/TEXT_BOXES.md).`,
      );
      process.exit(1);
    }
    if (rising.length) {
      console.error(
        `::error::refusing to write the text-box baseline: ${rising.length} file(s) are above their recorded number. ` +
          `The baseline only ever falls per file; a fall elsewhere does not buy this.\n    ${rising.join("\n    ")}`,
      );
      process.exit(1);
    }
    fs.writeFileSync(BASELINE_PATH, `${JSON.stringify({ total, ...zones }, null, 2)}\n`);
    console.log(`text-box baseline recorded: ${say(total)}.`);
    process.exit(0);
  }

  if (process.argv.includes("--json")) console.log(JSON.stringify({ total, ...zones, waivers }));

  const baseline = readBaseline() ?? {};
  const failures = [];
  for (const [zone, key] of KEYS) {
    const recorded = baseline[zone]?.[key] ?? {};
    for (const [file, n] of Object.entries(zones[zone][key])) {
      const allowed = recorded[file] ?? 0;
      if (n > allowed) failures.push({ file, reason: `${n} raw ${key} outside the standard (${zone === "admin" ? "admin side" : "members' side"}), the baseline allows ${allowed}, the ratchet only turns down` });
    }
  }
  if (failures.length) {
    console.error("\nTEXT-BOX GUARD FAILED: every text box grows with its words and takes voice (docs/TEXT_BOXES.md).\n");
    console.error("A long box: GrowingTextField (components/form/GrowingTextField.tsx), or wrap the textarea in <VoiceArea>.");
    console.error("A one-line field that takes words: MicInput (components/form/MicInput.tsx). Both are drop-in: same props, same onChange.");
    console.error("A password, email, url, number, phone or date field is already exempt by its type or inputMode.\n");
    for (const f of failures) {
      console.error(`  ${f.file}: ${f.reason}`);
      for (const d of (details[f.file] ?? []).slice(0, 6)) console.error(`      ${d}`);
    }
    console.error("\nIf a box genuinely takes no voice (a hex colour, a slug, a code), add `textbox-ok: <reason>` on its line.");
    console.error("If you REMOVED raw boxes, lower the baseline: node scripts/check-text-boxes.mjs --update-baseline\n");
    process.exit(1);
  }
  const was = totalsOf(baseline);
  const below = KEYS.some(([zone, key]) => total[zone][key] < was[zone][key]);
  console.log(
    `Text-box guard passed. Outside the standard: ${say(total)} (baseline ${say(was).replace("members' side ", "")}); ` +
      `${waivers} waiver(s) in force.` +
      (below ? " The tree is under its baseline: lower it with --update-baseline." : ""),
  );
}
