/**
 * The refusal codemod's own test (phase 2b of the no-hard-coded-English effort).
 *
 * Every case runs the real functions on a small source, never on the repository. The one that matters most is the
 * promise in the codemod's header: the `error` text and the status come out byte for byte as they went in, and only
 * `code` (and `values`) are added.
 *
 * Run: node scripts/i18n-refuse-codemod.test.mjs
 */
import assert from "node:assert";
import { areaOfFile, familyText, isProse, mint, readFamily, routeArea, scanSource, slugOf, transformSource, withImport } from "./i18n-refuse-codemod.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let run = 0;
const check = (name, fn) => {
  fn();
  run += 1;
  console.log(`  PASS  ${name}`);
};
const IMPORT = `import { refuse, refusalWords } from "../lib/refuse";\n`;
const reasons = (src, rel = "server/routes/x.ts", opts) => scanSource(IMPORT + src, rel, opts).skipped.map((s) => s.reason);

check("a literal refusal becomes a coded one, the status and the English untouched", () => {
  const out = transformSource(IMPORT + `app.get("/api/x", (req, res) => {\n  if (!ok) return res.status(404).json({ error: "Quest not found" });\n});\n`, "server/routes/quests.ts");
  assert.match(out.text, /return refuse\(res, 404, "quest\.questNotFound", "Quest not found"\);/);
  assert.deepEqual([...out.fresh], [["quest.questNotFound", { message: "Quest not found", context: "server message: quests" }]]);
});

check("a template with values becomes `{name}` and a values object; shorthand when the name is the expression", () => {
  const out = transformSource(IMPORT + "const f = (res, n, q) => res.status(409).json({ error: `Only ${n} left of ${q.title}` });\n", "server/routes/stock.ts");
  assert.match(out.text, /refuse\(res, 409, "stock\.onlyLeft", "Only \{n\} left of \{title\}", \{ n, title: q\.title \}\)/);
});

check("two values with one name get 2, 3: no `{id}` is filled twice with the wrong thing", () => {
  const out = transformSource(IMPORT + "const f = (res, a, b) => res.status(400).json({ error: `${a.id} is not ${b.id}` });\n", "server/routes/stock.ts");
  assert.match(out.text, /"\{id\} is not \{id2\}", \{ id: a\.id, id2: b\.id \}/);
});

check("an outcome a library returns keeps its fields and takes the words as a spread", () => {
  const out = transformSource(IMPORT + `export const f = () => {\n  return { ok: false, status: 400, error: "Pick a smaller amount." };\n};\n`, "server/lib/economy.ts");
  assert.match(out.text, /return \{ ok: false, status: 400, \.\.\.refusalWords\("economy\.pickSmallerAmount", "Pick a smaller amount\."\) \};/);
});

check("a door's body is an outcome too, because the door sends it as it stands", () => {
  const out = transformSource(IMPORT + `const ok = await guardCapability(req, res, "feed.announce", {\n  status: 403,\n  body: { error: "Announcements need a role grant." },\n});\n`, "server/routes/feed.ts");
  assert.match(out.text, /body: \{ \.\.\.refusalWords\("feed\.announcementsNeedRoleGrant", "Announcements need a role grant\."\) \}/);
});

check("a machine word is not prose and is left alone, and is counted", () => {
  const r = scanSource(IMPORT + `res.status(401).json({ error: "auth_required" });\nres.status(400).json({ error: "not_holder" });\n`, "server/routes/x.ts");
  assert.equal(r.sites.length, 0);
  assert.equal(r.machine, 2);
  assert.equal(isProse("auth_required"), false);
  assert.equal(isProse("Not found"), true);
  assert.equal(isProse("Forbidden"), true);
});

