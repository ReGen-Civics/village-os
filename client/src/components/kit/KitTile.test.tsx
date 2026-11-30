// @vitest-environment jsdom
/**
 * THE KIT'S VITAL TILE: every tile is a door, says how fresh it is, writes its words beside any graphic, and offers
 * Try again only on a read that failed, outside the door.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { KitTile, KitTiles, meterShare } from "./KitTile";

afterEach(cleanup);

const tile = (props: Partial<Parameters<typeof KitTile>[0]> = {}) =>
  render(
    <KitTiles label="The Store" id="t-store">
      <KitTile id="store.purse" name="Money" value="$380 left" line="Of $500 planned this moon." state="known" href="/admin?place=store&view=now" where="Open the Store" fresh="Read at 14:05" meter={{ value: 380, max: 500 }} {...props} />
    </KitTiles>,
  );

describe("the kit's vital tile", () => {
  it("is one door to the room, with its words, its freshness and a meter that carries no words of its own", () => {
    const onOpen = vi.fn();
    tile({ onOpen });
    const door = screen.getByRole("link");
    expect(door.getAttribute("href")).toBe("/admin?place=store&view=now");
    expect(door.textContent).toContain("$380 left");
    expect(door.textContent).toContain("Of $500 planned this moon.");
    expect(door.textContent).toContain("Read at 14:05");
    const meter = door.querySelector("svg")!;
    expect(meter.getAttribute("aria-hidden")).toBe("true");
    expect(meter.getAttribute("data-kit-meter")).toBe("76");
    fireEvent.click(door);
    expect(onOpen).toHaveBeenCalledWith("/admin?place=store&view=now");
    expect(screen.getByRole("heading", { name: "The Store" })).toBeTruthy();
  });

  it("leaves a new-tab press to the browser", () => {
    const onOpen = vi.fn();
    tile({ onOpen });
    fireEvent.click(screen.getByRole("link"), { ctrlKey: true });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("offers Try again on a failed read, outside the door, and draws no meter for it", () => {
    const onAgain = vi.fn();
    tile({ state: "unknown", value: "Not known", again: { label: "Try again", onAgain } });
    const again = screen.getByRole("button", { name: "Try again" });
    expect(screen.getByRole("link").contains(again)).toBe(false);
    expect(screen.getByRole("link").querySelector("svg")).toBeNull();
    fireEvent.click(again);
    expect(onAgain).toHaveBeenCalled();
  });

  it("offers no Try again to a person the room is closed to", () => {
    tile({ state: "refused", value: "Closed to you", again: { label: "Try again", onAgain: () => {} } });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("fills a meter only for numbers it can trust", () => {
    expect(meterShare(5, 14)).toBeCloseTo(5 / 14);
    expect(meterShare(5, 0)).toBe(0);
    expect(meterShare(20, 14)).toBe(1);
    expect(meterShare(Number.NaN, 14)).toBe(0);
  });

  it("carries kit classes only, and draws its picture without a chart library or an icon set", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const src = fs.readFileSync(path.join(here, "KitTile.tsx"), "utf8");
    for (const m of Array.from(src.matchAll(/className="([^"]+)"/g))) for (const c of m[1].split(/\s+/)) expect(c.startsWith("kit-"), c).toBe(true);
    expect(src).not.toMatch(/from "(lucide-react|recharts|chart\.js|d3)/);
  });
});
