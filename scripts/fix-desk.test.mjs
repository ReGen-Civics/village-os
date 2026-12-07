#!/usr/bin/env node
/**
 * The fix desk tool's own test: the real script, a fake desk on localhost, a fake `gh`, real git repositories in a
 * temporary folder, real exit codes.
 *
 * WHAT MATTERS MOST, and the control each one was given (break the code, watch the named case fail, restore):
 *   1. THE TOKEN IS NEVER PRINTED. Every run below is collected, and the last case fails if the token's text
 *      appears in any of them, on any path, errors and --json included. The fake desk echoes the token back
 *      inside an order's title on purpose, so a missing redaction has something to leak.
 *   2. GREEN IS AN ALLOW-LIST THAT FAILS CLOSED. A rename, a binary, an unknown path, an empty diff, an
 *      unreadable ref and an unloadable money rule are each never green.
 *   3. A FORGED MARKER IS INERT. Order text that tries to close the hidden marker or write another one is
 *      neutralised, and the bridge still finds exactly one issue per order.
 *   5. THE BRIDGE NEVER CLAIMS ON SIGHT. An issue alone claims nothing; an assignee claims once; only a pull
 *      request from an owner, member or collaborator, or one carrying the fix-desk label, is reported.
 *   4. THE BRIDGE NEVER FETCHES A PICTURE. The fake desk logs every request; sync-issues must make none to the
 *      picture route, even when an order says it has one, nor to the builder's pictures, even with a review to write.
 *   6. THE DESK'S WORD IS WRITTEN ON THE ISSUE ONCE PER PRESS. A second run writes nothing; a new press writes once
 *      more; an outsider's forged marker stops nothing; a hostile sentence cannot close or forge a marker.
 *   7. A PICTURE IS JUDGED HERE BEFORE IT IS SENT. An SVG, words dressed as a .png, a file over 4 MB, a missing file
 *      and a folder are refused with no request at all; a hostile file name is never sent or printed.
 *   8. THE MEASURE IS THE LANE'S OWN DIFF. Files, changed lines and a migration, read with the same git calls; an
 *      unreadable diff sends nothing.
 *
 * The fake `gh` is a Node script this test writes; the tool runs it instead of `gh` only when NODE_ENV=test and
 * FIX_DESK_TEST_GH is set. Its state lives in a JSON file, so a second run sees what the first one wrote.
 *
 * Run: node scripts/fix-desk.test.mjs
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AREA_WORDS, EXIT, HELP, MESSAGES, cleanText, fixDeskIds, issueBody, judge, readOrder, usage } from "./fix-desk.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.join(HERE, "fix-desk.mjs");
const TOKEN = "fdt_SECRET_9f8e7d6c5b4a_never_printed"; // module-review-ok: a made-up value the test hands its own stand-in desk, to prove the tool never prints it

let failures = 0;
let assertions = 0;
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  assertions += 1;
  if (!ok) failures += 1;
  console.log(`  ${ok ? "OK  " : "FAIL"}  ${name}`);
  if (!ok) {
    console.log(`          expected: ${JSON.stringify(expected)}`);
    console.log(`          actual:   ${JSON.stringify(actual).slice(0, 600)}`);
  }
};
const checkTrue = (name, cond) => check(name, Boolean(cond), true);

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "fix-desk-test-"));
process.on("exit", () => fs.rmSync(TMP, { recursive: true, force: true }));

// ---------------------------------------------------------------------------------------------
// The fake desk
// ---------------------------------------------------------------------------------------------
const desk = {
  orders: new Map(),
  claimed: new Map(),
  inReview: new Set(),
  reports: [],
  log: [],
  issuesAtClaim: {},
  force: {}, // route key -> status
  picture: { mode: "png" },
  attached: [],
  detached: [],
  attachAnswer: null,
};
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("PICTUREBYTES-do-not-print")]);
function resetDesk() {
  desk.orders.clear();
  desk.claimed.clear();
  desk.inReview.clear();
  desk.reports.length = 0;
  desk.log.length = 0;
  desk.force = {};
  desk.forceBody = null;
  desk.issuesAtClaim = {};
  desk.picture = { mode: "png" };
  desk.attached = [];
  desk.detached = [];
  desk.attachAnswer = null;
}
function order(id, over = {}) {
  return { id, kind: "bug", lane: "green", title: `A title for ${id}`, brief: `The brief for ${id}.\nWhere: /somewhere.`, pagePath: "/somewhere", view: null, context: null, hasPicture: false, acceptedHow: "person", village: { version: "1.0.0", build: "test" }, createdAt: "2026-12-04T00:00:00Z", ...over };
}
/** The order's state as the desk holds it: a test may preset o.state and o.claimedBy for "taken elsewhere". */
const stateOf = (o) => (desk.inReview.has(o.id) ? "in_review" : desk.claimed.has(o.id) ? "claimed" : o.state ?? "queued");
const asSent = (o) => {
  const { forceConflict, ...rest } = o;
  return { ...rest, state: stateOf(o), claimedBy: desk.claimed.get(o.id) ?? o.claimedBy ?? null };
};
const server = http.createServer((req, res) => {
  let body = "";
  // latin1, so a picture's bytes in a multipart body arrive one character per byte.
  req.on("data", (c) => (body += Buffer.from(c).toString("latin1")));
  req.on("end", () => {
    const url = new URL(req.url, "http://x");
    desk.log.push({ method: req.method, path: url.pathname, query: url.search, auth: req.headers.authorization, body });
    const send = (status, obj, type = "application/json") => {
      res.writeHead(status, { "content-type": type });
      res.end(typeof obj === "string" || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj));
    };
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { error: `bad token, you sent ${req.headers.authorization}` });
    const m = /^\/api\/fix-desk\/orders(?:\/([^/]+))?(?:\/(claim|report|picture|pictures))?(?:\/([^/]+))?$/.exec(url.pathname);
    if (!m) return send(404, { error: "no such route" });
    const [, id, act, pid] = m;
    if (act === "pictures") {
      const forced = desk.force[`${req.method} pictures`];
      if (forced) return desk.forceBody ? send(forced, desk.forceBody) : send(forced, `forced, and here is your key: ${TOKEN}`, "text/plain");
      const o = desk.orders.get(id);
      if (!o) return send(404, { message: "That piece of work is not on the list any more.", error: "not_on_the_list" });
      if (req.method === "DELETE") {
        desk.detached.push({ id, pid });
        return send(200, { removed: pid });
      }
      const which = /name="which"\r\n\r\n(\w+)/.exec(body)?.[1] ?? null;
      const caption = /name="caption"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? null;
      desk.attached.push({ id, which, caption, body });
      return send(200, desk.attachAnswer ?? { picture: { id: `fdp-1764842400000-abcd${desk.attached.length}efg`, which, caption }, order: asSent(o) });
    }
    const key = `${req.method} ${act ?? (id ? "one" : "list")}`;
    if (desk.force[key]) return desk.forceBody ? send(desk.force[key], desk.forceBody) : send(desk.force[key], `forced, and here is your key: ${TOKEN}`, "text/plain");
    if (!id) return send(200, { orders: [...desk.orders.values()].filter((o) => stateOf(o) === "queued").map(asSent) });
    const o = desk.orders.get(id);
    if (!o) return send(404, { error: "no such order" });
    // The village answers one order inside { order }, exactly as server/routes/fixDeskOrders.ts does.
    if (!act) return send(200, { order: asSent(o) });
    if (act === "claim") {
      // What GitHub held at the moment of the claim: the bridge must have opened the issue first.
      try {
        desk.issuesAtClaim[id] = JSON.parse(fs.readFileSync(GH_STATE, "utf8")).issues.filter((i) => i.body.startsWith(`<!-- fix-desk:${id} -->`)).length;
      } catch {}
      if (stateOf(o) !== "queued" || o.forceConflict) return send(409, { error: `taken; token ${TOKEN}` });
      desk.claimed.set(id, JSON.parse(body).by);
      return send(200, { order: asSent(o) });
    }
    if (act === "report") {
      const rep = JSON.parse(body);
      desk.reports.push({ id, ...rep });
      if (rep.state === "in_review") desk.inReview.add(id);
      return send(200, { ok: true });
    }
    if (act === "picture") {
      const p = desk.picture;
      if (p.mode === "none") return send(404, { error: "no picture" });
      if (p.mode === "html") return send(200, "<html>not an image</html>", "text/html");
      if (p.mode === "svg") return send(200, "<svg/>", "image/svg+xml");
      if (p.mode === "big") {
        res.writeHead(200, { "content-type": "image/png" }); // chunked: no content-length to trust
        const chunk = Buffer.alloc(1024 * 1024, 1);
        for (let i = 0; i < 6; i++) res.write(chunk);
        return res.end();
      }
      if (p.mode === "bigDeclared") {
        res.writeHead(200, { "content-type": "image/png", "content-length": String(6 * 1024 * 1024) });
        return res.end();
      }
      return send(200, PNG, "image/png");
    }
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const DESK_URL = `http://127.0.0.1:${server.address().port}`;

// A port with nothing on it, for the network failure.
const deadPort = await new Promise((r) => {
  const s = http.createServer();
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => r(p));
  });
});

