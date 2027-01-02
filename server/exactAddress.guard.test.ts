/**
 * An address is compared exactly (server/repos/exactAddress.ts). This reads every SQL string the server and its scripts hold
 * and fails on an address column that decides which rows a statement takes, joins, counts as one or files over, unless one of
 * that file's helpers wrote the comparison: every comparison of an address goes through that file.
 *
 * A READER THAT NEEDS THE LOOSE COMPARISON goes on `ALLOWED` with its reason: a search, a UNIQUE key's own answer, or a key
 * that is no address. Each entry names words of the statement it covers, and one that covers nothing any more fails too.
 *
 * WHAT IT CANNOT SEE: a column behind another name (`SELECT email AS k`), a name put in while the server runs, and a
 * comparison made in JavaScript.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

/** The file, words of the statement, and why it may stay as it is. */
const ALLOWED: ReadonlyArray<{ file: string; has: string; why: string }> = [
  { file: "server/repos/users.ts", has: "WHERE email IN (?)`", why: "the index finds the rows, and the same line compares them exactly" },
  { file: "server/repos/users.ts", has: "SELECT 1 FROM users WHERE email = ? UNION ALL SELECT 1 FROM member_emails WHERE email = ?", why: "asks what the UNIQUE key would refuse, never whose an address is" },
  { file: "server/repos/users.ts", has: "AND email IN (?) AND ${addressIs(", why: "the index finds the rows, and the helper beside it compares them exactly" },
  { file: "server/repos/memberEmails.ts", has: "SELECT id FROM users WHERE email = ? UNION ALL SELECT user_id FROM member_emails WHERE email = ?", why: "asks what the UNIQUE key would refuse, never whose an address is" },
  { file: "server/repos/companions.ts", has: "WHERE LOWER(email) IN (${lower", why: "only refuses, so meeting more is the careful side" },
  { file: "server/repos/commsPeople.ts", has: "c.email LIKE ?", why: "a search by part of an address, for an admin" },
  { file: "server/repos/commsPeople.ts", has: "GROUP BY c.id, c.email_key", why: "grouped by the contact's id first, so each contact is a row of its own" },
  { file: "server/repos/commsMessages.ts", has: "email_key LIKE ?", why: "a search by part of an address, for an admin" },
  { file: "server/repos/commsSuppressions.ts", has: "email_key LIKE ?", why: "a search by part of an address, for an admin" },
  { file: "server/repos/duesPaid.ts", has: "SELECT DISTINCT u.`id`", why: "each row carries the account's id, so two accounts are two rows" },
  { file: "server/repos/investorAccess.ts", has: "INSERT INTO investor_access", why: "its key is the account's id or a digest of the address, so two addresses never meet in it" },
  { file: "server/repos/crowdpool.ts", has: "INSERT IGNORE INTO `crowdpool_interest`", why: "written through `writtenOnce`, which files the second address under its spare key" },
  { file: "server/repos/crowdpool.ts", has: "INSERT IGNORE INTO `crowdpool_acknowledgements`", why: "written through `writtenOnce`, which files the second address under its spare key" },
  { file: "server/repos/portalEntries.ts", has: "SELECT DISTINCT email FROM portal_entries", why: "every row it reads is one address already, compared exactly in its WHERE" },
  { file: "server/repos/camp.ts", has: "email_key <> ? AND created_at", why: "compares with the word a removed address leaves, which is no address" },
  { file: "server/repos/camp.ts", has: "COALESCE(email, '') = ''", why: "asks only whether there is an address" },
  { file: "server/repos/housing.ts", has: "user_id IS NULL AND email = ?", why: "compares with the address a closed account's row was given, which carries the account's id" },
  { file: "server/repos/seraLinkReviews.ts", has: "`email` NOT LIKE ?", why: "compares with the domain closed accounts are written at" },
  { file: "server/repos/seraPersonLinks.ts", has: "`email` NOT LIKE ?", why: "compares with the domain closed accounts are written at" },
  { file: "server/repos/invoiceRails.ts", has: "INSERT IGNORE INTO `invoice_mail`", why: "its key is the invoice and its contents, not the address" },
  { file: "scripts/import-json-to-mysql.ts", has: "WHERE email = ? AND id <> ?", why: "asks what the UNIQUE key would meet, and stops the import when it is another account" },
  { file: "scripts/import-json-to-mysql.ts", has: "INSERT INTO `users`", why: "the check before it stops the import when the address is another account's, so the row it updates is its own by id" },
];

