// @vitest-environment jsdom
/**
 * A PAGE BESIDE ADMIN READS ITS OWN ADDRESS (23 Dec 2026). Inside the garden the browser's bar holds Admin's address, and
 * OutsideInGarden.tsx hands the page its own through a router. A page that reads `window.location.search` instead loses
 * whatever a link carried: Compare's figure for a counter-offer, the code of a proposed change.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import { OUTSIDE_PAGE_LOADERS } from "./pageLoaders";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: unknown }) => <>{children as never}</> }));

const SRC = path.resolve(__dirname, "../../..");
/** The page file each loader imports, read out of pageLoaders.ts. */
const files = Array.from(fs.readFileSync(path.join(__dirname, "pageLoaders.ts"), "utf8").matchAll(/import\("@\/pages\/([A-Za-z]+)"\)/g), (m) => m[1]);

/** The two that read the bar on purpose: drawn as a view of the Fire, their words are in Admin's own address. */
const READS_THE_BAR: Record<string, RegExp> = {
  ProposedChanges: /get\("find"\)/, // the desk itself, a view of the Fire: `&find=B-27`
  Review: /get\("focus"\)/, // Approvals, a view of the Fire: `&focus=group-connector`
};

afterEach(cleanup);

describe("what a link to a page beside Admin carries", () => {
  it("every such page asks the router for its search", () => {
    expect(new Set(files).size).toBeGreaterThan(12);
    expect(files.length).toBe(Object.keys(OUTSIDE_PAGE_LOADERS).length);
    const bar = Array.from(new Set(files)).flatMap((name) =>
      fs.readFileSync(path.join(SRC, "pages", `${name}.tsx`), "utf8").split("\n").filter((line) => line.includes("window.location.search") && !READS_THE_BAR[name]?.test(line)).map((line) => `${name}: ${line.trim()}`));
    expect(bar).toEqual([]);
  });

  it("the code of a proposed change reaches the review list", async () => {
    const { default: ProposedChanges } = await import("@/pages/ProposedChanges");
    window.history.replaceState({}, "", `/admin?tab=outside&page=${encodeURIComponent("/admin/proposals?find=B-27")}`);
    const went: string[] = [];
    const hook = (): [string, (to: string) => void] => ["/admin/proposals", (to) => { went.push(to); }];
    render(<Router hook={hook as never} searchHook={() => "find=B-27"}><ProposedChanges /></Router>);
    await waitFor(() => expect(went.length).toBeGreaterThan(0));
    expect(went[0]).toBe("/admin/review?view=batches&find=B-27");
  });
});
