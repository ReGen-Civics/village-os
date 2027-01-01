// @vitest-environment jsdom
/**
 * Admin's look (adminLook.ts): night for everybody until a person asks for the light one, worn by the whole page while
 * Admin is open, and taken off when they leave, with their own light or dark for the site put back untouched.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MODE_KEY } from "@/lib/colourMode";
import { ADMIN_LOOK_KEY, setAdminLook, useAdminLook, useAdminPageLook } from "./adminLook";

const root = document.documentElement;
const worn = () => [root.dataset.mode, root.dataset.adminLook];

function Page() {
  useAdminPageLook();
  return <Piece />;
}
function Piece() {
  return <p data-testid="look">{useAdminLook()}</p>;
}

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("data-mode");
  root.removeAttribute("data-admin-look");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setAdminLook("night");
});

describe("Admin's look", () => {
  it("is night by default, whatever the person chose for the rest of the site", () => {
    for (const site of [null, "light", "dark"]) {
      localStorage.clear();
      if (site) localStorage.setItem(MODE_KEY, site);
      render(<Page />);
      expect(worn(), String(site)).toEqual(["dark", undefined]);
      cleanup();
    }
  });

  it("turns light on the person's word, at once and on the next visit, and back", () => {
    render(<Page />);
    act(() => setAdminLook("day"));
    expect(worn()).toEqual(["light", "day"]);
    expect(screen.getByTestId("look").textContent).toBe("day");
    cleanup();
    render(<Page />);
    expect(worn()).toEqual(["light", "day"]);
    act(() => setAdminLook("night"));
    expect(worn()).toEqual(["dark", undefined]);
  });

  it("leaving Admin puts the person's own mode back, and never writes it", () => {
    for (const site of ["light", "dark"]) {
      localStorage.setItem(MODE_KEY, site);
      const { unmount } = render(<Page />);
      act(() => setAdminLook(site === "dark" ? "day" : "night"));
      unmount();
      expect(worn(), site).toEqual([site, undefined]);
      expect(root.style.backgroundColor).toBe("");
      expect(localStorage.getItem(MODE_KEY)).toBe(site);
    }
  });

  it("the old admin's own night switch is not a choice of the light look: a device that had it light opens at night", () => {
    localStorage.setItem("admin.night", "0");
    render(<Page />);
    expect(worn()).toEqual(["dark", undefined]);
  });

  it("holds the village's light paper aside while Admin is open, whenever it arrives, and gives it back on leaving", async () => {
    root.setAttribute("data-paper", "sea-chart");
    const { unmount } = render(<Page />);
    act(() => setAdminLook("day"));
    expect(root.hasAttribute("data-paper")).toBe(false);
    // The village's settings arrive after the page (main.tsx): the paper is put on again, and taken off before it is seen.
    root.setAttribute("data-paper", "sea-chart");
    await act(async () => { await Promise.resolve(); });
    expect(root.hasAttribute("data-paper")).toBe(false);
    unmount();
    expect(root.getAttribute("data-paper")).toBe("sea-chart");
    root.removeAttribute("data-paper");
  });

  it("a browser that refuses storage still changes the look, for the visit", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("refused"); });
    render(<Page />);
    act(() => setAdminLook("day"));
    expect(worn()).toEqual(["light", "day"]);
  });

  it("follows the choice made in another tab", () => {
    render(<Page />);
    localStorage.setItem(ADMIN_LOOK_KEY, "day");
    act(() => { window.dispatchEvent(new Event("storage")); });
    expect(worn()).toEqual(["light", "day"]);
  });
});