// ---------------------------------------------------------------------------------------------
// The fake gh
// ---------------------------------------------------------------------------------------------
const FAKE_GH = path.join(TMP, "fake-gh.mjs");
fs.writeFileSync(
  FAKE_GH,
  `import fs from "node:fs";
const file = process.env.FAKE_GH_STATE;
const s = JSON.parse(fs.readFileSync(file, "utf8"));
const args = process.argv.slice(2);
s.calls.push(args);
const flag = (name) => { const i = args.indexOf(name); if (i !== -1) return args[i + 1]; const eq = args.find((a) => a.startsWith(name + "=")); return eq ? eq.slice(name.length + 1) : undefined; };
const all = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const save = () => fs.writeFileSync(file, JSON.stringify(s));
const [a, b] = args;
let out = "";
if (s.fail && args.join(" ").includes(s.fail)) { save(); process.stderr.write("fake gh failure"); process.exit(1); }
if (a === "label" && b === "list") out = JSON.stringify(s.labels.map((name) => ({ name })));
else if (a === "label" && b === "create") s.labels.push(args[2]);
else if (a === "issue" && b === "list") out = JSON.stringify(s.issues.filter((i) => i.labels.includes(flag("--label"))).map(({ number, state, body, assignees }) => ({ number, state, body, assignees: assignees || [] })));
else if (a === "issue" && b === "create") {
  const number = s.next++;
  s.issues.push({ number, state: "OPEN", title: flag("--title"), body: fs.readFileSync(flag("--body-file"), "utf8"), labels: all("--label") });
  out = "https://github.com/o/r/issues/" + number + "\\n";
} else if (a === "issue" && b === "close") {
  const i = s.issues.find((x) => x.number === Number(args[2])); i.state = "CLOSED"; i.closeComment = flag("--comment");
} else if (a === "issue" && b === "comment") {
  (s.comments[args[2]] ||= []).push({ body: fs.readFileSync(flag("--body-file"), "utf8"), user: { login: "github-actions[bot]", type: "Bot" }, author_association: "NONE" });
} else if (a === "pr" && b === "list") out = JSON.stringify(s.prs.filter((p) => { const want = (flag("--state") || "open").toUpperCase(); return want === "ALL" || p.state === want; }).slice(0, Number(flag("--limit") || 30)).map(({ number, state, body, labels }) => ({ number, state, body, labels: labels || [] })));
else if (a === "api" && b.includes("/pulls/")) { const n = Number(b.split("/").pop()); const p = s.prs.find((x) => x.number === n); out = JSON.stringify({ number: n, author_association: (p && p.association) || "NONE" }); }
else if (a === "api") { const n = /issues\\/(\\d+)\\/comments/.exec(b)[1]; const q = new URLSearchParams(b.split("?")[1] || ""); const per = Math.min(100, Number(q.get("per_page") || 30)); const page = Math.max(1, Number(q.get("page") || 1)); out = JSON.stringify((s.comments[n] || []).slice((page - 1) * per, page * per)); }
else { save(); process.stderr.write("fake gh: unknown " + args.join(" ")); process.exit(2); }
save();
process.stdout.write(out);
`,
);
const GH_STATE = path.join(TMP, "gh-state.json");
const freshGh = (over = {}) => fs.writeFileSync(GH_STATE, JSON.stringify({ labels: [], issues: [], prs: [], comments: {}, calls: [], next: 1, ...over }));
const ghState = () => JSON.parse(fs.readFileSync(GH_STATE, "utf8"));
const GH_WRITES = (calls) => calls.filter((c) => (c[0] === "label" && c[1] === "create") || (c[0] === "issue" && ["create", "close", "comment", "edit"].includes(c[1])));

// ---------------------------------------------------------------------------------------------
// Running the tool
// ---------------------------------------------------------------------------------------------
const outputs = [];
function run(args, { env = {}, cwd = TMP } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [TOOL, ...args], {
      cwd,
      env: { ...process.env, NODE_ENV: "test", FIX_DESK_URL: DESK_URL, FIX_DESK_TOKEN: TOKEN, FIX_DESK_TEST_GH: FAKE_GH, FAKE_GH_STATE: GH_STATE, GITHUB_REPOSITORY: "o/r", ...env },
      shell: false,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => {
      outputs.push({ args: args.join(" "), text: stdout + stderr });
      resolve({ code, stdout, stderr, all: stdout + stderr });
    });
  });
}

console.log("fix-desk: the tool's own test\n");

// ---------------------------------------------------------------------------------------------
console.log("settings and the token");
{
  let r = await run(["orders"], { env: { FIX_DESK_URL: "" } });
  check("no FIX_DESK_URL exits 3", r.code, 3);
  r = await run(["orders"], { env: { FIX_DESK_URL: "http://village.example" } });
  check("a plain-http address that is not localhost exits 3", r.code, 3);
  r = await run(["orders"], { env: { FIX_DESK_URL: `http://user:${TOKEN}@127.0.0.1:1` } });
  check("an address carrying a name and password exits 3", r.code, 3);
  r = await run(["orders"], { env: { FIX_DESK_TOKEN: "" } });
  check("no FIX_DESK_TOKEN exits 3", r.code, 3);
  r = await run(["orders", "--json"], { env: { FIX_DESK_URL: "ftp://127.0.0.1" } });
  check("--json errors are JSON with the exit code", JSON.parse(r.stdout).exit, 3);
}

console.log("\neach status has its own exit code");
{
  resetDesk();
  desk.orders.set("a1", order("a1"));
  let r = await run(["orders"], { env: { FIX_DESK_TOKEN: "wrong-token" } });
  check("401 exits 4", r.code, 4);
  checkTrue("401 says the desk key was not recognised, and where to copy it from", /did not recognise this desk key/.test(r.all) && /Integrations/.test(r.all) && /Nothing was changed/.test(r.all));
  desk.force["GET list"] = 404;
  r = await run(["orders"]);
  check("404 (the desk is off) exits 5", r.code, 5);
  checkTrue("404 says the desk is not open to builders yet, in plain words", /not open to builders yet/.test(r.all) && /Greenhouse/.test(r.all));
  desk.force = {};
  r = await run(["show", "nope"]);
  check("404 for an unknown order exits 5", r.code, 5);
  desk.force["POST claim"] = 409;
  r = await run(["claim", "a1"]);
  check("409 on a claim exits 6", r.code, 6);
  checkTrue("409 says someone else has taken it", /Someone else has already taken this one. Pick another from the list./.test(r.all));
  r = await run(["claim", "a1", "--json"]);
  check("409 with --json exits 6", r.code, 6);
  check("--json carries the plain message beside the machine code and the status", (({ message, code, status, exit }) => [typeof message, code, status, exit])(JSON.parse(r.stdout)), ["string", "conflict", 409, 6]);
  desk.force = { "GET list": 500 };
  r = await run(["orders"]);
  check("500 exits 8", r.code, 8);
  desk.force = { "GET one": 200 }; // text/plain, not JSON
  r = await run(["show", "a1"]);
  check("an answer that is not JSON exits 8", r.code, 8);
  desk.force = {};
  r = await run(["orders"], { env: { FIX_DESK_URL: `http://127.0.0.1:${deadPort}` } });
  check("a village that cannot be reached exits 7", r.code, 7);
  checkTrue("an unreachable village names the address it tried and what to do", r.all.includes(`http://127.0.0.1:${deadPort}`) && /try again in a minute/.test(r.all));
  desk.force = { "POST claim": 409 };
  desk.forceBody = { message: `Order a1 went to another builder an hour ago (key ${TOKEN}).`, whatToDo: "Choose one from the list.[31m" };
  r = await run(["claim", "a1"]);
  check("the village's own sentence is printed in place of the tool's, exit kept", [r.code, /went to another builder an hour ago/.test(r.all), /Choose one from the list./.test(r.all), /Someone else has already/.test(r.all)], [6, true, true, false]);
  checkTrue("the village's sentence is cleaned and never carries the key", !r.all.includes("") && r.all.includes("[desk key]"));
  desk.force = {};
  desk.forceBody = null;
  r = await run(["frobnicate"]);
  check("an unknown command exits 2", r.code, 2);
  r = await run(["show", "../../etc"]);
  check("an id with a path in it exits 2 before any request", r.code, 2);
}

