/**
 * The outside page's sheet (gardenOutside.css). jsdom applies no stylesheet and has no :has(), so these read the sheet's
 * text; what it draws was looked at in a browser (the pull request says where).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { titleRepeatsHeader } from "./outsideAddress";

const SHEET = readFileSync(resolve(__dirname, "gardenOutside.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TITLE = '[data-garden-outside] [data-garden-outside-page][data-garden-outside-named] main#main header:has(> h1):not(:has(a, button, input, select, textarea, [role="button"]))';

/** The declarations of the one rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const at = SHEET.indexOf(selector + " {");
  expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
  return SHEET.slice(at + selector.length + 2, SHEET.indexOf("}", at));
}

describe("an outside page's own title block inside its place", () => {
  it("is not drawn, because the place's header already says the page's name (the Store's Treasury)", () => {
    const body = rule(TITLE);
    expect(body).toMatch(/position:\s*absolute;/);
    expect(body).toMatch(/width:\s*1px;/);
    expect(body).toMatch(/height:\s*1px;/);
    expect(body).toMatch(/overflow:\s*hidden;/);
    expect(body).toMatch(/clip:\s*rect\(0,\s*0,\s*0,\s*0\);/);
  });

  it("stays in the page for a screen reader: hidden visually, never display:none or visibility:hidden", () => {
    const body = rule(TITLE);
    expect(body).not.toMatch(/display:\s*none/);
    expect(body).not.toMatch(/visibility:\s*hidden/);
    expect(body).not.toMatch(/aria-hidden/);
  });

  it("is the only title rule, and only reaches a header whose own child is the page's h1", () => {
    const titleRules = SHEET.split("}").filter((r) => /header:has\(/.test(r));
    expect(titleRules).toHaveLength(1);
    expect(titleRules[0]!.trim().startsWith(TITLE)).toBe(true);
  });

  it("only on a page at one fixed address: a record's page keeps the title that names the record", () => {
    expect(TITLE).toContain("[data-garden-outside-page][data-garden-outside-named]");
    expect(titleRepeatsHeader("/governance/treasury")).toBe(true);
    expect(titleRepeatsHeader("/governance/decisions/changes/:id")).toBe(false);
    expect(titleRepeatsHeader("/role-applications/:id")).toBe(false);
    expect(titleRepeatsHeader("/review/structure/:batchId")).toBe(false);
    expect(titleRepeatsHeader("/admin/road/:stone")).toBe(false);
  });

  it("never a title block that holds a link, a button or a field (a structure review's Open your draft)", () => {
    expect(TITLE).toMatch(/:not\(:has\(a, button, input, select, textarea, \[role="button"\]\)\)/);
  });
});
