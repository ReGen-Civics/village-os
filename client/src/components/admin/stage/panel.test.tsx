// @vitest-environment jsdom
/**
 * THE FOUNDER'S RULE, FIRST (design STAGE.md 2.8 and section 7: "never a 404; a plain line that says so, and the
 * switch"). With the story pages off, every view of the Stage draws the Stage and its plain story line, and nothing
 * here draws the not-found page. The door opens the Stage's own first view, at an address a person can share.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

let config: Record<string, unknown> | null = null;
let failed = false;
vi.mock("@/lib/gameApi", () => ({ useGameConfig: () => config, useConfigFailed: () => failed, authToken: () => null }));

import { View } from "./panel";
import { PLACE, STAGE_VIEWS } from "./place";
import { firstView, hasView, viewFromSearch, viewsOf } from "@/components/admin/gardenMount/placeKit";

const draw = (view: string, onOpenTab = vi.fn()) => render(<View view={view} token="tok" onOpenTab={onOpenTab} onOpenView={vi.fn()} />);

beforeEach(() => {
  localStorage.clear();
  config = { brochurePages: false, brochureHidden: [], brochureOpen: [] };
  failed = false;
});
afterEach(cleanup);

describe("the Stage's place", () => {
  it("declares its views to the shell, and its door opens the first of them", () => {
    expect(viewsOf("stage").map((v) => v.key)).toEqual([...STAGE_VIEWS]);
    expect(firstView("stage")).toBe(PLACE.first);
    for (const v of STAGE_VIEWS) {
      expect(hasView("stage", v)).toBe(true);
      expect(viewFromSearch(`?place=stage&view=${v}`)).toEqual({ place: "stage", view: v });
    }
  });
});

describe("the Stage, with the story pages off", () => {
  for (const view of STAGE_VIEWS) {
    it(`draws the ${view} view with the plain line, and never the not-found page`, () => {
      const { container } = draw(view);
      expect(container.querySelector("[data-stage]")).toBeTruthy();
      expect(container.querySelector("[data-stage-story]")?.getAttribute("data-stage-story")).toBe("off");
      expect(screen.getByText(/Your story pages are off\./)).toBeTruthy();
      expect(container.textContent).not.toMatch(/Off the trail|404/);
    });
  }

  it("opens Build progress, the milestones room, from How we appear", () => {
    const onOpenTab = vi.fn();
    draw("face", onOpenTab);
    screen.getByRole("button", { name: "Open Build progress" }).click();
    expect(onOpenTab).toHaveBeenCalledWith("milestones");
  });
});

describe("the story line", () => {
  it("counts the pages a visitor can open while the story pages show", () => {
    config = { brochurePages: true, brochureHidden: ["/housing", "/team"], brochureOpen: [] };
    draw("face");
    expect(screen.getByText("Your story pages are showing. Visitors see your home page and the 14 pages listed here.")).toBeTruthy();
  });

  it("says plainly when the switches did not load, and never shows them as off", () => {
    config = null;
    failed = true;
    const { container } = draw("face");
    expect(container.querySelector("[data-stage-story]")?.getAttribute("data-stage-story")).toBe("failed");
    expect(screen.getByText(/didn't load/)).toBeTruthy();
  });
});
