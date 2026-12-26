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
const line = (applications: number, applicationsYours: number, over: Partial<InboxCounts> = {}, held = 0) =>
  render(<I18nProvider i18n={i18n}><p><DecisionsLine held={held} counts={{ decisions: 2, applications, applicationsYours, blocked: 0, unknown: [], waiting: 0, ...over }} /></p></I18nProvider>).container.textContent;

describe("the one count's line, for the proposals it lists", () => {
  it("those that wait on the reader stand in the same sentence, with their own number and nothing about counting (23 Dec 2026)", () => {
    expect(line(2, 1, { decisions: 5 })).toBe("5 decisions wait on you, and 1 proposal.");
    expect(line(3, 3, { decisions: 1 })).toBe("1 decision waits on you, and 3 proposals.");
    expect(line(3, 2, { blocked: 1 }, 4)).toBe("2 decisions wait on you, and 2 proposals. 1 blocked. 4 held.");
  });
  it("none waits on the reader: it says so, and the decisions are unchanged", () => {
    expect(line(8, 0)).toBe("2 decisions wait on you. 8 proposals are listed for you to read; none waits on you.");
  });
  it("only proposals wait: they are the sentence, with no zero before them", () => {
    expect(line(1, 1, { decisions: 0 })).toBe("1 proposal waits on you.");
  });
  it("a queue that did not load keeps the count a floor, or unknown, and the proposals are still said", () => {
    expect(line(2, 1, { unknown: ["application"] })).toBe("At least 2 decisions wait on you, and 1 proposal. 1 queue did not load, so its number is unknown.");
    expect(line(2, 2, { decisions: 0, unknown: ["application"] })).toBe("How many decisions wait on you is unknown. 2 proposals wait on you. 1 queue did not load, so its number is unknown.");
  });
});

describe("the line split for a tile (the Sun Watchtower)", () => {
  const part = (p: "all" | "count" | "rest", unknown: InboxCounts["unknown"] = []) =>
    render(<I18nProvider i18n={i18n}><p><DecisionsLine part={p} counts={{ decisions: 0, applications: 5, applicationsYours: 0, blocked: 1, unknown, waiting: 0 }} /></p></I18nProvider>).container.textContent;
  it("the count with what stands beside it, and the rest, together say the whole line", () => {
    expect(part("count")).toBe("0 decisions wait on you. 1 blocked.");
    expect(part("rest")).toBe("5 proposals are listed for you to read; none waits on you.");
    expect(part("all")).toBe(`${part("count")} ${part("rest")}`);
  });
  it("the proposals that wait on the reader are the rest's own sentence there", () => {
    const tile = (p: "count" | "rest") => render(<I18nProvider i18n={i18n}><p><DecisionsLine part={p} counts={{ decisions: 3, applications: 5, applicationsYours: 2, blocked: 0, unknown: [], waiting: 0 }} /></p></I18nProvider>).container.textContent;
    expect([tile("count"), tile("rest")]).toEqual(["3 decisions wait on you.", "2 proposals wait on you."]);
  });
  it("a queue that did not load goes with the rest, with one space between", () => {
    expect(part("rest", ["application"])).toBe("5 proposals are listed for you to read; none waits on you. 1 queue did not load, so its number is unknown.");
  });
});
