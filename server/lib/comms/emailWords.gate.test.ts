import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ES_TEMPLATES } from "../../../shared/comms/defaults/templatesEs";
import {
  baselineOf,
  emailProse,
  familyTotals,
  gateProblems,
  measureTree,
  producerSignal,
  sourceFilesOf,
  type PendingBaseline,
  type Scope,
} from "../../../scripts/lib/emailWords.mjs";
import { TEMPLATE_PSEUDO_FILE, WHY_PSEUDO_FILE, registryEntries } from "./emailWordsRegistry";

/**
 * THE EMAIL-WORDS GATE (the email-words work, PR 1; docs/I18N.md, "Email words").
 *
 * Email a recipient reads has to reach them in their language, and a new email must not ship English-only without somebody
 * having decided so. This reads the source with the TypeScript parser (scripts/lib/emailWords.mjs, the way the notice gate reads the
 * notice producers) and holds it to a PENDING LIST (scripts/email-words-pending-baseline.json) that only shrinks:
 *
 *   - the default templates and the footer's reason lines are read as tables: one entry per key with no Spanish yet;
 *   - the files that scripts/email-words-scope.json lists as recipient-facing are read for English-only literals, each held
 *     on the list by its first 48 characters: a new sentence, or one more of an old one, fails by file and text;
 *   - every file under server/ and shared/ that reaches the post office or builds an email and holds English-only literals must be
 *     on one list of the scope: held (recipient), admin-only, already English and Spanish, or no email text. One on none fails by name;
 *   - an entry the source no longer holds fails too, so the list is lowered the day Spanish lands.
 *
 * THE LIMIT: it counts literals in the files it is pointed at. English assembled elsewhere, held in data, or one word long is
 * not seen (scripts/lib/emailWords.mjs says what it reads and what it cannot). The scope names the files, so a reviewer sees them.
 */
const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const scope = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "email-words-scope.json"), "utf8")) as Scope;
const baseline = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "email-words-pending-baseline.json"), "utf8")) as PendingBaseline;

describe("the email-words gate holds the tree to the pending list", () => {
  const measured = measureTree(ROOT, scope, registryEntries());

  it("agrees with the pending list: nothing new, nothing stale, no producer on no list", () => {
    expect(gateProblems(measured, baseline)).toEqual([]);
  });

  it("is not vacuous: it reads the tables, every family of the scope, and the producers of the tree", () => {
    const totals = familyTotals(measured);
    expect(totals[TEMPLATE_PSEUDO_FILE]).toBe(Object.keys(registryEntries()[TEMPLATE_PSEUDO_FILE]).length);
    // 51 default templates (46 and the 5 generic path steps) less those with platform Spanish.
    expect(totals[TEMPLATE_PSEUDO_FILE]).toBe(51 - Object.keys(ES_TEMPLATES).length);
    expect(totals[TEMPLATE_PSEUDO_FILE]).toBe(1); // letter.layout: three fields and no words of the platform's
    // The twelve reason lines have Spanish in the frame table since PR 2, so none is pending.
    expect(totals[WHY_PSEUDO_FILE] ?? 0).toBe(0);
    expect(registryEntries()[WHY_PSEUDO_FILE]).toEqual([]);
    for (const family of Object.keys(scope.recipient)) expect(totals[family], `the family "${family}" reads something`).toBeGreaterThan(0);
    // The floor that proves the gate reads something. It was 150 while the one-click pages' words were pending; they are typed en/es tables now
    // (server/lib/comms/pageWords.ts), so the list is shorter and the floor follows it down, never up past what the tree holds.
    expect(baseline.total).toBeGreaterThanOrEqual(50);
    expect(baseline.total).toBe(Object.values(totals).reduce((a, b) => a + b, 0));
    // The producers it can tell apart: files that reach the post office or build an email.
    const producers = sourceFilesOf(ROOT).filter((f) => producerSignal(fs.readFileSync(path.join(ROOT, f), "utf8")) !== null);
    expect(producers.length).toBeGreaterThanOrEqual(40);
    const listedElsewhere = new Set([...Object.keys(scope.adminOnly ?? {}), ...Object.keys(scope.alreadyBilingual ?? {}), ...Object.keys(scope.notEmailText ?? {}), ...Object.values(scope.recipient).flatMap((l) => Object.keys(l))]);
    expect(producers.filter((f) => !listedElsewhere.has(f) && emailProse(fs.readFileSync(path.join(ROOT, f), "utf8"), f).length > 0)).toEqual([]);
  });

  it("holds the frame: letterHtml.ts composes every default email and holds no English-only literal, so none can be added to it unseen", () => {
    const rel = "shared/comms/letterHtml.ts";
    const source = fs.readFileSync(path.join(ROOT, rel), "utf8");
    expect(producerSignal(source)).toBe("calls composeEmail");
    expect(emailProse(source, rel).map((p) => p.text)).toEqual([]);
    // It is on no list, so the producer rule is what watches it.
    expect(Object.values(scope.recipient).some((l) => rel in l) || rel in (scope.adminOnly ?? {})).toBe(false);
  });

  it("names the three kinds of text the admin and bilingual lists keep out, each with a reason", () => {
    for (const kind of ["adminOnly", "alreadyBilingual", "notEmailText"] as const) {
      const list = scope[kind] ?? {};
      expect(Object.keys(list).length, kind).toBeGreaterThan(5);
      for (const [file, reason] of Object.entries(list)) {
        expect(typeof reason === "string" && reason.length > 10, `${file} has a reason`).toBe(true);
        expect(fs.existsSync(path.join(ROOT, file)), `${file} exists`).toBe(true);
      }
    }
    // The admin-only files the brief names are on the list, not on the held one.
    for (const f of ["server/lib/comms/setup.ts", "shared/comms/mergeFields.ts", "shared/comms/journeySteps.ts", "shared/comms/settings.ts", "server/lib/comms/resendAdmin.ts"]) {
      expect(scope.adminOnly?.[f], f).toBeTruthy();
    }
  });

  it("holds each sender the work is about: the six unlocalized senders are held or already bilingual, by name", () => {
    const held = new Set(Object.values(scope.recipient).flatMap((l) => Object.keys(l)));
    // sessionTaskMail's words live in shared/sessionTasks.ts (three builders and their table); moonDigest, invoiceMail and
    // investorPacketMail are held as files; memberEmails and applicationDraftMail already carry English and Spanish tables.
    expect(held.has("shared/sessionTasks.ts")).toBe(true);
    expect(scope.recipient["unlocalized senders"]["shared/sessionTasks.ts"]).toContain("buildTaskEmail");
    for (const f of ["server/lib/moonDigest.ts", "server/lib/invoiceMail.ts", "server/lib/investorPacketMail.ts"]) expect(held.has(f), f).toBe(true);
    expect(scope.alreadyBilingual?.["server/lib/memberEmails.ts"]).toBeTruthy();
    expect(scope.alreadyBilingual?.["server/lib/applicationDraftMail.ts"]).toBeTruthy();
  });
});

