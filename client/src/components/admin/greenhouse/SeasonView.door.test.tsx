// @vitest-environment jsdom
/**
 * THE GREENHOUSE'S OLD SEASON PAGE STAYS REACHABLE (train 155): the place's row drops the old "Season" room because the
 * Season view carries the same name, so the view's "Change the seasons" door is that page's only way in from the
 * place. It is drawn when the seasons load, and when their read fails too.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import SeasonView from "./SeasonView";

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
