/**
 * The image carries the repository files the server's source names.
 *
 * The runtime stage of the Dockerfile copies the server's files in by name,
 * one COPY line each. This reads those lines, reads every repository path the
 * server's source names, and fails unless each path sits under a COPY line.
 * A read added to the server fails here, on its own pull request, until its
 * file is carried, or is listed below as never read in the image, with the
 * reason. The list fails CLOSED.
 *
 * WHAT IT READS
 *   the image    the lines after the Dockerfile's last FROM that say
 *                COPY --from=build /app/<path> ./<path>
 *   the server   every .ts file under server/ and shared/ that is not a
 *                test. A repository path is one whose first folder is a
 *                top-level folder of this repository, written in any of:
 *                  path.join( and path.resolve(, with path.posix and
 *                  path.win32, read part by part for as long as the parts
 *                  stay literal, a part being a string or a template's
 *                  opening text, with "./" and "../" stepped over
 *                  a file call given the path as its first argument
 *                  (readFileSync, existsSync, sendFile, express.static
 *                  and the others on FILE_CALLS)
 *                  new URL(<path>, import.meta.url)
 *
 * WHAT IT REFUSES, by file and line, because it could not read them:
 *   path imported under any shape but `import path from "node:path"`
 *   a path glued to process.cwd() or __dirname with + or inside a template
 *
 * WHAT IT CANNOT SEE: a path whose first folder is held in a variable, a
 * file at the repository's root, which has no folder to start from, and a
 * file a dependency opens.
 *
 * It also holds each COPY line to the tree: what the image copies must exist
 * here, so a rename or a removal fails on its own pull request.
 *
 * Run: node scripts/image-files-contract.test.mjs
 */
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r/g, "");

/** Source the image never runs: nothing under these is bundled into dist/index.js. */
const NOT_IN_THE_IMAGE = new Map([
  ["server/testkit/", "test tooling: it reads the source tree, and only tests and scripts import it"],
]);

/** Folders a path may name that are not copied by hand: one is built inside the image, the other is the mounted volume. */
const BUILT_OR_STATE = new Map([
  ["dist", "built in the image by pnpm run build and copied whole"],
  ["data", "the uploads volume, written while the village runs"],
]);

/** Calls that open the file or folder their first argument names. */
const FILE_CALLS = [
  "readFileSync", "readFile", "existsSync", "readdirSync", "readdir", "createReadStream", "statSync", "lstatSync", "accessSync", "openSync", "opendirSync",
  "sendFile", "express\\.static", "fs\\.stat", "fs\\.lstat", "fs\\.access", "fs\\.open", "fs\\.opendir", "fs\\.promises\\.stat", "fs\\.promises\\.lstat", "fs\\.promises\\.access", "fs\\.promises\\.open", "fs\\.promises\\.opendir",
];

const isUnder = (p, dir) => p === dir || p.startsWith(`${dir}/`);

/** What the final stage copies from the build stage: { src, dest, samePlace }. `samePlace` is /app/<src> to ./<src>. */
export function carriedPaths(dockerfile) {
  const lines = dockerfile.replace(/\r/g, "").split("\n");
  let lastFrom = -1;
  lines.forEach((l, i) => {
    if (/^FROM\s/.test(l)) lastFrom = i;
  });
  const out = [];
  for (const line of lines.slice(lastFrom + 1)) {
    const m = /^COPY\s+--from=build\s+\/app\/(\S+)\s+(\S+)\s*$/.exec(line);
    if (m) out.push({ src: m[1], dest: m[2], samePlace: m[2] === `./${m[1]}` });
  }
  return out;
}

/**
 * The source with its whole-line comments blanked, line for line, so a sentence that shows a call is not a call. A
 * line that is only a `//` comment goes. A block comment that opens at the start of a line goes through its close,
 * and what follows the close on that line stays. A line that starts with `*` goes only inside such a block.
 */
