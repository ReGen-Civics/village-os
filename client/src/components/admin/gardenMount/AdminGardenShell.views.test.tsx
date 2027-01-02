// @vitest-environment jsdom
/**
 * A PLACE'S OWN VIEWS, as the shell draws them (placeKit.ts): pages a place owns that are never rows of the old rail.
 *
 * Here the Store declares one view, "now", from its folder (mocked: the real folders arrive with the place builders).
 * The door opens it; its row shows its views first and the old tabs behind "More rooms"; the view draws on the
 * garden's surface with none of Admin's page under it; the header names the place and the view; the plaque carries the
 * place's own subtitle; the quick row lists the view before the tabs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("./useLanterns", () => ({ useLanterns: () => ({ phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource: {}, split: true }) }));
const storeRail = vi.hoisted(() => ({ on: false }));
vi.mock("./placeKit", async (load) => {
  const real = await load<typeof import("./placeKit")>();
  const meta = { store: { views: [{ key: "now", label: "Now" }, { key: "payout", label: "One payout", hidden: true }], first: "now", subtitle: "Money: what is owed and paid" }, greenhouse: { views: [{ key: "shelf", label: "Shelf" }, { key: "seasons", label: "Season" }], first: "shelf", subtitle: "What the village runs" } } as const;
  const all = (p: string) => (meta as Record<string, { views: readonly { key: string; label: string; hidden?: boolean }[] }>)[p]?.views ?? [];
  const views = (p: string, withHidden = false) => all(p).filter((v) => withHidden || !v.hidden);
  const StoreView = ({ view, token, params }: { view: string; token: string; params: Record<string, string> }) => <section data-testid="store-view">{`${view} for ${token}${params.id ? ` #${params.id}` : ""}`}</section>;
  return {
    ...real,
    PLACE_META: meta,
    viewsOf: views,
    hasView: (p: string, v: string | null | undefined) => !!v && views(p, true).some((x) => x.key === v),
    firstView: (p: string) => views(p)[0]?.key ?? null,
    lazyPart: (p: string, part: string) => (p === "store" && part === "View" ? StoreView : null),
    // The Store's panel exports a View and no Rail, unless a test gives it one.
    usePlaceParts: (p: string | null) => (p === "store" ? { View: StoreView, ...(storeRail.on ? { Rail: () => <p>The Store's rail</p> } : {}) } : null),
  };
});

import AdminGardenShell, { PHONE, type AdminGardenShellProps } from "./AdminGardenShell";
import { navGroups } from "@/components/admin/adminNavGroups";
import { ADMIN_TABS } from "@shared/adminTabs";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";

function show(over: Partial<AdminGardenShellProps> = {}) {
  const onOpenTab = vi.fn();
  const onOpenView = vi.fn();
  const header = vi.fn((title: { place?: string; name: string; help: string } | null) => <div data-testid="header">{title ? `${title.place ? `${title.place}: ` : ""}${title.name} | ${title.help}` : "tab title"}</div>);
  const view = render(
    <AdminGardenShell personKey="u1" villageName="Willow Bend" tabs={ADMIN_TABS} launch={null} groups={navGroups(true)} tab={null}
      onOpenTab={onOpenTab} onOpenView={onOpenView} token="tok" onHome={vi.fn()} onSeeOldAdmin={vi.fn()} header={header} pagesClass="admin-root sheet-night" {...over}>
      <main data-testid="page">the old page</main>
    </AdminGardenShell>,
  );
  return { ...view, onOpenTab, onOpenView };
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

describe("who may see a room's module", () => {
  /** Every room of the menu, wearing the mark filterNavByModules gives a module that members see. */
  const marked = () => navGroups(true).map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, badge: "members" as const })) }));
  const marks = (root: Element) => Array.from(root.querySelectorAll("[data-admin-tab]")).map((b) => b.querySelector("[data-stage]")?.textContent ?? null);

  it("stands beside the room in every building: a place with rooms alone, and a place with pages of its own", () => {
    for (const place of ["hall", "store"] as const) {
      const tab = ADMIN_TABS.find((t) => t.place === place)!.key;
      const { container } = show({ groups: marked(), tab });
      const got = marks(container.querySelector(`:is([data-garden-place="${place}"], [data-garden-place-head="${place}"])`)!);
      expect(got.length, place).toBeGreaterThan(0);
      expect(new Set(got), place).toEqual(new Set(["members"]));
      cleanup();
    }
  });

  it("and behind More rooms, while one of the place's own pages is open", () => {
    const { container } = show({ groups: marked(), view: { place: "store", view: "now", params: {} } });
    fireEvent.click(container.querySelector("[data-more-rooms]")!);
    const got = marks(container.querySelector("[data-more-rooms-list]")!);
    expect(got.length).toBeGreaterThan(0);
    expect(new Set(got)).toEqual(new Set(["members"]));
  });

  it("CONTROL: a room of no module wears none", () => {
    const { container } = show({ tab: ADMIN_TABS.find((t) => t.place === "store")!.key });
    expect(container.querySelector("[data-stage]")).toBeNull();
  });
});

