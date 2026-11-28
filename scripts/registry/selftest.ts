/**
 * The system registry's model, proved rule by rule on fixtures: each control breaks one thing and watches the rule
 * that should catch it fail for the reason it claims. Run by scripts/check-system-registry.test.mjs, which the guard
 * self-test runner finds by its name.
 *
 * Pure: it never reads the code. The real-code canaries (the value scan finding the ledger behind routes known to move
 * value) run inside `build.ts --check` itself, so a broken reader fails the pull request check, not only this file.
 */
import assert from "node:assert/strict";
import { areaText, assemble, debtText, findIndex, floorProblems, wordsText, type Item, type Words } from "./model";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const item = (id: string, extra: Partial<Item> = {}): Item => ({ id, kind: id.slice(0, id.indexOf(":")) as Item["kind"], title: id, relations: [], ...extra });
const rules = (r: ReturnType<typeof assemble>) => r.problems.map((p) => `${p.rule} ${p.id}`);

check("an item with a catalog's words passes and says where they came from", () => {
  const r = assemble([item("module:a", { catalogDescription: "Does a.", catalogFile: "shared/modules.ts" })], {}, []);
  assert.deepEqual(r.problems, []);
  assert.equal(r.entries[0].words, "catalog:shared/modules.ts");
  assert.equal(r.entries[0].description, "Does a.");
});

check("CONTROL rule 1: an item with no words and not on the debt list fails", () => {
  const r = assemble([item("route:GET /api/x")], {}, []);
  assert.deepEqual(rules(r), ["1 needs words route:GET /api/x"]);
});

check("an item with no words that IS on the debt list passes, with a null description", () => {
  const r = assemble([item("route:GET /api/x")], {}, ["route:GET /api/x"]);
  assert.deepEqual(r.problems, []);
  assert.equal(r.entries[0].description, null);
  assert.equal(r.entries[0].words, "none");
  assert.deepEqual(r.undescribed, ["route:GET /api/x"]);
});

check("hand words describe an item no catalog does; imported words say so", () => {
  const w: Record<string, Words> = { "job:a": { description: "Sweeps." }, "job:b": { description: "Mails.", imported: "read by a lane" } };
  const r = assemble([item("job:a"), item("job:b")], w, []);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.entries.map((e) => e.words), ["hand", "imported"]);
});

check("CONTROL rule 2: words naming an id the code no longer has fail", () => {
  const r = assemble([], { "job:gone": { description: "Was here." } }, []);
  assert.deepEqual(rules(r), ["2 stale words job:gone"]);
});

check("CONTROL rule 3: a debt name with words now fails, and so does one that is gone", () => {
  const r = assemble([item("job:a")], { "job:a": { description: "Sweeps." } }, ["job:a", "job:gone"]);
  assert.deepEqual(rules(r).sort(), ["3 stale debt job:a", "3 stale debt job:gone"]);
});

check("a catalog's words beat hand words, which are reported as shadowed and never fail", () => {
  const r = assemble([item("route:POST /api/y", { catalogDescription: "From the act.", catalogFile: "shared/adminActs.ts" })], { "route:POST /api/y": { description: "Imported." } }, []);
  assert.deepEqual(r.problems, []);
  assert.equal(r.entries[0].description, "From the act.");
  assert.deepEqual(r.shadowed, ["route:POST /api/y"]);
});

check("CONTROL rule 4: a relation to an id the registry does not hold fails; a held one is stored on both ends", () => {
  const r = assemble([item("route:GET /api/x", { catalogDescription: "x", relations: [{ rel: "needs-module", to: "module:a" }, { rel: "asks-power", to: "power:nope" }] }), item("module:a", { catalogDescription: "a" })], {}, []);
  assert.deepEqual(rules(r), ["4 dangling relation route:GET /api/x"]);
  const mod = r.entries.find((e) => e.id === "module:a")!;
  assert.deepEqual(mod.inbound, [{ rel: "needs-module", from: "route:GET /api/x" }]);
});

check("CONTROL: a hand-kept relation is checked like a derived one", () => {
  const r = assemble([item("job:a")], { "job:a": { description: "Sweeps.", relations: [{ rel: "sends-notice", to: "notice:none" }] } }, []);
  assert.deepEqual(rules(r), ["4 dangling relation job:a"]);
});

check("a person may mark value as moving where the scan saw none, and the why travels with it", () => {
  const r = assemble([item("route:POST /api/z", { movesValue: "not-seen" })], { "route:POST /api/z": { description: "Pays.", movesValue: { yes: true, why: "through a queue the scan cannot follow" } } }, []);
  assert.equal(r.entries[0].movesValue, "yes");
  assert.equal(r.entries[0].movesValueWhy, "through a queue the scan cannot follow");
});

check("CONTROL: two items claiming one id fail", () => {
  const r = assemble([item("module:a", { catalogDescription: "a" }), item("module:a", { catalogDescription: "b" })], {}, []);
  assert.ok(rules(r).includes("one entry per id module:a"));
});

check("CONTROL rule 5: a source read below its floor fails, at the floor it passes", () => {
  assert.deepEqual(floorProblems({ route: 3 }, { route: 4 }).map((p) => p.id), ["route"]);
  assert.deepEqual(floorProblems({ route: 4 }, { route: 4 }), []);
  assert.deepEqual(floorProblems({}, { job: 1 }).map((p) => p.id), ["job"]);
});

check("an area file is valid JSON with one entry per line", () => {
  const text = areaText({ kind: "job", count: 2 }, [{ id: "job:a" }, { id: "job:b" }]);
  const parsed = JSON.parse(text);
  assert.equal(parsed.entries.length, 2);
  assert.equal(text.split("\n").filter((l) => l.startsWith('{"id"')).length, 2);
});

check("the words file has one shape: sorted, one entry per line, and it round-trips", () => {
  const text = wordsText("about", { "job:b": { description: "B." }, "job:a": { description: "A." } });
  assert.ok(text.indexOf('"job:a"') < text.indexOf('"job:b"'));
  const parsed = JSON.parse(text);
  assert.equal(wordsText(parsed.about, parsed.words), text);
});

check("the debt list has one shape: sorted and without repeats", () => {
  const parsed = JSON.parse(debtText("about", ["b", "a", "b"]));
  assert.deepEqual(parsed.names, ["a", "b"]);
});

check("the find index maps a person's words to ids, and skips short and common words", () => {
  const r = assemble([item("setting:dial.currency", { title: "The village's currency", catalogDescription: "x", synonyms: ["money"] })], {}, []);
  const idx = findIndex(r.entries);
  assert.deepEqual(idx.currency, ["setting:dial.currency"]);
  assert.deepEqual(idx.money, ["setting:dial.currency"]);
  assert.equal(idx.the, undefined);
});

console.log(`\n${passed} check(s) passed`);