export function withoutComments(src) {
  let inBlock = false;
  return src.replace(/\r/g, "").split("\n").map((line) => {
    let rest = line;
    for (;;) {
      if (inBlock) {
        const end = rest.indexOf("*/");
        if (end === -1) return "";
        rest = " ".repeat(end + 2) + rest.slice(end + 2);
        inBlock = false;
      }
      const lead = rest.length - rest.trimStart().length;
      if (rest.startsWith("//", lead)) return "";
      if (!rest.startsWith("/*", lead)) return rest;
      rest = " ".repeat(lead + 2) + rest.slice(lead + 2);
      inBlock = true;
    }
  }).join("\n");
}

/** The top-level arguments of the call whose `(` is at `open`, as source text. */
function callArgs(src, open) {
  const args = [];
  let depth = 0;
  let cur = "";
  let quote = null;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      cur += c;
      if (c === "\\") cur += src[++i] ?? "";
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      cur += c;
    } else if (c === "(" || c === "[" || c === "{") {
      depth += 1;
      if (depth > 1) cur += c;
    } else if (c === ")" || c === "]" || c === "}") {
      depth -= 1;
      if (depth === 0) {
        if (cur.trim()) args.push(cur.trim());
        return args;
      }
      cur += c;
    } else if (c === "," && depth === 1) {
      args.push(cur.trim());
      cur = "";
    } else {
      cur += c;
    }
  }
  return args;
}

/**
 * The text an argument says for certain: `{ text, whole }`. A plain string is whole. A template is whole when it
 * carries no value, and otherwise gives its opening text, up to the last "/" before the first value. Null for a
 * variable, a call, or anything else.
 */
function literal(arg) {
  const plain = /^(["'])([^"'`$\\]*)\1$/.exec(arg);
  if (plain) return { text: plain[2], whole: true };
  const tpl = /^`([^`\\]*)`$/.exec(arg);
  if (!tpl) return null;
  const cut = tpl[1].indexOf("${");
  if (cut === -1) return { text: tpl[1], whole: true };
  const head = tpl[1].slice(0, cut);
  return { text: head.slice(0, head.lastIndexOf("/") + 1), whole: false };
}

/** The repository path a run of arguments names, or null: from the first literal part, "./" and "../" stepped over. */
function repoPathOf(args, tops) {
  const parts = [];
  for (const arg of args) {
    const lit = literal(arg);
    if (!lit) {
      if (parts.length) break;
      continue;
    }
    const segs = lit.text.split("/").filter((s) => s !== "" && s !== ".");
    if (!parts.length) {
      while (segs[0] === "..") segs.shift();
      if (!segs.length) {
        if (lit.whole) continue;
        return null;
      }
      if (!tops.has(segs[0])) return null;
    }
    if (segs.includes("..")) break;
    parts.push(...segs);
    if (!lit.whole) break;
  }
  return parts.length ? parts.join("/") : null;
}

const JOIN = /\bpath\.(?:(?:posix|win32)\.)?(?:join|resolve)\(/g;
const FILE_CALL = new RegExp(`(?<![A-Za-z0-9_$])(?:${FILE_CALLS.join("|")})\\(`, "g");
const NEW_URL = /\bnew URL\(/g;

/** Every repository path a source text names: `[{ path, line }]`. Whole-line comments are not read. */
export function repoPathsBuilt(src, tops) {
  const out = [];
  const kept = withoutComments(src);
  const lineOf = (index) => kept.slice(0, index).split("\n").length;
  const add = (m, args) => {
    const p = repoPathOf(args, tops);
    if (p) out.push({ path: p, line: lineOf(m.index) });
  };
  for (const m of kept.matchAll(JOIN)) add(m, callArgs(kept, m.index + m[0].length - 1));
  for (const m of kept.matchAll(FILE_CALL)) add(m, callArgs(kept, m.index + m[0].length - 1).slice(0, 1));
  for (const m of kept.matchAll(NEW_URL)) {
    const args = callArgs(kept, m.index + m[0].length - 1);
    if (args.length >= 2 && /\bimport\.meta\.url\b/.test(args[1])) add(m, args.slice(0, 1));
  }
  return out.sort((a, b) => a.line - b.line || a.path.localeCompare(b.path));
}

/** The shapes this check cannot read, each with its line: `[{ what, line }]`. */
export function unreadableShapes(src) {
  const out = [];
  withoutComments(src).split("\n").forEach((line, i) => {
    if (/(?:\bfrom\s*|\brequire\(\s*|\bimport\(\s*)["'](?:node:)?path["']/.test(line) && !/^import path from "(?:node:)?path";$/.test(line.trim())) {
      out.push({ what: 'path is imported in another shape than `import path from "node:path"`, so its calls are not read', line: i + 1 });
    }
    if (/(?:process\.cwd\(\)|\b__dirname\b)\s*\+\s*["'`]/.test(line) || /\$\{\s*(?:process\.cwd\(\)|__dirname)\s*\}[\\/]/.test(line)) {
      out.push({ what: "a path is glued to the working folder with + or inside a template: build it with path.join, part by part", line: i + 1 });
    }
  });
  return out;
}

