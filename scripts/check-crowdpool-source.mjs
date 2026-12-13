#!/usr/bin/env node
/**
 * CROWDPOOL SOURCE HOLDS NO HIDDEN CHARACTER (the crowdpool coordinator, after ADV on contract v1.2.9).
 *
 * The crowdpool name rule (shared/crowdpool/share.ts, K28) refuses text a viewer cannot see. The same class typed into
 * source is worse: an identifier made of a Hangul filler is a variable nobody can read, and a blank inside a string is
 * data nobody reviews. shared/crowdpool/sourceText.test.ts looked only for control, format and combining characters,
 * so ADV's planted file (an invisible identifier and three blanks) passed it. This guard refuses the name rule's whole
 * hidden set in every crowdpool file in the tree:
 *   - control characters, but tab, line feed and carriage return;
 *   - format characters and default-ignorable code points (the Hangul fillers among them);
 *   - characters that draw nothing: U+2800, U+303F, U+1D159;
 *   - space separators other than the plain space (no-break, en, em, ideographic and the rest).
 * Scope: shared/crowdpool/**, every file under server/, client/ or shared/ whose path names crowdpool or money in, and
 * drizzle/*crowdpool*. Write such a character as an escape (for example \u00A0), never typed.
 *
 * Run: node scripts/check-crowdpool-source.mjs [--root <dir>] [--json]. Watched RED before wiring, on ADV's planted
 * file. Self-test: scripts/check-crowdpool-source.test.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The name rule's hidden set, plus every space separator; tab, line feed, carriage return and the space are let through. */
export const HIDDEN = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800\u303F\u{1D159}\p{Zs}]/u;
const ALLOWED = new Set(["\t", "\n", "\r", " "]);
const TEXT_FILE = /\.(?:[cm]?[jt]sx?|json|sql|md|css|html|ya?ml|txt)$/i;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "coverage"]);

/** Whether a repository path (forward slashes) is a crowdpool file this guard reads. */
export function inScope(rel) {
  if (rel.startsWith("shared/crowdpool/")) return true;
  if (/^drizzle\/[^/]*crowdpool[^/]*$/i.test(rel)) return true;
  return /^(?:server|client|shared)\//.test(rel) && /crowdpool|money[-_]?in/i.test(rel);
}

/** Every hidden character in a text: its line, its column (in characters) and its code point. */
export function findHidden(text) {
  const out = [];
  let line = 1;
  let column = 1;
  for (const ch of text) {
    if (ch === "\n") {
      line += 1;
      column = 1;
      continue;
    }
    if (!ALLOWED.has(ch) && HIDDEN.test(ch)) {
      out.push({ line, column, codePoint: `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}` });
    }
    column += 1;
  }
  return out;
}

function walk(root, dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(root, rel, out);
    else if (TEXT_FILE.test(entry.name) && inScope(rel)) out.push(rel);
  }
}

/** The crowdpool files under `root`, and every hidden character in them. */
export function check(root) {
  const files = [];
  for (const top of ["shared", "server", "client", "drizzle"]) walk(root, top, files);
  files.sort();
  const findings = [];
  for (const file of files) {
    for (const hit of findHidden(fs.readFileSync(path.join(root, file), "utf8"))) findings.push({ file, ...hit });
  }
  return { files, findings };
}

const SELF = fileURLToPath(import.meta.url);
if (path.resolve(process.argv[1] ?? "") === SELF) {
  const rootArg = process.argv.indexOf("--root");
  const root = rootArg !== -1 && process.argv[rootArg + 1] ? path.resolve(process.argv[rootArg + 1]) : path.resolve(path.dirname(SELF), "..");
  const { files, findings } = check(root);
  if (process.argv.includes("--json")) console.log(JSON.stringify({ files: files.length, findings }, null, 2));
  if (files.length === 0) {
    console.error("::error::check-crowdpool-source found no crowdpool files to read, so it checked nothing.");
    process.exit(1);
  }
  if (findings.length > 0) {
    console.error(`::error::${findings.length} hidden character(s) in crowdpool source. Write each as an escape, never typed.`);
    for (const f of findings) console.error(`  ${f.file}:${f.line}:${f.column}  ${f.codePoint}`);
    process.exit(1);
  }
  console.log(`check-crowdpool-source: ${files.length} crowdpool files, no hidden character.`);
}