check("what it will not guess is listed by kind and never rewritten", () => {
  assert.deepEqual(reasons(`res.status(400).json({ error: "Missing it", field: "name" });`), ["extra-fields"]);
  assert.deepEqual(reasons(`res.status(400).json({ error: "Not found", message: "Posting is not open yet." });`), ["message-field"]);
  assert.deepEqual(reasons(`res.status(pick()).json({ error: "Missing it" });`), ["status-not-literal"]);
  assert.deepEqual(reasons(`reply.status(400).json({ error: "Missing it" });`), ["receiver-not-res"]);
  assert.deepEqual(reasons(`res.json({ error: "Missing it" });`), ["json-no-status"]);
  assert.deepEqual(reasons(`res.status(400).json({ error: "Send { keys } please" });`), ["braces"]);
  assert.deepEqual(reasons("res.status(400).json({ error: `Say '${what}' again` });"), ["quote-brace"]);
  assert.deepEqual(reasons("res.status(409).json({ error: `That was already ${row.status}` });"), ["value-may-be-english"]);
  assert.deepEqual(reasons("res.status(409).json({ error: `Sent ${n} vote${n === 1 ? \"\" : \"s\"}` });"), ["english-in-value"]);
  assert.deepEqual(reasons(`res.status(403).json({ code: "FORBIDDEN", error: "Swapping opens at the member stage" });`), ["code-field-present"]);
  assert.deepEqual(reasons(`res.status(400).json({ error: ok ? "One thing" : describe(why) });`), ["ternary-english"]);
  assert.deepEqual(reasons(`res.status(400).json({ error: DESK_ERRORS.busy });`), ["constant-english"]);
  assert.deepEqual(reasons(`const r = { error: "Only a note" };`), ["outcome-unclear/variable"]);
  assert.deepEqual(reasons(`function f() { return { error: "Only a note" }; }`), ["outcome-unclear/return-not-ok-false"]);
  assert.deepEqual(reasons(`res.status(400).json({ error: /* why */ "Missing it" });`), ["comment-inside"]);
});

check("a body with more fields is carried in `extra` with --extra, and not without it", () => {
  const src = IMPORT + `res.status(400).json({ error: "Missing the field", field: "name" });\n`;
  const out = transformSource(src, "server/routes/x.ts", { extra: true });
  assert.match(out.text, /refuse\(res, 400, "x\.missingField", "Missing the field", undefined, \{ field: "name" \}\)/);
  assert.equal(transformSource(src, "server/routes/x.ts").text, src);
});

check("a file with a `refuse` of its own is left alone only where the name hides the helper", () => {
  const src = `import { refuse as theirs } from "./elsewhere";\nconst refuse = (s: string) => s;\nres.status(400).json({ error: "Missing it" });\n`;
  assert.deepEqual(scanSource(src, "server/routes/x.ts").skipped.map((s) => s.reason), ["name-clash"]);
  const inner = `export function a() { const refuse = () => 1; return res.status(400).json({ error: "Inside it" }); }\nexport function b() { return res.status(400).json({ error: "Outside it" }); }\n`;
  const r = scanSource(inner, "server/routes/x.ts");
  assert.deepEqual(r.skipped.map((s) => s.english), ["Inside it"]);
  assert.deepEqual(r.sites.map((s) => s.english), ["Outside it"]);
});

check("a call that spans lines is rewritten across the same number of lines (server/index.ts is held to its line count)", () => {
  const src = `import { refuse } from "./lib/refuse";\napp.get("/api/quests/:id", (req, res) => {\n  return res\n    .status(404)\n    .json({\n      error: "Quest not found",\n    });\n});\n`;
  const out = transformSource(src, "server/index.ts");
  assert.equal(out.text.split("\n").length, src.split("\n").length);
  assert.match(out.text, /refuse\(res,\s+404,\s+"quest\.questNotFound",\s+"Quest not found"\s*\);/);
  assert.equal(out.fresh.get("quest.questNotFound").context, "server message: quest");
});