/** Every .ts file under `dir` that is not a test or a declaration, as repository paths. */
function sourceFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      const rel = `${d}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (/\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(rel);
    }
  };
  walk(dir);
  return out.sort();
}

/** The paths in `found` that no COPY line carries: `[{ path, where }]`. */
export function notCarried(found, carried) {
  const uncarried = [];
  for (const [p, where] of [...found].sort(([a], [b]) => a.localeCompare(b))) {
    if ([...BUILT_OR_STATE.keys()].some((d) => isUnder(p, d))) continue;
    if (carried.some((c) => c.samePlace && isUnder(p, c.src))) continue;
    uncarried.push({ path: p, where });
  }
  return uncarried;
}

// ── The tree as it stands ────────────────────────────────────────────────────

const dockerfile = read("Dockerfile");
const carried = carriedPaths(dockerfile);
assert.ok(carried.length >= 8, `the Dockerfile's runtime stage copies its files from the build stage, found ${carried.length} COPY lines: a parse that finds nothing proves nothing`);
const stage = dockerfile.replace(/\r/g, "").split(/^FROM\s.*$/m).pop() ?? "";
assert.ok(/^WORKDIR \/app$/m.test(stage), "the runtime stage runs from /app: the server reads several of these files from its working folder");
for (const c of carried) {
  if (c.src !== "dist") assert.ok(fs.existsSync(path.join(ROOT, c.src)), `the image copies ${c.src}, which is not in this repository`);
}
// The built folder is taken as carried, so the line that carries it is held here.
assert.ok(carried.some((c) => c.src === "dist" && c.samePlace), "the runtime stage copies /app/dist to ./dist: every path under dist/ is read as carried on that line's word");

// The top-level folders a path may start with: the folders git tracks here, less the ones the Docker build is never
// handed (.dockerignore, node_modules among them), and the two that are built or mounted. Where git cannot answer (a
// tarball), the folders on disk, less the plain names in .gitignore as well.
const plainNames = (f) => read(f).split("\n").map((l) => l.trim().replace(/\/$/, "")).filter((l) => /^[A-Za-z0-9._-]+$/.test(l));
const unseen = new Set([...plainNames(".dockerignore"), ...plainNames(".gitignore")]);
const onDisk = fs.readdirSync(ROOT, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".") && !unseen.has(e.name)).map((e) => e.name);
const git = spawnSync("git", ["ls-tree", "-d", "--name-only", "HEAD"], { cwd: ROOT, encoding: "utf8" });
const tracked = git.status === 0 ? new Set(git.stdout.split("\n").map((l) => l.trim()).filter(Boolean)) : null;
const tops = new Set(tracked ? onDisk.filter((d) => tracked.has(d)) : onDisk);
assert.ok(tops.has("server") && tops.has("docs") && tops.has("drizzle"), `the repository's folders were read, found ${[...tops].sort().join(", ")}`);
for (const d of BUILT_OR_STATE.keys()) tops.add(d);

