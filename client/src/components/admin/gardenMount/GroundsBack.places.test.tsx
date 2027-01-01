// @vitest-environment jsdom
/**
 * THE WAY BACK, THE SAME ON EVERY PLACE (the lead, 1 Dec 2026: "in the corner in all the places the same to make it easy
 * to go back"). Every place the garden has, opened in Admin's shell and in the member garden, draws the one control
 * (garden/GroundsBack.tsx): the arrow and "The grounds", in its own solid class, the FIRST stop for the keyboard in the
 * place's section. A new place added to GARDEN_PLACE_KEYS is opened here too, so it cannot skip it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("./useLanterns", () => ({ useLanterns: () => ({ phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource: {}, split: true }) }));
const railed = vi.hoisted(() => ({ on: false }));
vi.mock("./placeKit", async (load) => {
  const real = await load<typeof import("./placeKit")>();
  // The places' own panels are lazy chunks: here each draws a marker, so only the shell around them is under test.
  const Part = () => <p data-testid="place-part">a place's own part</p>;
  const Rail = () => <p data-testid="place-rail">a place's rail <button type="button">rail act</button></p>;
  return { ...real, lazyPart: () => Part, usePlaceParts: (p: string | null) => (railed.on && p ? { Rail } : null) };
});

import AdminGardenShell, { PHONE } from "./AdminGardenShell";
import MemberGarden from "./MemberGarden";
import { navGroups } from "@/components/admin/adminNavGroups";
import { ADMIN_TABS } from "@shared/adminTabs";
import { GARDEN_PLACE_KEYS, GROUNDS_BACK, type GardenPlaceKey } from "@/components/admin/garden";
import { firstView } from "./placeKit";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";

/** How a place is opened: its first view where it draws its own views, else its first old tab. */
function opening(place: GardenPlaceKey): { view?: { place: GardenPlaceKey; view: string; params: Record<string, string> }; tab?: string } {
  const v = firstView(place);
  if (v) return { view: { place, view: v, params: {} } };
  const tab = ADMIN_TABS.find((t) => (t as { place?: string }).place === place);
  return tab ? { tab: tab.key } : {};
}

function expectTheWayBack(section: Element, place: string) {
  const back = section.querySelector("[data-garden-home-door]");
  expect(back, `${place} draws the way back`).not.toBeNull();
  expect(back!.className, place).toBe(GROUNDS_BACK);
  expect(back!.textContent, place).toBe("←The grounds");
  expect(back!.getAttribute("aria-label"), place).toBe("Back to the grounds");
  // The first thing the keyboard reaches in the place.
  const first = section.querySelector("a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])");
  expect(first, place).toBe(back);
}