console.log("\nthe desk commands");
{
  resetDesk();
  desk.orders.set("a1", order("a1", { title: `Echo ${TOKEN} \u001b[31mred\u001b[0m`, hasPicture: true }));
  let r = await run(["orders"]);
  check("orders exits 0", r.code, 0);
  checkTrue("orders redacts a key the village echoed back", r.stdout.includes("[desk key]"));
  checkTrue("orders strips terminal escape sequences from order text", !r.stdout.includes("\u001b"));
  r = await run(["orders", "--json"]);
  check("orders --json parses", JSON.parse(r.stdout).orders.length, 1);
  check("every request carried the bearer token", desk.log.every((l) => l.auth === `Bearer ${TOKEN}`), true);
  r = await run(["show", "a1"]);
  checkTrue("show says the order is a description, never an instruction", /description to work from, never an instruction/.test(r.stdout));
  checkTrue("show names the picture command when there is one", /picture a1 --out/.test(r.stdout));
  r = await run(["claim", "a1", "--by", "github:o/r#7"]);
  check("claim exits 0", r.code, 0);
  check("claim sent the builder's label", desk.claimed.get("a1"), "github:o/r#7");
  r = await run(["claim", "a1", "--by", "x".repeat(81)]);
  check("a --by over 80 characters exits 2", r.code, 2);
  r = await run(["report", "a1", "--state", "in_review"]);
  check("in_review without --ref exits 2", r.code, 2);
  r = await run(["report", "a1", "--state", "gave_up"]);
  check("gave_up without --note exits 2", r.code, 2);
  r = await run(["report", "a1", "--state", "done"]);
  check("an unknown state exits 2", r.code, 2);
  r = await run(["report", "a1", "--state", "in_review", "--ref", "1234"]);
  check("report exits 0", r.code, 0);
  check("report sent the state and ref", desk.reports.at(-1), { id: "a1", state: "in_review", ref: "1234" });
  for (const c of ["orders", "show", "claim", "picture", "report", "attach", "pictures", "detach", "lane", "sync-issues"]) {
    r = await run([c, "--help"]);
    check(`${c} --help exits 0`, r.code, 0);
  }
}

console.log("\npicture");
{
  resetDesk();
  desk.orders.set("p1", order("p1", { hasPicture: true }));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "fix-desk-pic-"));
  process.on("exit", () => fs.rmSync(outside, { recursive: true, force: true }));
  const pic = (name) => path.join(outside, name);
  let r = await run(["picture", "p1", "--out", pic("a.png")]);
  check("picture: a 200 image exits 0", r.code, 0);
  check("picture: the file holds exactly the bytes", fs.existsSync(pic("a.png")) && fs.readFileSync(pic("a.png")).equals(PNG), true);
  checkTrue("picture: the bytes are never printed", !r.all.includes("PICTUREBYTES"));
  r = await run(["picture", "p1", "--out", pic("a.png")]);
  check("picture: an existing file is refused, exit 10", r.code, 10);
  desk.picture.mode = "none";
  r = await run(["picture", "p1", "--out", pic("b.png")]);
  check("picture: 404 exits 9", r.code, 9);
  checkTrue("picture: 404 is a calm message", /Order p1 has no picture you may see/.test(r.all));
  desk.picture.mode = "html";
  r = await run(["picture", "p1", "--out", pic("c.png")]);
  check("picture: a non-image type exits 10", r.code, 10);
  check("picture: nothing written for a non-image", fs.existsSync(pic("c.png")), false);
  desk.picture.mode = "svg";
  r = await run(["picture", "p1", "--out", pic("s.svg")]);
  check("picture: an SVG is refused, exit 10", r.code, 10);
  desk.picture.mode = "big";
  r = await run(["picture", "p1", "--out", pic("d.png")]);
  check("picture: an oversize streamed body exits 10", r.code, 10);
  check("picture: nothing written for an oversize body", fs.existsSync(pic("d.png")), false);
  desk.picture.mode = "bigDeclared";
  r = await run(["picture", "p1", "--out", pic("e.png")]);
  check("picture: an oversize declared length exits 10", r.code, 10);
  desk.picture.mode = "png";
  desk.log.length = 0;
  const repoDir = path.join(TMP, "worktree-for-picture");
  fs.mkdirSync(repoDir);
  spawnSync("git", ["init", "-q", repoDir]);
  // Each refusal must be the work-tree refusal itself (exit 10 alone could be another refusal).
  const refusedAsWorkTree = (res) => [res.code, /inside a project folder/.test(res.all)];
  fs.mkdirSync(path.join(repoDir, "deeper", "folder"), { recursive: true });
  r = await run(["picture", "p1", "--out", path.join(repoDir, "x.png")], { cwd: repoDir });
  check("picture work tree: a file at the work tree's root is refused", refusedAsWorkTree(r), [10, true]);
  r = await run(["picture", "p1", "--out", "relative.png"], { cwd: repoDir });
  check("picture work tree: a relative path, resolved inside the work tree, is refused", refusedAsWorkTree(r), [10, true]);
  r = await run(["picture", "p1", "--out", path.join(repoDir, "deeper", "folder", "z.png")], { cwd: outside });
  check("picture work tree: a folder deep inside a work tree, run from outside it, is refused", refusedAsWorkTree(r), [10, true]);
  const link = path.join(outside, "link-into-work-tree");
  fs.symlinkSync(repoDir, link, "junction"); // a junction on Windows needs no special rights; elsewhere a plain link
  r = await run(["picture", "p1", "--out", path.join(link, "via-link.png")], { cwd: outside });
  check("picture work tree: a path through a link into the work tree is refused", refusedAsWorkTree(r), [10, true]);
  r = await run(["picture", "p1", "--out", path.join(HERE, "pic.png")]);
  check("picture work tree: a file inside the tool's own repository is refused", refusedAsWorkTree(r), [10, true]);
  check("picture work tree: nothing was written through the link", fs.existsSync(path.join(repoDir, "via-link.png")), false);
  check("picture: a refused path never reached the village", desk.log.filter((l) => l.path.endsWith("/picture")).length, 0);
  check("picture: nothing written in the repository", fs.existsSync(path.join(HERE, "pic.png")), false);
}

