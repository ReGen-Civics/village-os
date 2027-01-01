/**
 * The outside pages inside the garden, Admin's side: the address, the loaders, and the gate's keys.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GARDEN_DIAL_KEPT, oldAdminKey } from "@/components/admin/gardenMount/useGardenDial";
import { gardenGate, GARDEN_GATE_IMPORTS, GARDEN_OUTSIDE_ADDRESS } from "@shared/gardenOutsideGate";
import { GARDEN_OUTSIDE_PAGES, outsidePaths } from "@shared/gardenOutsidePages";
import { ADMIN_TABS } from "@shared/adminTabs";
import { OUTSIDE_TAB, gardenAddressOf, landingOf, outsideOf, sharedPage, withOutsideTab } from "./outsideAddress";
import { OUTSIDE_PAGE_LOADERS } from "./pageLoaders";

/** The one gate every gardened page names (client/src/lib/gardenGate.ts). */
const GATE = readFileSync(resolve(__dirname, "../../../lib/gardenGate.ts"), "utf8");

describe("an outside page inside the garden", () => {
  it("has one loader per mounted page, and none for a door", () => {
    expect(Object.keys(OUTSIDE_PAGE_LOADERS).sort()).toEqual([...outsidePaths()].sort());
    for (const d of GARDEN_OUTSIDE_PAGES.flatMap((m) => m.pages).filter((p) => p.door)) expect(OUTSIDE_PAGE_LOADERS[d.path]).toBeUndefined();
  });

  it("reads the same keys the garden's own reader keeps, and sends to the old outside address", () => {
    expect(GATE).toContain(`kept("${GARDEN_DIAL_KEPT}") !== "0"`);
    expect(oldAdminKey("42")).toBe("admin.gardenOldAdmin:42");
    expect(GATE).toContain("kept(`admin.gardenOldAdmin:${user?.id ?? \"\"}`)");
    expect(GATE).toContain(GARDEN_OUTSIDE_ADDRESS);
    expect(GARDEN_OUTSIDE_ADDRESS).toBe(`/admin?tab=${OUTSIDE_TAB}&page=`);
  });

  it("imports nothing from the admin folder into a member's page", () => {
    const code = GATE.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(`${GARDEN_GATE_IMPORTS}\n${gardenGate("Page")}\n${code}`).not.toMatch(/components\/admin|import\(/);
  });

  it("goes there and back with the page's path, search and hash", () => {
    const to = gardenAddressOf("/open-proposals/12?view=refs#terms");
    expect(to).toBe("/admin?tab=outside&page=%2Fopen-proposals%2F12%3Fview%3Drefs#terms");
    const open = outsideOf(to.split("#")[0].slice("/admin".length));
    expect(open).toMatchObject({ href: "/open-proposals/12?view=refs", path: "/open-proposals/12", search: "view=refs" });
    expect(open?.found?.place).toBe("gate");
    expect(outsideOf("?tab=outside&page=https%3A%2F%2Fexample.test")).toBeNull();
    expect(outsideOf("?tab=outside&page=%2F%2Fexample.test")).toBeNull();
    expect(outsideOf("?tab=outside")).toBeNull();
    // A place's own view may carry a page parameter: it is not an old outside address.
    expect(outsideOf(`?place=hall&view=page&page=${encodeURIComponent("/governance/work")}`)).toBeNull();
  });

  it("yields to a place's own view: the named view first, then its page view, else the old address", () => {
    const board = outsideOf(`?tab=outside&page=${encodeURIComponent("/project-history")}`);
    const none = () => false;
    expect(landingOf(board, "", none)).toBeNull();
    expect(landingOf(board, "", (place, view) => place === "stage" && view === "page")).toBe(`/admin?place=stage&view=page&page=${encodeURIComponent("/project-history")}`);
    expect(landingOf(board, "#plan", (place, view) => place === "stage" && (view === "board" || view === "page"))).toBe("/admin?place=stage&view=board#plan");
    const work = outsideOf(`?tab=outside&page=${encodeURIComponent("/governance/work")}`);
    // Approvals waits at the Fire (the rooms audit, 1 Dec 2026), and lands on the Fire's own view.
    expect(landingOf(work)).toBe("/admin?place=fire&view=approvals");
    const decision = outsideOf(`?tab=outside&page=${encodeURIComponent("/governance/decisions/42")}`);
    expect(landingOf(decision)).toBe(`/admin?place=fire&view=page&page=${encodeURIComponent("/governance/decisions/42")}`);
    expect(landingOf(null)).toBeNull();
  });

  it("names the page an address copied from Admin carries, in either shape, and nothing that is not on the list", () => {
    const page = (p: string) => `&page=${encodeURIComponent(p)}`;
    expect(sharedPage(`?tab=outside${page("/open-proposals/12?commitment=40")}`)).toEqual({ href: "/open-proposals/12?commitment=40", place: null });
    expect(sharedPage(`?place=fire&view=page${page("/governance/decisions/42")}`)).toEqual({ href: "/governance/decisions/42", place: "fire" });
    // Every address the garden itself writes for one of its pages names that page back.
    for (const path of outsidePaths()) {
      const real = path.replace(/:[A-Za-z]+/g, "x");
      const to = landingOf(outsideOf(gardenAddressOf(real).slice("/admin".length)));
      if (to && new URLSearchParams(to.split("?")[1]).get("view") === "page") expect(sharedPage(to.slice("/admin".length))?.href, path).toBe(real);
    }
    for (const no of ["", "?tab=home", `?place=fire&view=today${page("/governance/work")}`, "?tab=outside", `?tab=outside${page("https://example.test")}`, `?tab=outside${page("//example.test")}`, `?place=fire&view=page${page("/nowhere")}`]) expect(sharedPage(no), no).toBeNull();
  });

  it("places the open page in its place for the shell, and only while one is open", () => {
    const open = outsideOf(`?tab=outside&page=${encodeURIComponent("/governance/treasury")}`);
    const tabs = withOutsideTab(ADMIN_TABS, open);
    expect(tabs.find((t) => t.key === OUTSIDE_TAB)).toMatchObject({ place: "store", name: "Treasury" });
    expect(withOutsideTab(ADMIN_TABS, null)).toBe(ADMIN_TABS);
    expect(ADMIN_TABS.some((t) => t.key === OUTSIDE_TAB)).toBe(false);
  });
});
