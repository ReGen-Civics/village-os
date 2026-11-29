// @vitest-environment jsdom
/**
 * THE KIT'S SMALLER PIECES: the "your move" card, the trail of stones, a face or initials, the list row, the rooms
 * row with "More rooms", and a place's small painting beside its name.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { KitFace, KitList, KitRow, KitStones, KitYourMove, initialsOf } from "./KitPieces";
import { KitPlaceName, KitRooms } from "./KitRooms";
import { gardenSpriteUrl } from "@shared/gardenArt";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

afterEach(cleanup);

describe("KitYourMove", () => {
  it("marks the card, names what waits and carries its act", () => {
    render(<KitYourMove title="Tomas for Community Steward" facts="Our review · Arrived 14 Nov" body="Shortlist this application." act={<button type="button">Open Tomas's application</button>} />);
    expect(screen.getByText("Your move")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Tomas for Community Steward" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Tomas's application" })).toBeTruthy();
  });
});

describe("KitStones", () => {
  it("lays walked, current and ahead stones in order, and says each state aloud", () => {
    render(
      <KitStones
        label="The road to launch"
        stones={[
          { label: "Purpose", state: "walked" },
          { label: "Roles", state: "current", note: "2 of 5 posted" },
          { label: "Launch vote", state: "ahead" },
        ]}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-state"))).toEqual(["walked", "current", "ahead"]);
    expect(items[1].getAttribute("aria-current")).toBe("step");
    expect(items[0].textContent).toContain("done");
    expect(items[1].textContent).toContain("you are here");
    expect(screen.getByText("2 of 5 posted")).toBeTruthy();
  });

  it("names who or what a waiting stone waits on", () => {
    render(
      <KitStones
        label="Paying Ada"
        stones={[
          { label: "Drafted", state: "walked" },
          { label: "Second signature", state: "waiting", waitsOn: "a second Treasurer" },
          { label: "Paid", state: "ahead" },
          { label: "Launch vote", state: "waiting" },
        ]}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-state"))).toEqual(["walked", "waiting", "ahead", "waiting"]);
    expect(items[1].textContent).toContain("Waits on a second Treasurer");
    expect(items[2].textContent).toContain("to come");
    expect(items[3].textContent).toContain("Waits on someone else");
  });

  it("lays across the top of a card", () => {
    render(<KitStones across label="Steps" stones={[{ label: "One", state: "walked" }]} />);
    expect(screen.getByRole("list", { name: "Steps" }).getAttribute("data-kit-stones")).toBe("across");
  });
});

describe("faces", () => {
  it("takes initials from the first and last names", () => {
    expect(initialsOf("Rosa")).toBe("R");
    expect(initialsOf("rosa maria lopez")).toBe("RL");
    expect(initialsOf("  ")).toBe("?");
  });

  it("shows a picture where there is one, and initials where there is none", () => {
    const { container } = render(
      <>
        <KitFace name="Pia Rossi" src="/uploads/pia.webp" />
        <KitFace name="Gus Oyelaran" />
      </>,
    );
    expect(container.querySelector('[data-kit-face="picture"]')!.getAttribute("src")).toBe("/uploads/pia.webp");
    expect(container.querySelector('[data-kit-face="initials"]')!.textContent).toBe("GO");
  });
});

describe("KitList and KitRow", () => {
  it("leads a row that names a person with their face, and marks the current row", () => {
    const { container } = render(
      <KitList label="Asking to come in">
        <KitRow title="Pia asked to be invited" line="25 Nov" person={{ name: "Pia Rossi" }} end={<button type="button">Let Pia in as a member</button>} current />
        <KitRow title="The shop's hours" />
      </KitList>,
    );
    const rows = container.querySelectorAll("[data-kit-row]");
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector("[data-kit-face]")!.textContent).toBe("PR");
    expect(rows[0].getAttribute("aria-current")).toBe("true");
    expect(rows[1].querySelector("[data-kit-face]")).toBeNull();
  });
});

describe("KitRooms", () => {
  const rooms = [
    { key: "prices", label: "Prices", href: "/admin/store/prices", redrawn: true },
    { key: "tokens", label: "Tokens", href: "/admin/store/tokens", redrawn: false },
    { key: "stock", label: "Stock", href: "/admin/store/stock", redrawn: true },
    { key: "orders", label: "Orders", href: "/admin/store/orders", redrawn: false },
  ];

  it("puts the redrawn rooms first and folds the rest behind More rooms at the end", () => {
    render(<KitRooms label="Rooms in the Store" rooms={rooms} current="prices" />);
    const nav = screen.getByRole("navigation", { name: "Rooms in the Store" });
    const shown = Array.from(nav.querySelectorAll("a, button")).map((el) => el.textContent);
    expect(shown).toEqual(["Prices", "Stock", "More rooms"]);
    expect(screen.getByRole("link", { name: "Prices" }).getAttribute("aria-current")).toBe("page");
    const more = screen.getByRole("button", { name: "More rooms" });
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Tokens" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Orders" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("link", { name: "Tokens" })).toBeNull();
  });

  it("keeps to one line", () => {
    render(<KitRooms label="Rooms" rooms={rooms} current="prices" />);
    const row = screen.getByRole("navigation").firstElementChild!;
    expect(row.className).toBe("kit-rooms-line");
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "kit.css"), "utf8");
    expect(css).toMatch(/\.kit-rooms-line \{ display: flex; flex-wrap: nowrap;/);
  });

  it("marks More rooms when the room you are in is folded, and opens a room through the caller", () => {
    const onOpen = vi.fn();
    render(<KitRooms label="Rooms" rooms={rooms} current="orders" onOpen={onOpen} />);
    const more = screen.getByRole("button", { name: "More rooms" });
    expect(more.hasAttribute("data-holds-current")).toBe(true);
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("link", { name: "Orders" }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ key: "orders" }));
  });

  it("draws no More rooms when every room is redrawn", () => {
    render(<KitRooms label="Rooms" rooms={rooms.filter((r) => r.redrawn)} current="prices" />);
    expect(screen.queryByRole("button", { name: "More rooms" })).toBeNull();
  });
});

describe("KitPlaceName", () => {
  it("sets the place's own garden painting small beside its name", () => {
    const { container } = render(<KitPlaceName place="store" name="The Store" line="Prices, stock and the shop's door" />);
    expect(screen.getByRole("heading", { level: 1, name: "The Store" })).toBeTruthy();
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(gardenSpriteUrl("store"));
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("height")).toBe("56");
  });

  it("shows the scaffolding while the place is not set up", () => {
    const { container } = render(<KitPlaceName place="tower" name="The Tower" scaffolding />);
    expect(container.querySelector("img")!.getAttribute("src")).toBe(gardenSpriteUrl("tower", true));
  });

  it("takes the Macaw Nest like every other place: its tree beside its name, at the painting's own shape", () => {
    const { container } = render(<KitPlaceName place="nest" name="The Macaw Nest" line="Agents: what they did, and who directed them" />);
    expect(screen.getByRole("heading", { level: 1, name: "The Macaw Nest" })).toBeTruthy();
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(gardenSpriteUrl("nest"));
    // 204 by 176, drawn 56 tall.
    expect(img.getAttribute("width")).toBe(String(Math.round((204 / 176) * 56)));
    expect(container.querySelector("[data-kit-place-name]")?.getAttribute("data-kit-place-name")).toBe("nest");
  });
});
