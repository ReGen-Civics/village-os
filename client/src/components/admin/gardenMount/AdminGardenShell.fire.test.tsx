// @vitest-environment jsdom
/**
 * THE FIRE'S 5d AND 5e, in the shell:
 *   5d  a place where something waits but no page is open to this person is drawn lit, never dark;
 *   5e  the guide's first words (needsBrief.ts) come from the same answer as the lanterns and the "Needs you" strip.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

let answer: Record<string, unknown> = {};
vi.mock("./useLanterns", async (load) => {
  const real = await load<typeof import("./useLanterns")>();
  return { ...real, useLanterns: () => ({ phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource: {}, items: [], split: true, ...answer }) };
});

import AdminGardenShell from "./AdminGardenShell";
import { navGroups } from "@/components/admin/adminNavGroups";
import { ADMIN_TABS } from "@shared/adminTabs";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";
import { needsBriefNow } from "./needsBrief";

function show(groups = navGroups(true)) {
  return render(
    <AdminGardenShell personKey="u1" villageName="Willow Bend" tabs={ADMIN_TABS} launch={null} groups={groups} tab={null}
      onOpenTab={vi.fn()} onHome={vi.fn()} onSeeOldAdmin={vi.fn()} header={<div>header</div>} pagesClass="admin-root sheet-night">
      <main>the page</main>
    </AdminGardenShell>,
  );
}

beforeEach(() => {
  localStorage.clear();
  forgetPageCopy();
  answer = {};
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const plaqueLit = (place: string) => document.querySelector(`.gd-grounds [data-place="${place}"] .gd-lantern`)?.getAttribute("data-lit");

describe("5d: waiting rows with no page open to the person", () => {
  it("the place is drawn closed, never dark, and a closed place shows no lantern and leaks no count (Rye, 28 Nov)", () => {
    answer = { towerWaits: 1 };
    show([]);
    const tower = document.querySelector<HTMLElement>('.gd-grounds [data-place="tower"]')!;
    expect(tower.textContent).toMatch(/Closed to you/);
    expect(plaqueLit("tower")).not.toBe("true");
    expect(tower.textContent).not.toMatch(/Needs you|1/);
  });

  it("with nothing waiting there, it says nothing here is open to them", () => {
    show([]);
    expect(document.querySelector('.gd-grounds [data-place="tower"]')?.textContent).toMatch(/Nothing here is open to you/);
  });
});

describe("5e: the guide's first words", () => {
  it("name the strip's first row and its place", () => {
    // A form waits at the Fire with All forms (rooms audit, 1 Dec 2026).
    answer = { decisions: 1, byPlace: { fire: 1 }, bySource: { form: 1 }, items: [{ key: "f1", source: "form", summary: "A visit request from Ana", filedAt: null, decideAt: "/admin?tab=submissions" }] };
    show();
    expect(needsBriefNow()).toEqual({ first: { full: "First waiting on you: A visit request from Ana, in The Fire.", brief: "A visit request from Ana", door: { tab: "submissions" } }, nothingWaits: false });
  });

  it("and the band's \"Open the next\" opens that same first thing", () => {
    answer = { decisions: 1, byPlace: { fire: 1 }, bySource: { form: 1 }, items: [{ key: "f1", source: "form", summary: "A visit request from Ana", filedAt: null, decideAt: "/admin?tab=submissions" }] };
    const onOpenTab = vi.fn();
    render(
      <AdminGardenShell personKey="u1" villageName="Willow Bend" tabs={ADMIN_TABS} launch={null} groups={navGroups(true)} tab={null}
        onOpenTab={onOpenTab} onHome={vi.fn()} onSeeOldAdmin={vi.fn()} header={<div>header</div>} pagesClass="admin-root sheet-night">
        <main>the page</main>
      </AdminGardenShell>,
    );
    const next = document.querySelectorAll<HTMLElement>("[data-open-next]");
    expect(next).toHaveLength(1);
    expect(next[0].textContent).toBe("Open the next");
    next[0].click();
    expect(onOpenTab).toHaveBeenCalledWith("submissions");
  });

  it("the strip says since when a row waits in words, never the stored time stamp (the live village, 29 Nov)", () => {
    answer = { decisions: 1, byPlace: { fire: 1 }, bySource: { form: 1 }, items: [{ key: "f1", source: "form", summary: "A visit request from Ana", filedAt: "2026-11-02T20:33:35.000Z", decideAt: "/admin?tab=submissions" }] };
    show();
    const card = document.querySelector<HTMLElement>('[data-need="f1"]')!;
    expect(card.getAttribute("title")).toMatch(/^Since \d{1,2} Nov$|^Since Nov \d{1,2}$/);
    expect(card.outerHTML).not.toMatch(/2026-11-02T/);
  });

  it("and a row with no time, or one that is not a time, says nothing about since when", () => {
    answer = { decisions: 1, byPlace: { fire: 1 }, bySource: { form: 1 }, items: [{ key: "f1", source: "form", summary: "A visit request from Ana", filedAt: "not a time", decideAt: "/admin?tab=submissions" }] };
    show();
    expect(document.querySelector('[data-need="f1"]')?.getAttribute("title")).toBeNull();
  });

  it("the strip says it could not read, never \"Nothing needs you\", when the read of what waits failed (QA P4-5, P9-6)", () => {
    answer = { phase: "failed" };
    show();
    const strip = document.querySelector(".gd-needs-quiet")?.textContent ?? "";
    expect(strip).toMatch(/We couldn't read what waits on you/);
    expect(strip).not.toMatch(/Nothing needs you/);
  });

  it("and says it is reading while the read is on its way; only an answered, empty read says nothing needs you", () => {
    answer = { phase: "loading" };
    show();
    expect(document.querySelector(".gd-needs-quiet")?.textContent ?? "").toMatch(/Reading what waits on you/);
    cleanup();
    answer = {};
    show();
    expect(document.querySelector(".gd-needs-quiet")?.textContent ?? "").toMatch(/Nothing needs you\./);
  });

  it("draws no \"Open the next\" while nothing waits", () => {
    show();
    expect(document.querySelector("[data-open-next]")).toBeNull();
  });

  it("name a lit place when what waits there is not a row of the list", () => {
    answer = { towerWaits: 2 };
    show();
    expect(needsBriefNow()?.first?.full).toBe("Something waits on you in The Tower.");
    expect(needsBriefNow()?.first?.door).toEqual({ tab: expect.any(String) });
  });

  it("say nothing waits only when every place could say so, and are withdrawn when the garden goes", () => {
    const { unmount } = show();
    expect(needsBriefNow()).toEqual({ first: null, nothingWaits: true });
    unmount();
    expect(needsBriefNow()).toBeNull();
    answer = { failedSources: ["form"] };
    show();
    expect(needsBriefNow()).toEqual({ first: null, nothingWaits: false });
  });
});
