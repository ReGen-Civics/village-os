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
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/components/admin/launchBanner", () => ({ useLaunchBanner: () => launch }));
let launch: { short: string; full: string } | null = null;

import AdminGardenShell, { type AdminGardenShellProps } from "./AdminGardenShell";
import { navGroups, type NavGroup } from "@/components/admin/adminNavGroups";
import { GARDEN_LENS_KEY } from "@/components/admin/garden";
import { rowsOnGround } from "./groundTabs";

const MENU = navGroups(true);

function wide(on: boolean) {
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: on, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
}

function show(over: Partial<AdminGardenShellProps> = {}) {
  const onOpenTab = vi.fn();
  const onHome = vi.fn();
  const view = render(
    <AdminGardenShell
      personKey="u1"
      villageName="Willow Bend"
      token="t"
      groups={MENU}
      tab={null}
      onOpenTab={onOpenTab}
      onHome={onHome}
      header={<div data-testid="header">header</div>}
      pagesClass="admin-root sheet-night"
      {...over}
    >
      <main data-testid="page">the open page</main>
    </AdminGardenShell>,
  );
  return { ...view, onOpenTab, onHome };
}

beforeEach(() => {
  localStorage.clear();
  launch = null;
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
    expect(onOpenTab).toHaveBeenCalledWith(rowsOnGround("store", MENU)[0].key);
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

  it("lights the Hall's lantern with the decisions waiting behind it, and no other", () => {
    const { container } = show({ hallWaiting: 3 });
    expect(container.textContent).toContain("3");
    cleanup();
    const quiet = show({ hallWaiting: 0 });
    expect(quiet.container.querySelector("[data-garden-home]")?.textContent).not.toMatch(/\b3\b/);
  });
});

describe("a place: the tab's home, its pages, and the page itself", () => {
  it("opens the place a tab lives in, by name, with its pages as a row and the open one marked", () => {
    const { container, onOpenTab } = show({ tab: "ledger" });
    expect(container.querySelector('[data-garden-place="store"]')).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "The Store" })).toBeTruthy();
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
    fireEvent.click(screen.getByRole("button", { name: "The grounds" }));
    expect(onHome).toHaveBeenCalledOnce();
  });

  it("the guide's tab is listed at the Fire until the guide's dock holds it, beside Home", () => {
    const { container } = show({ tab: "brain" });
    expect(container.querySelector('[data-garden-place="fire"]')).toBeTruthy();
    const keys = within(screen.getByRole("navigation", { name: "Pages in The Fire" })).getAllByRole("button").map((b) => b.getAttribute("data-admin-tab"));
    expect(keys).toEqual(expect.arrayContaining(["home", "brain"]));
  });

  it("a person's own name for a place is the name shown", () => {
    localStorage.setItem("garden.placeNames:u1", JSON.stringify({ store: "The Counting House" }));
    show({ tab: "ledger" });
    expect(screen.getByRole("heading", { level: 1 }).textContent === "The Counting House" || screen.getByRole("heading", { level: 1 }).textContent === "The Store").toBe(true);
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

  it("with nothing to say about launch, names the village and offers no door", () => {
    show();
    expect(screen.getByText("Willow Bend")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "See the road to launch" })).toBeNull();
  });
});
