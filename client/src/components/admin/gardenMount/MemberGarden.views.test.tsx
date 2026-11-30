// @vitest-environment jsdom
/**
 * A holder of the onboarding role who is not an admin reaches every page of the Gate from the Gate itself (applications
 * drive, 30 Nov 2026): the member garden drew "Coming in" with no row, so "The board" (the kanban, the votes, the
 * comments) was reachable only by typing its address.
 */
import { render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { MemberPlaceViews } from "./MemberGarden";

i18n.loadAndActivate({ locale: "en", messages: {} });
const draw = (place: "gate" | "spring", view: string) => render(<I18nProvider i18n={i18n}><MemberPlaceViews view={{ place, view, params: {} } as any} /></I18nProvider>);

describe("the member garden's row of a place's own pages", () => {
  it("draws the Gate's board beside Coming in, marks the page open, and never the hidden one-application view", () => {
    draw("gate", "coming-in");
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("data-place-view"))).toEqual(["board", "coming-in"]);
    expect(links[0].getAttribute("href")).toBe("/admin?place=gate&view=board");
    expect(links[1].getAttribute("aria-current")).toBe("page");
    expect(links[0].getAttribute("aria-current")).toBeNull();
  });
});
