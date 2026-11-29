/**
 * NO SQL IN THIS REPOSITORY CASTS TO JSON.
 *
 * MariaDB has no JSON cast: `CAST(? AS JSON)` is a syntax error there, while MySQL 8 and 9 accept it, so CI's
 * MySQL is green on a statement MariaDB refuses. Three writes shipped that way on 10 Nov 2026 (9a2db465): an
 * outsider's counter offer (`setCounterOffer`, server/repos/openProposals.ts), a member's role-application counter
 * offer (`setApplicationCounterOffer`) and the group name on applications decided together (`setTogether`, both in
 * server/repos/seatApplications.ts). On MariaDB each answered 500 with "syntax error near 'JSON)) WHERE id = ...'",
 * and the rehearsal could not finish the steward's "offer different terms" act there (docs/REHEARSAL.md).
 *
 * The portable form is `JSON_EXTRACT(?, '$')`, which both engines read as a JSON value (server/repos/proposalStamps.ts
 * and `setVoiceWritten` used it first).
 *
 * WHAT IS READ, AND WHAT IS NOT:
 *   - Every .ts file under server/, tests included, because a test's fixture SQL runs on the local engine too. Each
 *     file is parsed with the TypeScript compiler and only its string and template literals are read, so a comment
 *     that explains the rule is never a finding. A template's `${...}` reads as `?`, and a `+` chain made only of
 *     literals is read joined, so a cast split across two literals is still one statement.
 *   - A literal is SQL here when it names CAST( or CONVERT(, or carries an upper-case statement word (SELECT, UPDATE,
 *     INSERT, DELETE, WHERE, JSON_SET, JSON_OBJECT). That keeps copy such as "send the scene as JSON text" out.
 *   - Every drizzle/*.sql migration, read through the runner's own `splitStatements`, so the scan sees the statements
 *     the engine is sent, without the `--` comment lines the runner strips.
 *   - It cannot see SQL assembled at runtime from pieces that are not literals, or SQL in client/, shared/ or scripts/.
 *
 * The needle is never written whole in this file's own literals, so the scan does not find itself.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { discoverMigrations, splitStatements } from "./db/migrate";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER = path.join(ROOT, "server");
const DRIZZLE = path.join(ROOT, "drizzle");

/** A cast to JSON: `... AS JSON` in a CAST, or `CONVERT(x, JSON)`. */
const AS_JSON = /\bAS\s+JSON\b/i;
const CONVERT_JSON = /\bCONVERT\s*\([^()]*,\s*JSON\s*\)/i;
const SQL_CUE = /\b(?:CAST|CONVERT)\s*\(/i;
const STATEMENT_WORD = /\b(?:SELECT|UPDATE|INSERT|DELETE|WHERE|JSON_SET|JSON_OBJECT)\b/;

const looksLikeSql = (text: string) => SQL_CUE.test(text) || STATEMENT_WORD.test(text);
const castsToJson = (text: string) => CONVERT_JSON.test(text) || (AS_JSON.test(text) && looksLikeSql(text));

interface Finding {
  file: string;
  line: number;
  text: string;
}

/** The text a literal node carries, with each `${...}` read as `?`; null for anything that is not a literal. */
function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((s) => `?${s.literal.text}`).join("");
  return null;
}

/** The leaves of a `+` chain, or null when any leaf is not a literal. */
function plusChain(node: ts.Expression): string[] | null {
  if (ts.isParenthesizedExpression(node)) return plusChain(node.expression);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = plusChain(node.left);
    const right = plusChain(node.right);
    return left && right ? [...left, ...right] : null;
  }
  const text = literalText(node);
  return text === null ? null : [text];
}

