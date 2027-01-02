// @vitest-environment jsdom
/**
 * AFTER A SAVE (the lead, 14 Dec 2026): the applicant reads what they changed in their own words, "Your photo", the same
 * as their record of edits, never the reviewers' "Their photo".
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { EditSaved } from "./EditSaved";

i18n.load("en", {});
i18n.activate("en");
afterEach(cleanup);

describe("after a save", () => {
  it("names what the applicant changed in the second person", () => {
    render(
      <I18nProvider i18n={i18n}>
        <EditSaved changed={["why", "socials", "photo"]} back="/application-status/x" onMore={() => {}} />
      </I18nProvider>,
    );
    const box = document.querySelector("[data-edit-saved]")?.textContent ?? "";
    expect(box).toContain("Why you, Your social links, Your photo");
    expect(box).not.toMatch(/Their |Why them/);
  });
});