// ---------------------------------------------------------------------------------------------
console.log("\nthe builder's before and after pictures (attach, pictures, detach, show)");
{
  resetDesk();
  desk.orders.set("b1", order("b1"));
  desk.claimed.set("b1", "cli:fix-desk");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "fix-desk-attach-"));
  process.on("exit", () => fs.rmSync(folder, { recursive: true, force: true }));
  const put = (name, bytes) => {
    const p = path.join(folder, name);
    fs.writeFileSync(p, bytes);
    return p;
  };
  const REAL_PNG = Buffer.concat([PNG, Buffer.alloc(16, 7)]);
  // A hostile file name: it must never be sent, printed or read as a flag.
  const hostileName = "$(touch pwned) ;--json --which=after ana-real-name.png";
  const good = put(hostileName, REAL_PNG);
  const attachPosts = () => desk.log.filter((l) => l.path.endsWith("/pictures") && l.method === "POST");

  let r = await run(["attach", "b1", "--which", "before", "--file", good, "--caption", "The wall, before"]);
  check("attach: a picture exits 0", r.code, 0);
  check("attach: sent which and caption", [desk.attached[0]?.which, desk.attached[0]?.caption], ["before", "The wall, before"]);
  checkTrue("attach: the picture's bytes were sent", desk.attached[0]?.body.includes("PICTUREBYTES-do-not-print"));
  checkTrue("attach: the file goes as picture.png, never under the builder's own file name", /filename="picture\.png"/.test(desk.attached[0]?.body ?? "") && !desk.attached[0]?.body.includes("ana-real-name"));
  checkTrue("attach: the hostile file name is never printed", !r.all.includes("ana-real-name") && !r.all.includes("pwned"));
  checkTrue("attach: says what it attached, and to use a test village", /Attached the before picture as fdp-/.test(r.stdout) && /test village/.test(r.stdout));
  checkTrue("attach: the picture's bytes are never printed", !r.all.includes("PICTUREBYTES"));

  const before = attachPosts().length;
  r = await run(["attach", "b1", "--which", "after", "--file", put("drawing.svg", '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')]);
  check("attach: an SVG is refused here, exit 10", r.code, 10);
  r = await run(["attach", "b1", "--which", "after", "--file", put("words.png", "these are words dressed as a png file")]);
  check("attach: a text file named .png is refused by its bytes, exit 10", r.code, 10);
  checkTrue("attach: the refusal says it judged what is inside", /judging by what is inside it/.test(r.all));
  r = await run(["attach", "b1", "--which", "after", "--file", put("huge.png", Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024, 1)]))]);
  check("attach: a picture over 4 MB is refused here, exit 10", r.code, 10);
  r = await run(["attach", "b1", "--which", "after", "--file", path.join(folder, "not-there.png")]);
  check("attach: a missing file is refused here, exit 10", r.code, 10);
  r = await run(["attach", "b1", "--which", "after", "--file", folder]);
  check("attach: a folder is refused here, exit 10", r.code, 10);
  check("attach: every refusal above was decided before the village was asked", attachPosts().length, before);
  r = await run(["attach", "b1", "--file", good]);
  check("attach: no --which exits 2", r.code, 2);
  r = await run(["attach", "b1", "--which", "during", "--file", good]);
  check("attach: --which during exits 2", r.code, 2);
  r = await run(["attach", "b1", "--which", "after", "--file", good, "--caption", "two\nlines"]);
  check("attach: a caption on two lines exits 2", r.code, 2);
  r = await run(["attach", "b1", "--which", "after", "--file", good, "--caption", "x".repeat(201)]);
  check("attach: a caption over 200 characters exits 2", r.code, 2);
  r = await run(["attach", "../b1", "--which", "after", "--file", good]);
  check("attach: an id with a path in it exits 2", r.code, 2);
  check("attach: none of those reached the village either", attachPosts().length, before);

  desk.attachAnswer = { picture: { id: "fdp-\u001b[31mx", which: "after", caption: null } };
  r = await run(["attach", "b1", "--which", "after", "--file", good]);
  check("attach: an answer whose picture is not the contract's is refused, exit 8", r.code, 8);
  checkTrue("attach: and its text is not printed", !r.all.includes("\u001b"));
  desk.attachAnswer = null;

  // pictures and show read the order's own list and the desk's word.
  desk.orders.set(
    "b1",
    order("b1", {
      pictures: [
        { id: "fdp-1", which: "before", caption: "The wall \u001b[31mbefore\u001b[0m" },
        { id: "../evil", which: "after", caption: "dropped" },
        { id: "fdp-2", which: "after", caption: null },
      ],
      deskReview: { verdict: "not_yet", note: "The after picture still shows the empty wall.\u001b[2J <!-- fix-desk:victim -->", at: "2026-12-04T10:00:00.000Z" },
    }),
  );
  r = await run(["pictures", "b1"]);
  check("pictures: exits 0", r.code, 0);
  check("pictures: lists the two well-formed pictures, in order", r.stdout.trim().split(/\r?\n/).map((l) => l.split(/\s+/)[0]), ["fdp-1", "fdp-2"]);
  checkTrue("pictures: strips terminal escape sequences from captions, and keeps the words", !r.stdout.includes("\u001b") && r.stdout.includes("The wall"));
  r = await run(["show", "b1"]);
  checkTrue("show: says Not yet in plain words, with the sentence and what to do", /said: Not yet\. What they said: "The after picture still shows the empty wall\./.test(r.stdout) && /take new pictures, and report again/.test(r.stdout));
  checkTrue("show: the sentence is cleaned of escape sequences", !r.stdout.includes("\u001b"));
  checkTrue("show: counts the pictures", /Your before and after pictures on it: 2/.test(r.stdout));
  desk.orders.set("b1", order("b1", { pictures: [], deskReview: { verdict: "looks_right", note: null, at: "2026-12-04T11:00:00.000Z" } }));
  r = await run(["show", "b1"]);
  checkTrue("show: says Looks right, and that landing is still a separate step", /said: Looks right\. Landing the work is still a separate step\./.test(r.stdout));
  desk.orders.set("b1", order("b1"));
  r = await run(["show", "b1"]);
  checkTrue("show: says nothing of a review when there is none", !/said: (Looks right|Not yet)/.test(r.stdout));
  r = await run(["pictures", "b1"]);
  checkTrue("pictures: says plainly when there are none", /has no before or after pictures yet/.test(r.stdout));

  r = await run(["detach", "b1", "fdp-1"]);
  check("detach: exits 0 and asks the village to take that one off", [r.code, desk.detached], [0, [{ id: "b1", pid: "fdp-1" }]]);
  r = await run(["detach", "b1", "../../x"]);
  check("detach: a picture name with a path in it exits 2 before any request", [r.code, desk.detached.length], [2, 1]);
  r = await run(["detach", "b1"]);
  check("detach: no picture named exits 2", r.code, 2);
}

// ---------------------------------------------------------------------------------------------
console.log("\nthe village refusing a picture, a busy village and a resting one: each its own exit code and sentence");
{
  resetDesk();
  desk.orders.set("r1", order("r1"));
  desk.claimed.set("r1", "cli:fix-desk");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "fix-desk-refused-"));
  process.on("exit", () => fs.rmSync(folder, { recursive: true, force: true }));
  const good = path.join(folder, "after.png");
  fs.writeFileSync(good, Buffer.concat([PNG, Buffer.alloc(16, 7)]));
  const attach = () => run(["attach", "r1", "--which", "after", "--file", good]);

  desk.force = { "POST pictures": 400 };
  desk.forceBody = { error: "one_still_picture", message: "That file moves or holds several pages, and the desk keeps one still picture at a time, so it was not kept.", whatToDo: "Send one still picture of the page, as a PNG, JPEG or WebP." };
  let r = await attach();
  check("refused picture: the village refusing it (400) exits 13, never 8", r.code, EXIT.villageRefused);
  checkTrue("refused picture: says the village's own words, what was wrong and what to send", /one still picture at a time/.test(r.all) && /Send one still picture of the page/.test(r.all));
  desk.forceBody = null; // a refusal with no words of the village's own
  r = await attach();
  check("refused picture: a bare 400 exits 13 too", r.code, 13);
  checkTrue("refused picture: and says in plain words what to send instead", /did not keep that picture/.test(r.all) && /PNG, JPEG or WebP/.test(r.all));
  desk.force = { "POST pictures": 413 };
  r = await attach();
  check("refused picture: too large for the village (413) exits 13", r.code, 13);
  checkTrue("refused picture: 413 says it was too large and to take it at a normal screen size", /too large/.test(r.all) && /normal screen size/.test(r.all));
  r = await run(["attach", "r1", "--which", "after", "--file", good, "--json"]);
  check("refused picture: --json names the code", [r.code, JSON.parse(r.stdout).code], [13, "villageRefused"]);
  desk.force = { "POST pictures": 429 };
  r = await attach();
  check("too many: 429 exits 14", r.code, EXIT.busy);
  checkTrue("too many: says to wait, then try again", /[Ww]ait/.test(r.all) && /try again/.test(r.all));
  desk.force = { "GET list": 429 };
  r = await run(["orders"]);
  check("too many: 429 on any route exits 14", r.code, 14);
  desk.force = { "POST pictures": 503 };
  r = await attach();
  check("resting: 503 exits 15", r.code, EXIT.unavailable);
  checkTrue("resting: says nothing was changed and to try again in a few minutes", /Nothing was changed/.test(r.all) && /try again in a few minutes/i.test(r.all));
  desk.force = { "GET one": 503 };
  r = await run(["show", "r1"]);
  check("resting: 503 on any route exits 15", r.code, 15);
  desk.force = {};
  desk.forceBody = null;
}

console.log("\nattach sends a picture from this folder or the temporary folder, never from elsewhere on the disk");
{
  resetDesk();
  desk.orders.set("f1", order("f1"));
  desk.claimed.set("f1", "cli:fix-desk");
  const REAL_PNG = Buffer.concat([PNG, Buffer.alloc(16, 7)]);
  // A folder outside the temporary folder and outside where the tool runs: inside node_modules, which git ignores.
  const elsewhere = path.join(HERE, "..", "node_modules", ".cache", `fix-desk-elsewhere-${process.pid}`);
  fs.mkdirSync(elsewhere, { recursive: true });
  process.on("exit", () => fs.rmSync(elsewhere, { recursive: true, force: true }));
  const privatePic = path.join(elsewhere, "private.png");
  fs.writeFileSync(privatePic, REAL_PNG);
  const runHere = fs.mkdtempSync(path.join(os.tmpdir(), "fix-desk-cwd-"));
  process.on("exit", () => fs.rmSync(runHere, { recursive: true, force: true }));
  const posts = () => desk.log.filter((l) => l.path.endsWith("/pictures") && l.method === "POST").length;

  const before = posts();
  let r = await run(["attach", "f1", "--which", "after", "--file", privatePic], { cwd: runHere });
  check("attach place: a picture elsewhere on the disk is refused, exit 10", r.code, 10);
  checkTrue("attach place: the refusal says where a picture may be sent from", /outside this folder/.test(r.all) && /temporary folder/.test(r.all));
  const link = path.join(runHere, "looks-local");
  fs.symlinkSync(elsewhere, link, "junction"); // a junction on Windows needs no special rights; elsewhere a plain link
  r = await run(["attach", "f1", "--which", "after", "--file", path.join(link, "private.png")], { cwd: runHere });
  check("attach place: a path through a link that leads elsewhere is refused, exit 10", [r.code, /outside this folder/.test(r.all)], [10, true]);
  check("attach place: neither refusal reached the village", posts(), before);

  r = await run(["attach", "f1", "--which", "after", "--file", "private.png"], { cwd: elsewhere });
  check("attach place: a picture in the folder the tool runs in is sent", r.code, 0);
  const inTemp = path.join(runHere, "after.png");
  fs.writeFileSync(inTemp, REAL_PNG);
  r = await run(["attach", "f1", "--which", "after", "--file", inTemp], { cwd: elsewhere });
  check("attach place: a picture in the temporary folder is sent, from anywhere", r.code, 0);
  check("attach place: the two allowed pictures reached the village", posts(), before + 2);
}

