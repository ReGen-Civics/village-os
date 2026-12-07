/**
 * What the words desk's code may and may not say, held to its source (docs/EDIT_WORDS_SPEC.md sections 5.1, 5.2 and 9).
 * These read files; they need no database.
 *
 *  - Raw SQL on `ui_word_changes` lives in server/repos/uiWords.ts and nowhere else.
 *  - No UPDATE or DELETE reads its own table in a subquery: production's database refuses that form.
 *  - Every route that is not the public read goes through the one gate and refuses an agent first.
 *  - Nothing in the words desk draws text as HTML.
 *  - Every sentence a person can be told is a plain sentence in the house voice.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { problemSentence } from "../lib/uiWords";
import type { WordsProblem } from "../../shared/uiWords";

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && e.name !== "dist") sourceFiles(rel, out);
    } else if (/\.(ts|tsx|mjs)$/.test(e.name) && !/\.test\./.test(e.name)) out.push(rel);
  }
  return out;
}

describe("the words desk's statements", () => {
  it("keeps raw SQL on ui_word_changes in server/repos/uiWords.ts and nowhere else", () => {
    const outside = [...sourceFiles("server"), ...sourceFiles("shared"), ...sourceFiles("client/src")].filter((f) => f !== "server/repos/uiWords.ts" && read(f).includes("ui_word_changes"));
    expect(outside).toEqual([]);
  });

  it("has no UPDATE or DELETE that reads its own table in a subquery", () => {
    const sql = Array.from(read("server/repos/uiWords.ts").matchAll(/"((?:UPDATE|DELETE)[^"]*)"|`((?:UPDATE|DELETE)[^`]*)`/g)).map((m) => m[1] ?? m[2] ?? "");
    expect(sql.length).toBeGreaterThan(5);
    const bad = sql.filter((s) => /\(\s*SELECT/i.test(s));
    expect(bad).toEqual([]);
  });

  it("names every column of an INSERT", () => {
    const inserts = Array.from(read("server/repos/uiWords.ts").matchAll(/INSERT INTO `ui_word_changes`[^"]*"/g)).map((m) => m[0]);
    expect(inserts.length).toBeGreaterThan(0);
    for (const i of inserts) expect(i).toMatch(/INTO `ui_word_changes` \(`id`/);
  });
});

describe("the words desk's routes", () => {
  const src = read("server/routes/uiWords.ts");
  const registered = Array.from(src.matchAll(/app\.(get|post|put|delete)\("([^"]+)"/g)).map((m) => `${m[1]!.toUpperCase()} ${m[2]}`);

  it("registers the routes the spec names, and no others", () => {
    expect(registered.sort()).toEqual(
      [
        "GET /api/words/:locale",
        "GET /api/words-desk",
        "GET /api/words-desk/message/:id",
        "POST /api/words-desk/save",
        "POST /api/words-desk/undo",
        "POST /api/words-desk/yes",
        "POST /api/words-desk/dismiss",
        "POST /api/words-desk/publish",
      ].sort(),
    );
  });

  it("sends every route but the public read through the one gate, which refuses an agent first", () => {
    const handlers = src.split(/\n  app\./).slice(1);
    expect(handlers).toHaveLength(registered.length);
    for (const h of handlers) {
      const route = /^\w+\("([^"]+)"/.exec(h)![1]!;
      if (route === "/api/words/:locale") continue;
      expect(h, route).toContain("await editor(req, res,");
    }
    // The helper itself: agent and connector refused before the gate is asked, and the gate asked with the one power.
    const helper = src.slice(src.indexOf("async function person"), src.indexOf('app.get("/api/words-desk"'));
    expect(helper.indexOf("cameThroughAnAgent")).toBeGreaterThan(-1);
    expect(helper.indexOf("isAgentAccount")).toBeGreaterThan(helper.indexOf("cameThroughAnAgent"));
    expect(helper.indexOf('guardCapability(req, res, "story.tell")')).toBeGreaterThan(helper.indexOf("isAgentAccount"));
    expect(helper).toContain("overLimit(");
  });

  it("names no route with a word the agent rules read as a person's alone", () => {
    for (const r of registered) expect(r).not.toMatch(/approv|terms|token|budget|governance|power/i);
  });

  it("never draws words as HTML anywhere in the feature", () => {
    const files = [
      "server/lib/uiWords.ts",
      "server/routes/uiWords.ts",
      "shared/uiWords.ts",
      "client/src/i18n/wordsList.ts",
      "client/src/i18n/villageWords.ts",
      "client/src/i18n/wordsIndex.ts",
      ...(fs.existsSync(path.join(ROOT, "client/src/components/words")) ? sourceFiles("client/src/components/words") : []),
    ].filter((f) => fs.existsSync(path.join(ROOT, f)));
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const f of files) expect(read(f), f).not.toMatch(/dangerouslySetInnerHTML|innerHTML\s*=/);
  });
});

describe("what a person is told", () => {
  const PROBLEMS: WordsProblem[] = ["missing_fixed", "extra_fixed", "broken_tag", "too_long", "empty", "unchanged", "not_plain", "wrong_branches"];

  it("is a plain sentence for every problem, with and without a part named, in the house voice", () => {
    for (const p of PROBLEMS) {
      for (const detail of [undefined, "{count}", "<0>", "{"]) {
        const s = problemSentence(p, detail);
        expect(s, `${p} ${detail}`).toMatch(/^[A-Z].*[.]$/);
        expect(s).not.toMatch(/[–—]/);
        expect(s).not.toMatch(/rather than/i);
        expect(s).not.toMatch(/\bnot [^.,]+ but\b/i);
        expect(s.length).toBeLessThan(260);
      }
    }
  });

  it("names the part that is missing, so the person knows what to put back", () => {
    expect(problemSentence("missing_fixed", "{count}")).toContain("{count}");
    expect(problemSentence("missing_fixed", "<0>")).toContain("<0>");
    expect(problemSentence("extra_fixed", "{oops}")).toContain("{oops}");
  });
});
