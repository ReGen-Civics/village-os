// @vitest-environment jsdom
/**
 * A PERSON'S OWN NAMES FOR THE BUILDINGS, FROM THE YOU MENU (Rye, 27 Nov 2026): kept in this browser, seen on the map at
 * once, and the building's real name never lost.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Garden, GARDEN_NAMES_KEY, GARDEN_PLACE_KEYS, Place } from "@/components/admin/garden";
import AdminHeader, { YouMenuMore } from "@/components/admin/AdminHeader";
import { BuildingNames } from "./BuildingNames";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const page = (here: "store" | null = "store") => (
  <Garden personKey="7">
    <YouMenuMore.Provider value={<BuildingNames here={here} />}>
      <AdminHeader villageName="Fenmere" siteUrl="" tab="home" title={{ name: "The Store", help: "" }} userName="Ada Fenwick" night onSignOut={() => {}} />
    </YouMenuMore.Provider>
    <Place place="store" href="/s" />
  </Garden>
);
const openMenu = () => {
  fireEvent.click(screen.getByRole("button", { name: /^Your settings/ }));
  const fold = document.querySelector<HTMLDetailsElement>("[data-building-names]")!;
  fold.open = true;
  return within(fold);
};

describe("Your names for the buildings", () => {
  it("starts on the building the person is in, keeps their name in this browser, and shows it on the building at once", () => {
    render(page());
    const menu = openMenu();
    expect((menu.getByLabelText("Building") as HTMLSelectElement).value).toBe("store");
    fireEvent.change(menu.getByLabelText("Your name for The Store"), { target: { value: "The Purse" } });
    fireEvent.click(menu.getByRole("button", { name: "Keep this name" }));
    expect(screen.getByRole("link", { name: "The Purse" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(`${GARDEN_NAMES_KEY}:7`)!)).toEqual({ store: "The Purse" });
  });

  it("lists every building by its real name, with the person's own beside it, and gives the real one back", () => {
    localStorage.setItem(`${GARDEN_NAMES_KEY}:7`, JSON.stringify({ store: "The Purse" }));
    render(page(null));
    const menu = openMenu();
    const pick = menu.getByLabelText("Building") as HTMLSelectElement;
    expect(pick.options).toHaveLength(GARDEN_PLACE_KEYS.length);
    expect(Array.from(pick.options, (o) => o.text)).toContain("The Store: yours is The Purse");
    fireEvent.change(pick, { target: { value: "store" } });
    fireEvent.click(menu.getByRole("button", { name: "Use the village's name again" }));
    expect(screen.getByRole("link", { name: "The Store" })).toBeTruthy();
    expect(localStorage.getItem(`${GARDEN_NAMES_KEY}:7`)).toBeNull();
  });

  it("is in the garden's You menu only: the header drawn without the garden has no such fold", () => {
    render(<AdminHeader villageName="Fenmere" siteUrl="" tab="home" userName="Ada" night onSignOut={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /^Your settings/ }));
    expect(document.querySelector("[data-building-names]")).toBeNull();
  });
});