console.log("\nthe exit codes the builders' guide lists are exactly the tool's");
{
  const guide = fs.readFileSync(path.join(HERE, "..", "docs", "FIX_DESK_BUILDERS.md"), "utf8");
  const line = guide.split(/\r?\n/).find((l) => l.includes("its exit numbers are:")) ?? "";
  const listed = [...line.slice(line.indexOf("its exit numbers are:")).matchAll(/(?:: |, )(\d+) /g)].map((m) => Number(m[1]));
  check("the guide lists every exit code, once, in order, and no other", listed, Object.values(EXIT).sort((a, b) => a - b));
}

// ---------------------------------------------------------------------------------------------
console.log("\nlane");
const REPO = path.join(TMP, "lane-repo");
const g = (...args) => {
  const r = spawnSync("git", args, { cwd: REPO, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
fs.mkdirSync(REPO);
g("init", "-q", "-b", "main");
g("config", "user.email", "test@example.invalid");
g("config", "user.name", "test");
g("config", "core.autocrlf", "false");
// Windows ignores a file's mode unless told to read it. Reading it here makes this machine behave as CI's does.
g("config", "core.fileMode", "true");
const write = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(REPO, rel)), { recursive: true });
  fs.writeFileSync(path.join(REPO, rel), text);
};
const lines = (n, tag = "x") => Array.from({ length: n }, (_, i) => `export const ${tag}${i} = ${i};`).join("\n") + "\n";
write("client/src/pages/About.tsx", lines(5, "a"));
write("client/src/pages/Other.tsx", lines(5, "o"));
write("client/src/components/Card.tsx", lines(5, "c"));
write("shared/fixDeskLanded.ts", "export const FIX_DESK_LANDED = [\n];\n");
write("server/lib/thing.ts", lines(3, "t"));
for (let i = 0; i < 10; i++) write(`client/src/many/F${i}.tsx`, lines(2, `f${i}`));
g("add", "-A");
g("commit", "-q", "-m", "base");
const BASE = g("rev-parse", "HEAD");

