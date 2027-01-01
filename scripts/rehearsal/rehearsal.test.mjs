/**
 * The rehearsal's own self-test: the two refusals that keep it off real
 * villages, and the screenshot diff it reports change with.
 *
 *   node --test scripts/rehearsal/rehearsal.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { answerLine, sends } from "./answers.mjs";
import { assertLocalBase, assertScratchDb, isLoopbackUrl } from "./guard.mjs";
import { Walk } from "./page.mjs";
import { decodePng, diffImages, encodePng } from "./png.mjs";
import { buildSummary, compareShots, summaryMarkdown } from "./report.mjs";
import { TAP_EXEMPT, tapLine } from "./tapTargets.mjs";

test("a walk that stands still fails by the name of what it was doing, and the night goes on", async () => {
  const walk = () => new Walk({ persona: "member", vp: "phone" });
  const never = () => new Promise(() => {});
  // In an act, and in a look, which no act's own time limit covers.
  for (const [doing, run] of [
    ["open the door", async (w) => w.step("open the door", never)],
    ['look at the page "season"', async (w) => { w.page = { waitForLoadState: never }; await w.look("season"); }],
  ]) {
    const w = walk();
    const started = Date.now();
    assert.equal(await w.walk(run, {}, 40), false, doing);
    assert.ok(Date.now() - started < 2000);
    const failed = w.steps.filter((s) => !s.ok);
    assert.deepEqual(failed.map((s) => s.name), [doing]);
    assert.match(failed[0].error, /stood still/);
    // Whatever comes after it is not reached.
    assert.equal(await w.step("the next act", () => 1), undefined);
    const done = await w.finish();
    const s = buildSummary({ walks: [{ ...done, steps: done.steps }], emails: [], aiCalls: [], visual: { changed: [], added: [], removed: [], compared: 0 }, meta: { startedAt: "t", seconds: 1 } });
    assert.equal(s.ok, false);
    assert.match(summaryMarkdown(s), new RegExp(`member at 390: ${doing}: stood still`));
  }
});

test("after a whole-page picture touch is switched on again, and never off", async () => {
  const sent = [];
  const w = new Walk({ persona: "member", vp: "phone", shotsDir: "." });
  w.ctx = { newCDPSession: async () => ({ send: async (method, params) => void sent.push([method, params.enabled]) }) };
  w.page = { screenshot: async () => {} };
  await w.shot("season");
  await w.shot("season", { full: false });
  assert.deepEqual(sent, [["Emulation.setTouchEmulationEnabled", true]]);
});

test("a walk that ends, or breaks, in time is told as it always was", async () => {
  const fine = new Walk({ persona: "member", vp: "phone" });
  assert.equal(await fine.walk(async (w) => w.step("an act", () => 1), {}, 5000), true);
  assert.deepEqual(fine.steps.map((s) => [s.name, s.ok]), [["an act", true]]);
  const broken = new Walk({ persona: "member", vp: "phone" });
  assert.equal(await broken.walk(() => { throw new Error("no such page"); }, {}, 5000), true);
  assert.deepEqual(broken.steps, [{ name: "walk", ok: false, error: "no such page" }]);
});

test("only a loopback base URL is accepted", () => {
  for (const ok of ["http://localhost:5871", "http://127.0.0.1:5871/x", "http://[::1]:5871"]) assert.equal(isLoopbackUrl(ok), true, ok);
  for (const bad of ["https://village.example.org", "http://localhost.example.org", "http://10.0.0.1:5871", "ftp://localhost", "not a url", "http://127.0.0.2"]) {
    assert.equal(isLoopbackUrl(bad), false, bad);
    assert.throws(() => assertLocalBase(bad), /refusing/);
  }
});

test("only a loopback scratch schema with the rehearsal prefix is accepted", () => {
  assert.doesNotThrow(() => assertScratchDb("mysql://root:pw@127.0.0.1:3306", "village_rehearsal"));
  assert.doesNotThrow(() => assertScratchDb("mysql://root:pw@localhost:3306", "village_rehearsal_ci"));
  assert.throws(() => assertScratchDb("mysql://root:pw@db.example.org:3306", "village_rehearsal"), /this machine/);
  assert.throws(() => assertScratchDb("mysql://root:pw@127.0.0.1:3306", "village"), /village_rehearsal/);
  assert.throws(() => assertScratchDb("mysql://root:pw@127.0.0.1:3306", "railway"), /village_rehearsal/);
  assert.throws(() => assertScratchDb("mysql://root:pw@127.0.0.1:3306", "village_rehearsal; DROP DATABASE x"), /village_rehearsal/);
  assert.throws(() => assertScratchDb("postgres://127.0.0.1", "village_rehearsal"), /mysql/);
});

function solid(width, height, rgb) {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...rgb, 255], i * 4);
  return { width, height, data };
}

test("a PNG survives encode and decode", () => {
  const img = solid(7, 5, [10, 200, 30]);
  img.data.set([255, 0, 0, 255], 4 * 12);
  const back = decodePng(encodePng(img));
  assert.equal(back.width, 7);
  assert.equal(back.height, 5);
  assert.deepEqual([...back.data], [...img.data]);
});

test("the diff ignores small shifts and reports real change", () => {
  const a = solid(100, 100, [40, 40, 40]);
  const nudged = solid(100, 100, [50, 50, 50]);
  assert.equal(diffImages(a, nudged).changed, false);
  const b = solid(100, 100, [40, 40, 40]);
  for (let i = 0; i < 100; i++) b.data.set([250, 250, 250, 255], i * 4); // one row in 100 is 1%
  const d = diffImages(a, b, { picture: true });
  assert.equal(d.changed, true);
  assert.equal(d.changedPixels, 100);
  assert.equal(d.picture.width, 100);
  const tall = solid(100, 120, [40, 40, 40]);
  assert.equal(diffImages(a, tall).comparable, false);
});

test("compareShots names changed, new and gone screenshots", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rehearsal-"));
  const before = path.join(dir, "before");
  const now = path.join(dir, "now");
  fs.mkdirSync(before);
  fs.mkdirSync(now);
  const grey = encodePng(solid(20, 20, [90, 90, 90]));
  fs.writeFileSync(path.join(before, "same.png"), grey);
  fs.writeFileSync(path.join(now, "same.png"), grey);
  fs.writeFileSync(path.join(before, "moved.png"), grey);
  fs.writeFileSync(path.join(now, "moved.png"), encodePng(solid(20, 20, [250, 90, 90])));
  fs.writeFileSync(path.join(before, "gone.png"), grey);
  fs.writeFileSync(path.join(now, "new.png"), grey);
  const r = compareShots(now, before, path.join(dir, "diff"));
  assert.equal(r.compared, 2);
  assert.deepEqual(r.changed.map((c) => c.shot), ["moved.png"]);
  assert.deepEqual(r.added, ["new.png"]);
  assert.deepEqual(r.removed, ["gone.png"]);
  assert.ok(fs.existsSync(path.join(dir, "diff", "moved.png")));
  assert.equal(compareShots(now, null, path.join(dir, "d2")).note, "no previous run to compare with");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a control too small to press fails the run, and is named; an overlap is only reported", () => {
  const run = (findings, step = { name: "act", ok: true }) => {
    const s = buildSummary({
      walks: [{ persona: "holder", width: 390, steps: [step], pages: [{ name: "map", overflow: 0, axe: [], findings }], console: [], failedRequests: [], blockedExternal: [] }],
      emails: [], aiCalls: [], visual: { changed: [], added: [], removed: [], compared: 0 }, meta: { startedAt: "t", seconds: 1 },
    });
    return { ok: s.ok, md: summaryMarkdown(s) };
  };
  const small = tapLine({ what: 'button "Now"', drawn: "58x40", finger: "only 40px of height" });
  assert.equal(small, 'button "Now" is drawn 58x40 and gives a finger only 40px of height');
  const bad = run([{ kind: "small-targets", fails: true, detail: "1", samples: [small] }]);
  assert.equal(bad.ok, false);
  assert.match(bad.md, /# Nightly rehearsal: everyone got through, but a tap target fails/);
  assert.match(bad.md, /holder at 390, map: button "Now" is drawn 58x40/);
  assert.equal(run([{ kind: "tap-overlap", detail: "1", samples: [tapLine({ what: "a", over: "b" })] }]).ok, true);
  assert.equal(run([]).ok, true);
  assert.match(run([], { name: "act", ok: false, error: "no" }).md, /someone was stopped/);
});

test("an answer out of sight is named with how far away it stands, and never fails the run", async () => {
  const far = { said: [{ words: "Your proposal is in", top: -1134, bottom: -1100 }], inSight: false, foot: 779 };
  assert.equal(answerLine(far), '"Your proposal is in" stands 1134px above the screen');
  assert.equal(answerLine({ ...far, said: [{ words: "Saved", top: 900, bottom: 920 }] }), '"Saved" stands 121px below the screen');
  assert.equal(answerLine({ ...far, inSight: true }), null);
  assert.equal(answerLine({ said: [], inSight: false, foot: 779 }), "nothing on the page changed");
  // A page that loaded afresh has nothing to say about the press before it.
  assert.equal(answerLine(null), null);

  // The act stands, and the finding is told beside the page's others.
  const w = new Walk({ persona: "member", vp: "phone" });
  w.page = { evaluate: async () => far, waitForTimeout: () => new Promise((r) => setTimeout(r, 200)) };
  await w.step("submit it", () => w.sent.push("POST /api/role-proposals/submit"));
  await w.step("read on", () => {});
  const s = buildSummary({ walks: [await w.finish()], emails: [], aiCalls: [], visual: { changed: [], added: [], removed: [], compared: 0 }, meta: { startedAt: "", seconds: 1 } });
  assert.equal(s.ok, true);
  assert.match(summaryMarkdown(s), /member at 390, after "submit it": answer-out-of-sight, "Your proposal is in" stands 1134px above the screen \(POST \/api\/role-proposals\/submit\)/);
  assert.equal(s.totals.findings, 1);
  // How many answers were read at all, so a rule gone blind shows as none.
  assert.match(summaryMarkdown(s), /Answers on the screen 0 of 1\./);
});

test("what a page writes by itself is not an act that sends", () => {
  for (const [method, at] of [["POST", "/api/role-proposals/x/submit"], ["PUT", "/api/me/profile"], ["DELETE", "/api/letters/x"]]) assert.ok(sends(method, at), at);
  for (const [method, at] of [["GET", "/api/org"], ["POST", "/api/entrance/view"], ["PATCH", "/api/open-proposals/drafts/x"], ["POST", "/api/notifications/seen"], ["POST", "/assets/x"]]) assert.ok(!sends(method, at), at);
});

test("each target let off by name says why", () => {
  for (const e of TAP_EXEMPT) assert.ok(e.name && e.selector && e.why.length > 20, e.name);
});

// ── The roles rehearsal village (roles-village.mjs, letters.mjs) ─────────────────────────────────────────────────────

import { englishToSpanish, normalizeSnapshot, spanishOf } from "./spanishMatch.mjs";
import { languageOfLetter } from "./outbox.mjs";

test("Spanish is matched by English across two reads, never by address, and a same-word line is no translation", () => {
  const map = englishToSpanish({ aim: "Grow food", list: ["Read the land", "Potluck"], n: 3 }, { aim: "Cultivar alimentos", list: ["Leer la tierra", "Potluck"], n: 3 });
  assert.equal(map.get("Grow food"), "Cultivar alimentos");
  assert.equal(map.get("Read the land"), "Leer la tierra");
  assert.equal(map.has("Potluck"), false);
  // The card's translation overlay and the list are both read; a role in only one read gives nothing.
  const snap = {
    org: { en: { roles: [{ id: "r1", name: "Cook", aim: "Feed us" }, { id: "r2", name: "Solo" }], circles: [] }, es: { roles: [{ id: "r1", name: "Cocinero", aim: "Feed us" }], circles: [] } },
    cards: { r1: { en: { sections: { where: "On the land" } }, es: { translation: { seat: { aim: "Alimentarnos" }, sections: { where: "En la tierra" } } } } },
  };
  const all = spanishOf(snap);
  assert.equal(all.get("Cook"), "Cocinero");
  assert.equal(all.get("Feed us"), "Alimentarnos");
  assert.equal(all.get("On the land"), "En la tierra");
  assert.equal(all.has("Solo"), false);
});

test("a captured letter's language is read from its words", () => {
  assert.equal(languageOfLetter({ subject: "Confirme su propuesta", text: "Gracias por su propuesta a la aldea. Puede ver el enlace." }), "es");
  assert.equal(languageOfLetter({ subject: "Confirm your proposal", text: "Thanks for your proposal to the village. You can use the link." }), "en");
  assert.equal(languageOfLetter({ subject: "Hola", html: "<p>Recibimos su propuesta para el rol.</p>" }), "es");
});

test("a snapshot keyed by language then role is turned round, and a single founding-team answer is filed as English", () => {
  const n = normalizeSnapshot({ readAt: "t", org: { en: { roles: [] } }, cards: { en: { r1: { roleId: "r1", sections: {} } }, es: { r1: { roleId: "r1", translation: null } } }, foundingTeam: { on: true, roleIds: ["r1"] } });
  assert.deepEqual(Object.keys(n.cards), ["r1"]);
  assert.equal(n.cards.r1.en.roleId, "r1");
  assert.equal(n.cards.r1.es.translation, null);
  assert.deepEqual(n.foundingTeam.en.roleIds, ["r1"]);
  assert.equal(n.fetchedAt, "t");
  // The seeder's own shape passes through unchanged.
  const own = { cards: { r1: { en: { roleId: "r1" } } }, foundingTeam: { en: { on: true } } };
  assert.deepEqual(normalizeSnapshot(own).cards, own.cards);
});
