// @vitest-environment jsdom
/**
 * A holder of the onboarding role who is not an admin reaches every page of the Gate from the Gate itself (applications
 * drive, 30 Nov 2026): the member garden drew "Coming in" with no row, so "The board" (the kanban, the votes, the
 * comments) was reachable only by typing its address. Since the one board (the lead, 30 Nov 2026) the Gate is one page,
 * so it has no row at all, and Coming in's old address lands on the board (shared/gardenHomes.ts).
 */
import { render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { MemberPlaceViews } from "./MemberGarden";

i18n.loadAndActivate({ locale: "en", messages: {} });
const draw = (place: "gate" | "spring", view: string) => render(<I18nProvider i18n={i18n}><MemberPlaceViews view={{ place, view, params: {} } as any} /></I18nProvider>);

describe("the member garden's row of a place's own pages", () => {
  it("draws no row for the Gate, which is one board (the lead, 30 Nov 2026), and never the hidden one-application view", () => {
    draw("gate", "board");
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(document.querySelector("[data-place-views]")).toBeNull();
  });
});
