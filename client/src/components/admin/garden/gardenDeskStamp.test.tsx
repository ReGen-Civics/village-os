// @vitest-environment jsdom
/**
 * THE DESK'S "UNDER CONSTRUCTION" STAMP (Rye, 28 Nov 2026: "Keep it for now, just show an under construction stamp
 * for now over whatever is currently built"). The Desk lens stays reachable and unchanged underneath: this holds that
 * the stamp is on the Desk and not on the Grounds, that it is heard once, and that every place under it is still a door.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import type { ReactElement } from "react";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { Desk, Garden, Grounds, type GardenPlaceState } from "./index";

beforeEach(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
afterEach(cleanup);

const show = (ui: ReactElement) =>
  render(
    <I18nProvider i18n={i18n}>
      <Garden>{ui}</Garden>
    </I18nProvider>,
  );

const href = (place: string) => `/admin/${place}`;
const PLACES: GardenPlaceState[] = GARDEN_PLACE_KEYS.map((place) => ({ place, href: href(place), waiting: place === "hall" ? 3 : 0 }));

describe("the Desk's under-construction stamp", () => {
  it("shows on the Desk lens, in plain words, and not on the Grounds", () => {
    const desk = show(<Desk places={PLACES} />);
    expect(screen.getByRole("note").textContent).toBe("Under construction");
    desk.unmount();
    show(<Grounds places={PLACES} />);
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.queryByText("Under construction")).toBeNull();
  });

  it("is announced once, as one note, and is not repeated by any place", () => {
    show(<Desk places={PLACES} />);
    const desk = screen.getByRole("navigation", { name: "Places" });
    expect(within(desk).getAllByRole("note")).toHaveLength(1);
    expect(desk.textContent?.match(/Under construction/g)).toHaveLength(1);
    // Never inside a door, so a place's own name does not carry it.
    for (const door of within(desk).getAllByRole("link")) expect(door.textContent).not.toContain("Under construction");
  });

  it("leaves the Desk as it was: the same places, counted by the list, the Macaw Nest and the Sun Watchtower among them, still links to their own pages, and still clickable", () => {
    const onOpen = vi.fn();
    show(<Desk places={[{ place: "hall", onOpen, waiting: 1 }, ...PLACES.filter((p) => p.place !== "hall")]} />);
    const desk = screen.getByRole("navigation", { name: "Places" });
    expect(within(desk).getAllByRole("listitem")).toHaveLength(GARDEN_PLACE_KEYS.length);
    const links = within(desk).getAllByRole("link");
    expect(links).toHaveLength(GARDEN_PLACE_KEYS.length - 1);
    expect(links.map((a) => a.getAttribute("href"))).toEqual(PLACES.filter((p) => p.place !== "hall").map((p) => href(p.place)));
    fireEvent.click(within(desk).getByRole("button", { name: /The Hall/ }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("is drawn in the garden's stylesheet alone, in a corner, and lets every click through", () => {
    const css = readFileSync(path.resolve(__dirname, "garden.css"), "utf8");
    const rule = css.match(/\.gd-desk-stamp\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/pointer-events:\s*none/);
    expect(rule).toMatch(/position:\s*absolute/);
    expect(css).toMatch(/\.gd-desk\s*\{[^}]*position:\s*relative/);
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });
});