check("the helper's import is extended in place, and added after the last import where a file has none", () => {
  const have = `import { refuse } from "./lib/refuse";\nconst a = 1;\n`;
  assert.equal(withImport(have, "server/index.ts", new Set(["refuse", "refusalWords"])), `import { refuse, refusalWords } from "./lib/refuse";\nconst a = 1;\n`.replace("{ refuse, refusalWords }", "{ refusalWords, refuse }"));
  const none = `import fs from "node:fs";\nimport x from "./x";\n\nconst a = 1;\n`;
  assert.equal(withImport(none, "server/routes/quests.ts", new Set(["refuse"])), `import fs from "node:fs";\nimport x from "./x";\nimport { refuse } from "../lib/refuse";\n\nconst a = 1;\n`);
  assert.match(withImport(none, "server/lib/comms/letters.ts", new Set(["refuse"])), /from "\.\.\/refuse";/);
  assert.match(withImport(none, "server/lib/ballots.ts", new Set(["refuse"])), /from "\.\/refuse";/);
});

check("the same sentence anywhere gets ONE code; a sentence two families say goes to `common`; a known sentence keeps its code", () => {
  const site = (english, area, where = "server/x.ts") => ({ english, area, where, values: [] });
  const { codeOf, fresh } = mint([site("Not found.", "quest"), site("Not found.", "badge"), site("Quest not found", "quest"), site("Quest not found", "quest"), site("Already done", "quest")], new Map([["Already done", "quest.done.already"]]));
  assert.equal(codeOf.get("Not found."), "common.notFound");
  assert.equal(codeOf.get("Quest not found"), "quest.questNotFound");
  assert.equal(codeOf.get("Already done"), "quest.done.already");
  assert.deepEqual([...fresh.keys()].sort(), ["common.notFound", "quest.questNotFound"]);
});

check("two different sentences with one slug never share a code", () => {
  const site = (english) => ({ english, area: "quest", where: "server/x.ts", values: [] });
  const { codeOf } = mint([site("Quest is closed today now"), site("Quest is closed today now!"), site("Quest is closed today now?")], new Map());
  assert.equal(new Set(codeOf.values()).size, 3);
  for (const code of codeOf.values()) assert.match(code, /^[a-z]+(\.[a-zA-Z]+)+$/);
});

check("one sentence is ONE code even when two places name its value differently: the first name wins, the values follow", () => {
  const src = IMPORT + "const a = (res, slug) => res.status(404).json({ error: `unknown token ${slug}` });\nconst b = (res, tokenSlug) => res.status(404).json({ error: `unknown token ${tokenSlug}` });\n";
  const out = transformSource(src, "server/routes/tokens.ts");
  assert.equal(out.fresh.size, 1);
  const lines = out.text.split("\n").filter((l) => l.includes("refuse(res"));
  assert.match(lines[0], /"unknown token \{slug\}", \{ slug \}\)/);
  assert.match(lines[1], /"unknown token \{slug\}", \{ slug: tokenSlug \}\)/);
  assert.equal(lines[0].match(/"[a-z]+\.[A-Za-z]+"/)[0], lines[1].match(/"[a-z]+\.[A-Za-z]+"/)[0]);
});

check("a rewritten file is rewritten no further: a second run finds nothing to do", () => {
  const once = transformSource(IMPORT + `res.status(404).json({ error: "Quest not found" });\nconst o = () => { return { ok: false, status: 400, error: "Say more." }; };\n`, "server/routes/quests.ts").text;
  const again = transformSource(once, "server/routes/quests.ts");
  assert.equal(again.sites.length, 0);
  assert.equal(again.text, once);
});

check("a handed-on refusal becomes refuseWith, only when asked", () => {
  const src = IMPORT + `const r = await go();\nif (!r.ok) return res.status(r.status).json({ error: r.error });\n`;
  assert.equal(transformSource(src, "server/routes/x.ts").text, src);
  assert.match(transformSource(src, "server/routes/x.ts", { forwarders: true }).text, /return refuseWith\(res, r\.status, r\);/);
});