const ADDRESS = "(?:email_key|email|to_email|payer_email|reply_to|emailed_to|person_ref)";
const COLUMN = new RegExp(`(?<![\\w$'@:-])(?:\`?\\w+\`?\\.)?\`?${ADDRESS}\`?(?![\\w(])`, "g");
/** The helpers of exactAddress.ts that take a column. What they are given is compared exactly. */
const HELPERS = new Set(["addressIs", "addressIn", "sameAddressIn", "meetsApart", "notMistakenFor", "heldBesides", "linkedAddress"]);
const SQL = /\b(?:SELECT|INSERT|REPLACE INTO|UPDATE|DELETE|WHERE|AND|OR|ON|JOIN|SET|USING|HAVING|GROUP BY)\b|(?:=|<>|\bIN|\bLIKE)\s*\(?\?/;
/** The words that say what a column is there for. The last one before it, outside what is already closed, is its own. */
const PLACE = /\b(SELECT DISTINCT|COUNT\(DISTINCT|DISTINCT|SELECT|FROM|JOIN|DUPLICATE KEY UPDATE|SET|WHERE|AND|OR|NOT|ON|USING|GROUP BY|ORDER BY|PARTITION BY|HAVING|CASE|WHEN|THEN|ELSE|VALUES|INTO|LIMIT|AS)\b/g;
const DECIDES = new Set(["SELECT DISTINCT", "COUNT(DISTINCT", "DISTINCT", "WHERE", "AND", "OR", "NOT", "ON", "USING", "GROUP BY", "PARTITION BY", "HAVING", "CASE", "WHEN"]);
const WRITES = new Set(["SET", "DUPLICATE KEY UPDATE", "VALUES", "INTO"]);
/** After a column: nothing about whose it is. Empty or not, a fixed word, or the byte comparison itself. */
const SAFE_AFTER = /^[`)\s]*(?:IS (?:NOT )?NULL|(?:=|<>|!=|(?:NOT )?LIKE)\s*''|COLLATE utf8mb4_bin)/;
const COMPARED = /^[`)\s]*(?:=|<>|!=|<=>|(?:NOT )?IN\b|(?:NOT )?LIKE\b)/;

const files = (dir: string): string[] =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const at = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name === "node_modules" ? [] : files(at);
    return /\.(ts|mjs)$/.test(e.name) && !/\.test\.(ts|mjs)$/.test(e.name) && at !== "server/repos/exactAddress.ts" ? [at] : [];
  });

/** A string expression as one text: literals joined, a helper as a comparison already made, and anything else as one value. */
function textOf(node: ts.Expression): string | null {
  if (ts.isParenthesizedExpression(node)) return textOf(node.expression);
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((s) => valueOf(s.expression) + s.literal.text).join("");
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const [a, b] = [textOf(node.left), textOf(node.right)];
    return a === null && b === null ? null : (a ?? valueOf(node.left)) + (b ?? valueOf(node.right));
  }
  return null;
}
const valueOf = (node: ts.Expression): string => (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && HELPERS.has(node.expression.text) ? " EXACT " : textOf(node) ?? " ? ");

/** What is closed before a column says nothing about it: brackets, and a CASE that has ended. */
function openBefore(sql: string): string {
  let was = "";
  let now = sql;
  while (was !== now) {
    was = now;
    now = now.replace(/(\bCOUNT)?\([^()]*\)/g, " ").replace(/\bCASE\b(?:(?!\bCASE\b)[\s\S])*?\bEND\b/g, " ");
  }
  return now;
}

/** The address columns of one statement that a loose comparison would decide by. */
function looseColumns(statement: string): string[] {
  const sql = statement.replace(/'(?:[^'\\]|\\.)*'/g, "''").replace(/--[^\n]*/g, "");
  const out: string[] = [];
  for (const m of Array.from(sql.matchAll(COLUMN))) {
    const after = sql.slice(m.index! + m[0].length);
    if (SAFE_AFTER.test(after)) continue;
    const place = Array.from(openBefore(sql.slice(0, m.index!)).matchAll(PLACE)).at(-1)?.[1] ?? "";
    if (DECIDES.has(place) || (!WRITES.has(place) && COMPARED.test(after))) out.push(`${place} ${m[0]}${after.slice(0, 40)}`);
  }
  // A row filed over the one it meets, by whichever UNIQUE key it meets it.
  for (const m of Array.from(sql.matchAll(/\b(INSERT IGNORE|INSERT|REPLACE) INTO\b[^(]*\(([^)]*)\)/g))) {
    const over = m[1] !== "INSERT" || /\bON DUPLICATE KEY UPDATE\b/.test(sql.slice(m.index!));
    if (over && new RegExp(`\\b${ADDRESS}\\b`).test(m[2])) out.push(m[0]);
  }
  return out;
}

export function looseIn(src: string): Array<{ at: number; words: string; raw: string }> {
  const file = ts.createSourceFile("x.ts", src, ts.ScriptTarget.Latest, true);
  const out: Array<{ at: number; words: string; raw: string }> = [];
  const visit = (node: ts.Node, inside: boolean): void => {
    const text = ts.isExpression(node) && !inside ? textOf(node) : null;
    if (text !== null && SQL.test(text)) {
      const raw = node.getText(file);
      for (const words of looseColumns(text)) out.push({ at: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, words: words.replace(/\s+/g, " ").slice(0, 160), raw });
    }
    // What a statement is put together from is read with it. A string further in, in a condition say, is read by itself.
    const part = (text !== null || inside) && (ts.isBinaryExpression(node) || ts.isTemplateExpression(node) || ts.isTemplateSpan(node) || ts.isParenthesizedExpression(node));
    ts.forEachChild(node, (c) => visit(c, part));
  };
  visit(file, false);
  return out;
}

