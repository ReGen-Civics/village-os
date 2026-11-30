// @vitest-environment jsdom
/**
 * THE FOUNDER'S RULE, FIRST (design STAGE.md 2.8 and section 7: "never a 404; a plain line that says so, and the
 * switch"). With the story pages off, every view of the Stage draws the Stage and its plain story line, and nothing
 * here draws the not-found page. The door opens the Stage's own first view, at an address a person can share.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

let config: Record<string, unknown> | null = null;
let failed = false;
vi.mock("@/lib/gameApi", async (original) => ({
  ...(await original<typeof import("@/lib/gameApi")>()),
  useGameConfig: () => config,
  useConfigFailed: () => failed,
  authToken: () => null,
  useCatalyst: () => ({ aName: "Ada" }),
}));

import { View } from "./panel";
import { PLACE, STAGE_VIEWS } from "./place";
import { firstView, hasView, viewFromSearch, viewsOf } from "@/components/admin/gardenMount/placeKit";

/** A written plan of five items: one confirmed, one delivered and waiting, two open decisions. */
const JOURNEY = {
  checkboxes: { t2: 2, t3: 1 },
  copy: {},
  kanban: {},
  decisions: {},
  resources: [],
  owners: {},
  plan: {
    revision: 1,
    intro: "The first season of building.",
    partnerName: "Builders",
    weeks: [
      { id: "w1", label: "Week 1", goal: "Water.", tasks: [{ id: "t1", text: "Dig the well", status: "pending" }, { id: "t2", text: "Mark the paths", status: "done" }, { id: "t3", text: "Choose the tank", status: "unheard-of" }] },
      { id: "w2", label: "Week 2", goal: "Shelter.", tasks: [{ id: "t4", text: "Raise the roof", status: "pending" }, { id: "t5", text: "Order timber", status: "collab" }] },
    ],
    decisions: [
      { id: "d1", title: "Which well first", description: "North or south.", options: ["North", "South"] },
      { id: "d2", title: "Roof material", description: "Thatch or tin.", options: ["Thatch", "Tin"] },
    ],
  },
};

const draw = (view: string, onOpenTab = vi.fn()) => render(<View view={view} params={{}} token="tok" onOpenTab={onOpenTab} onOpenView={vi.fn()} />);

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("/api/journey/state") ? JOURNEY : {}), { status: 200 })));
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
      expect(viewFromSearch(`?place=stage&view=${v}`)).toMatchObject({ place: "stage", view: v });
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

describe("the board in the Stage", () => {
  it("is drawn whatever the story switch says, with the plain line above it, its parts as tiles that name their source, and counts in place of the meter", async () => {
    const { container } = draw("board");
    expect(container.querySelector("[data-stage-story]")?.getAttribute("data-stage-story")).toBe("off");
    await waitFor(() => expect(screen.getByText("1 of 5 items confirmed. 1 more delivered and waiting on a confirmation.")).toBeTruthy());
    for (const tile of ["timeline", "kanban", "decisions", "discussion", "documents", "economics", "links", "progress"]) {
      expect(container.querySelector(`[data-stage-tile="${tile}"]`), tile).toBeTruthy();
    }
    expect(screen.getByText("From the plan the team keeps here. Saved for every admin.")).toBeTruthy();
    expect(container.querySelector("[data-stage-tile=decisions]")?.textContent).toContain("2 open");
    // No meter: no percentage and no "Launch progress" bar, and none of the old page's names.
    expect(container.textContent).not.toMatch(/%|Launch progress|Command Centre|Internal Tool/);
    // The board's own views draw inside the tile: the plan's buckets.
    expect(screen.getByText("Dig the well")).toBeTruthy();
  });

  it("opens a part in place, and Build progress opens the old room", async () => {
    const onOpenTab = vi.fn();
    const { container } = draw("board", onOpenTab);
    await waitFor(() => expect(screen.getByText("Dig the well")).toBeTruthy());
    (container.querySelector("[data-stage-tile=decisions]") as HTMLButtonElement).click();
    await waitFor(() => expect(screen.getByText("Which well first")).toBeTruthy());
    expect(container.querySelector("[data-stage-tile-open]")?.getAttribute("data-stage-tile-open")).toBe("decisions");
    (container.querySelector("[data-stage-tile=progress]") as HTMLButtonElement).click();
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