check("families and routes become areas, letters only, and a plural folds in", () => {
  assert.equal(areaOfFile("server/lib/sessionAdvice.ts"), "session");
  assert.equal(areaOfFile("server/routes/quests.ts"), "quest");
  assert.equal(areaOfFile("server/lib/comms/letters.ts"), "comms");
  assert.equal(areaOfFile("server/routes/openProposals.ts", { openProposals: "proposal" }), "proposal");
  assert.equal(routeArea("/api/admin/players/:id"), "player");
  assert.equal(routeArea("/api/quests/:id/claim"), "quest");
  assert.equal(slugOf("Only {left} left in your budget this cycle"), "onlyLeftBudgetCycle");
});

check("a family file reads back what it wrote, sorted by code, one entry per code", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refuse-codemod-"));
  const file = path.join(dir, "quest.ts");
  const entries = new Map([
    ["quest.b", { message: 'Say "yes"', context: "server message: quests" }],
    ["quest.a", { message: "Only {n} left", context: "server message: quests" }],
  ]);
  fs.writeFileSync(file, familyText("quest", entries));
  const back = readFamily(file);
  assert.deepEqual([...back.keys()], ["quest.a", "quest.b"]);
  assert.deepEqual(back.get("quest.b"), entries.get("quest.b"));
  fs.rmSync(dir, { recursive: true, force: true });
});

check("a constant that reads to a plain string keeps naming the constant; one it cannot read stays listed", () => {
  const resolve = (rel, expr) => ({ NO_KEY: "This deployment has no key.", "WORDS.gone": "That one is gone." })[expr] ?? null;
  const src = IMPORT + `if (a) return res.status(503).json({ error: NO_KEY });\nif (b) return res.status(404).json({ error: WORDS.gone });\nif (c) return res.status(400).json({ error: WORDS.fn(x) });\n`;
  const out = transformSource(src, "server/routes/x.ts", { resolve });
  assert.match(out.text, /return refuse\(res, 503, "x\.deploymentNoKey", NO_KEY\);/);
  assert.match(out.text, /return refuse\(res, 404, "x\.oneGone", WORDS\.gone\);/);
  assert.match(out.text, /error: WORDS\.fn\(x\)/);
  assert.deepEqual([...out.fresh.values()].map((e) => e.message), ["This deployment has no key.", "That one is gone."]);
  assert.deepEqual(transformSource(src, "server/routes/x.ts").sites.length, 0, "without a resolver nothing is read");
});