const files = [...sourceFiles("server"), ...sourceFiles("shared")];
assert.ok(files.length >= 500, `the server's source was read, found ${files.length} files`);
const found = new Map();
const unreadable = [];
const leansOnTestkit = [];
let skipped = 0;
for (const f of files) {
  const src = read(f);
  if ([...NOT_IN_THE_IMAGE.keys()].some((prefix) => f.startsWith(prefix))) {
    skipped += 1;
    continue;
  }
  for (const hit of repoPathsBuilt(src, tops)) found.set(hit.path, [...(found.get(hit.path) ?? []), `${f}:${hit.line}`]);
  for (const u of unreadableShapes(src)) unreadable.push(`  ${f}:${u.line}   ${u.what}`);
  // The list above stands on this: source the image runs never imports what the list leaves out.
  withoutComments(src).split("\n").forEach((line, i) => {
    if (/(?:\bfrom\s*|\bimport\(\s*|\brequire\(\s*)["'][^"']*\/testkit\/[^"']*["']/.test(line)) leansOnTestkit.push(`  ${f}:${i + 1}`);
  });
}
assert.ok(found.size >= 10, `the server names repository paths, found ${found.size}: a parse that finds nothing proves nothing`);
for (const prefix of NOT_IN_THE_IMAGE.keys()) assert.ok(fs.existsSync(path.join(ROOT, prefix)), `${prefix} is listed as never run in the image, and it is not in this repository`);
assert.deepStrictEqual(unreadable, [], "the server names a path in a shape this check cannot read. Write it the way the line says, so the image is held to it:\n" + unreadable.join("\n"));
assert.deepStrictEqual(leansOnTestkit, [], "source the image runs imports server/testkit/, which this check leaves out as test tooling. Move what it needs out of the testkit:\n" + leansOnTestkit.join("\n"));

const uncarried = notCarried(found, carried);
assert.deepStrictEqual(
  uncarried.map((m) => m.path),
  [],
  "the server reads files the image does not carry. Give each a COPY line in the Dockerfile's runtime stage, beside the ones that carry docs/skills, " +
    "or list the source that reads it in NOT_IN_THE_IMAGE in this file, with the reason:\n" +
    uncarried.map((m) => `  ${m.path}   read at ${m.where.join(", ")}`).join("\n"),
);

// ── The check can fail: each of these must ─────────────────────────────────

// Take each COPY line away in turn: every line the server reads through must be missed by name.
const relied = carried.filter((c) => c.samePlace && c.src !== "dist" && [...found.keys()].some((p) => isUnder(p, c.src)));
assert.ok(relied.length >= 7, `the server reads through the COPY lines, found ${relied.length} it relies on`);
for (const gone of relied) {
  const without = carriedPaths(dockerfile.split("\n").filter((l) => !l.startsWith(`COPY --from=build /app/${gone.src} `)).join("\n"));
  assert.strictEqual(without.length, carried.length - 1, `one COPY line carries ${gone.src}`);
  const then = notCarried(found, without).map((m) => m.path);
  assert.ok(then.length > 0 && then.every((p) => isUnder(p, gone.src)), `without its COPY line, ${gone.src} is what the check names, and it named ${JSON.stringify(then)}`);
}

// A read nobody carried is named in every shape the check reads, and the near misses are not paths of this repository.
const FIXED = new Set(["client", "docs", "drizzle", "scripts", "server", "shared", "dist", "data"]);
const one = (text) => repoPathsBuilt(text, FIXED).map((h) => h.path);
const GUIDE = ["docs/A_NEW_GUIDE.md"];
assert.deepStrictEqual(one('const GUIDE = path.join(process.cwd(), "docs", "A_NEW_GUIDE.md");'), GUIDE);
assert.deepStrictEqual(notCarried(new Map([["docs/A_NEW_GUIDE.md", ["server/routes/example.ts:1"]]]), carried).map((m) => m.path), GUIDE);
assert.deepStrictEqual(one('const GUIDE = path.join(process.cwd(), "docs/A_NEW_GUIDE.md");'), GUIDE);
assert.deepStrictEqual(one('const GUIDE = path.resolve(__dirname, "../docs/A_NEW_GUIDE.md");'), GUIDE);
assert.deepStrictEqual(one("const GUIDE = path.join(process.cwd(), `docs`, `A_NEW_GUIDE.md`);"), GUIDE);
assert.deepStrictEqual(one('const GUIDE = path.posix.join(process.cwd(), "docs", "A_NEW_GUIDE.md");'), GUIDE);
assert.deepStrictEqual(one('const text = fs.readFileSync("docs/A_NEW_GUIDE.md", "utf8");'), GUIDE);
assert.deepStrictEqual(one('const there = existsSync("./docs/A_NEW_GUIDE.md");'), GUIDE);
assert.deepStrictEqual(one('res.sendFile("docs/A_NEW_GUIDE.md");'), GUIDE);
assert.deepStrictEqual(one('const GUIDE = fileURLToPath(new URL("../../docs/A_NEW_GUIDE.md", import.meta.url));'), GUIDE);
assert.deepStrictEqual(one('/* the guide */ const GUIDE = path.join(process.cwd(), "docs", "A_NEW_GUIDE.md");'), GUIDE);
assert.deepStrictEqual(one('const n = 2\n  * path.join(process.cwd(), "docs", "A_NEW_GUIDE.md").length;'), GUIDE);
assert.deepStrictEqual(one('const ART = path.resolve(__dirname, "..", "server", "assets", "avatars");'), ["server/assets/avatars"]);
assert.deepStrictEqual(one('path.join(process.cwd(), "docs", name, "SKILL.md")'), ["docs"]);
assert.deepStrictEqual(one("path.join(process.cwd(), `docs/skills/${name}/SKILL.md`)"), ["docs/skills"]);
assert.deepStrictEqual(one("path.join(process.cwd(), `docs/sk${rest}`)"), ["docs"]);
assert.deepStrictEqual(one('path.join(staticPath, "assets")'), []);
assert.deepStrictEqual(one('path.join(DATA_DIR, "uploads")'), []);
assert.deepStrictEqual(one('path.join(SEEDS_DIR, "content-seed.json")'), []);
assert.deepStrictEqual(one("const text = await fs.promises.readFile(`${out}.txt`, \"utf8\");"), []);
assert.deepStrictEqual(one('const page = new URL("/docs/A_NEW_GUIDE.md", origin);'), []);
assert.deepStrictEqual(one('const text = fs.readFileSync("/proc/meminfo", "utf8");'), []);
assert.deepStrictEqual(one('  // path.join(process.cwd(), "docs", "A_NEW_GUIDE.md")'), []);
assert.deepStrictEqual(one('/**\n * path.join(process.cwd(), "docs", "A_NEW_GUIDE.md")\n */'), []);
assert.deepStrictEqual(one('/* path.join(process.cwd(), "docs", "A_NEW_GUIDE.md") */'), []);

// A shape the check cannot read is refused by name, and the shapes the server writes are not.
const shapes = (text) => unreadableShapes(text).length;
assert.strictEqual(shapes('import { join } from "node:path";'), 1);
assert.strictEqual(shapes('import nodePath from "node:path";'), 1);
assert.strictEqual(shapes('import * as path from "path";'), 1);
assert.strictEqual(shapes('const path = require("path");'), 1);
assert.strictEqual(shapes('const GUIDE = process.cwd() + "/docs/A_NEW_GUIDE.md";'), 1);
assert.strictEqual(shapes("const GUIDE = `${process.cwd()}/docs/A_NEW_GUIDE.md`;"), 1);
assert.strictEqual(shapes('import path from "node:path";\nimport path from "path";'), 0);
assert.strictEqual(shapes('import { pathToFileURL } from "node:url";'), 0);
assert.strictEqual(shapes("throw new Error(`no folder at ${dir} (resolved from cwd ${process.cwd()}).`);"), 0);
assert.strictEqual(shapes('// import { join } from "node:path";'), 0);

console.log(`ok  image files contract: ${carried.length} COPY lines, ${found.size} repository paths from ${files.length - skipped} source files, each carried, built in the image or the volume`);
