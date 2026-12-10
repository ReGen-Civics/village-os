/**
 * i18n-notice-codemod.mjs, run for real on small sources: it keys a static and a template title, leaves a title it must not guess
 * (a ternary, a helper, a nested template, English around a fallback), changes nothing but `words`, and the checker that says so
 * (withoutWords) goes red when anything else moved.
 *
 * Run: node scripts/i18n-notice-codemod.test.mjs
 */
import assert from "node:assert";
import { applyInserts, areaOfType, insertFor, leavesOf, nameOfExpression, planSite, slugOf, withoutWords } from "./i18n-notice-codemod.mjs";
import { scanNoticeSites } from "./lib/noticeSites.mjs";

const one = (text) => scanNoticeSites(text, "server/lib/x.ts").sites[0];

// A static title with a body, and a template title with a count: keyed, with the names the expressions say.
{
  const s = one('notify({ userId: u, type: "library", title: "Your map is open", body: "Go and look.", link: "/x", dedupeKey: k });');
  const p = planSite(s);
  assert.equal(p.status, "apply");
  assert.equal(p.plan.title, "Your map is open");
  assert.equal(p.plan.body, "Go and look.");
  const t = planSite(one("notify({ userId: u, type: \"library\", title: `${r.award} credit(s) for ${r.itemName}`, dedupeKey: k });"));
  assert.equal(t.plan.title, "{award} credit(s) for {itemName}");
  assert.deepEqual(t.plan.values, { award: "count", itemName: "text" });
}

// What it will not guess is listed, each for its reason.
for (const [src, reason] of [
  ['title: x ? "A thing happened" : "Another thing"', "ternary"],
  ["title: copy.title", "variable"],
  ["title: makeTitle(a, b)", "helper"],
  ["title: `Hello ${a ? `${b} one` : \"none\"}`", "complex-template"],
  ['title: `${user.name ?? "Someone"} sent you a note`', "complex-template"],
  ['title: "Braces {here} stay"', "braces"],
]) {
  const p = planSite(one(`notify({ userId: u, type: "stays", ${src}, dedupeKey: k });`));
  assert.equal(p.status, "listed", src);
  assert.equal(p.reason, reason, src);
}
assert.equal(planSite(one("notify({ userId: u, type: kind, title: \"A thing\", dedupeKey: k });")).reason, "type-not-literal");
assert.equal(planSite(one('notifyAdmins("stays", "A thing", key);')).reason, "admins");
assert.equal(planSite(one('notifyRoll(b, { type: "ballot_opened", title: "A vote", keySuffix: "o" });')).reason, "roll");
// A member's own words in the body are no English to key: the title is keyed and the body left to the stored text.
assert.equal(planSite(one('notify({ userId: u, type: "stays", title: "A title", body: String(message).slice(0, 140), dedupeKey: k });')).plan.body, null);
// English in a body the script cannot say as one message is listed.
assert.equal(planSite(one('notify({ userId: u, type: "stays", title: "A title", body: c ? "one" : "two", dedupeKey: k });')).reason, "body-complex");

// The edit adds `words` and nothing else, on the same line in server/index.ts.
{
  const text = 'notify({\n  userId: u, type: "library",\n  title: `${r.award} credit(s)`,\n  link: "/library", dedupeKey: `x:${r.id}`,\n});\n';
  const s = one(text);
  const plan = planSite(s).plan;
  const inline = applyInserts(text, [insertFor(s, "library.credit", plan.params, "server/index.ts")]);
  assert.equal(inline.split("\n").length, text.split("\n").length, "server/index.ts must not grow by a line");
  assert.match(inline, /dedupeKey: `x:\$\{r\.id\}`, words: \{ key: "library\.credit", params: \{ award: r\.award \} \},/);
  assert.equal(withoutWords(inline, "server/index.ts"), withoutWords(text, "server/index.ts"));
  assert.equal(withoutWords(inline, "server/lib/x.ts"), text);
  // The checker goes red when a title, a body or a dedupe key moved with it.
  const edited = inline.replace("credit(s)", "credits");
  assert.notEqual(withoutWords(edited, "server/index.ts"), withoutWords(text, "server/index.ts"));
  const rekeyed = inline.replace("x:${r.id}", "y:${r.id}");
  assert.notEqual(withoutWords(rekeyed, "server/index.ts"), withoutWords(text, "server/index.ts"));
}

// A title and body that branch on a plain condition: listed as a ternary unless branches are asked for, then one key per arm, each the whole
// sentence, the same condition written in `words`. A condition that is not a plain read (an await, a call) is never keyed.
{
  const text = 'notify({ userId: u, type: "governance", title: ok ? `Yes: ${b.title}` : `No: ${b.title}`, body: ok ? "Fine." : null, dedupeKey: k });';
  assert.equal(planSite(one(text)).reason, "ternary");
  const p = planSite(one(text), { branches: true });
  assert.equal(p.status, "apply");
  assert.deepEqual(leavesOf(p.tree).map((l) => [l.title, l.body]), [["Yes: {title}", "Fine."], ["No: {title}", null]]);
  assert.equal(planSite(one(text.replace("ok ?", "(await f()) ?").replace("ok ?", "(await f()) ?")), { branches: true }).reason, "ternary");
  const w = insertFor(one(text), "k", [], "server/x.ts");
  assert.ok(w.insert.includes("words:"));
}

// Names, areas, slugs.
assert.equal(nameOfExpression("s.itemName"), "itemName");
assert.equal(nameOfExpression("fromLedgerUnits(STAY_CREDIT, n)"), "amount");
assert.equal(nameOfExpression("Number(p.credits_granted)"), "creditsGranted");
assert.equal(areaOfType("badge_definition_changed"), "badge");
assert.equal(slugOf("{award} library credit(s) for your donation, thank you", 4, "library"), "creditDonation");
assert.equal(slugOf("Your stay balance is past the grace window"), "stayBalancePastGrace");
console.log("i18n-notice-codemod self-test passed");