check("a ternary becomes one call per branch under its own code, the condition and the status unchanged", () => {
  const src = IMPORT + `app.get("/api/x", (req, res) => {\n  if (bad) return res.status(403).json({ error: held ? "Held for members" : "Held for founders" });\n});\n`;
  const out = transformSource(src, "server/routes/x.ts");
  assert.match(out.text, /return held \? refuse\(res, 403, "x\.heldMembers", "Held for members"\) : refuse\(res, 403, "x\.heldFounders", "Held for founders"\);/);
  assert.equal(out.fresh.size, 2);
  // Inside a larger expression it is parenthesised; a template branch carries its values; the lines stay as many as they were.
  const inner = IMPORT + "const f = async (res) => void res.status(400).json({\n  error: big\n    ? `Over ${max} bytes`\n    : \"Too short\",\n});\n";
  const o2 = transformSource(inner, "server/routes/x.ts");
  assert.match(o2.text, /void \(big/);
  assert.match(o2.text, /refuse\(res, 400, "x\.overBytes", "Over \{max\} bytes", \{ max \}\)/);
  assert.equal(o2.text.split("\n").length, inner.split("\n").length);
  // A branch that is not words (a call, or a machine word beside a sentence) leaves the whole ternary listed.
  assert.deepEqual(reasons(`res.status(400).json({ error: ok ? "One thing" : describe(why) });`), ["ternary-english"]);
  assert.deepEqual(reasons(`res.status(400).json({ error: ok ? "One thing" : "already_answered" });`), ["ternary-english"]);
});

check("a status that only reads (a name, a property, a ternary) is kept as written; one that calls is listed", () => {
  const out = transformSource(IMPORT + `res.status(tooBig ? 413 : 400).json({ error: "Too big to keep" });\nres.status(r.status).json({ error: "Not ours to say" });\n`, "server/routes/x.ts");
  assert.match(out.text, /refuse\(res, tooBig \? 413 : 400, "x\.tooBigKeep", "Too big to keep"\);/);
  assert.match(out.text, /refuse\(res, r\.status, "x\.notOursSay", "Not ours to say"\);/);
  assert.deepEqual(reasons(`res.status(pick()).json({ error: "Missing it" });`), ["status-not-literal"]);
});

check("headers set in the chain stay: `res.status(N).set(h, v).json(...)` becomes `refuse(res.set(h, v), N, ...)`", () => {
  const out = transformSource(IMPORT + `return res.status(429).set("Retry-After", "600").json({ error: "Too many tries." });\nres.set("Allow", "POST").status(405).json({ error: "Use POST." });\n`, "server/routes/x.ts");
  assert.match(out.text, /return refuse\(res\.set\("Retry-After", "600"\), 429, "x\.tooManyTries", "Too many tries\."\);/);
  assert.match(out.text, /refuse\(res\.set\("Allow", "POST"\), 405, "x\.usePost", "Use POST\."\);/);
  assert.deepEqual(reasons(`res.status(429).type("text").json({ error: "Too many tries." });`), ["json-chain-unsupported"]);
});

check("an object a person read and allowed takes the spread, whatever held it; without the allowance it stays listed", () => {
  const src = IMPORT + `export const a = () => {\n  return { error: "No such ballot" };\n};\nexport const b = cond ? { error: "Not here" } : null;\n`;
  assert.deepEqual(reasons(src.slice(IMPORT.length)).sort(), ["outcome-unclear/conditional", "outcome-unclear/return-not-ok-false"]);
  const out = transformSource(src, "server/lib/ballots.ts", { allow: new Set(["server/lib/ballots.ts:3", "server/lib/ballots.ts:5"]) });
  assert.match(out.text, /return \{ \.\.\.refusalWords\("ballot\.noSuchBallot", "No such ballot"\) \};/);
  assert.match(out.text, /\{ \.\.\.refusalWords\("ballot\.notHere", "Not here"\) \}/);
});

check("a file's own `refuse` hides only `refuse`: an outcome in it still takes `refusalWords`", () => {
  const src = IMPORT + `const refuse = (s) => s;\nexport const f = () => { return { ok: false, status: 404, error: "Gone for good." }; };\nres.status(400).json({ error: "Missing it" });\n`;
  const out = transformSource(src, "server/lib/x.ts");
  assert.match(out.text, /\.\.\.refusalWords\("x\.goneGood", "Gone for good\."\)/);
  assert.match(out.text, /res\.status\(400\)\.json\(\{ error: "Missing it" \}\)/);
});

check("an apostrophe is not a word break in a code", () => {
  assert.equal(slugOf("The village's own act"), "villagesOwnAct");
});

check("a handed-on refusal with other fields keeps them in `extra` with --extra; one with a `code` of its own is left alone", () => {
  const src = IMPORT + `const r = await go();\nif (!r.ok) return res.status(409).json({ error: r.error, ballotId: r.alreadyOpen?.id ?? null });\nif (!r.ok) return res.status(409).json({ error: r.error, code: r.code });\n`;
  assert.equal(transformSource(src, "server/routes/x.ts", { forwarders: true }).text, src.replace("res.status(409).json({ error: r.error, ballotId: r.alreadyOpen?.id ?? null })", "res.status(409).json({ error: r.error, ballotId: r.alreadyOpen?.id ?? null })"), "without --extra the body stays");
  const out = transformSource(src, "server/routes/x.ts", { forwarders: true, extra: true });
  assert.match(out.text, /return refuseWith\(res, 409, r, \{ ballotId: r\.alreadyOpen\?\.id \?\? null \}\);/);
  assert.match(out.text, /res\.status\(409\)\.json\(\{ error: r\.error, code: r\.code \}\)/);
});

console.log(`\n  ${run} check(s) passed.`);