beforeEach(() => {
  localStorage.clear();
  forgetPageCopy();
  // A wide screen: it says yes to every question but the phone's, which would make it both at once.
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: q !== PHONE, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the way back to the grounds", () => {
  it.each(GARDEN_PLACE_KEYS.map((p) => [p]))("%s draws it first in its corner, and it goes home", (place) => {
    const how = opening(place);
    expect(how.view ?? how.tab, `${place} has an address to open it by`).toBeTruthy();
    const onHome = vi.fn();
    const { container } = render(
      <AdminGardenShell personKey="u1" villageName="Willow Bend" tabs={ADMIN_TABS} launch={null} groups={navGroups(true)} tab={how.tab ?? null} view={how.view ?? null}
        onOpenTab={vi.fn()} onOpenView={vi.fn()} token="tok" onHome={onHome} onSeeOldAdmin={vi.fn()} header={() => null} pagesClass="admin-root sheet-night">
        <main>the old page</main>
      </AdminGardenShell>,
    );
    const section = container.querySelector(`[data-garden-place="${place}"]`);
    expect(section, `${place} opens as itself`).not.toBeNull();
    // One row above the place, before its section: the corner, and the first stop for the keyboard.
    const row = container.querySelector("[data-garden-back-row]");
    expect(row, place).not.toBeNull();
    expectTheWayBack(row!, place);
    expect(container.querySelectorAll("[data-garden-home-door]").length, place).toBe(1);
    expect(row!.compareDocumentPosition(section!) & Node.DOCUMENT_POSITION_FOLLOWING, place).toBeTruthy();
    fireEvent.click(row!.querySelector("[data-garden-home-door]")!);
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it.each(GARDEN_PLACE_KEYS.map((p) => [p]))("%s on a phone has it once, first in the header, and it goes home", (place) => {
    window.matchMedia = ((q: string) => ({ matches: q === PHONE, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    const how = opening(place);
    const onHome = vi.fn();
    const { container } = render(
      <AdminGardenShell personKey="u1" villageName="Willow Bend" tabs={ADMIN_TABS} launch={null} groups={navGroups(true)} tab={how.tab ?? null} view={how.view ?? null}
        onOpenTab={vi.fn()} onOpenView={vi.fn()} token="tok" onHome={onHome} onSeeOldAdmin={vi.fn()} header={(_room, _inline, phone) => <header>{phone?.back}</header>} pagesClass="admin-root sheet-night">
        <main>the old page</main>
      </AdminGardenShell>,
    );
    const doors = container.querySelectorAll("[data-garden-home-door]");
    expect(doors.length, place).toBe(1);
    expect(doors[0].closest("header"), place).not.toBeNull();
    expect(doors[0].className, place).toBe(GROUNDS_BACK);
    expect(doors[0].getAttribute("aria-label"), place).toBe("Back to the grounds");
    // The place spends no row of its own on it.
    expect(container.querySelector("[data-garden-back-row]"), place).toBeNull();
    fireEvent.click(doors[0]);
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it.each(GARDEN_PLACE_KEYS.map((p) => [p]))("%s draws it the same for a member, as a link home", (place) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const { container } = render(
      <MemberGarden personKey="u2" villageName="Willow Bend" places={[place]} doors={{ [place]: `/admin?place=${place}` }} onSignIn={vi.fn()} token="tok" view={{ place, view: firstView(place) ?? "today", params: {} }} />,
    );
    const section = container.querySelector(`[data-member-place="${place}"]`);
    expect(section, `${place} opens for a member`).not.toBeNull();
    expectTheWayBack(section!, place);
    expect(section!.querySelector("[data-garden-home-door]")!.getAttribute("href")).toBe("/admin");
  });

  it.each(GARDEN_PLACE_KEYS.map((p) => [p]))("%s with a rail of its own draws it above the rail and the work, once, in the same corner", (place) => {
    railed.on = true;
    try {
      const how = opening(place);
      const { container } = render(
        <AdminGardenShell personKey="u1" villageName="Willow Bend" tabs={ADMIN_TABS} launch={null} groups={navGroups(true)} tab={how.tab ?? null} view={how.view ?? null}
          onOpenTab={vi.fn()} onOpenView={vi.fn()} token="tok" onHome={vi.fn()} onSeeOldAdmin={vi.fn()} header={() => null} pagesClass="admin-root sheet-night" find={<input aria-label="Find" />}>
          <main>the old page</main>
        </AdminGardenShell>,
      );
      expect(container.querySelectorAll("[data-garden-home-door]").length, place).toBe(1);
      const rail = container.querySelector("[data-garden-rail]");
      expect(rail, `${place} draws its rail`).not.toBeNull();
      // Never inside the rail, which a phone draws under the work: in its own row, before the rail and the work.
      expect(rail!.querySelector("[data-garden-home-door]")).toBeNull();
      const row = container.querySelector("[data-garden-back-row]")!;
      expectTheWayBack(row, place);
      expect(row.compareDocumentPosition(rail!) & Node.DOCUMENT_POSITION_FOLLOWING, place).toBeTruthy();
    } finally {
      railed.on = false;
    }
  });
});
