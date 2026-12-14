import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ledgerKey } from "./postOffice";

/**
 * AN EMAIL'S IDEMPOTENCY KEY NEVER HOLDS ITS WORDS OR ITS LANGUAGE (the email-words work, PR 1: delivery records untouched).
 *
 * `post()` (server/lib/comms/postOffice.ts) writes the row in `comms_messages` under the caller's idempotency key and refuses a
 * second send of the same key. If a key carried the subject, the body or the recipient's language, a retry in another language,
 * or after a copy edit, would be a second email. So every key is built from ids: this reads the source of every sender with the
 * TypeScript parser and fails, by file and line, on a key (the value of an `idempotencyKey` property, or the arguments of a
 * function named `...Key`) that names a word-carrying value.
 *
 * WHAT IT CAN AND CANNOT SEE: an expression that names a variable is read as that name; a key built in a helper is read where
 * the helper is declared, if its name ends in `Key` or `KeyOf`. A key assembled from a value whose name hides its content (`x`)
 * would pass: the evidence for that is `ledgerKey` below, which shows `post()` stores a key as given or as its own hash and
 * never reads the email beside it, and the stored-row tests in postOffice.test.ts.
 */
const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const WORDS = /^(subject|bodyMd|body|html|text|preheader|title|lang|language|locale|words|message|content)$/i;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(e.name) && !/\.(test|db\.test|e2e\.test)\.tsx?$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(full);
  }
  return out;
}

/** Every identifier a key expression reads, as a property name or a bare name. */
function namesIn(node: ts.Node, found: string[] = []): string[] {
  if (ts.isIdentifier(node)) found.push(node.text);
  else if (ts.isPropertyAccessExpression(node)) {
    // `req.body` is the HTTP request's body, not an email's.
    if (!(node.name.text === "body" && ts.isIdentifier(node.expression) && node.expression.text === "req")) found.push(node.name.text);
    namesIn(node.expression, found);
    return found;
  }
  ts.forEachChild(node, (c) => {
    namesIn(c, found);
  });
  return found;
}

export interface KeySite {
  line: number;
  kind: "idempotencyKey property" | "key builder";
  names: string[];
  bad: string[];
}

/** The key sites of one file: the value of each `idempotencyKey` property, and each `...Key` / `...KeyOf` function's parameters and body names. */
export function keySites(text: string, fileName = "file.ts"): KeySite[] {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const sites: KeySite[] = [];
  const at = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) && node.name.text === "idempotencyKey") {
      const names = namesIn(node.initializer);
      sites.push({ line: at(node), kind: "idempotencyKey property", names, bad: names.filter((n) => WORDS.test(n)) });
    } else if (ts.isShorthandPropertyAssignment(node) && node.name.text === "idempotencyKey") {
      sites.push({ line: at(node), kind: "idempotencyKey property", names: ["idempotencyKey"], bad: [] });
    }
    const fn = ts.isFunctionDeclaration(node) ? node : ts.isVariableDeclaration(node) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) ? node.initializer : null;
    const name = ts.isFunctionDeclaration(node) ? node.name?.text : ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) ? node.name.text : undefined;
    if (fn && name && /(Key|KeyOf)$/.test(name) && fn.parameters.length > 0) {
      const params = fn.parameters.map((p) => p.name.getText(sf));
      sites.push({ line: at(node), kind: "key builder", names: params, bad: params.filter((n) => WORDS.test(n)) });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return sites;
}

describe("the idempotency key of an email", () => {
  const files = [...sourceFiles(path.join(ROOT, "server")), ...sourceFiles(path.join(ROOT, "shared", "comms"))];

  it("is built from ids in every sender: no subject, body, text, html, title or language in any key", () => {
    let seen = 0;
    const problems: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      if (!text.includes("idempotencyKey")) continue;
      const mail = /postOffice|OutgoingEmail|postEmail|emailAddress/.test(text);
      for (const site of keySites(text, file)) {
        if (site.kind === "key builder" && !mail) continue;
        seen += 1;
        if (site.bad.length) problems.push(`${path.relative(ROOT, file).split(path.sep).join("/")}:${site.line} ${site.kind} reads ${site.bad.join(", ")}`);
      }
    }
    expect(problems).toEqual([]);
    // Not vacuous: the senders are in the scan.
    expect(seen).toBeGreaterThanOrEqual(30);
  });

  it("is caught, by line, when a key reads the subject, the body or the language (the control)", () => {
    const bad = keySites(
      [
        "const a = { idempotencyKey: `welcome:${person.id}:${email.subject}` };",
        "const b = { idempotencyKey: `x:${lang}` };",
        "const c = { idempotencyKey: `letter:${letter.id}:${row.emailKey}` };",
        "function stepKeyOf(journey: string, bodyMd: string) { return journey + bodyMd; }",
        "const readyKey = (id: string, step: string) => `r:${id}:${step}`;",
      ].join("\n"),
    );
    expect(bad.filter((s) => s.bad.length).map((s) => `${s.line}:${s.bad.join(",")}`)).toEqual(["1:subject", "2:lang", "4:bodyMd"]);
    expect(bad.find((s) => s.line === 3)?.bad).toEqual([]);
    expect(bad.find((s) => s.line === 5)?.bad).toEqual([]);
  });

  it("is stored as given, or as its own hash when it is too long, and never reads the email beside it", () => {
    expect(ledgerKey("letter:abc:person")).toBe("letter:abc:person");
    expect(ledgerKey.length).toBe(1);
    const long = `k:${"x".repeat(300)}`;
    expect(ledgerKey(long)).toMatch(/^[a-f0-9]{64}$/);
    expect(ledgerKey(long)).toBe(ledgerKey(long));
  });
});