// ── Controls: the gate fails, by name, for the reason it claims ──────────────────────────────────────────────

/** A one-file tree: `read` answers from a table, `files` lists it. */
const tree = (files: Record<string, string>, over: Partial<Scope> = {}, reg: Record<string, string[]> = {}) => {
  const sc: Scope = { recipient: { "code-built": { "server/lib/send.ts": null } }, adminOnly: {}, alreadyBilingual: {}, notEmailText: {}, ...over };
  return measureTree("/nowhere", sc, reg, Object.keys(files), (rel) => {
    if (!(rel in files)) throw new Error("no such file");
    return files[rel];
  });
};
const SEND = 'import { post } from "./comms/postOffice";\nexport const hello = () => "Your seat is saved, see you there.";\n';

describe("controls: the gate fails by name", () => {
  const base = baselineOf(tree({ "server/lib/send.ts": SEND }), "test");

  it("passes on a tree that agrees with its list (so the failures below are about the change)", () => {
    expect(base.total).toBe(1);
    expect(gateProblems(tree({ "server/lib/send.ts": SEND }), base)).toEqual([]);
  });

  it("a new English sentence in a held file fails, naming the file and the words", () => {
    const grown = `${SEND}export const bye = () => "Thank you for coming along today.";\n`;
    const problems = gateProblems(tree({ "server/lib/send.ts": grown }), base);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("server/lib/send.ts");
    expect(problems[0]).toContain("Thank you for coming along today.");
  });

  it("one more copy of a listed sentence fails too: the list holds counts", () => {
    const twice = `${SEND}export const again = () => "Your seat is saved, see you there.";\n`;
    const problems = gateProblems(tree({ "server/lib/send.ts": twice }), base);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("2 time(s)");
  });

  it("a sentence that went through the recipient's language leaves the list only when the list is lowered", () => {
    const gone = 'import { post } from "./comms/postOffice";\nexport const hello = () => t("seat.saved");\n';
    const problems = gateProblems(tree({ "server/lib/send.ts": gone }), base);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("only shrinks");
    expect(gateProblems(tree({ "server/lib/send.ts": gone }), baselineOf(tree({ "server/lib/send.ts": gone }), "test"))).toEqual([]);
  });

  it("a new email producer on no list fails by file name, with the signal that found it", () => {
    const problems = gateProblems(tree({ "server/lib/send.ts": SEND, "server/lib/newMail.ts": 'import { post } from "./comms/postOffice";\nexport const body = "We saved you a place at the supper.";\n' }), base);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("server/lib/newMail.ts");
    expect(problems[0]).toContain("imports post() from the post office");
    expect(problems[0]).toContain("We saved you a place at the supper.");
  });

  it("the same producer passes once it is sorted onto a list with its reason", () => {
    const files = { "server/lib/send.ts": SEND, "server/lib/newMail.ts": 'import { post } from "./comms/postOffice";\nexport const body = "We saved you a place at the supper.";\n' };
    for (const kind of ["adminOnly", "alreadyBilingual", "notEmailText"] as const) {
      expect(gateProblems(tree(files, { [kind]: { "server/lib/newMail.ts": "a reason" } }), base), kind).toEqual([]);
    }
  });

  it("a file that sends nothing and writes no English is not a producer, and a waiver on the line is read", () => {
    expect(gateProblems(tree({ "server/lib/send.ts": SEND, "server/lib/util.ts": 'export const a = "Only a plain sentence here.";\n' }), base)).toEqual([]);
    const waived = 'import { post } from "./comms/postOffice";\n// email-words-ok: a log line for the operator\nexport const x = "The sweep found nothing to do today.";\n';
    expect(gateProblems(tree({ "server/lib/send.ts": SEND, "server/lib/w.ts": waived }), base)).toEqual([]);
  });

  it("a file the scope names that does not exist, a declaration that is not there and a file listed twice all fail", () => {
    expect(gateProblems(tree({}), base).some((p) => p.includes("does not exist"))).toBe(true);
    const only = tree({ "server/lib/send.ts": SEND }, { recipient: { "code-built": { "server/lib/send.ts": ["notThere"] } } });
    expect(only.problems.some((p) => p.includes("`notThere`"))).toBe(true);
    const twice = tree({ "server/lib/send.ts": SEND }, { adminOnly: { "server/lib/send.ts": "a reason" } });
    expect(twice.problems.some((p) => p.includes("listed twice"))).toBe(true);
  });

  it("a named declaration is read alone: English outside it is not held", () => {
    const src = 'export const A = "Held sentence in the table.";\nexport const B = "Another sentence outside it.";\n';
    const m = tree({ "server/lib/send.ts": src }, { recipient: { "code-built": { "server/lib/send.ts": ["A"] } } });
    expect(Object.keys(m.entries["server/lib/send.ts"])).toEqual(["Held sentence in the table."]);
  });

  it("a new default template with no Spanish fails by its key; one that gets Spanish must leave the list", () => {
    const now = registryEntries();
    const listed = baselineOf(tree({ "server/lib/send.ts": SEND }, {}, now), "test");
    expect(gateProblems(tree({ "server/lib/send.ts": SEND }, {}, now), listed)).toEqual([]);
    const withNew = { ...now, [TEMPLATE_PSEUDO_FILE]: [...now[TEMPLATE_PSEUDO_FILE], "gathering.brand_new"] };
    const grown = gateProblems(tree({ "server/lib/send.ts": SEND }, {}, withNew), listed);
    expect(grown).toHaveLength(1);
    expect(grown[0]).toContain(`${TEMPLATE_PSEUDO_FILE}: "gathering.brand_new"`);
    // Spanish lands for a template that has none yet: the registry no longer lists it, so the list must be lowered by the same pull request.
    expect(now[TEMPLATE_PSEUDO_FILE]).toContain("letter.layout");
    const translated = registryEntries({ ...ES_TEMPLATES, "letter.layout": { subject: "s", preheader: null, bodyMd: "b" } });
    expect(translated[TEMPLATE_PSEUDO_FILE]).not.toContain("letter.layout");
    const stale = gateProblems(tree({ "server/lib/send.ts": SEND }, {}, translated), listed);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toContain("letter.layout");
    expect(stale[0]).toContain("only shrinks");
  });

  it("the real list is the registry's tables plus the scope's files, and a rewrite of it is what the tree holds", () => {
    const rewritten = baselineOf(measureTree(ROOT, scope, registryEntries()), "x");
    expect(rewritten.files).toEqual(baseline.files);
    expect(rewritten.total).toBe(baseline.total);
  });
});