describe("an address is compared exactly", () => {
  it("by every statement of the server and its scripts, but for the ones named above", () => {
    const loose: string[] = [];
    const used = new Set<number>();
    for (const file of [...files("server"), ...files("scripts"), ...files("shared")]) {
      const src = fs.readFileSync(path.join(ROOT, file), "utf8");
      if (!new RegExp(ADDRESS).test(src) || !SQL.test(src)) continue;
      for (const f of looseIn(src)) {
        const i = ALLOWED.findIndex((a) => a.file === file && f.raw.includes(a.has));
        if (i >= 0) used.add(i);
        else loose.push(`${file}:${f.at}  ${f.words}`);
      }
    }
    expect(loose, "compare these through server/repos/exactAddress.ts, or name them in ALLOWED with the reason").toEqual([]);
    expect(ALLOWED.filter((_, i) => !used.has(i)), "these cover nothing any more").toEqual([]);
  }, 120_000);

  it.each([
    '"SELECT id FROM t WHERE email_key = ?"',
    '"SELECT id FROM t WHERE ? = email_key"',
    '"DELETE FROM t WHERE village_id = ? AND `email_key` IN (?)"',
    '"SELECT 1 FROM users u WHERE LOWER(TRIM(u.email)) = ?"',
    '"SELECT 1 FROM users WHERE LOWER(email) = LOWER(?)"',
    "\"SELECT 1 FROM t WHERE COALESCE(email_key, '') = ?\"",
    '"SELECT 1 FROM t WHERE email_key IN (SELECT email_key FROM u)"',
    '"UPDATE t SET name = ? WHERE id = ? AND email <> ?"',
    '"UPDATE t SET gets_mail = CASE WHEN email = ? THEN 1 ELSE 0 END WHERE id = ?"',
    '"SELECT a.id FROM a LEFT JOIN s ON s.email_key = a.email_key"',
    '"SELECT a.id FROM a JOIN b USING (email_key)"',
    '"SELECT a.id FROM a JOIN b ON LOWER(a.email) = b.email_key"',
    '"SELECT a.id FROM a JOIN b ON LOWER(TRIM(a.email)) = LOWER(TRIM(b.email))"',
    '"SELECT DISTINCT LOWER(TRIM(email)) AS k FROM t"',
    '"SELECT DISTINCT village_id, email_key FROM t"',
    '"SELECT COUNT(DISTINCT email_key) AS n FROM t"',
    '"SELECT a FROM t GROUP BY email_key "',
    '"SELECT a FROM t GROUP BY village_id, email_key"',
    '"SELECT a FROM t GROUP BY a HAVING MAX(email) = ?"',
    '"SELECT email = ? AS theirs FROM t"',
    '"SELECT 1 FROM t WHERE person_ref = ?"',
    '"INSERT IGNORE INTO t (id, email_key) VALUES (?, ?)"',
    '"REPLACE INTO t (id, email_key) VALUES (?, ?)"',
    '"INSERT INTO t (id, email_key) VALUES (?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name)"',
    '"INSERT INTO t (id, email) VALUES (?, ?) ON DUPLICATE KEY UPDATE email = VALUES(email)"',
    "`SELECT 1 FROM t WHERE LOWER(email) IN (${marks})`",
    'where.push("email_key = ?")',
    'const sql = "SELECT 1 FROM t WHERE id = ?" + (key ? " AND email_key = ?" : "")',
    '"SELECT 1 FROM t WHERE village_id = ? " + "AND email_key = ?"',
  ])("reads as loose: %s", (s) => expect(looseIn(s).length).toBeGreaterThan(0));

  it.each([
    '"UPDATE t SET email = ?, email_key = ? WHERE id = ?"',
    '"SELECT id, email, email_key FROM t WHERE id = ? ORDER BY email_key"',
    '"SELECT (SELECT 1 FROM u WHERE u.id = t.id) AS x, email FROM t"',
    "`SELECT 1 FROM t WHERE ${EMAIL_KEY_IS}`",
    '`SELECT 1 FROM t WHERE ${addressIs("LOWER(TRIM(email))")} AND id = ?`',
    '`SELECT 1 FROM a JOIN b ON ${sameAddressIn("a.email", "b.email_key")}`',
    '"INSERT INTO t (id, email_key) VALUES (?, ?)"',
    '"SELECT 1 FROM t WHERE email IS NOT NULL AND id = ?"',
    "\"SELECT 1 FROM t WHERE email NOT LIKE '%@anonymized.invalid'\"",
    "\"SELECT 1 FROM t WHERE JSON_EXTRACT(data, '$.email') = ?\"",
    "// WHERE email_key = ?",
    '"SELECT DISTINCT LOWER(TRIM(email)) COLLATE utf8mb4_bin AS k FROM t"',
  ])("reads as exact: %s", (s) => expect(looseIn(s)).toEqual([]));
});
