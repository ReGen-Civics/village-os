// @vitest-environment jsdom
/**
 * THE GREENHOUSE'S OLD SEASON PAGE STAYS REACHABLE (train 155): the place's row drops the old "Season" room because the
 * Season view carries the same name, so the view's "Change the seasons" door is that page's only way in from the
 * place. It is drawn when the seasons load, and when their read fails too.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import SeasonView, { seasonDay } from "./SeasonView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Season view's door to the old Season page", () => {
  it("is there when the seasons did not load, and opens the old page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    const onOpenTab = vi.fn();
    render(<SeasonView token="tok" onOpenTab={onOpenTab} />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    screen.getByRole("button", { name: "Change the seasons" }).click();
    expect(onOpenTab).toHaveBeenCalledWith("season");
  });
});

/* A season's days in the reader's own words (mobile pass, 7 Dec 2026): the stored "2026-11-06" is never shown. */
describe("a season's days", () => {
  it("reads a stored calendar day as a local day in the reader's language", () => {
    expect(seasonDay("2026-11-06", "en-US")).toBe("Nov 6, 2026");
    expect(seasonDay("2027-01-31", "en-US")).toBe("Jan 31, 2027");
  });

  it("shows anything that is not a calendar day as it came (control)", () => {
    expect(seasonDay("next spring", "en-US")).toBe("next spring");
    expect(seasonDay(undefined, "en-US")).toBe("");
  });

  it("never prints the stored form on the view", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ seasons: [{ id: "s1", name: "Dry season", startsOn: "2026-11-06", endsOn: "2027-04-30" }], currentId: "s1" }),
    })));
    const { container } = render(<SeasonView token="tok" onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-greenhouse-season-now]")).toBeTruthy());
    expect(container.textContent).not.toContain("2026-11-06");
    expect(container.textContent).not.toContain("2027-04-30");
  });
});
