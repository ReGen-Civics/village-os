// @vitest-environment jsdom
/**
 * The grounds at two thirds (PASS-2, 28 Nov 2026): the wide map that fills its box, the "Needs you" strip of three
 * cards with "See everything waiting" and no "Open the next", the band's short line, the quick row's "More", and the
 * Macaw Nest as the eleventh place.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import type { ReactElement } from "react";
import { GARDEN_PLACE_KEYS, gardenSpriteUrl } from "@shared/gardenArt";
import Garden from "./Garden";
import GroundsHome from "./GroundsHome";
import NeedsStrip, { NEEDS_STRIP_CARDS, type NeedsItem } from "./NeedsStrip";
import Place from "./Place";
import { SceneryMenu, useGardenGround } from "./groundPick";
import { forgetPageCopy } from "./gardenMemory";
import StatusBand, { useLaunchShortLine } from "./StatusBand";
import { Grounds, wideRows } from "./Grounds";
import { GARDEN_PLACES, PLACE_SHORT_MAX } from "./places";

i18n.loadAndActivate({ locale: "en", messages: {} });
const show = (ui: ReactElement) => render(<I18nProvider i18n={i18n}>{<Garden>{ui}</Garden>}</I18nProvider>);
afterEach(() => {
  cleanup();
  localStorage.clear();
  forgetPageCopy();
});

const ITEMS: NeedsItem[] = [
  { key: "a", place: "hall", what: "Proposal: winter work days", who: { name: "Gus" }, since: "Since 21 Nov", door: { href: "/admin/review/a" } },
  { key: "b", place: "gate", what: "Asks to join the village", who: { name: "Tomas" }, since: "Since Tue 24 Nov", door: { href: "/admin/gate/b" } },
  { key: "c", place: "tower", what: "Two emails failed", who: { name: "Eli" }, door: { href: "/admin/tower/c" } },
  { key: "d", place: "store", what: "A fourth thing", door: { href: "/admin/store/d" } },
];

describe("the Macaw Nest, the eleventh place", () => {
  it("stands on the grounds with its name, its line and its painting", () => {
    show(<Grounds places={[{ place: "nest", href: "/admin/nest" }]} />);
    const door = screen.getByRole("link", { name: "The Macaw Nest" });
    expect(door.getAttribute("data-place")).toBe("nest");
    expect(door.querySelector(".gd-sprite")?.getAttribute("src")).toBe(gardenSpriteUrl("nest"));
    expect(door.textContent).toContain("Agents: what they did, and who directed them");
  });

  it("is one more place in the list every count reads", () => {
    expect(GARDEN_PLACE_KEYS).toContain("nest");
    expect(Object.keys(GARDEN_PLACES)).toHaveLength(GARDEN_PLACE_KEYS.length);
  });
});

describe("the wide map that fills its box", () => {
  const ALL = GARDEN_PLACE_KEYS.map((place) => ({ place, href: `/admin/${place}` }));

  it("gives every place its column and its row, and the land the rows' units", () => {
    const { container } = show(<Grounds places={ALL} fill />);
    const nav = container.querySelector(".gd-grounds")!;
    expect(nav.getAttribute("data-fill")).toBe("true");
    const units = wideRows(GARDEN_PLACE_KEYS).units;
    expect((container.querySelector(".gd-land") as HTMLElement).style.getPropertyValue("--gd-units")).toBe(String(units));
    for (const li of Array.from(container.querySelectorAll(".gd-places > li"))) {
      const key = li.querySelector(".gd-place")!.getAttribute("data-place") as keyof typeof GARDEN_PLACES;
      const style = (li as HTMLElement).style;
      expect(style.getPropertyValue("--gd-wx"), key).toBe(String(GARDEN_PLACES[key].wide.x));
      expect(li.getAttribute("data-row"), key).toBe(String(GARDEN_PLACES[key].wide.row));
    }
  });

  it("tucks the ground picker into the land's corner, and none above it", () => {
    const { container } = show(<Grounds places={ALL} fill />);
    expect(container.querySelector(".gd-land > .gd-picker-corner .gd-scenery")).toBeTruthy();
    expect(container.querySelector(".gd-grounds-head")).toBeNull();
  });

  it("draws no picker where the village has its own land art", () => {
    const { container } = show(<Grounds places={ALL} fill landImageUrl="/uploads/land.webp" />);
    expect(container.querySelector(".gd-picker-corner")).toBeNull();
  });
});

describe("Needs you, the strip under the map", () => {
  it("draws the first three as cards, each a door with what, who and its words", () => {
    show(<NeedsStrip items={ITEMS} seeAll={{ href: "/admin/fire" }} />);
    const strip = screen.getByRole("region", { name: "Needs you" });
    const cards = within(strip).getAllByRole("listitem");
    expect(cards).toHaveLength(NEEDS_STRIP_CARDS);
    const first = within(cards[0]).getByRole("link");
    expect(first.getAttribute("href")).toBe("/admin/review/a");
    expect(first.textContent).toContain("Proposal: winter work days");
    expect(first.textContent).toContain("Gus");
    // The door's word is "Open" and nothing more: what it opens is the card's title.
    expect(first.querySelector(".gd-need-door")?.textContent).toBe("Open");
    // Since when is said with the card and shown on hover.
    expect(first.getAttribute("title")).toBe("Since 21 Nov");
    expect(strip.textContent).not.toContain("A fourth thing");
  });

  it("ends with See everything waiting, which opens the Fire, and has no Open the next", () => {
    show(<NeedsStrip items={ITEMS} seeAll={{ href: "/admin/fire" }} />);
    const strip = screen.getByRole("region", { name: "Needs you" });
    expect(within(strip).getByRole("link", { name: "See everything waiting" }).getAttribute("href")).toBe("/admin/fire");
    expect(strip.textContent).not.toContain("Open the next");
  });

  it("says plainly when nothing waits, and its lantern is dark", () => {
    const { container } = show(<NeedsStrip items={[]} />);
    expect(screen.getByText("Nothing needs you.")).toBeTruthy();
    expect(container.querySelector(".gd-needs-title .gd-lantern")?.getAttribute("data-lit")).toBe("false");
  });

  it("stands under the map in the home, in the same column", () => {
    const { container } = show(<GroundsHome grounds={{ places: [{ place: "fire", href: "/admin/fire" }] }} needs={{ items: ITEMS }} />);
    const home = container.querySelector(".gd-home")!;
    expect(Array.from(home.children).map((c) => c.className.split(" ")[0])).toEqual(["gd-grounds", "gd-needs"]);
    expect(home.querySelector(".gd-grounds")?.getAttribute("data-fill")).toBe("true");
  });
});

describe("the band's short line", () => {
  function Band() {
    const short = useLaunchShortLine();
    return <StatusBand label="Launch · 10 open" sentence="Journey to Launch: 10 blocking items open · 11 recommended remaining" short={short(10, 11)} />;
  }

  it("shows the short line, and keeps the whole sentence for a screen reader and on hover", () => {
    const { container } = show(<Band />);
    const line = container.querySelector(".gd-band-short")!;
    expect(line.querySelector("strong")?.textContent).toBe("Launch: 10 open, 11 recommended");
    expect(line.querySelector("strong")?.getAttribute("aria-hidden")).toBe("true");
    expect(line.querySelector(".sr-only")?.textContent).toBe("Launch · 10 open. Journey to Launch: 10 blocking items open · 11 recommended remaining");
    expect(line.getAttribute("title")).toBe("Launch · 10 open. Journey to Launch: 10 blocking items open · 11 recommended remaining");
  });
});

describe("the quick row's More", () => {
  const rooms = ["Overview", "Members", "Settings", "History"].map((label) => ({ key: label, label, href: `/admin/hall/${label}` }));

  it("gives way to a last More, which opens the place, when the rooms overflow their one line", () => {
    // jsdom lays nothing out: the row reports an overflow until two rooms are left, as a narrow place would.
    const widths = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("gd-rooms") ? this.querySelectorAll(":scope > li").length * 60 : 0;
    });
    const client = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("gd-rooms") ? 180 : 0;
    });
    const { container } = show(<Place place="hall" href="/admin/hall" rooms={rooms} />);
    fireEvent.mouseEnter(container.querySelector(".gd-place-wrap")!);
    const row = container.querySelector(".gd-rooms")!;
    const items = Array.from(row.querySelectorAll(":scope > li"));
    expect(items.map((li) => li.textContent)).toEqual(["Overview", "Members", "More"]);
    const more = within(row as HTMLElement).getByRole("link", { name: "More rooms in The Hall" });
    expect(more.getAttribute("href")).toBe("/admin/hall");
    widths.mockRestore();
    client.mockRestore();
  });

  it("shows every room, and no More, when they fit", () => {
    const { container } = show(<Place place="hall" href="/admin/hall" rooms={rooms} />);
    fireEvent.mouseEnter(container.querySelector(".gd-place-wrap")!);
    expect(Array.from(container.querySelectorAll(".gd-rooms > li")).map((li) => li.textContent)).toEqual(["Overview", "Members", "Settings", "History"]);
  });
});

/** garden.css as rules: each selector with its body. */
const CSS_RULES = Array.from(
  fs.readFileSync(path.join(__dirname, "garden.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g),
  (m) => ({ selector: m[1].trim().replace(/\s+/g, " "), body: m[2] }),
);

describe("nothing on a plaque or a strip card is ever cut", () => {
  it("gives every place a plaque word of 16 characters or fewer", () => {
    expect(PLACE_SHORT_MAX).toBe(16);
    const words = GARDEN_PLACE_KEYS.map((k) => i18n._(GARDEN_PLACES[k].short));
    words.forEach((w, i) => {
      expect(w.length, GARDEN_PLACE_KEYS[i]).toBeGreaterThan(0);
      expect(w.length, `${GARDEN_PLACE_KEYS[i]}: ${w}`).toBeLessThanOrEqual(PLACE_SHORT_MAX);
    });
    // The Hall "People" and the Gate "Coming in" since the regroup (the lead, 30 Nov 2026, "YES").
    expect(words).toEqual(["Today", "People", "Coming in", "Words", "What runs", "Money", "Messages", "Health", "Village board", "Road to launch", "Agents", "Vitals"]);
  });

  it("draws only the plaque word on the map, and says the full line aloud", () => {
    show(<Grounds places={[{ place: "library", href: "/admin/library", note: "Pages, words and the agreements members sign" }]} />);
    const door = screen.getByRole("link", { name: "The Library" });
    expect(door.querySelector(".gd-place-line")?.textContent).toBe("Words");
    expect(door).toHaveAccessibleDescription(/Pages, words and the agreements members sign/);
  });

  it("uses no ellipsis and no line clamp on a plaque, a plaque's name or line, or a strip card", () => {
    const watched = /\.gd-plaque|\.gd-place-name|\.gd-place-line|\.gd-place-text|\.gd-need/;
    const cut = CSS_RULES.filter((r) => watched.test(r.selector) && /text-overflow\s*:\s*ellipsis|line-clamp/.test(r.body)).map((r) => r.selector);
    expect(cut).toEqual([]);
  });

  it("never hides the overflow of a card's name or its door, so neither can be cut", () => {
    const hides = CSS_RULES.filter((r) => /\.gd-need-(?:name|door|who)\b/.test(r.selector) && /overflow\s*:\s*hidden/.test(r.body)).map((r) => r.selector);
    expect(hides).toEqual([]);
    const name = CSS_RULES.find((r) => r.selector === ".gd-need-name")!.body;
    expect(name).toMatch(/white-space:\s*nowrap/);
  });
});

describe("Scenery: one small button and a real menu", () => {
  function Probe() {
    const { ground, setGround } = useGardenGround();
    return (
      <>
        <p data-testid="ground">{ground}</p>
        <SceneryMenu ground={ground} onChange={setGround} />
      </>
    );
  }

  it("is one button named Scenery, its menu closed until pressed", () => {
    show(<Probe />);
    const button = screen.getByRole("button", { name: "Scenery" });
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens a menu of the four grounds with the chosen one checked, and focus on it", () => {
    show(<Probe />);
    fireEvent.click(screen.getByRole("button", { name: "Scenery" }));
    const menu = screen.getByRole("menu", { name: "Scenery" });
    const items = within(menu).getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual(["Forest", "Valley", "Terraced hills", "Beachside"]);
    expect(items.map((i) => i.getAttribute("aria-checked"))).toEqual(["true", "false", "false", "false"]);
    expect(document.activeElement).toBe(items[0]);
  });

  it("walks with the arrow keys, picks with Enter and closes, and the pick is kept", () => {
    show(<Probe />);
    const button = screen.getByRole("button", { name: "Scenery" });
    fireEvent.keyDown(button, { key: "ArrowDown" });
    const menu = screen.getByRole("menu");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    const hills = within(menu).getByRole("menuitemradio", { name: "Terraced hills" });
    expect(document.activeElement).toBe(hills);
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement?.textContent).toBe("Beachside");
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement?.textContent).toBe("Forest");
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement?.textContent).toBe("Beachside");
    // Enter on a menu item is its press.
    fireEvent.click(document.activeElement as HTMLElement);
    expect(screen.getByTestId("ground").textContent).toBe("beach");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(within(screen.getByRole("menu")).getByRole("menuitemradio", { name: "Beachside" }).getAttribute("aria-checked")).toBe("true");
  });

  it("closes with Escape and gives focus back to the button, choosing nothing", () => {
    show(<Probe />);
    const button = screen.getByRole("button", { name: "Scenery" });
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(screen.getByTestId("ground").textContent).toBe("forest");
  });

  it("is the map's only picker: the Grounds draw the Scenery button, never the four-button row", () => {
    show(<Grounds places={[{ place: "fire", href: "/admin/fire" }]} fill />);
    expect(screen.getByRole("button", { name: "Scenery" }).closest(".gd-picker-corner")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "The ground behind your garden" })).toBeNull();
  });
});
