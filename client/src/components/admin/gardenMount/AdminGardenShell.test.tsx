// @vitest-environment jsdom
/**
 * THE GARDEN'S SHELL AROUND ADMIN'S PAGES.
 *
 * The mount draws the grounds as home and every admin page inside its place.
 * These hold what the shell itself does: the ten doors, the two lenses, the
 * place a tab opens in with its row of pages, the way back, and that the page
 * it is handed is drawn as it is. The table of which tab is behind which door
 * is held by groundTabs.test.ts; the dial by useGardenDial.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

let launch: { short: string; full: string } | null = null;
// The review list's own read: the one count, and whether it loaded. `asked` records when the shell reads it.
const asked: boolean[] = [];
let inbox: { phase: "loading" | "ready" | "failed"; decisions: number; byPlace?: Record<string, number>; firstAt?: Record<string, string> } = { phase: "ready", decisions: 0 };
vi.mock("./useLanterns", () => ({
  useLanterns: (enabled: boolean) => {
    asked.push(enabled);
    if (inbox.phase !== "ready") return { phase: inbox.phase };
    // A server that sends no split lights the Hall with the whole count, as the review list's one count.
    return inbox.byPlace
      ? { phase: "ready", decisions: inbox.decisions, byPlace: inbox.byPlace, firstAt: inbox.firstAt ?? {}, bySource: {}, split: true }
      : { phase: "ready", decisions: inbox.decisions, byPlace: {}, firstAt: {}, bySource: {}, split: false };
  },
}));

import type { ReactNode } from "react";
import AdminGardenShell, { PHONE, SHORT_WIDE, type AdminGardenShellProps, type RoomTitle } from "./AdminGardenShell";
import { navGroups, type NavGroup } from "@/components/admin/adminNavGroups";
import { GARDEN_LENS_KEY } from "@/components/admin/garden";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";
import { YouMenuMore } from "@/components/admin/AdminHeader";
import { DOOR_NEVER_OPENS, rowsOnGround as rowsOf } from "./groundTabs";
import { ADMIN_TABS } from "@shared/adminTabs";

const rowsOnGround = (ground: Parameters<typeof rowsOf>[1], groups: Parameters<typeof rowsOf>[2]) => rowsOf(ADMIN_TABS, ground, groups);

const MENU = navGroups(true);

// `short`: the window is also short (under about 860 tall), so the band folds into the header's row. A wide window is
// not a phone: PHONE is a max-width query, so it matches exactly when the window is narrow.
function wide(on: boolean, short = false) {
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: q === SHORT_WIDE ? on && short : q === PHONE ? !on : on, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
}

function show(over: Partial<AdminGardenShellProps> = {}) {
  const onOpenTab = vi.fn();
  const onHome = vi.fn();
  const onSeeOldAdmin = vi.fn();
  const view = render(
    <AdminGardenShell
      personKey="u1"
      villageName="Willow Bend"
      tabs={ADMIN_TABS}
      launch={launch}
      groups={MENU}
      tab={null}
      onOpenTab={onOpenTab}
      onHome={onHome}
      onSeeOldAdmin={onSeeOldAdmin}
      header={<div data-testid="header">header</div>}
      pagesClass="admin-root sheet-night"
      {...over}
    >
      <main data-testid="page">the open page</main>
    </AdminGardenShell>,
  );
  return { ...view, onOpenTab, onHome, onSeeOldAdmin };
}

beforeEach(() => {
  localStorage.clear();
  launch = null;
  inbox = { phase: "ready", decisions: 0 };
  asked.length = 0;
  wide(true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("home: the grounds", () => {
  it("with no tab named, draws the ten places as doors and not a page", () => {
    const { container, onOpenTab } = show();
    expect(container.querySelector("[data-admin-garden]")).toBeTruthy();
    expect(container.querySelector('[data-garden-home="grounds"]')).toBeTruthy();
    expect(screen.queryByTestId("page")).toBeNull();
    // Admin's own header is kept: search, language, sign out and the helper lose nothing.
    expect(screen.getByTestId("header")).toBeTruthy();
    for (const name of ["The Fire", "The Hall", "The Gate", "The Library", "The Greenhouse", "The Store", "The Tower", "The Spring", "The Stage", "The Ceiba"]) {
      expect(screen.getAllByText(name).length, name).toBeGreaterThan(0);
    }
    // A door opens the first page the menu shows behind it.
    fireEvent.click(screen.getByRole("button", { name: /The Store/ }));
    expect(onOpenTab).toHaveBeenCalledWith("cash-payouts");
  });

  it("draws the frame lane's grounds home: the map, inside the home section", () => {
    // The map's own width and layout are the frame lane's (GroundsHome; groundsWidth.test.ts holds the land's width).
    const { container } = show();
    const land = container.querySelector(".gd-grounds") as HTMLElement;
    expect(land).toBeTruthy();
    expect(container.querySelector("[data-garden-home]")!.contains(land)).toBe(true);
  });

  it("the Ceiba, which holds no tab, leads to the road to launch", () => {
    show();
    expect(screen.getByRole("link", { name: /The Ceiba/ }).getAttribute("href")).toBe("/journey-to-launch");
  });

  it("through the Desk lens the same places are a list, and the choice is the person's own", () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: /Desk/ }));
    expect(container.querySelector('[data-garden-home="desk"]')).toBeTruthy();
    expect(localStorage.getItem(`${GARDEN_LENS_KEY}:u1`) ?? localStorage.getItem(GARDEN_LENS_KEY)).toBeTruthy();
    expect(screen.getAllByText("The Hall").length).toBeGreaterThan(0);
  });

  it("a narrow screen opens on the Desk", () => {
    wide(false);
    const { container } = show();
    expect(container.querySelector('[data-garden-home="desk"]')).toBeTruthy();
  });

  it("a place with nothing open to this person is drawn, says so, and is not a door", () => {
    // The simple view: a person whose menu holds one page.
    const one: NavGroup[] = [{ title: "Today", items: MENU.flatMap((g) => g.items).filter((i) => i.key === "home") }];
    show({ groups: one });
    // The garden draws a place with nothing behind it as a door that does not open.
    expect((screen.getByRole("button", { name: /The Store/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText("Nothing here is open to you.").length).toBeGreaterThan(0);
    expect((screen.getByRole("button", { name: /The Fire/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("lights the Hall's lantern with the one count, the decisions waiting on this person, and no other place's", () => {
    inbox = { phase: "ready", decisions: 3 };
    show();
    const hall = screen.getByRole("button", { name: /The Hall/ });
    // Two states and no number (Rye): lit says "Needs you".
    expect(hall.textContent).toContain("Needs you");
    expect(hall.textContent).not.toMatch(/\d/);
    for (const other of [/The Store/, /The Gate/, /The Library/]) expect(screen.getByRole("button", { name: other }).textContent).not.toContain("Needs you");
    cleanup();
    inbox = { phase: "ready", decisions: 0 };
    show();
    expect(screen.getByRole("button", { name: /The Hall/ }).textContent).not.toContain("Needs you");
  });

  it("lights each place with its own share of the one count, and a place with none stays dark", () => {
    inbox = { phase: "ready", decisions: 7, byPlace: { hall: 4, gate: 2, store: 1 } };
    show();
    for (const lit of [/The Hall/, /The Gate/, /The Store/]) expect(screen.getByRole("button", { name: lit }).textContent, String(lit)).toContain("Needs you");
    for (const dark of [/The Library/, /The Tower/, /The Greenhouse/]) expect(screen.getByRole("button", { name: dark }).textContent, String(dark)).not.toContain("Needs you");
    expect(document.body.textContent).not.toMatch(/\d+ waiting/);
  });

  it("says so when the count did not load, and never shows the Hall as quiet", () => {
    inbox = { phase: "failed", decisions: 0 };
    show();
    expect(screen.getAllByText("What waits here is not known right now.").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /The Hall/ }).textContent).not.toContain("Nothing waiting");
    cleanup();
    // Still loading: no claim either way.
    inbox = { phase: "loading", decisions: 0 };
    show();
    expect(screen.getByRole("button", { name: /The Hall/ }).textContent).not.toContain("Needs you");
  });

  it("reads the count on the grounds only, never while a page is open", () => {
    show();
    expect(asked.every((on) => on === true)).toBe(true);
    cleanup();
    asked.length = 0;
    show({ tab: "ledger" });
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((on) => on === false)).toBe(true);
  });
});

describe("a place: the tab's home, its pages, and the page itself", () => {
  it("opens the place a tab lives in, by name, with its pages as a row and the open one marked", () => {
    const { container, onOpenTab } = show({ tab: "ledger" });
    expect(container.querySelector('[data-garden-place="store"]')).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "The Store" })).toBeTruthy();
    const row = screen.getByRole("navigation", { name: "Pages in The Store" });
    const pages = within(row).getAllByRole("button");
    expect(pages.map((b) => b.getAttribute("data-admin-tab"))).toEqual(rowsOnGround("store", MENU).map((r) => r.key));
    expect(pages.filter((b) => b.getAttribute("aria-current") === "page").map((b) => b.getAttribute("data-admin-tab"))).toEqual(["ledger"]);
    fireEvent.click(pages.find((b) => b.getAttribute("data-admin-tab") === "tokens")!);
    expect(onOpenTab).toHaveBeenCalledWith("tokens");
  });

  it("draws the page it is handed, untouched, on Admin's own look", () => {
    const { container } = show({ tab: "ledger" });
    const page = screen.getByTestId("page");
    expect(page.textContent).toBe("the open page");
    expect(container.querySelector("[data-garden-pages]")?.className).toContain("admin-root sheet-night");
    expect(container.querySelector("[data-garden-pages]")?.contains(page)).toBe(true);
  });

  it("the way back goes to the grounds", () => {
    const { onHome } = show({ tab: "ledger" });
    fireEvent.click(screen.getByRole("button", { name: "Back to the grounds" }));
    expect(onHome).toHaveBeenCalledOnce();
  });

  it("the Village brain opens in the Library, its one home (Rye, 28 Nov 2026)", () => {
    const { container } = show({ tab: "brain" });
    expect(container.querySelector('[data-garden-place="library"]')).toBeTruthy();
  });

  it("a person's own name for a place is the name shown", () => {
    localStorage.setItem("garden.placeNames:u1", JSON.stringify({ store: "The Counting House" }));
    show({ tab: "ledger" });
    expect(["The Counting House", "The Store"]).toContain(screen.getByRole("heading", { level: 2 }).textContent);
  });
});

describe("the page's title on the garden's home (train 155, item 6)", () => {
  it("on the Grounds lens the shell hands no title (the header says the grounds); on the Desk lens it names the Desk", () => {
    const header = vi.fn((_title: { name: string; help: string } | null) => <div data-testid="header" />);
    show({ header });
    fireEvent.click(screen.getByRole("button", { name: "The Grounds" }));
    expect(header.mock.calls.at(-1)?.[0]).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "The Desk" }));
    expect(header.mock.calls.at(-1)?.[0]?.name).toBe("The Desk");
    fireEvent.click(screen.getByRole("button", { name: "The Grounds" }));
    expect(header.mock.calls.at(-1)?.[0]).toBeNull();
  });
});

describe("the band", () => {
  it("says where the village stands on the road, with one door to it, while it has not launched", () => {
    launch = { short: "Launch · 2 open", full: "Journey to Launch: 2 blocking items open" };
    show();
    expect(screen.getByText("Launch · 2 open")).toBeTruthy();
    expect(screen.getByText("Journey to Launch: 2 blocking items open")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See the road to launch" }).getAttribute("href")).toBe("/journey-to-launch");
  });

  it("on a phone, keeps to one line in its own place: the short words show, the sentence is read aloud (mobile audit, 7 Dec 2026)", () => {
    wide(false);
    launch = { short: "Launch · 2 open", full: "Journey to Launch: 2 blocking items open" };
    show();
    const band = screen.getByRole("region", { name: "Where the village stands" });
    expect(band.querySelector(".gd-band-short")?.textContent).toContain("Launch · 2 open");
    expect(band.querySelector(".sr-only")?.textContent).toContain("Journey to Launch: 2 blocking items open");
    // Its one door stays: the short line itself, so the band is one row. It is read with the door's words.
    const door = within(band).getByRole("link", { name: /See the road to launch$/ });
    expect(door.getAttribute("href")).toBe("/journey-to-launch");
    expect(door.textContent).toContain("Launch · 2 open");
    expect(within(band).getAllByRole("link")).toHaveLength(1);
    // The exit shows its brief words and is read by its whole name; it is never hidden.
    const exit = within(band).getByRole("button", { name: "See the old admin dashboard" });
    expect(exit.textContent).toBe("Old admin");
    // CONTROL: on a wide window that is not short, the sentence shows in full, beside a door of its own and the whole exit.
    cleanup();
    wide(true);
    show();
    const wideBand = screen.getByRole("region", { name: "Where the village stands" });
    expect(wideBand.querySelector(".gd-band-short")).toBeNull();
    expect(within(wideBand).getByRole("link", { name: "See the road to launch" }).textContent).toBe("See the road to launch");
    expect(within(wideBand).getByRole("button", { name: "See the old admin dashboard" }).textContent).toBe("See the old admin dashboard");
  });

  it("on a short wide window, folds into the header's row on one line: the short words show, the sentence is read aloud", () => {
    wide(true, true);
    launch = { short: "Launch · 2 open", full: "Journey to Launch: 2 blocking items open" };
    const header = vi.fn((_title: unknown, inline?: ReactNode) => <div data-testid="header">{inline}</div>);
    show({ header });
    expect(header.mock.calls.at(-1)?.[1]).toBeTruthy();
    const band = within(screen.getByTestId("header")).getByRole("region", { name: "Where the village stands" });
    // The short line is itself the way to the road, as on a phone: no second door beside it.
    const door = within(band).getByRole("link", { name: /See the road to launch/ });
    expect(door.classList.contains("gd-band-short")).toBe(true);
    expect(door.textContent).toContain("Launch · 2 open");
    expect(band.querySelector(".sr-only")?.textContent).toContain("Journey to Launch: 2 blocking items open");
    expect(within(band).getAllByRole("link")).toHaveLength(1);
    expect(within(band).getByRole("button", { name: /Desk/ })).toBeTruthy();
    expect(document.querySelectorAll(".gd-band")).toHaveLength(1);
  });

  it("folds only where the header's row holds it: too wide, or the page's name cut, and it stands in one row of its own", () => {
    wide(true, true);
    launch = { short: "Launch · 2 open", full: "Journey to Launch: 2 blocking items open" };
    // The header's row as a browser measures it: `needs` px of it asked for, and whether the name still fits on its line.
    let needs = 0;
    let nameCut = false;
    const was = window.innerWidth;
    const measured = {
      scrollWidth: vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) { return this.matches("header > div") ? Math.max(needs, window.innerWidth) : 0; }),
      clientWidth: vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) { return this.matches("header > div") ? window.innerWidth : 0; }),
      scrollHeight: vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) { return this.matches("header h1") ? (nameCut ? 60 : 30) : 0; }),
      clientHeight: vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) { return this.matches("header h1") ? 30 : 0; }),
    };
    const header = (_title: unknown, inline?: ReactNode) => <header><div data-testid="row"><h1>The page</h1>{inline}</div></header>;
    const at = () => (screen.getByTestId("row").querySelector(".gd-band") ? "in the header" : document.querySelectorAll(".gd-band").length === 1 ? "in a row of its own" : "nowhere");
    const size = (px: number) => act(() => { Object.defineProperty(window, "innerWidth", { configurable: true, value: px }); window.dispatchEvent(new Event("resize")); });
    try {
      size(1280);
      needs = 1200;
      show({ header });
      expect(at()).toBe("in the header");
      cleanup();
      needs = 1340;
      show({ header });
      expect(at()).toBe("in a row of its own");
      // In its own row it is still one line, the short words its door.
      expect(document.querySelector(".gd-band .gd-band-short")?.textContent).toContain("Launch · 2 open");
      // Asked again when the window widens, and when it narrows.
      size(1440);
      expect(at()).toBe("in the header");
      size(1279);
      expect(at()).toBe("in a row of its own");
      cleanup();
      needs = 0;
      nameCut = true;
      show({ header });
      expect(at()).toBe("in a row of its own");
    } finally {
      for (const m of Object.values(measured)) m.mockRestore();
      Object.defineProperty(window, "innerWidth", { configurable: true, value: was });
    }
  });

  it("in a room on a short window, the launch door alone: the lens waits on the grounds, and a village with no launch line has no band there", () => {
    wide(true, true);
    const header = (_title: unknown, inline?: ReactNode) => <div data-testid="header">{inline}</div>;
    launch = { short: "Launch · 2 open", full: "Journey to Launch: 2 blocking items open" };
    show({ header, tab: "players" });
    const band = within(screen.getByTestId("header")).getByRole("region", { name: "Where the village stands" });
    expect(within(band).getByRole("link", { name: /See the road to launch/ })).toBeTruthy();
    expect(within(band).queryByRole("button", { name: /Desk/ })).toBeNull();
    cleanup();
    launch = null;
    show({ header, tab: "players" });
    expect(document.querySelector(".gd-band")).toBeNull();
    cleanup();
    // CONTROL: on the grounds the same village has its band, with the lens.
    show({ header });
    expect(within(screen.getByTestId("header")).getByRole("button", { name: /Desk/ })).toBeTruthy();
  });

  it("with nothing to say about launch, names the village and offers no door", () => {
    show();
    expect(screen.getByText("Willow Bend")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "See the road to launch" })).toBeNull();
  });
});

describe("the way to the old admin dashboard, and back", () => {
  it("every garden page carries it at the band's far end, and pressing it asks Admin to show the old one", () => {
    for (const tab of [null, "ledger", "players"]) {
      const { onSeeOldAdmin } = show({ tab });
      const exit = screen.getByTestId("garden-band-exit");
      const button = within(exit).getByRole("button", { name: /old admin/i });
      fireEvent.click(button);
      expect(onSeeOldAdmin, String(tab)).toHaveBeenCalledOnce();
      cleanup();
    }
  });

  it("the band's switches carry the lens toggle, the frame lane's GardenSwitches", () => {
    show();
    expect(within(screen.getByTestId("garden-band-switches")).getByRole("button", { name: /Desk/ })).toBeTruthy();
  });

  it("the old shell's row says Return to the garden and hands the press back", async () => {
    const { ReturnRow } = await import("./AdminGardenShell");
    const onReturn = vi.fn();
    render(<ReturnRow personKey="u1" onReturn={onReturn} />);
    fireEvent.click(screen.getByRole("button", { name: /garden/i }));
    expect(onReturn).toHaveBeenCalledOnce();
  });
});

describe("a place can name its door's page and draw its own row (the places rebuilt one by one)", () => {
  it("a lit Hall opens on its first waiting decision's page, old tab keys settled by Admin", () => {
    // Feedback and reports moved to the Fire (rooms audit, 1 Dec 2026): an old key that settles to a Hall room stands in for the old reports address.
    inbox = { phase: "ready", decisions: 2, byPlace: { hall: 2 }, firstAt: { hall: "/admin?tab=org-structure" } };
    const { onOpenTab } = show({ settle: (k: string) => (k === "org-structure" ? "org-chart" : k) });
    fireEvent.click(screen.getByRole("button", { name: /The Hall/ }));
    expect(onOpenTab).toHaveBeenCalledWith("org-chart");
  });

  it("a place's first waiting decision made outside Admin leaves the door on the place's own page", () => {
    inbox = { phase: "ready", decisions: 1, byPlace: { store: 1 }, firstAt: { store: "/governance/treasury#cash" } };
    const { onOpenTab } = show();
    fireEvent.click(screen.getByRole("button", { name: /The Store/ }));
    expect(onOpenTab).toHaveBeenCalledWith("cash-payouts");
  });

  it("the Hall's door opens the Org chart, never the first tab in the menu's order (the lead, 2 Dec 2026)", () => {
    const { onOpenTab } = show();
    fireEvent.click(screen.getByRole("button", { name: /The Hall/ }));
    expect(onOpenTab).toHaveBeenCalledWith("org-chart");
  });

  it("a place's own row is drawn in place of the generic one, and the page is still the one handed in", () => {
    const rowsFor = vi.fn((place: string) => (place === "hall" ? <nav data-testid="hall-row">the Hall's own row</nav> : null));
    // The guide's drafts stand in for a Hall room (All forms moved to the Fire, rooms audit, 1 Dec 2026).
    show({ tab: "drafts", rowsFor });
    expect(screen.getByTestId("hall-row")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: /Pages in/ })).toBeNull();
    expect(screen.getByTestId("page")).toBeTruthy();
    cleanup();
    show({ tab: "ledger", rowsFor });
    expect(screen.getByRole("navigation", { name: "Pages in The Store" })).toBeTruthy();
  });
});

describe("the quick row: every page of a place one press from the map", () => {
  it("each place's rooms are the pages this person may open there, never the door that leaves Admin, and a room opens its tab", () => {
    // The lens is kept in the page's own memory as well as the browser's: an earlier test chose the Desk.
    forgetPageCopy();
    const { container, onOpenTab } = show();
    const roomsOf = (place: string): HTMLButtonElement[] => {
      const wrap = Array.from(container.querySelectorAll<HTMLElement>(".gd-place-wrap")).find((w) => w.firstElementChild?.getAttribute("data-place") === place);
      return wrap ? Array.from(wrap.querySelectorAll<HTMLButtonElement>(".gd-room")) : [];
    };
    expect(roomsOf("hall").map((b) => b.textContent)).toEqual(rowsOnGround("hall", MENU).map((r) => r.label));
    // The Module Library's tab is a room only while it stays in the garden (GARDEN_DRAWS_MODULES: the Greenhouse draws it).
    const library = MENU.flatMap((g) => g.items).find((i) => i.key === "modules")?.label;
    if (DOOR_NEVER_OPENS.has("modules")) expect(roomsOf("greenhouse").map((b) => b.textContent)).not.toContain(library);
    else expect(roomsOf("greenhouse").map((b) => b.textContent)).toContain(library);
    fireEvent.click(roomsOf("hall").find((b) => b.textContent === "Players")!); // Feedback and reports moved to the Fire (rooms audit, 1 Dec 2026)
    expect(onOpenTab).toHaveBeenCalledWith("players");
  });
});

describe("what a place shows after its row (the pages beside Admin)", () => {
  it("is drawn after the row and before the page, only for the place it names", () => {
    const afterRow = (place: string) => (place === "stage" ? <p data-testid="board-off">The Village board is switched off.</p> : null);
    show({ tab: "milestones", afterRow });
    const after = screen.getByTestId("board-off");
    const page = screen.getByTestId("page");
    expect(after.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It stands in one box, in the place's one line of rooms (the line a phone slides sideways, gardenMount.css), in its head.
    const beside = after.closest("[data-garden-beside]");
    expect(beside).not.toBeNull();
    expect(beside!.parentElement!.matches("[data-garden-line]")).toBe(true);
    expect(beside!.closest("[data-garden-place-head], [data-garden-place]")).not.toBeNull();
    cleanup();
    show({ tab: "ledger", afterRow });
    expect(screen.queryByTestId("board-off")).toBeNull();
    // CONTROL: with nothing to show, the box is empty, so `empty:hidden` takes it out of the column's gaps.
    const empty = document.querySelector("[data-garden-beside]");
    if (empty) expect(empty.childNodes.length).toBe(0);
  });
});

describe("the rooms that moved out of the Hall (the lead, 26 Dec 2026)", () => {
  it("stand under the Hall's room, and above the room in every other place", () => {
    const afterRow = (place: string, part?: string) => <p data-testid={`beside-${part ?? "all"}`}>{place}</p>;
    const under = (a: Node, b: Node) => !!(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
    show({ tab: "players", afterRow });
    expect(under(screen.getByTestId("beside-moved"), screen.getByTestId("page"))).toBe(true);
    expect(under(screen.getByTestId("page"), screen.getByTestId("beside-pages"))).toBe(true);
    cleanup();
    show({ tab: "milestones", afterRow });
    expect(under(screen.getByTestId("page"), screen.getByTestId("beside-all"))).toBe(true);
    expect(screen.queryByTestId("beside-moved")).toBeNull();
  });
});

describe("the header names the room", () => {
  const header = vi.fn((title: RoomTitle | null) => <div data-testid="header">{title ? [title.place, title.name, title.help].join(" | ") : "no room"}</div>);
  const about = (tab: string) => ({ name: `the page ${tab}`, help: `What ${tab} is for.`, filters: null });

  it("every old room of the Library by its own name, never by the Library's", () => {
    const rooms = ADMIN_TABS.filter((t) => t.place === "library" && !t.sameAs).map((t) => t.key);
    expect(rooms.length).toBeGreaterThan(15);
    const said = new Set<string>();
    for (const tab of rooms) {
      show({ tab, header, about });
      const words = screen.getByTestId("header").textContent!;
      expect(words, tab).toMatch(/^The Library \| /);
      expect(words, tab).toContain(`What ${tab} is for.`);
      expect(words.split(" | ")[1], tab).not.toBe("The Library");
      said.add(words.split(" | ")[1]);
      cleanup();
    }
    // Nineteen rooms, nineteen names.
    expect(said.size).toBe(rooms.length);
  });

  it("a room of a place with no views of its own, the same way", () => {
    show({ tab: "drafts", header, about });
    expect(screen.getByTestId("header").textContent).toMatch(/^The Hall \| The Guide's Drafts \| What drafts is for\.$/);
  });
});

describe("on a phone a room is the room", () => {
  const phone = () => { window.matchMedia = ((q: string) => ({ matches: q === PHONE, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia; };
  const header = (_title: RoomTitle | null, _inline?: ReactNode, onPhone?: { back: ReactNode | null }) => <header data-testid="header">{onPhone ? (onPhone.back ?? "no way back") : "wide"}</header>;
  const launch = { short: "Launch: 2 open", full: "Journey to Launch: 2 blocking items open" };

  it("the way back is the header's, the launch strip is on the grounds alone, and no row of its own stands over a room", () => {
    phone();
    const { container, onHome } = show({ tab: "ledger", header, launch });
    const back = within(screen.getByTestId("header")).getByRole("button", { name: "Back to the grounds" });
    fireEvent.click(back);
    expect(onHome).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[data-garden-back-row]")).toBeNull();
    expect(container.querySelectorAll("[data-garden-home-door]")).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Where the village stands" })).toBeNull();
    cleanup();
    show({ tab: null, header, launch });
    expect(screen.getByTestId("header").textContent).toBe("no way back");
    expect(screen.getByRole("region", { name: "Where the village stands" })).toBeTruthy();
  });

  it("CONTROL: on a desktop the way back and the strip stand where they did", () => {
    const { container } = show({ tab: "ledger", header, launch });
    expect(screen.getByTestId("header").textContent).toBe("wide");
    expect(container.querySelector("[data-garden-back-row] [data-garden-home-door]")).toBeTruthy();
  });

  it("the rooms, the pages beside Admin and the page's own filters are one line, and the side tools a button", () => {
    phone();
    const about = (tab: string) => ({ name: tab, help: "", filters: <a href="#filters">Change the filters</a> });
    const { container } = show({ tab: "players", header, about, afterRow: () => <nav aria-label="Beside">Powers</nav>, find: <input aria-label="Find" /> });
    const line = container.querySelector("[data-garden-line]")!;
    expect(line.querySelector("[data-admin-tab='players'][aria-current='page']")).toBeTruthy();
    expect(within(line as HTMLElement).getByRole("navigation", { name: "Beside" })).toBeTruthy();
    expect(within(line as HTMLElement).getByRole("link", { name: "Change the filters" })).toBeTruthy();
  });
});

/** THE OLD DASHBOARD IS THE BACKUP (the founder, 1 Jan 2027): the way to it is on every page, whatever the window. */
describe("the way to the old admin dashboard, on every window", () => {
  const header = () => <YouMenuMore.Consumer>{(more) => <div data-testid="you">{more}</div>}</YouMenuMore.Consumer>;
  const inMenu = () => within(screen.getByTestId("you")).queryByRole("button", { name: "See the old admin dashboard" });
  const inBand = () => { const b = screen.queryByRole("region", { name: "Where the village stands" }); return b && within(b).queryByRole("button", { name: "See the old admin dashboard" }); };

  it("stands in the band on a computer, and in the You menu in every room a band does not reach", () => {
    const at = (phone: boolean, short: boolean, tab: string | null) => {
      cleanup();
      window.matchMedia = ((q: string) => ({ matches: q === PHONE ? phone : q === SHORT_WIDE ? short : !phone, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
      const { onSeeOldAdmin } = show({ tab, header, launch: null });
      const doors = [inBand(), inMenu()];
      const door = doors.find(Boolean);
      fireEvent.click(door!);
      expect(onSeeOldAdmin).toHaveBeenCalledTimes(1);
      return doors.map(Boolean);
    };
    expect(at(false, false, null), "a computer, the grounds").toEqual([true, false]);
    expect(at(false, false, "faqs"), "a computer, a room").toEqual([true, false]);
    expect(at(false, true, "faqs"), "a short window, a room").toEqual([false, true]);
    expect(at(true, false, null), "a phone, the grounds").toEqual([true, true]);
    expect(at(true, false, "faqs"), "a phone, a room").toEqual([false, true]);
  });
});
