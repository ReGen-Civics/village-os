/**
 * i18n-notice-codemod.mjs, run for real on small sources: it keys a static and a template title, leaves a title it must not guess
 * (a ternary, a helper, a nested template, English around a fallback), changes nothing but `words`, and the checker that says so
 * (withoutWords) goes red when anything else moved.
 *
 * Run: node scripts/i18n-notice-codemod.test.mjs
 */
import assert from "node:assert";
import { applyInserts, areaOfType, importOnlyChange, insertAdminsFor, insertFor, leavesOf, nameOfExpression, planSite, slugOf, withoutAdminsPlumbing, withoutMomentPlumbing, withoutWords } from "./i18n-notice-codemod.mjs";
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
// An alert to the admins and a notice to the whole roll are keyed like any producer; their words go where their call can carry them.
assert.equal(planSite(one('notifyAdmins("stays", "A thing", key);')).status, "apply");
assert.equal(planSite(one('notifyRoll(b, { type: "ballot_opened", title: "A vote", keySuffix: "o" });')).status, "apply");
assert.equal(planSite(one('notifyAdmins("stays", "A thing", key, "/admin", [], about);')).reason, "admins-about");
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

// notifyAdmins(type, title, key, link?, except?, about?): `words` rides in the sixth argument, each skipped argument written `undefined`.
{
  const WORDS = { key: "alert.thing", params: [] };
  const edit = (text) => {
    const s = one(text);
    const out = applyInserts(text, [insertAdminsFor(s, { plan: { params: [] } }, () => "alert.thing")]);
    assert.equal(withoutWords(out, "server/lib/x.ts"), text, `withoutWords must give back ${text}`);
    return out;
  };
  void WORDS;
  assert.equal(edit('await notifyAdmins("stays", "A thing", key);'), 'await notifyAdmins("stays", "A thing", key, undefined, undefined, { words: { key: "alert.thing", params: {} } });');
  assert.equal(edit('await notifyAdmins("stays", "A thing", key, link);'), 'await notifyAdmins("stays", "A thing", key, link, undefined, { words: { key: "alert.thing", params: {} } });');
  assert.equal(edit('await notifyAdmins("stays", "A thing", key, link, []);'), 'await notifyAdmins("stays", "A thing", key, link, [], { words: { key: "alert.thing", params: {} } });');
  assert.equal(edit('await notifyAdmins("stays", "A thing", key, link, [], { actorUserId: u });'), 'await notifyAdmins("stays", "A thing", key, link, [], { actorUserId: u, words: { key: "alert.thing", params: {} } });');
  // a call over several lines keeps its shape, and its trailing comma
  const multi = ['await notifyAdmins(', '  "stays",', '  "A thing",', '  key,', ');'];
  const multiAfter = ['await notifyAdmins(', '  "stays",', '  "A thing",', '  key,', '  undefined, undefined, { words: { key: "alert.thing", params: {} } },', ');'];
  assert.equal(edit(multi.join("\n")), multiAfter.join("\n"));
  // a call that already says `undefined` for its own reasons is left alone by withoutWords when it has no words
  assert.equal(withoutWords('await notifyAdmins("stays", "A thing", key, undefined);', "server/lib/x.ts"), 'await notifyAdmins("stays", "A thing", key, undefined);');
  // the type-only tail a deps type grew, and the wrapper that passes it on, are set aside; any other word is not
  const was = 'notifyAdmins(type: string, title: string, dedupeKey: string, link?: string): Promise<void>;';
  const now = 'notifyAdmins(type: string, title: string, dedupeKey: string, link?: string, except?: readonly string[], about?: { words?: NoticeWordsRef | null }): Promise<void>;';
  assert.equal(withoutAdminsPlumbing(now), withoutAdminsPlumbing(was));
  assert.notEqual(withoutAdminsPlumbing(now.replace("Promise<void>", "Promise<string>")), withoutAdminsPlumbing(was));
}