describe("a place's rail", () => {
  afterEach(() => { storeRail.on = false; });

  it("a place whose panel exports no Rail gets no rail column: its work takes the whole two thirds", () => {
    const { container } = show({ find: <input aria-label="Find" />, view: { place: "store", view: "now", params: {} } });
    expect(screen.getByTestId("store-view")).toBeTruthy();
    expect(container.querySelector("[data-kit-rail]")).toBeNull();
    expect(container.querySelector("[data-kit-work]")!.hasAttribute("data-rail")).toBe(false);
  });

  it("a place whose panel exports a Rail gets it, beside its work", () => {
    storeRail.on = true;
    const { container } = show({ find: <input aria-label="Find" />, view: { place: "store", view: "now", params: {} } });
    expect(container.querySelector("[data-kit-rail]")!.textContent).toBe("The Store's rail");
    expect(container.querySelector("[data-kit-work]")!.hasAttribute("data-rail")).toBe(true);
  });
});

describe("a place's own views", () => {
  it("the door opens the place's first view, and the plaque carries its own subtitle", () => {
    const { onOpenView, onOpenTab } = show();
    fireEvent.click(screen.getByRole("button", { name: /The Store/ }));
    expect(onOpenView).toHaveBeenCalledWith("store", "now");
    expect(onOpenTab).not.toHaveBeenCalled();
    expect(screen.getAllByText("Money: what is owed and paid").length).toBeGreaterThan(0);
  });

  it("the quick row lists the view before the old tabs", () => {
    const { container, onOpenView } = show();
    const wrap = Array.from(container.querySelectorAll<HTMLElement>(".gd-place-wrap")).find((w) => w.firstElementChild?.getAttribute("data-place") === "store")!;
    const rooms = Array.from(wrap.querySelectorAll<HTMLButtonElement>(".gd-room"));
    expect(rooms[0].textContent).toBe("Now");
    fireEvent.click(rooms[0]);
    expect(onOpenView).toHaveBeenCalledWith("store", "now");
  });

  it("an open view draws on the garden's surface, with none of Admin's page under it, and the header names it", () => {
    show({ view: { place: "store", view: "now", params: {} } });
    expect(screen.getByTestId("store-view").textContent).toBe("now for tok");
    expect(screen.queryByTestId("page")).toBeNull();
    expect(document.querySelector("[data-garden-pages]")).toBeNull();
    expect(screen.getByTestId("header").textContent).toBe("The Store: Now | Money: what is owed and paid");
  });

  it("its row shows its views first and its old tabs behind More rooms", () => {
    const { onOpenTab } = show({ view: { place: "store", view: "now", params: {} } });
    const row = document.querySelector("[data-place-views]")!;
    expect(row.querySelector('[data-place-view="now"]')?.getAttribute("aria-current")).toBe("page");
    const more = row.querySelector("[data-more-rooms]") as HTMLButtonElement;
    expect(more.textContent).toContain("More rooms");
    // Closed, the old rooms are not drawn at all; the button sits in the row's one line.
    expect(more.tagName).toBe("BUTTON");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[data-admin-tab="ledger"]')).toBeNull();
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    // Open, they stand UNDER the row, outside its sideways scroll, so a phone never clips them.
    const list = document.getElementById(more.getAttribute("aria-controls")!)!;
    expect(row.contains(list)).toBe(false);
    fireEvent.click(list.querySelector('[data-admin-tab="ledger"]')!);
    expect(onOpenTab).toHaveBeenCalledWith("ledger");
  });

  it("the Greenhouse names Season once: the view stays, the old Season tab is not a second button (train 155, item 3)", () => {
    const { onOpenView } = show({ view: { place: "greenhouse", view: "seasons", params: {} } });
    const row = document.querySelector("[data-place-views]")!;
    const named = Array.from(row.querySelectorAll("button")).filter((b) => b.textContent === "Season");
    expect(named).toHaveLength(1);
    expect(named[0].getAttribute("data-place-view")).toBe("seasons");
    expect(row.querySelector('[data-admin-tab="season"]')).toBeNull();
    fireEvent.click(named[0]);
    expect(onOpenView).toHaveBeenCalledWith("greenhouse", "seasons");
  });

  it("with the old Season page open, the row still names Season once, and the view is the one marked current", () => {
    show({ tab: "season" });
    const row = document.querySelector("[data-place-views]")!;
    expect(Array.from(row.querySelectorAll("button")).filter((b) => b.textContent === "Season")).toHaveLength(1);
    expect(row.querySelector('[data-place-view="seasons"]')?.getAttribute("aria-current")).toBe("page");
  });

  it("an old tab of that place still opens its old page, with the views beside it", () => {
    show({ tab: "ledger" });
    expect(screen.getByTestId("page")).toBeTruthy();
    expect(document.querySelector("[data-place-views]")).toBeTruthy();
  });

  it("with one of its old rooms open, its rooms stand in the row itself, one line like every other place's (train 153, item 5)", () => {
    // The Fire at ?tab=home drew "More rooms" open beside its view, a box two lines tall that made the row wrap unevenly.
    show({ tab: "ledger" });
    const row = document.querySelector("[data-place-views]")!;
    expect(row.querySelector("[data-more-rooms]")).toBeNull();
    // Every child of the row is one button of one line: the view, then the rooms.
    expect(Array.from(row.children).every((c) => c.tagName === "BUTTON")).toBe(true);
    expect(row.querySelector('[data-admin-tab="ledger"]')?.getAttribute("aria-current")).toBe("page");
    expect(row.firstElementChild?.getAttribute("data-place-view")).toBe("now");
  });

  it("a view the place does not declare opens the place's first view, never the grounds", () => {
    show({ view: { place: "store", view: "nowhere", params: {} } });
    expect(screen.getByTestId("store-view").textContent).toBe("now for tok");
    expect(document.querySelector("[data-garden-home]")).toBeNull();
  });
});

