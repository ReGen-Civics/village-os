// @vitest-environment jsdom
/**
 * The grounds at two thirds (PASS-2, 28 Nov 2026): the wide map that fills its box, the "Needs you" strip of three
 * cards with "See everything waiting" and no "Open the next", the band's short line, the quick row's "More", and the
 * Macaw Nest as the eleventh place.
 */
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
import StatusBand, { useLaunchShortLine } from "./StatusBand";
import { Grounds, wideRows } from "./Grounds";
import { GARDEN_PLACES } from "./places";

i18n.loadAndActivate({ locale: "en", messages: {} });
const show = (ui: ReactElement) => render(<I18nProvider i18n={i18n}>{<Garden>{ui}</Garden>}</I18nProvider>);
afterEach(cleanup);

const ITEMS: NeedsItem[] = [
  { key: "a", place: "hall", what: "Proposal: winter work days", who: { name: "Gus" }, since: "Since 21 Nov", door: { label: "Open proposal", href: "/admin/review/a" } },
  { key: "b", place: "gate", what: "Asks to join the village", who: { name: "Tomas" }, since: "Since Tue 24 Nov", door: { label: "Open application", href: "/admin/gate/b" } },
  { key: "c", place: "tower", what: "Two emails failed", who: { name: "Eli" }, door: { label: "Open them", href: "/admin/tower/c" } },
  { key: "d", place: "store", what: "A fourth thing", door: { label: "Open it", href: "/admin/store/d" } },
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
    expect(container.querySelector(".gd-land > .gd-picker-corner .gd-ground-picker")).toBeTruthy();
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
    expect(first.textContent).toContain("Open proposal");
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
