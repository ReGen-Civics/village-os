// @vitest-environment jsdom
/**
 * THE ONE COUNT'S LINE SAYS WHOSE THE LISTED PROPOSALS ARE (QA #7, the lead, 30 Nov 2026). An admin with no seat may read
 * the desk, and none of it waits on them: the line said "8 applications are listed" as if all eight were theirs, while
 * the Watchtower said nothing waited on them. The totals do not change; only the words follow `applicationsYours`.
 */
import { render } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import DecisionsLine from "./DecisionsLine";
import type { InboxCounts } from "./useReviewInbox";

i18n.loadAndActivate({ locale: "en", messages: {} });
const line = (applications: number, applicationsYours: number) =>
  render(<I18nProvider i18n={i18n}><p><DecisionsLine counts={{ decisions: 2, applications, applicationsYours, blocked: 0, unknown: [], waiting: 0 }} /></p></I18nProvider>).container.textContent;

describe("the one count's line, for the proposals it lists", () => {
  it("all of them wait on the reader: the sentence as it was", () => {
    expect(line(3, 3)).toContain("3 applications are listed, and are not counted.");
  });
  it("none waits on the reader: it says so, and the decisions are unchanged", () => {
    const text = line(8, 0);
    expect(text).toContain("2 decisions waiting on you.");
    expect(text).toContain("8 proposals are listed for you to read; none waits on you.");
  });
  it("some wait on the reader: it says how many", () => {
    expect(line(8, 2)).toContain("8 proposals are listed, and are not counted. 2 of them wait on you.");
  });
});

describe("the line split for a tile (the Sun Watchtower)", () => {
  const part = (p: "all" | "count" | "rest", unknown: InboxCounts["unknown"] = []) =>
    render(<I18nProvider i18n={i18n}><p><DecisionsLine part={p} counts={{ decisions: 0, applications: 5, applicationsYours: 0, blocked: 1, unknown, waiting: 0 }} /></p></I18nProvider>).container.textContent;
  it("the count with what stands beside it, and the rest, together say the whole line", () => {
    expect(part("count")).toBe("0 decisions waiting on you. 1 blocked.");
    expect(part("rest")).toBe("5 proposals are listed for you to read; none waits on you.");
    expect(part("all")).toBe(`${part("count")} ${part("rest")}`);
  });
  it("a queue that did not load goes with the rest, with one space between", () => {
    expect(part("rest", ["application"])).toBe("5 proposals are listed for you to read; none waits on you. 1 queue did not load, so its number is unknown.");
  });
});
