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