// A part written round an expression that is not simple but writes no English is keyed only when a person has named that expression.
{
  const text = 'await notifyAdmins("payment", `${skipped.length} order(s) stuck: ${skipped.slice(0, 5).join(", ")}`, key);';
  assert.equal(planSite(one(text)).reason, "complex-template");
  const p = planSite(one(text), { names: { "skipped.length": "count", 'skipped.slice(0, 5).join(", ")': "ids" }, kinds: { "skipped.length": "count" } });
  assert.equal(p.status, "apply");
  assert.equal(p.plan.title, "{count} order(s) stuck: {ids}");
  assert.deepEqual(p.plan.values, { count: "count", ids: "text" });
  // English inside the expression is never vouched for
  assert.equal(planSite(one('await notifyAdmins("payment", `Stuck: ${who ?? "a member"}`, key);'), { names: { 'who ?? "a member"': "who" } }).status, "listed");
}

// THE IMPORT-ONLY RULE of --verify (importOnlyChange): after `words` is taken away, a producer may differ from its base by an ADDED import
// and by nothing else. Each control changes one thing, the way a careless edit would.
{
  const base = [
    'import { notify } from "./notify";',
    'import { civilDateKey } from "../../shared/civil";',
    "",
    "export async function tell(u: string, step: { text: string }) {",
    '  await notify({ userId: u, type: "session_task_back", title: TASK_NOTICES.back(step.text), link: "/x", dedupeKey: `k:${u}` });',
    "}",
    "",
  ].join("\n");
  const plus = (text, importLine) => text.replace('import { notify } from "./notify";', `import { notify } from "./notify";\n${importLine}`);
  // PASSES: a new import line (here with words added beside the English, which withoutWords sets aside before the rule is asked).
  assert.deepEqual(importOnlyChange(base, plus(base, 'import { cutText } from "../../shared/sessionTasks";')), { ok: true });
  // PASSES: a new name in an import that was already there, and a new import in its own paragraph.
  assert.deepEqual(importOnlyChange(base, base.replace('import { civilDateKey } from', 'import { civilDateKey, cutText } from')), { ok: true });
  assert.deepEqual(importOnlyChange(base, base.replace('import { notify }', 'import { cutText } from "../../shared/sessionTasks";\n\nimport { notify }')), { ok: true });
  // PASSES: a type import added, and an import moved above the others (the same bindings of the same paths).
  assert.deepEqual(importOnlyChange(base, plus(base, 'import type { NoticeWordsRef } from "../../shared/noticeKeys";')), { ok: true });
  // FAILS: a CHANGED import path (the old path is gone, whatever the new one names).
  const moved = importOnlyChange(base, base.replace('"../../shared/civil"', '"../../shared/civilDay"'));
  assert.equal(moved.ok, false);
  assert.match(moved.why, /the import from "\.\.\/\.\.\/shared\/civil" is gone/);
  // FAILS: a changed path even when an import is added in the same edit, a removed import, and a removed name.
  assert.equal(importOnlyChange(base, plus(base, 'import { cutText } from "../../shared/sessionTasks";').replace('"../../shared/civil"', '"../../shared/civilDay"')).ok, false);
  assert.match(importOnlyChange(base, base.replace('import { civilDateKey } from "../../shared/civil";\n', "")).why, /is gone/);
  assert.match(importOnlyChange(base.replace("{ civilDateKey }", "{ civilDateKey, cutText }"), base).why, /"cutText" is no longer imported/);
  // FAILS: `import type` turned into a value import (a different binding), and a renamed import.
  const typed = base.replace('import { notify }', 'import type { NoticeWordsRef } from "../../shared/noticeKeys";\nimport { notify }');
  assert.equal(importOnlyChange(typed, typed.replace("import type {", "import {")).ok, false);
  assert.equal(importOnlyChange(base, base.replace("{ notify }", "{ notify as send }")).ok, false);
  // FAILS: any other line, even beside an added import: a changed title, a changed dedupe key, a new statement.
  const added = plus(base, 'import { cutText } from "../../shared/sessionTasks";');
  const title = importOnlyChange(base, added.replace("TASK_NOTICES.back(step.text)", "TASK_NOTICES.back(cutText(step.text, 80))"));
  assert.equal(title.ok, false);
  assert.equal(title.why, "a line other than an import changed");
  assert.match(title.now, /TASK_NOTICES\.back\(cutText/);
  assert.equal(importOnlyChange(base, added.replace("`k:${u}`", "`j:${u}`")).ok, false);
  assert.equal(importOnlyChange(base, added.replace("}\n", "  console.log(1);\n}\n")).ok, false);
  // The real checker: a producer whose `words` is added and whose only other change is an import passes, and a changed import path fails, end to end through withoutWords.
  const worded = plus(base, 'import { cutText } from "../../shared/sessionTasks";').replace("link: \"/x\",", 'link: "/x", words: { key: "session.taskBack", params: { text: cutText(step.text, 80) } },');
  assert.deepEqual(importOnlyChange(withoutWords(base, "server/lib/x.ts"), withoutWords(worded, "server/lib/x.ts")), { ok: true });
  assert.equal(importOnlyChange(withoutWords(base, "server/lib/x.ts"), withoutWords(worded.replace('"./notify"', '"./notifier"'), "server/lib/x.ts")).ok, false);
}

// A whole-roll notice (notifyRoll(ballot, { type, title, body, keySuffix, words })) carries its `words` like any producer: the checker sets them aside, and a changed word beside them fails.
{
  const roll = (extra, title = "The village is asked: ${title}") =>
    'void notifyRoll(b, {\n  type: "ballot_opened",\n  title: `' + title + '`,\n  body: `Voting is open until ${deadlineInVillage(b.closesAt)}.`,\n  keySuffix: "open",' + extra + "\n});";
  const plain = roll("");
  const worded = roll('\n  words: { key: "vote.badgeAsked", params: { title, closes: b.closesAt } },');
  assert.equal(scanNoticeSites(worded, "server/routes/x.ts").sites[0].shape, "roll");
  assert.equal(withoutWords(worded, "server/routes/x.ts"), withoutWords(plain, "server/routes/x.ts"));
  assert.equal(withoutWords(worded, "server/routes/x.ts"), plain);
  assert.notEqual(withoutWords(roll("", "The village is asked about: ${title}"), "server/routes/x.ts"), withoutWords(plain, "server/routes/x.ts"));
  assert.notEqual(withoutWords(worded.replace("Voting is open until", "Voting closes"), "server/routes/x.ts"), withoutWords(plain, "server/routes/x.ts"));
}

// The plumbing a moment needs (the zone handed to the notify spine) is set aside, and nothing else is.
{
  const notifySrc = [
    "  noticeWords?(): { words: NoticeWords; vars: Readonly<Record<string, string>> };",
    "  /**",
    "   * The village's IANA time zone, stored with the words of a notice that names a moment (shared/noticeMoment.ts), so the notice means the same",
    "   * day to everyone.",
    "   */",
    "  timezone?(): string;",
    "}",
    "words = noticeWordsJson(input.type, input.words, storedTitle, villageOwn, deps.timezone?.());",
  ].join("\n");
  const plainNotify = ["  noticeWords?(): { words: NoticeWords; vars: Readonly<Record<string, string>> };", "}", "words = noticeWordsJson(input.type, input.words, storedTitle, villageOwn);"].join("\n");
  assert.equal(withoutMomentPlumbing(notifySrc), plainNotify);
  // A zone that is not the village's, or any other change to the call, is not set aside.
  assert.notEqual(withoutMomentPlumbing(notifySrc.replace("deps.timezone?.()", '"UTC"')), plainNotify);
  assert.notEqual(withoutMomentPlumbing(notifySrc.replace("input.type, input.words", "input.type, null")), plainNotify);
  const deps = ["  noticeWords: () => ({ words: w }),", "  // The zone a notice that names a moment is stored with: the SAME function.", "  timezone: () => villageTimezone(),", "};"].join("\n");
  const plainDeps = ["  noticeWords: () => ({ words: w }),", "};"].join("\n");
  assert.equal(withoutMomentPlumbing(deps), plainDeps);
  assert.notEqual(withoutMomentPlumbing(deps.replace("villageTimezone()", '"UTC"')), plainDeps);
}

// A WRAPPER (`told`) takes its notice's title and body as parameters and its `words` as the last parameter, handed on. Each call is a producer of its own:
// the scanner reads the title and body the call passes and the `words` it passes last, and `withoutWords` takes all three additions out (the parameter, the
// property that hands it on, the last argument of each call) so a wrapper with words is, byte for byte, the wrapper without them.
{
  const base = [
    "const told = async (b: Ballot, title: string, body: string, key: string, actorId: string) => {",
    '  await deps.notify({ userId: b.openedBy, type: "governance", title, body, link: "/x", actorUserId: actorId, dedupeKey: `bal:${b.id}:${key}` });',
    "};",
    'await told(b, `The village carried this: ${b.title}`, "Done.", "carried", actorId);',
    "await told(",
    "  b,",
    "  outcome === 'no_quorum' ? `Too few voted: ${b.title}` : `Not carried: ${b.title}`,",
    '  "Nothing changed.",',
    '  "quiet",',
    "  actorId,",
    ");",
  ].join("\n");
  const worded = base
    .replace("actorId: string) =>", "actorId: string, words?: NoticeWordsRef | null) =>")
    .replace("dedupeKey: `bal:${b.id}:${key}` });", "dedupeKey: `bal:${b.id}:${key}`, words });")
    .replace('"carried", actorId);', '"carried", actorId, { key: "governance.carried", params: { title: b.title } });')
    .replace("  actorId,\n);", "  actorId,\n  outcome === 'no_quorum' ? { key: 'governance.few', params: { title: b.title } } : { key: 'governance.no', params: { title: b.title } },\n);");
  assert.notEqual(worded, base);
  const sites = scanNoticeSites(worded, "server/lib/x.ts").sites;
  assert.deepEqual(sites.map((s) => s.shape), ["object", "wrapped", "wrapped"]);
  assert.equal(sites[0].words.passthrough, true);
  assert.equal(sites[1].type, "governance");
  assert.equal(sites[1].words.ok, true);
  assert.equal(sites[2].words.tree.kind, "if");
  assert.equal(sites[2].title.tree.kind, "if");
  assert.equal(withoutWords(worded, "server/lib/x.ts"), base);
  // A wrapper nobody has handed `words` yet is one site, listed as pending by the call, not by the wrapper.
  const bare = scanNoticeSites(base, "server/lib/x.ts").sites;
  assert.deepEqual(bare.map((s) => s.shape), ["object"]);
  assert.equal(bare[0].words, null);
  // A call whose `words` is not the last argument is not read, and a changed title in a call is not set aside by `withoutWords`.
  const notLast = worded.replace('"carried", actorId, { key: "governance.carried", params: { title: b.title } });', '"carried", { key: "governance.carried", params: { title: b.title } }, actorId);');
  assert.equal(scanNoticeSites(notLast, "server/lib/x.ts").sites[1].words.ok, false);
  assert.notEqual(withoutWords(worded.replace("The village carried this", "The village took this"), "server/lib/x.ts"), base);
  assert.equal(planSite(sites[1]).status, "worded");
  assert.equal(planSite(scanNoticeSites(base.replace("const told", "const told2").replace("await told(", "await told2("), "server/lib/x.ts").sites[0]).status, "listed");
}

// Names, areas, slugs.
assert.equal(nameOfExpression("s.itemName"), "itemName");
assert.equal(nameOfExpression("fromLedgerUnits(STAY_CREDIT, n)"), "amount");
assert.equal(nameOfExpression("Number(p.credits_granted)"), "creditsGranted");
assert.equal(areaOfType("badge_definition_changed"), "badge");
assert.equal(slugOf("{award} library credit(s) for your donation, thank you", 4, "library"), "creditDonation");
assert.equal(slugOf("Your stay balance is past the grace window"), "stayBalancePastGrace");
console.log("i18n-notice-codemod self-test passed");
