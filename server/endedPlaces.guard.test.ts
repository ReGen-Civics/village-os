/**
 * WHOEVER READS `role_holders` ASKS WHETHER THE PLACE STILL RUNS.
 *
 * A place in a power group whose term is over keeps its row (0171, 0176), and gives nothing: `holdingHasLapsed`
 * (server/lib/stewardship.ts) is the rule, and it has ended from its very last moment on. A statement that counts or lists
 * holders without the end of their term takes an ended place for a living one.
 *
 * This reads every SELECT in the server's own code that names the table, and fails on one that neither asks about
 * `term_ends_at` nor hands it to its caller. One that means ended places as well is on the list, with its reason, and an
 * entry that matches nothing any more fails too.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const MEANS_ENDED_ONES_TOO: Record<string, string> = {
  "server/repos/permissionHoldings.ts: SELECT user_id, granted_by FROM role_holders WHERE role_id = ?": "whether a vote put each of them there, ended or not; the launch asks beside it which still run",
};

/** Every SELECT over `role_holders` in this source that says nothing about the end of a term, as one line. PURE. */
export function readsWithoutAnEnd(file: string, text: string): string[] {
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const isText = (n: ts.Node): n is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral | ts.TemplateExpression => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n);
  const isSum = (n: ts.Node): n is ts.BinaryExpression => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken;
  /** The words of a text or of a sum of texts, with a constant of this file written out where it is named. */
  const words = (n: ts.Node): string => {
    if (isSum(n)) return words(n.left) + words(n.right);
    if (ts.isParenthesizedExpression(n)) return words(n.expression);
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
    if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => words(s.expression) + s.literal.text).join("");
    if (ts.isIdentifier(n)) {
      const said = new RegExp(`const ${n.text}\\s*=\\s*(["'\`])([^"'\`]*)\\1`).exec(text);
      return said ? said[2] : "?";
    }
    return "?";
  };
  const out: string[] = [];
  const look = (n: ts.Node): void => {
    if (isText(n) || isSum(n)) {
      const sql = words(n).replace(/`/g, "").replace(/\s+/g, " ").trim();
      if (/\bSELECT\b/i.test(sql) && /\b(FROM|JOIN) role_holders\b/i.test(sql) && !/\bterm_ends_at\b/i.test(sql)) out.push(sql);
      return;
    }
    ts.forEachChild(n, look);
  };
  look(src);
  return out;
}

const ROOT = path.resolve(import.meta.dirname, "..");
/** The server's own code: its tests, and the fixtures and migrations of server/db, read the table as they like. */
function sources(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const at = `${dir}/${e.name}`;
    if (e.isDirectory()) return at === "server/db" || at === "server/testkit" ? [] : sources(at);
    return /\.ts$/.test(e.name) && !/\.(test|d)\.ts$/.test(e.name) ? [at] : [];
  });
}

describe("whoever reads role_holders asks whether the place still runs", () => {
  it("in every statement of the server", () => {
    const files = sources("server");
    expect(files.length, "control: the files are really read").toBeGreaterThan(500);
    const found = files.flatMap((f) => readsWithoutAnEnd(f, fs.readFileSync(path.join(ROOT, f), "utf8")).map((sql) => `${f}: ${sql}`));
    expect(found.filter((x) => !(x in MEANS_ENDED_ONES_TOO)), "Ask for (term_ends_at IS NULL OR term_ends_at > ?), or hand the end to the caller and let holdingHasLapsed decide").toEqual([]);
    expect(Object.keys(MEANS_ENDED_ONES_TOO).filter((k) => !found.includes(k)), "entries that match nothing any more: take them off the list").toEqual([]);
  }, 60_000);

  it("reads a statement in pieces, a named list of columns, and a subquery", () => {
    const one = (code: string) => readsWithoutAnEnd("server/x.ts", code);
    expect(one('const n = "SELECT COUNT(*) AS n FROM role_holders h " + "WHERE h.role_id = ?";')).toHaveLength(1);
    expect(one("const n = `SELECT (SELECT COUNT(*) FROM \\`role_holders\\` WHERE \\`user_id\\` = ?) AS n`;")).toHaveLength(1);
    expect(one('const COLUMNS = "id, user_id, term_ends_at"; const n = `SELECT ${COLUMNS} FROM role_holders`;')).toEqual([]);
    expect(one('const n = "SELECT user_id FROM role_holders WHERE role_id = ? AND (term_ends_at IS NULL OR term_ends_at > ?)";')).toEqual([]);
    expect(one('const n = "DELETE FROM role_holders WHERE id = ?";'), "a write is not a reader").toEqual([]);
  });
});