describe("a view's own parameters, in its address", () => {
  it("are handed to the view", () => {
    show({ view: { place: "store", view: "now", params: { id: "7" } } });
    expect(screen.getByTestId("store-view").textContent).toBe("now for tok #7");
  });

  it("round-trip through the address, beside place and view", async () => {
    const { viewAddress, viewFromSearch } = await vi.importActual<typeof import("./placeKit")>("./placeKit");
    const at = viewAddress("gate", "application", { id: "42", place: "hall" });
    expect(at).toBe("/admin?place=gate&view=application&id=42");
    expect(viewFromSearch(at.slice("/admin".length))).toEqual({ place: "gate", view: "application", params: { id: "42" } });
    expect(viewFromSearch("?place=nowhere&view=x")).toBeNull();
    expect(viewFromSearch("?place=gate&view=Bad%20Key")).toBeNull();
  });
});

describe("a view opened only by its address", () => {
  it("is in neither the row nor the quick row, and still opens by its address", () => {
    const { container } = show();
    expect(Array.from(container.querySelectorAll(".gd-room")).map((b) => b.textContent)).not.toContain("One payout");
    cleanup();
    show({ view: { place: "store", view: "payout", params: { id: "9" } } });
    expect(screen.getByTestId("store-view").textContent).toBe("payout for tok #9");
    expect(document.querySelector('[data-place-view="payout"]')).toBeNull();
    expect(screen.getByTestId("header").textContent).toContain("The Store: One payout");
  });
});