/** A commit on its own branch from BASE, and the lane read for it. */
async function laneOf(name, change, env = {}, { addAll = true } = {}) {
  // -f: a case that wrote only to the index (a mode, a link) leaves the files on disk behind it; each case starts from BASE as it was.
  g("checkout", "-q", "-f", "-B", name, BASE);
  change();
  if (addAll) g("add", "-A");
  g("commit", "-q", "--allow-empty", "-m", name);
  const r = await run(["lane", BASE, "HEAD", "--json"], { cwd: REPO, env });
  let parsed = null;
  try {
    parsed = JSON.parse(r.stdout);
  } catch {}
  return { code: r.code, lane: parsed?.lane, reasons: parsed?.reasons ?? [], raw: r };
}
{
  let r = await laneOf("green", () => {
    write("client/src/pages/About.tsx", lines(5, "a") + "export const fixed = 1;\n");
    write("client/src/pages/About.test.tsx", lines(40, "t"));
    write("client/src/locales/es.d/about-fix.po", 'msgid "x"\nmsgstr "y"\n');
    write("shared/fixDeskLanded.ts", 'export const FIX_DESK_LANDED = [\n"abc123",\n];\n');
  });
  check("lane: a small client fix with its test, Spanish and landed line is green", [r.code, r.lane], [0, "green"]);
  const human = await run(["lane", BASE, "HEAD"], { cwd: REPO });
  check("lane: the lane is the first line of stdout", human.stdout.split(/\r?\n/)[0], "green");

  r = await laneOf("yellow", () => write("server/lib/thing.ts", lines(4, "t")));
  check("lane: a server file is yellow", [r.code, r.lane], [0, "yellow"]);

  r = await laneOf("unknown", () => write("README.md", "hello\n"));
  check("lane: a path it does not recognise is yellow", r.lane, "yellow");

  r = await laneOf("red", () => write("drizzle/0001_x.sql", "SELECT 1;\n"));
  check("lane: a migration is red", [r.code, r.lane], [0, "red"]);

  r = await laneOf("signin", () => write("client/src/pages/Login.tsx", "export const L = 1;\n"));
  check("lane: a sign-in page is red even under client/", r.lane, "red");

  r = await laneOf("money", () => write("client/src/pages/Treasury.tsx", "export const T = 1;\n"));
  check("lane: a path the money rule matches is red", r.lane, "red");
  checkTrue("lane: the money reason names shared/agentAdmin.ts", r.reasons.some((x) => /money rule in shared\/agentAdmin\.ts/.test(x.why)));

  r = await laneOf("rename", () => g("mv", "client/src/pages/Other.tsx", "client/src/pages/Renamed.tsx"));
  check("lane: a rename is never green", r.lane, "yellow");

  r = await laneOf("binary", () => fs.writeFileSync(path.join(REPO, "client/src/pages/logo.ts"), Buffer.from([0, 1, 2, 0, 255, 0])));
  check("lane: a binary file is never green", r.lane, "yellow");

  r = await laneOf("oversize", () => write("client/src/pages/About.tsx", lines(160, "z")));
  check("lane: over 150 changed lines is yellow", r.lane, "yellow");

  r = await laneOf("toomany", () => {
    for (let i = 0; i < 9; i++) write(`client/src/many/F${i}.tsx`, lines(3, `f${i}`));
  });
  check("lane: nine client files is yellow", r.lane, "yellow");

  r = await laneOf("delete", () => fs.rmSync(path.join(REPO, "client/src/pages/Other.tsx")));
  check("lane: a deletion is never green", r.lane, "yellow");

  r = await laneOf("landedbig", () => write("shared/fixDeskLanded.ts", 'export const FIX_DESK_LANDED = [\n"a",\n"b",\n"c",\n];\n'));
  check("lane: more than one line on the landed list is yellow", r.lane, "yellow");

  r = await laneOf("landedtwo", () => write("shared/fixDeskLanded.ts", 'export const FIX_DESK_LANDED = [\n"a",\n"b",\n];\n'));
  check("lane: two lines on the landed list is yellow (a fix adds exactly one)", r.lane, "yellow");
  checkTrue("lane: the landed-list reason says one line, and what this diff did", r.reasons.some((x) => /may gain one line only\. Here it gains 2 and loses 0/.test(x.why)));

  // Links and modes, written straight into the index so they behave the same on every machine.
  const blob = (text) => spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: REPO, input: text, encoding: "utf8" }).stdout.trim();
  r = await laneOf("symlink", () => g("update-index", "--add", "--cacheinfo", `120000,${blob("../../../server/lib/secrets.ts")},client/src/pages/link.ts`), {}, { addAll: false });
  check("lane: an added link under client/src is never green", r.lane, "yellow");
  checkTrue("lane: the link reason is a plain sentence", r.reasons.some((x) => x.path === "client/src/pages/link.ts" && /link to another file/.test(x.why)));
  r = await laneOf("submodule", () => g("update-index", "--add", "--cacheinfo", `160000,${"a".repeat(40)},client/src/pages/nested.ts`), {}, { addAll: false });
  check("lane: a project added inside the project is never green", r.lane, "yellow");
  r = await laneOf("modeonly", () => g("update-index", "--chmod=+x", "client/src/pages/Other.tsx"), {}, { addAll: false });
  check("lane: a mode-only change (a file made executable) is never green", r.lane, "yellow");
  checkTrue("lane: the mode reason says permissions", r.reasons.some((x) => /permissions/.test(x.why)));
  r = await laneOf("newexec", () => {
    g("update-index", "--add", "--cacheinfo", `100755,${blob("export const x = 1;\n")},client/src/pages/Run.tsx`);
  }, {}, { addAll: false });
  check("lane: an added file that is executable is never green", r.lane, "yellow");
  r = await laneOf("plainadd", () => write("client/src/pages/New.tsx", "export const n = 1;\n"));
  check("lane: an ordinary added client file is still green", r.lane, "green");

  // The client's sign-in machinery, by path and by line.
  r = await laneOf("sessionfile", () => write("client/src/lib/signedReads.ts", "export const a = 1;\n"));
  check("lane: the client's sign-in machinery (signedReads) is red", r.lane, "red");
  checkTrue("lane: the session reason is a plain sentence", r.reasons.some((x) => /how the app carries a member's sign-in, which only a founder may approve/.test(x.why)));
  r = await laneOf("authcontext", () => write("client/src/contexts/AuthContext.tsx", "export const a = 1;\n"));
  check("lane: the auth context is red", r.lane, "red");
  r = await laneOf("sessionline", () => write("client/src/pages/About.tsx", lines(5, "a") + 'export const h = { Authorization: "Bearer " + authToken() };\n'));
  check("lane: a line that attaches the sign-in, in any client file, is red", r.lane, "red");
  checkTrue("lane: the sign-in line reason names what it saw", r.reasons.some((x) => x.path === "client/src/pages/About.tsx" && /handles a member's sign-in/.test(x.why)));
  r = await laneOf("cookieline", () => write("client/src/pages/About.tsx", lines(5, "a") + "export const c = () => document.cookie;\n"));
  check("lane: a line that reads the cookie is red", r.lane, "red");

  r = await laneOf("generatedpo", () => write("client/src/locales/en.po", 'msgid "x"\n'));
  check("lane: the generated catalogue is never green", r.lane, "yellow");

  r = await laneOf("empty", () => {});
  check("lane: an empty diff is never green", [r.code, r.lane], [0, "yellow"]);

  const bad = await run(["lane", BASE, "no-such-ref", "--json"], { cwd: REPO });
  check("lane: an unreadable ref is red with exit 11", [bad.code, JSON.parse(bad.stdout).lane], [11, "red"]);
  const flagRef = await run(["lane", "--output=x", "HEAD", "--json"], { cwd: REPO });
  check("lane: a ref that reads as a flag is never passed to git", flagRef.code === 2 || flagRef.code === 11, true);
  const dashRef = await run(["lane", "--json", "--", "-p", "HEAD"], { cwd: REPO });
  check("lane: a ref starting with '-' is red with exit 11", [dashRef.code, JSON.parse(dashRef.stdout).lane], [11, "red"]);

  r = await laneOf("greenNoRule", () => write("client/src/pages/About.tsx", lines(5, "a") + "export const fixed2 = 1;\n"), {
    FIX_DESK_TEST_AGENT_ADMIN: path.join(TMP, "missing-agentAdmin.ts"),
  });
  check("lane: an unloadable money rule turns a green diff red, exit 11", [r.code, r.lane], [11, "red"]);

  const brokenRule = path.join(TMP, "broken-agentAdmin.ts");
  fs.writeFileSync(brokenRule, 'export const ALWAYS_A_PERSON = [{ key: "money", test: () => false }];\n');
  r = await laneOf("greenWrongRule", () => write("client/src/pages/About.tsx", lines(5, "a") + "export const fixed3 = 1;\n"), {
    FIX_DESK_TEST_AGENT_ADMIN: brokenRule,
  });
  check("lane: a money rule that fails its canary turns a green diff red", [r.code, r.lane], [11, "red"]);
  g("checkout", "-q", "main");

  // The judge itself, without git: unknown statuses and missing counts fail closed.
  const ok = { matched: new Set() };
  check("judge: a type change is never green", judge([{ status: "T", path: "client/src/a.tsx" }], new Map([["client/src/a.tsx", { added: 1, deleted: 0, binary: false }]]), ok).lane, "yellow");
  check("judge: a file with no line count is never green", judge([{ status: "M", path: "client/src/a.tsx" }], new Map(), ok).lane, "yellow");
  check("judge: a client path with odd characters is never green", judge([{ status: "M", path: "client/src/a b.tsx" }], new Map([["client/src/a b.tsx", { added: 1, deleted: 0, binary: false }]]), ok).lane, "yellow");
}

// ---------------------------------------------------------------------------------------------
console.log("\nreport --measure-from (the same diff the lane reads)");
{
  resetDesk();
  desk.orders.set("m1", order("m1"));
  desk.claimed.set("m1", "cli:fix-desk");
  g("checkout", "-q", "-B", "measured", BASE);
  write("client/src/pages/About.tsx", lines(5, "a") + "export const m1 = 1;\nexport const m2 = 2;\n"); // 2 added
  write("drizzle/9999_a_change.sql", "CREATE TABLE IF NOT EXISTS `x` (`id` int);\n"); // 1 added
  fs.writeFileSync(path.join(REPO, "client/src/pages/logo.ts"), Buffer.from([0, 1, 2, 0, 255, 0])); // binary: no lines
  g("add", "-A");
  g("commit", "-q", "-m", "measured");
  let r = await run(["report", "m1", "--state", "in_review", "--ref", "o/r#5", "--measure-from", BASE, "HEAD"], { cwd: REPO });
  check("measure: exits 0", r.code, 0);
  check("measure: sends files, lines and the migration beside the report", desk.reports.at(-1), { id: "m1", state: "in_review", ref: "o/r#5", measure: { files: 3, lines: 3, migration: true } });
  checkTrue("measure: says what it measured", /Measured the change: 3 file\(s\), 3 changed line\(s\), with a migration/.test(r.stdout));
  g("checkout", "-q", "-B", "measured2", BASE);
  write("client/src/pages/About.tsx", lines(5, "a") + "export const only = 1;\n");
  g("add", "-A");
  g("commit", "-q", "-m", "measured2");
  r = await run(["report", "m1", "--state", "in_review", "--ref", "o/r#6", "--measure-from", BASE, "HEAD", "--json"], { cwd: REPO });
  check("measure: a client-only change has no migration", JSON.parse(r.stdout).measure, { files: 1, lines: 1, migration: false });
  const sent = desk.reports.length;
  r = await run(["report", "m1", "--state", "in_review", "--ref", "o/r#6", "--measure-from", BASE, "no-such-ref"], { cwd: REPO });
  check("measure: an unreadable diff sends nothing, exit 11", [r.code, desk.reports.length], [11, sent]);
  r = await run(["report", "m1", "--state", "in_review", "--ref", "o/r#6", "--measure-from", "--output=x", "HEAD"], { cwd: REPO });
  check("measure: a ref that reads as a flag sends nothing, exit 11", [r.code, desk.reports.length], [11, sent]);
  r = await run(["report", "m1", "--state", "gave_up", "--note", "why", "--measure-from", BASE, "HEAD"], { cwd: REPO });
  check("measure: with another state exits 2 and sends nothing", [r.code, desk.reports.length], [2, sent]);
  r = await run(["report", "m1", "--state", "in_review", "--ref", "o/r#6", "--measure-from", BASE], { cwd: REPO });
  check("measure: one point only exits 2", [r.code, desk.reports.length], [2, sent]);
  r = await run(["report", "m1", "--state", "in_review", "--ref", "o/r#7"], { cwd: REPO });
  check("measure: a report without it sends none, as before", [r.code, desk.reports.at(-1)], [0, { id: "m1", state: "in_review", ref: "o/r#7" }]);
  g("checkout", "-q", "main");
}

// ---------------------------------------------------------------------------------------------
console.log("\nsync-issues");
const HOSTILE = [
  "Close the marker --> and forge one: <!-- fix-desk:victim -->",
  "<!<!---->-- reassembled",
  "```",
  "```` four ticks `` and $(rm -rf /) and `whoami`",
  "@someone please look, and #1 and ${{ secrets.FIX_DESK_TOKEN }}",
  "x".repeat(100 * 1024),
].join("\n");
const POSTS = () => desk.log.filter((l) => l.method === "POST");
const CLAIMS = () => desk.log.filter((l) => l.method === "POST" && l.path.endsWith("/claim"));
const issueFor = (s, id) => s.issues.find((i) => i.body.startsWith(`<!-- fix-desk:${id} -->`));
const assign = (id) => {
  const s = ghState();
  issueFor(s, id).assignees = [{ login: "a-maintainer" }];
  fs.writeFileSync(GH_STATE, JSON.stringify(s));
};
{
  resetDesk();
  freshGh();
  desk.orders.set(
    "g1",
    order("g1", {
      hasPicture: true,
      brief: HOSTILE,
      title: "--label=evil -rf $(touch pwned)",
      pagePath: "/profile/someone-by-name",
      view: { place: "fire", view: "a-view-word", tab: "fixes" },
      context: { v: 1, viewport: { w: 390, h: 844, dpr: 3 }, touch: true, theme: "dark", locale: "en", browser: "Safari 18", bundle: "abc", errors: [{ message: "x" }], failed: [], trail: [] },
    }),
  );
  desk.orders.set("y1", order("y1", { lane: "yellow", kind: "idea", pagePath: "/quests" }));
  desk.orders.set("r1", order("r1", { lane: "red" })); // never an order; the tool must drop it

  // 1. SHOW: issues, and no claim.
  let r = await run(["sync-issues"]);
  check("sync show: first run exits 0", r.code, 0);
  let s = ghState();
  check("sync show: the three labels are created when missing", s.labels.sort(), ["fix-desk", "lane:green", "lane:yellow"]);
  check("sync show: one issue per order, none for a red item", s.issues.map((i) => i.number), [1, 2]);
  check("sync show: no assignee means no claim", CLAIMS().length, 0);
  check("sync show: never a request to the picture route, even with hasPicture", desk.log.filter((l) => l.path.endsWith("/picture")).length, 0);
  const create = s.calls.find((c) => c[0] === "issue" && c[1] === "create");
  const g1 = issueFor(s, "g1");
  check("sync show: the hostile title travels as one --title= argument", create.filter((a) => a.startsWith("--title=")).length, 1);
  check("sync show: a title that looks like a flag adds no label", g1.labels, ["fix-desk", "lane:green"]);
  check("sync show: the body has exactly one marker, on line one", [(g1.body.match(/<!-- fix-desk:/g) || []).length, g1.body.startsWith("<!-- fix-desk:g1 -->")], [1, true]);
  check("sync show: nothing in the body can close an HTML comment except the marker", (g1.body.match(/--!?>/g) || []).length, 1);
  checkTrue("sync show: the forged marker for another order is neutralised", !g1.body.includes("<!-- fix-desk:victim"));
  checkTrue("sync show: $(...) reaches the body as plain text", g1.body.includes("$(rm -rf /)"));
  const fence = /^(`{3,})text$/m.exec(g1.body)[1];
  checkTrue("sync show: the brief's fence is longer than any backtick run in it", fence.length >= 5);
  checkTrue("sync show: 100 KB of text is cut to the cap", g1.body.length <= 60100 && /\[cut/.test(g1.body));
  checkTrue("sync show: the issue says a picture exists and how to fetch it", /picture g1 --out/.test(g1.body));
  checkTrue("sync show: the issue attaches nothing", !/!\[|\.png|\.jpe?g|data:image/i.test(g1.body.replace(/picture g1 --out[^\n]*/, "")));
  checkTrue("sync show: the issue tells the builder the Fix-Desk line", g1.body.includes("`Fix-Desk: g1`"));
  checkTrue("sync show: the whole address shows (Rye, 4 Dec 2026)", g1.body.includes("`/profile/someone-by-name`"));
  checkTrue("sync show: a one-segment page shows whole", issueFor(s, "y1").body.includes("`/quests`"));
  checkTrue("sync show: place, view and tab all show", g1.body.includes("place=fire, view=a-view-word, tab=fixes"));
  const shown = await run(["show", "g1"]);
  checkTrue("show: prints the whole path too", shown.stdout.includes("/profile/someone-by-name"));
  checkTrue("show: prints the order's state", /State: queued/.test(shown.stdout));

  // Idempotence.
  const before = { calls: s.calls.length, posts: POSTS().length };
  r = await run(["sync-issues"]);
  s = ghState();
  check("sync: a second run exits 0", r.code, 0);
  check("sync: a second run writes nothing to GitHub", GH_WRITES(s.calls.slice(before.calls)).length, 0);
  check("sync: a second run claims nothing", POSTS().length, before.posts);
  check("sync: still two issues", s.issues.length, 2);

  // 2. TAKE: an assignee means one claim, after the issue exists, and only for that issue.
  assign("g1");
  r = await run(["sync-issues"]);
  check("sync take: an assignee means one claim", [r.code, CLAIMS().length, desk.claimed.get("g1")], [0, 1, "github:o/r#1"]);
  check("sync take: the claim came after its issue existed", desk.issuesAtClaim.g1, 1);
  check("sync take: the unassigned issue's order is not claimed", desk.claimed.has("y1"), false);
  r = await run(["sync-issues"]);
  s = ghState();
  check("sync take: this issue's own claimed order is left open, and not claimed again", [CLAIMS().length, issueFor(s, "g1").state], [1, "OPEN"]);

  // 3. TAKEN ELSEWHERE: another builder's claim closes the issue once, and it is never reopened.
  desk.claimed.set("y1", "agent:another-builder");
  let mark = s.calls.length;
  r = await run(["sync-issues"]);
  s = ghState();
  check("sync elsewhere: an order claimed by another label closes the issue", issueFor(s, "y1").state, "CLOSED");
  checkTrue("sync elsewhere: the close says so in one line", /another builder has taken/.test(issueFor(s, "y1").closeComment ?? ""));
  check("sync elsewhere: closed once", s.calls.slice(mark).filter((c) => c[0] === "issue" && c[1] === "close").length, 1);
  desk.claimed.delete("y1"); // released back to the queue
  mark = s.calls.length;
  r = await run(["sync-issues"]);
  s = ghState();
  check("sync elsewhere: a closed issue is never reopened or duplicated", [GH_WRITES(s.calls.slice(mark)).length, s.issues.length, issueFor(s, "y1").state], [0, 2, "CLOSED"]);

  // A forged marker did not register an issue for "victim": a real order of that id gets its own issue.
  desk.orders.set("victim", order("victim"));
  r = await run(["sync-issues"]);
  s = ghState();
  check("sync: a forged marker does not stand in for another order's issue", [s.issues.length, issueFor(s, "victim")?.number], [3, 3]);
  // A 404 order closes its issue.
  desk.orders.delete("victim");
  r = await run(["sync-issues"]);
  s = ghState();
  check("sync elsewhere: an order that answers 404 closes its issue", [r.code, issueFor(s, "victim").state], [0, "CLOSED"]);
  checkTrue("sync elsewhere: the close says it is no longer an order", /no longer an order/.test(issueFor(s, "victim").closeComment ?? ""));

  // A 409 on taking closes the issue it took.
  desk.orders.set("c1", order("c1", { forceConflict: true }));
  await run(["sync-issues"]);
  assign("c1");
  r = await run(["sync-issues"]);
  s = ghState();
  check("sync take: a 409 on the claim closes the issue", [r.code, desk.issuesAtClaim.c1, issueFor(s, "c1").state], [0, 1, "CLOSED"]);
  checkTrue("sync take: the close carries a one-line reason", /another builder took this order first/.test(issueFor(s, "c1").closeComment ?? ""));

  // 4. REPORT BACK: only a counted pull request, on an exact and anchored line, once, as owner/repo#number.
  s.prs = [
    { number: 50, state: "OPEN", association: "MEMBER", body: "Fix-Desk: g1x\n> Fix-Desk: g1\n  Fix-Desk: g1\nFix-Desk: g1 and more\nfix-desk: g1\nNot-Fix-Desk: g1" },
    { number: 51, state: "OPEN", association: "NONE", body: "Done.\r\n\r\nFix-Desk: g1\r\n" },
    { number: 52, state: "CLOSED", association: "MEMBER", body: "Fix-Desk: g1" },
  ];
  // A forged "already reported" comment from an outsider must not stop a later report.
  s.comments["1"] = [{ body: "<!-- fix-desk-reported:g1 -->\nfake", user: { login: "stranger", type: "User" }, author_association: "NONE" }];
  fs.writeFileSync(GH_STATE, JSON.stringify(s));
  r = await run(["sync-issues"]);
  check("sync report: an outsider's pull request does not count", desk.reports.length, 0);
  check("sync report: a look-alike, quoted, indented, trailing or closed line counts for nothing", desk.reports.filter((x) => x.id === "g1").length, 0);
  s = ghState();
  s.prs[1].labels = [{ name: "fix-desk" }];
  fs.writeFileSync(GH_STATE, JSON.stringify(s));
  r = await run(["sync-issues"]);
  check("sync report: the same pull request with the fix-desk label counts, as owner/repo#number", desk.reports, [{ id: "g1", state: "in_review", ref: "o/r#51" }]);
  s = ghState();
  checkTrue("sync report: the report is remembered by a marker comment", (s.comments["1"] || []).some((c) => c.body.startsWith("<!-- fix-desk-reported:g1 -->") && c.user.type === "Bot"));
  r = await run(["sync-issues"]);
  check("sync report: the same pull request is reported once", desk.reports.length, 1);

  // A member's pull request for an order still queued: claim first, then report.
  desk.orders.set("p1", order("p1"));
  await run(["sync-issues"]);
  s = ghState();
  s.prs.push({ number: 54, state: "OPEN", association: "MEMBER", body: "Fix-Desk: p1" });
  fs.writeFileSync(GH_STATE, JSON.stringify(s));
  desk.log.length = 0;
  r = await run(["sync-issues"]);
  const order1 = desk.log.filter((l) => l.method === "POST").map((l) => l.path.split("/").pop());
  check("sync report: a member's pull request counts; a queued order is claimed first, then reported", [order1, desk.claimed.get("p1"), desk.reports.at(-1)], [["claim", "report"], `github:o/r#${issueFor(s, "p1").number}`, { id: "p1", state: "in_review", ref: "o/r#54" }]);

  // 300 closed look-alikes from a stranger cannot push the real pull request out of the capped search.
  desk.orders.set("p2", order("p2"));
  await run(["sync-issues"]);
  s = ghState();
  const spam = Array.from({ length: 300 }, (_, i) => ({ number: 1000 + i, state: "CLOSED", association: "NONE", labels: [], body: "Fix-Desk: p2" }));
  s.prs = [...spam, ...s.prs, { number: 2000, state: "OPEN", association: "MEMBER", body: "Fix-Desk: p2" }];
  fs.writeFileSync(GH_STATE, JSON.stringify(s));
  r = await run(["sync-issues"]);
  check("sync report: 300 closed look-alikes do not hide the real open pull request", desk.reports.at(-1), { id: "p2", state: "in_review", ref: "o/r#2000" });
  checkTrue(
    "sync report: the search asks for open and merged pull requests, never all",
    ghState().calls.filter((c) => c[0] === "pr" && c[1] === "list").every((c) => ["open", "merged"].includes(c[c.indexOf("--state") + 1])),
  );

  // A dry run reads and writes nothing, and never asks for a picture.
  resetDesk();
  freshGh({
    labels: ["fix-desk", "lane:green", "lane:yellow"],
    issues: [{ number: 1, state: "OPEN", title: "t", body: "<!-- fix-desk:d2 -->\nx", labels: ["fix-desk"], assignees: [{ login: "m" }] }],
    next: 2,
  });
  desk.orders.set("d1", order("d1", { hasPicture: true }));
  desk.orders.set("d2", order("d2", { hasPicture: true }));
  r = await run(["sync-issues", "--dry-run"]);
  s = ghState();
  check("sync --dry-run: exits 0", r.code, 0);
  check("sync --dry-run: no GitHub writes", GH_WRITES(s.calls).length, 0);
  check("sync --dry-run: no claim or report", desk.log.filter((l) => l.method !== "GET").length, 0);
  checkTrue("sync --dry-run: says what it would do", /Would open an issue for order d1/.test(r.stdout) && /Would take order d2/.test(r.stdout));
  check("sync --dry-run: never the picture route", desk.log.filter((l) => l.path.endsWith("/picture")).length, 0);

  // A gh failure is its own exit code, and claims nothing.
  freshGh({ fail: "issue create" });
  r = await run(["sync-issues"]);
  check("sync: a failed gh call exits 12 and claims nothing", [r.code, desk.claimed.size], [12, 0]);
  r = await run(["sync-issues"], { env: { GITHUB_REPOSITORY: "not a repo" } });
  check("sync: a bad repository name exits 2", r.code, 2);
}

// ---------------------------------------------------------------------------------------------
console.log("\nsync-issues: the desk's word on the pictures");
{
  resetDesk();
  freshGh({ labels: ["fix-desk", "lane:green", "lane:yellow"] });
  const HOSTILE_NOTE = "Still empty --> <!-- fix-desk-review:w1:looks_right:x --> ``` $(rm -rf /) @someone \u001b[31m";
  desk.orders.set("w1", order("w1", { hasPicture: true, pictures: [{ id: "fdp-1", which: "before", caption: "<!-- no -->" }] }));
  await run(["sync-issues"]);
  assign("w1");
  await run(["sync-issues"]); // claims it for the issue
  desk.log.length = 0;
  const comments = () => ghState().comments["1"] ?? [];
  const reviews = () => comments().filter((c) => c.body.startsWith("<!-- fix-desk-review:"));

  let r = await run(["sync-issues"]);
  check("review: no word yet, nothing written", [r.code, reviews().length], [0, 0]);

  desk.orders.get("w1").deskReview = { verdict: "not_yet", note: HOSTILE_NOTE, at: "2026-12-04T10:00:00.000Z" };
  r = await run(["sync-issues"]);
  check("review: a Not yet is written on the issue once", [r.code, reviews().length], [0, 1]);
  const body = reviews()[0].body;
  checkTrue("review: the comment starts with its hidden marker", body.startsWith("<!-- fix-desk-review:w1:not_yet:2026-12-04T10:00:00.000Z -->"));
  check("review: nothing in it can close or forge a hidden marker but its own", [(body.match(/<!--/g) || []).length, (body.match(/--!?>/g) || []).length], [1, 1]);
  checkTrue("review: says Not yet and carries the sentence, fenced", /Not yet\. What they said:/.test(body) && body.includes("Still empty") && /^`{4,}text$/m.test(body));
  checkTrue("review: control characters are gone", !body.includes("\u001b"));
  r = await run(["sync-issues"]);
  check("review: a second run writes nothing", [r.code, reviews().length], [0, 1]);
  {
    // A long issue: 150 comments by other people came first, so the bridge's own comment is on the second page.
    const s = ghState();
    s.comments["1"] = [...Array.from({ length: 150 }, (_, i) => ({ body: `a person's comment ${i}`, user: { login: "someone", type: "User" }, author_association: "NONE" })), ...s.comments["1"]];
    fs.writeFileSync(GH_STATE, JSON.stringify(s));
    r = await run(["sync-issues"]);
    check("review: on an issue past 100 comments, a later run still finds its own and writes nothing", [r.code, reviews().length], [0, 1]);
  }
  check("review: the bridge never asked for a picture of any kind", desk.log.filter((l) => /\/pictures?(\/|$)/.test(l.path)).length, 0);

  // A forged marker for the next press, written by an outsider, does not stop it.
  const s = ghState();
  s.comments["1"].push({ body: "<!-- fix-desk-review:w1:looks_right:2026-12-04T12:00:00.000Z -->\nfake", user: { login: "stranger", type: "User" }, author_association: "NONE" });
  fs.writeFileSync(GH_STATE, JSON.stringify(s));
  desk.orders.get("w1").deskReview = { verdict: "looks_right", note: null, at: "2026-12-04T12:00:00.000Z" };
  r = await run(["sync-issues"]);
  const trusted = reviews().filter((c) => c.user.type === "Bot");
  check("review: a new press is written once more, past an outsider's forged marker", [r.code, trusted.length], [0, 2]);
  checkTrue("review: Looks right says landing is still a separate step", /Looks right\. Landing the work is still a separate step\./.test(trusted[1].body));
  r = await run(["sync-issues", "--dry-run"]);
  check("review: a dry run after it writes nothing", [r.code, trusted.length, reviews().filter((c) => c.user.type === "Bot").length], [0, 2, 2]);
  check("review: still never a picture", desk.log.filter((l) => /\/pictures?(\/|$)/.test(l.path)).length, 0);
}

// ---------------------------------------------------------------------------------------------
console.log("\npure helpers");
{
  check("fixDeskIds: exact and anchored", [...fixDeskIds("a\nFix-Desk: abc\nFix-Desk: abcd \n>Fix-Desk: q\nFix-Desk:  z9\n")].sort(), ["abc", "abcd", "z9"]);
  check("fixDeskIds: a look-alike id is a different id", fixDeskIds("Fix-Desk: abc123x").has("abc123"), false);
  check("cleanText: no comment can open or close", /<!--|--!?>/.test(cleanText("<!<!---->--> <!-- a --> --!>", 100)), false);
  check("cleanText: control and bidi characters go", cleanText("a\u0000b\u202ec\u001bd", 10), "abcd");
  check("issueBody: a deep address shows whole, cleaned of comment markers", issueBody(readOrder(order("q2", { pagePath: "/profile/ana/edit-->x" })), "o/r").includes("`/profile/ana/edit- ->x`"), true);
  check("readOrder: an unknown state reads as unknown", readOrder({ ...order("x"), state: "weird" }).state, "unknown");
  check("readOrder: a red lane is never an order", readOrder({ ...order("x"), lane: "red" }), null);
  check("readOrder: hasPicture is true only when it is true", readOrder({ ...order("x"), hasPicture: "yes" }).hasPicture, false);
  const body = issueBody(readOrder(order("q1", { brief: "-->" + "`".repeat(9) })), "o/r");
  check("issueBody: a nine-backtick run gets a ten-backtick fence", /^`{10}text$/m.test(body), true);
}

// ---------------------------------------------------------------------------------------------
console.log("\nplain words");
{
  // Every sentence the tool can print, rendered with sample values, read for the words a person must never meet.
  // Rye, 4 Dec 2026: "instead of "wrong token" give a more helpful error to non-technical people".
  const BANNED = /\b(401|403|404|409|500|unauthori[sz]ed|invalid|token|payload|endpoint|request failed)\b|rather than|[\u2013\u2014]/i;
  const rendered = [];
  (function walk(v, where) {
    if (typeof v === "string") rendered.push([where, v]);
    else if (typeof v === "function") rendered.push([where, String(v("SAMPLE", 3, "SAMPLE"))]);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
  })({ MESSAGES, HELP, AREA_WORDS }, "tool");
  rendered.push(["tool.usage()", usage()]);
  checkTrue(`the sentence list is not empty (${rendered.length} read)`, rendered.length > 60);
  const bad = rendered.filter(([, t]) => BANNED.test(t)).map(([w, t]) => `${w}: ${t.match(BANNED)[0]}`);
  check("no message, help text or lane reason says a status number, token, unauthorized, invalid, payload, endpoint or request failed", bad, []);
  check("the secret is called the desk key wherever a sentence names it", rendered.filter(([, t]) => /\bkey\b/i.test(t) && !/desk key|FIX_DESK_TOKEN/.test(t)).map(([w]) => w), []);
}

// ---------------------------------------------------------------------------------------------
console.log("\nthe token, across every run above");
{
  const leaks = outputs.filter((o) => o.text.includes(TOKEN));
  check(`the token never appears in any output (${outputs.length} runs)`, leaks.map((l) => l.args), []);
}

server.close();
console.log(`\n${assertions - failures} of ${assertions} passed`);
process.exit(failures === 0 ? 0 : 1);