/** Every SQL literal in one source that casts to JSON. `file` names it in the finding. */
function jsonCastsInSource(file: string, source: string): { findings: Finding[]; sqlLiterals: number } {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const findings: Finding[] = [];
  let sqlLiterals = 0;
  const lineOf = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const judge = (node: ts.Node, text: string) => {
    if (looksLikeSql(text)) sqlLiterals += 1;
    if (castsToJson(text)) findings.push({ file, line: lineOf(node), text: text.replace(/\s+/g, " ").trim().slice(0, 160) });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const leaves = plusChain(node);
      if (leaves) {
        judge(node, leaves.join(""));
        return;
      }
    }
    const text = literalText(node);
    if (text !== null) {
      judge(node, text);
      // A template's substitutions can hold literals of their own.
      if (ts.isTemplateExpression(node)) node.templateSpans.forEach((s) => visit(s.expression));
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { findings, sqlLiterals };
}

/** Every statement of one migration that casts to JSON, read the way the runner reads it. */
function jsonCastsInMigration(file: string, raw: string): Finding[] {
  const sql = raw.replace(/\r\n/g, "\n");
  const findings: Finding[] = [];
  for (const statement of splitStatements(sql)) {
    if (!AS_JSON.test(statement) && !CONVERT_JSON.test(statement)) continue;
    const at = sql.indexOf(statement);
    findings.push({ file, line: at < 0 ? 0 : sql.slice(0, at).split("\n").length, text: statement.replace(/\s+/g, " ").slice(0, 160) });
  }
  return findings;
}

function serverSources(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) serverSources(full, out);
    else if (/\.(?:ts|tsx|mts|cts)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

const rel = (full: string) => path.relative(ROOT, full).split(path.sep).join("/");
const say = (f: Finding) => `${f.file}:${f.line}  ${f.text}`;

// The needle in pieces, so no literal in this file is itself a finding.
const AS = "AS";
const JSON_WORD = "JSON";
const castOf = (what: string) => `CAST(${what} ${AS} ${JSON_WORD})`;

describe("the detector, on fixtures", () => {
  it("finds a cast in a string, a template, a literal-only + chain and a lower-case one, each on its line", () => {
    const source = [
      `const a = "UPDATE t SET j = JSON_SET(j, '$.x', ${castOf("?")}) WHERE id = ?";`,
      "const b = `UPDATE t SET j = JSON_SET(j, '$.x', " + castOf("${v}") + ") WHERE id IN (${ids})`;",
      `const c = "UPDATE t SET j = JSON_SET(j, '$.x', CAST(? " + "${AS} ${JSON_WORD})) WHERE id = ?";`,
      `const d = "update t set j = json_set(j, '$.x', ${castOf("?").toLowerCase()}) where id = ?";`,
      `const e = "SELECT CONVERT(?, ${JSON_WORD}) AS j";`,
    ].join("\n");
    const { findings } = jsonCastsInSource("server/fixture.ts", source);
    expect(findings.map((f) => f.line)).toEqual([1, 2, 3, 4, 5]);
  });

  it("leaves comments, copy that says the words, and the portable form alone", () => {
    const source = [
      `// MariaDB has no ${castOf("x")}: this comment is never read.`,
      `/* ${castOf("?")} in a block comment */`,
      `const copy = "Send the scene ${AS.toLowerCase()} ${JSON_WORD} text, so it can be stored exactly.";`,
      `const ok = "UPDATE t SET j = JSON_SET(j, '$.x', JSON_EXTRACT(?, '$')) WHERE id = ?";`,
      `const toChar = "SELECT id FROM t WHERE CAST(j AS CHAR) LIKE ?";`,
    ].join("\n");
    const { findings, sqlLiterals } = jsonCastsInSource("server/fixture.ts", source);
    expect(findings).toEqual([]);
    // The two SQL literals were read, so the empty answer is about them.
    expect(sqlLiterals).toBe(2);
  });

  it("reads a migration through the runner's own splitter: a statement is a finding, a comment line is not", () => {
    const sql = [
      `-- The proposal's body, stored ${AS.toLowerCase()} ${JSON_WORD}.`,
      "ALTER TABLE t ADD COLUMN j JSON NULL;",
      "",
      `UPDATE t SET j = ${castOf("'{}'")} WHERE j IS NULL;`,
    ].join("\n");
    const findings = jsonCastsInMigration("drizzle/9999_fixture.sql", sql);
    expect(findings.map((f) => f.line)).toEqual([4]);
  });
});

describe("the whole tree", () => {
  it("no SQL string in server/ casts to JSON (MariaDB has no JSON cast; write JSON_EXTRACT(?, '$'))", () => {
    const files = serverSources(SERVER);
    // A floor, so a walk that stopped finding files cannot pass by reading nothing.
    expect(files.length).toBeGreaterThan(1800);
    let sqlLiterals = 0;
    const findings: Finding[] = [];
    for (const full of files) {
      const out = jsonCastsInSource(rel(full), fs.readFileSync(full, "utf8"));
      sqlLiterals += out.sqlLiterals;
      findings.push(...out.findings);
    }
    expect(sqlLiterals, "SQL literals read across server/").toBeGreaterThan(5000);
    expect(findings.map(say), "SQL that casts to JSON, which MariaDB refuses as a syntax error").toEqual([]);
  });

  it("no drizzle/*.sql statement casts to JSON", () => {
    const names = discoverMigrations(DRIZZLE);
    expect(names.length).toBeGreaterThan(290);
    const findings = names.flatMap((name) => jsonCastsInMigration(`drizzle/${name}`, fs.readFileSync(path.join(DRIZZLE, name), "utf8")));
    expect(findings.map(say), "migration statements that cast to JSON, which MariaDB refuses as a syntax error").toEqual([]);
  });
});
