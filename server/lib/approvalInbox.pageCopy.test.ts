import { describe, expect, it } from "vitest";
import { pageCopyName, pageCopyShown, pageCopyTitle } from "./approvalInbox";
import { PAGE_SPECS, pageSectionKey } from "../../shared/pageContent";

// QA pass 1, item 2 (train 155): the Needs you card read "Change the words on page-team", a content key.
describe("a page-words filing names the page as Admin Pages does", () => {
  const team = PAGE_SPECS.find((s) => s.id === "team")!;

  it("is titled by the page's label, never its key", () => {
    expect(pageCopyTitle(pageSectionKey(team))).toBe(`Change the words on the ${team.label} page`);
    expect(pageCopyTitle(pageSectionKey(team))).not.toContain("page-team");
    for (const spec of PAGE_SPECS) expect(pageCopyName(pageSectionKey(spec))).toBe(`the ${spec.label} page`);
  });

  it("reads a row filed before the name with the page's name, title and first line both", () => {
    expect(pageCopyShown(`Change the words on ${pageSectionKey(team)}`)).toBe(`Change the words on the ${team.label} page`);
    expect(pageCopyShown(`Page words: ${pageSectionKey(team)}`)).toBe(`Page words: the ${team.label} page`);
  });

  it("leaves a block no page claims, and every other title, as filed", () => {
    expect(pageCopyName("page-nothing-claims-this")).toBe("page-nothing-claims-this");
    expect(pageCopyShown("Change the words on the Team page")).toBe("Change the words on the Team page");
    expect(pageCopyShown("List Water Keeper")).toBe("List Water Keeper");
  });
});
