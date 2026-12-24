// @vitest-environment jsdom
/**
 * THE PHONE'S TWO CORNERS, AND THE OTHER THINGS THAT WANT THEM.
 *
 * Rye, 4 Dec 2026: "have the button on mobile on the FAB on the bottom right
 * (also we need to move our agents on mobile to be always bottom left so agents
 * on the left and fab on the right." Then, 7 Dec 2026: "weave in the fixes and
 * features button into the Scarlet button". So below `md`:
 *
 *   the companions (the corner, MobileFab) stand bottom LEFT, rows and all, and
 *   Fixes & features is their row nearest the button; no round button stands
 *   on the right any more (Admin keeps its own, FixDeskRoot.test.tsx);
 *   the moon dock on /profile and /gratitude stands directly ABOVE the
 *   companions in the same left column (the default until Rye rules, the fix
 *   desk's question 2);
 *   the docked agent panels (the canvas companion, the launch guide) dock left;
 *   the celebration toasts rise clear above the tab bar.
 *
 * From `md` up nothing moved: the companions bottom right, the moon bottom
 * left level with them, the panels on the right.
 *
 * The corner obeys every rule it always obeyed (hidden under every z-50 modal's
 * backdrop, under the launch guide, while a field has focus), because it
 * carries `data-mobile-fab`.
 *
 * jsdom lays nothing out, so geometry is held by the classes that make it (an
 * anchor side and an offset, read unprefixed for a phone and `md:` for a desk),
 * and the hiding rules are read out of index.css itself and applied, so a
 * change to those rules is what these cases test. A last block holds
 * index.css's breakpoints to Tailwind's own `md`.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import type { ReactNode } from "react";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u-rye", name: "Rye", role: "admin" }, loading: false }),
  // The launch guide's chat box keeps its draft under the signed-in id (components/chat/chatDraft.ts).
  useOptionalAuth: () => ({ user: { id: "u-rye", name: "Rye", role: "admin" }, loading: false }),
}));
// The real module but for the catalog, so `moduleIsOn` (the launch guide reads
// it for the canvas) answers from the list below and the canvas reads off.
vi.mock("@/modules/ModuleProvider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/ModuleProvider")>()),
  useModules: () => ({ modules: [{ id: "events", lifecycle: "public" }], loaded: true, failed: false }),
  useModuleOn: () => true,
}));
vi.mock("@/lib/haptics", () => ({ haptic: () => false }));
vi.mock("@/components/natural/useReducedMotion", () => ({
  useReducedMotion: () => true,
  prefersReducedMotion: () => true,
}));
vi.mock("@/lib/gameApi", () => ({
  authToken: () => "a-token",
  gameFetch: (url: string) => fetch(url),
  // `MobileFab` reads the brochure switch through `useBrochurePages`, which
  // calls this. A wholesale `vi.mock` REPLACES the module, so an export the
  // component gained is simply absent here and every case in this file dies at
  // render with "No useGameConfig export is defined on the mock" - ten of them,
  // none of which is about the brochure pages at all.
  //
  // ON is the honest value. Before the switch existed every FAB_ACTIONS row
  // showed, so `brochurePages: true` is the state these corner and visibility
  // cases were written against, and they keep measuring what they always did.
  // Whether a shortcut row is filtered out is MobileFab.test.tsx's question.
  useGameConfig: () => ({ brochurePages: true }),
}));
// The launch page's shell and heavy neighbours, as JourneyToLaunch.test.tsx mocks them.
vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/MicButton", () => ({ default: () => null }));
vi.mock("@/pages/ProjectHistory", () => ({ EconomicsView: () => null }));

import MobileFab from "./MobileFab";
import MoonDock from "@/components/profile/MoonDock";
import JourneyToLaunch from "@/pages/JourneyToLaunch";
import SeatSheet from "@/components/power/SeatSheet";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const ROOT = path.resolve(import.meta.dirname, "../../../..");
const INDEX_CSS = fs.readFileSync(path.join(ROOT, "client/src/index.css"), "utf8");

const lunar = {
  monthIndex: 3,
  cycleNumber: 340,
  monthCount: 12,
  name: "Seed Moon",
  isExampleName: false,
  day: 8,
  length: 29,
  monthStartsAt: "2026-03-01T00:00:00.000Z",
  monthEndsAt: "2026-03-30T00:00:00.000Z",
  phase: 0.27,
  phaseName: "First quarter",
};

const ROUTES: Record<string, unknown> = {
  "/api/events": { events: [], lunar, moonOneCycle: 300 },
  "/api/admin/launch": { items: [], blockingOpen: 0, recommendedOpen: 0, launchedAt: null, vote: null },
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const body = ROUTES[String(url)];
      return { ok: !!body, status: body ? 200 : 404, json: async () => body ?? {} };
    }),
  );
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

const withRouter = (ui: ReactNode, at = "/profile") => {
  const { hook } = memoryLocation({ path: at });
  return <Router hook={hook}>{ui}</Router>;
};

/** The companions' corner (it carries the tour's trigger). */
const fabBox = () => document.querySelector<HTMLElement>("[data-mobile-fab]")!;
/** The phone's corners; every rule keyed on `data-mobile-fab` must hold each of them. One since 7 Dec 2026. */
const corners = () => Array.from(document.querySelectorAll<HTMLElement>("[data-mobile-fab]"));

const classes = (el: Element) => String(el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
/** The utilities that apply on a phone: no breakpoint prefix at all. */
const phone = (el: Element) => classes(el).filter((c) => !c.includes(":"));
/** The utilities `md:` sets, prefix dropped: `md:right-6` reads `right-6`. */
const desk = (el: Element) => classes(el).filter((c) => c.startsWith("md:")).map((c) => c.slice(3));
const sides = (list: string[], side: "left" | "right") => list.filter((u) => u.startsWith(`${side}-`) && u !== `${side}-auto`);
const mdBottom = (el: Element) => classes(el).find((c) => c.startsWith("md:bottom-"));

/** The rem term of an offset written `max(calc(env(safe-area-inset-bottom, 0px) + Nrem), Nrem)`: N. */
const remOf = (expr: string): number => {
  const m = expr.match(/\+\s*([\d.]+)rem\),\s*([\d.]+)rem\)$/);
  expect(m, `an offset that rides the safe area with a floor: ${expr}`).not.toBeNull();
  expect(m![1]).toBe(m![2]);
  return Number(m![1]);
};
const SOURCE = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

describe("on a phone: the companions on the left, Fixes & features inside them", () => {
  it("anchors the companions bottom left, and stands no separate Fixes & features button", () => {
    render(withRouter(<MobileFab />));
    expect(sides(phone(fabBox()), "left")).toEqual(["left-4"]);
    expect(sides(phone(fabBox()), "right")).toEqual([]);
    expect(phone(fabBox())).toContain("bottom-[var(--fab-bottom)]");
    expect(remOf(fabBox().style.getPropertyValue("--fab-bottom"))).toBe(3.5);
    expect(corners()).toHaveLength(1);
    expect(document.querySelector("[data-fixes-corner]")).toBeNull();
  });

  it("opens Fixes & features from the companions' menu, its row nearest the button, wearing the wrench and spark", () => {
    render(withRouter(<MobileFab />));
    const rows = screen.getAllByRole("menuitem", { hidden: true });
    const fixes = rows[rows.length - 1]!;
    expect(fixes).toHaveTextContent("Fixes & features");
    expect(fixes).toHaveTextContent("Report a problem or suggest an idea");
    expect(fixes.querySelector("svg[data-fixes-mark]")).not.toBeNull();
    const asked = vi.fn();
    window.addEventListener("guide:open-feedback", asked);
    try {
      fireEvent.click(document.querySelector<HTMLElement>("[data-fab-trigger]")!);
      fireEvent.click(fixes);
      expect(asked).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("menu", { hidden: true })).toHaveAttribute("aria-hidden", "true");
    } finally {
      window.removeEventListener("guide:open-feedback", asked);
    }
  });

  it("opens the companions' rows from the left edge, faces nearest the edge", () => {
    render(withRouter(<MobileFab />));
    const menu = screen.getByRole("menu", { hidden: true });
    expect(sides(phone(menu), "left")).toEqual(["left-0"]);
    expect(sides(phone(menu), "right")).toEqual([]);
    expect(phone(menu)).toContain("items-start");
    const row = screen.getAllByRole("menuitem", { hidden: true })[0];
    expect(phone(row)).toContain("flex-row-reverse");
  });

  it("stands the moon directly above the companions, in the same left column, neither covering the other", async () => {
    render(withRouter(<><MoonDock /><MobileFab /></>));
    const moon = await screen.findByRole("button", { name: /Moon 41/i });
    // The same column: both 1rem in from the left edge.
    expect(sides(phone(moon), "left")).toEqual(sides(phone(fabBox()), "left"));
    expect(sides(phone(moon), "right")).toEqual([]);

    const box = moon.parentElement!;
    const corner = remOf(fabBox().style.getPropertyValue("--fab-bottom"));
    const moonAt = remOf(box.style.getPropertyValue("--moon-bottom"));
    // The companions standing are at most a 56px face in 6px and 8px of padding: 4.375rem.
    const standing = (56 + 6 + 8) / 16;
    expect(moonAt - corner, "the moon's lower edge clears the companions' top").toBeGreaterThanOrEqual(standing + 0.5);
    // The moon is 3.5rem tall, 4rem from `sm`; its panel opens above it.
    expect(remOf(box.style.getPropertyValue("--moon-panel-bottom")) - moonAt).toBeGreaterThanOrEqual(4);
    expect(phone(moon)).toContain("bottom-[var(--moon-bottom)]");
  });

  it("docks the agent panels on the left: the launch guide and the canvas companion", async () => {
    render(withRouter(<JourneyToLaunch />, "/journey-to-launch"));
    fireEvent.click(await screen.findByRole("button", { name: /ask the guide/i }));
    const guide = document.querySelector<HTMLElement>("[data-hides-fab]")!;
    expect(sides(phone(guide), "left")).toEqual(["left-4"]);
    expect(sides(phone(guide), "right")).toEqual([]);
    expect(desk(guide)).toEqual(expect.arrayContaining(["left-auto", "right-4"]));

    // The canvas companion needs a canvas to draw, so its class is read where it is written.
    const panel = SOURCE("client/src/components/companion/CompanionPanel.tsx").match(/data-hides-fab\s+className="([^"]+)"/);
    expect(panel, "CompanionPanel's docked panel").not.toBeNull();
    const cls = panel![1].split(/\s+/);
    expect(cls.filter((c) => !c.includes(":") && /^(left|right)-/.test(c))).toEqual(["left-4"]);
    expect(cls).toEqual(expect.arrayContaining(["md:left-auto", "md:right-4"]));
  });

  it("lifts the celebration toasts clear above the tab bar", () => {
    const toast = SOURCE("client/src/components/NotificationToasts.tsx").match(
      /className="fixed bottom-\[max\(calc\(env\(safe-area-inset-bottom,0px\)\+([\d.]+)rem\),([\d.]+)rem\)\] md:bottom-4 right-4 z-\[60\]/,
    );
    expect(toast, "the toasts' phone offset rides the safe area with a floor, then 1rem from md up").not.toBeNull();
    expect(toast![1]).toBe(toast![2]);
    // Over the corner's 3.5rem offset with room: the right side has no button since 7 Dec 2026.
    expect(Number(toast![1])).toBeGreaterThanOrEqual(3.5 + 0.5);
  });
});

describe("from md up nothing moved", () => {
  it("keeps the companions bottom right", () => {
    render(withRouter(<MobileFab />));
    expect(desk(fabBox())).toEqual(expect.arrayContaining(["left-auto", "right-6", "bottom-6"]));
    expect(desk(screen.getByRole("menu", { hidden: true }))).toEqual(expect.arrayContaining(["left-auto", "right-0", "items-end"]));
  });

  it("keeps the moon bottom left, level with the companions, with no inline offset to beat the class", async () => {
    render(withRouter(<><MoonDock /><MobileFab /></>));
    const moon = await screen.findByRole("button", { name: /Moon 41/i });
    expect(desk(moon)).toContain("left-6");
    expect(sides(desk(moon), "right")).toEqual([]);
    expect(moon.style.bottom).toBe("");
    expect(mdBottom(moon)).toBeDefined();
    expect(mdBottom(moon)).toBe(mdBottom(fabBox()));
  });

  it("opens the moon's panel from the left as well", async () => {
    render(withRouter(<><MoonDock /><MobileFab /></>));
    fireEvent.click(await screen.findByRole("button", { name: /Moon 41/i }));
    const panel = await screen.findByRole("dialog");
    expect(panel.style.bottom).toBe("");
    expect(classes(panel)).not.toContain("md:left-auto");
    expect(desk(panel)).toContain("left-6");
  });
});

/**
 * The hiding rule, lifted out of index.css and applied to this document, so
 * these cases exercise the selector that ships rather than a copy of it.
 */
describe("both corners step out while something else owns the screen", () => {
  beforeAll(() => {
    const rule = INDEX_CSS.match(/:root:has\([^{]*?\)\s*\[data-mobile-fab\]\s*\{\s*visibility:\s*hidden;?\s*\}/);
    expect(rule, "index.css carries the rule that hides the button").not.toBeNull();
    const style = document.createElement("style");
    style.textContent = rule![0];
    document.head.appendChild(style);
  });

  /** "hidden" only when every corner is hidden, "shown" only when all show: one rule holds them. */
  const visibility = () => {
    const each = corners().map((el) => getComputedStyle(el).visibility === "hidden");
    return each.every(Boolean) ? "hidden" : each.some(Boolean) ? "split" : "shown";
  };

  /*
   * The lifts (the circle peek, a page's bottom bar, the your-turn bar, a role proposal's step bar) and the garden's
   * own hide are all keyed on the one attribute, so both corners carry it and no rule is copied for the second.
   */
  it("gives the corner the attribute every corner rule in index.css is keyed on", () => {
    render(withRouter(<MobileFab />));
    for (const el of corners()) expect(el.matches("[data-mobile-fab]")).toBe(true);
    const keyed = INDEX_CSS.replace(/\/\*[\s\S]*?\*\//g, "").match(/\[data-mobile-fab\][^{]*\{/g) ?? [];
    // circle peek, the modal hide, the phone modal hide, bottom bar, focus, your turn, step bar, motion, dark edge
    expect(keyed.length).toBeGreaterThanOrEqual(9);
  });

  it("shows it when nothing is open, which is what makes the cases below mean something", () => {
    render(withRouter(<MobileFab />));
    expect(corners().length).toBeGreaterThan(0);
    expect(visibility()).toBe("shown");
  });

  it("hides it under a hand-rolled aria-modal dialog (BreakGlass, ProposalWizard, WeeklyBrief)", () => {
    const { rerender } = render(withRouter(<MobileFab />));
    rerender(withRouter(<><MobileFab /><div role="dialog" aria-modal="true" aria-label="Break the glass" /></>));
    expect(visibility()).toBe("hidden");
    rerender(withRouter(<MobileFab />));
    expect(visibility()).toBe("shown");
  });

  it("leaves it alone on desktop for the village map's SeatSheet, which waits there inside an md:hidden wrapper", () => {
    // `:has()` matches inside a display:none parent, so the button was hidden
    // on desktop whenever a seat was selected. The sheet says it is a modal
    // only where it shows (phoneModal.ts).
    const before = window.matchMedia;
    const at = (phone: boolean) => { window.matchMedia = ((q: string) => ({ matches: q === "not all and (min-width: 48rem)" && phone, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia; };
    const map = <><MobileFab /><div className="md:hidden"><SeatSheet label="Water Steward" onClose={() => undefined}>words</SeatSheet></div></>;
    at(false);
    const desk = render(withRouter(map));
    expect(visibility()).toBe("shown");
    desk.unmount();
    at(true);
    render(withRouter(map));
    expect(visibility(), "control: on a phone the same sheet is a modal").toBe("hidden");
    window.matchMedia = before;
  });

  it("hides it under a shadcn dialog's overlay", async () => {
    render(
      withRouter(
        <>
          <MobileFab />
          <Dialog open>
            <DialogContent>
              <DialogTitle>Request the pack</DialogTitle>
              <DialogDescription>A form.</DialogDescription>
            </DialogContent>
          </Dialog>
        </>,
      ),
    );
    await waitFor(() => expect(document.querySelector('[data-slot="dialog-overlay"]')).not.toBeNull());
    expect(visibility()).toBe("hidden");
  });

  it("leaves it alone for the moon's own panel, which is not modal", async () => {
    render(withRouter(<><MoonDock /><MobileFab /></>));
    fireEvent.click(await screen.findByRole("button", { name: /Moon 41/i }));
    await screen.findByRole("dialog");
    expect(visibility()).toBe("shown");
  });

  it("hides it while the launch guide holds the corner, and puts it back when the guide closes", async () => {
    render(withRouter(<><JourneyToLaunch /><MobileFab /></>, "/journey-to-launch"));
    expect(visibility()).toBe("shown");
    fireEvent.click(await screen.findByRole("button", { name: /ask the guide/i }));

    const guide = document.querySelector<HTMLElement>("[data-hides-fab]");
    expect(guide, "the open guide carries the opt-in").not.toBeNull();
    // Over the button's z-[60] and the tab bar's z-50, on the modal tier.
    expect(guide!.className).toMatch(/(^|\s)z-\[70\](\s|$)/);
    expect(guide!.className).not.toMatch(/(^|\s)z-50(\s|$)/);
    expect(visibility()).toBe("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(document.querySelector("[data-hides-fab]")).toBeNull();
    expect(visibility()).toBe("shown");
  });
});

/**
 * One unit for one breakpoint. Tailwind's `md` is `(width >= 48rem)`, and a rem
 * in a media query reads the browser's DEFAULT font size, so a px bound beside
 * it agrees only while that default is 16px. These two rules must be the exact
 * complement and the exact copy of the `md:` classes they sit beside (the
 * peek's and the tab bar's `md:hidden`, the button's `md:` position).
 */
describe("index.css bounds its phone-only rules with Tailwind's own md", () => {
  const require = createRequire(import.meta.url);
  const theme = fs.readFileSync(require.resolve("tailwindcss/theme.css"), "utf8");
  const md = theme.match(/--breakpoint-md:\s*([^;]+);/)?.[1].trim();

  /** Every `@media (...) { ... }` block in the file, comments removed. */
  const mediaBlocks = (() => {
    const css = INDEX_CSS.replace(/\/\*[\s\S]*?\*\//g, "");
    const out: Array<{ cond: string; body: string }> = [];
    const re = /@media\s*([^{]+)\{/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css))) {
      let depth = 1;
      let i = re.lastIndex;
      for (; i < css.length && depth > 0; i++) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}") depth--;
      }
      out.push({ cond: m[1].trim(), body: css.slice(re.lastIndex, i - 1) });
    }
    return out;
  })();

  it("reads md from Tailwind, so the cases below are against the real figure", () => {
    expect(md).toMatch(/rem$/);
  });

  it("lifts the button over the circle peek exactly below md", () => {
    const blocks = mediaBlocks.filter((b) => b.body.includes("[data-circle-peek]"));
    expect(blocks.length).toBe(1);
    expect(blocks[0].cond).toBe(`(width < ${md})`);
  });

  it("collapses the tab bar's band exactly from md", () => {
    const blocks = mediaBlocks.filter((b) => /--tabbar-h:\s*0px/.test(b.body));
    expect(blocks.length).toBe(1);
    expect(blocks[0].cond).toBe(`(width >= ${md})`);
  });

  /*
   * A journal sitting's Next landed under the button on a phone the moment a
   * step loaded (journal QA, 2026-10-02). The sitting carries
   * `data-hides-fab-phone`, and the rule that honours it lives below md only:
   * on a desk the button is nowhere near the sitting's controls.
   */
  it("steps the button out while somebody writes, exactly below md, by the corner's own mark", () => {
    const blocks = mediaBlocks.filter((b) => b.body.includes("[data-writing]"));
    expect(blocks.length).toBe(1);
    expect(blocks[0].cond).toBe(`(width < ${md})`);
    expect(blocks[0].body.replace(/\s+/g, " ")).toContain("[data-writing] [data-mobile-fab] { visibility: hidden; }");
    render(withRouter(<><MobileFab /><textarea aria-label="Why you" /></>));
    expect(document.documentElement.hasAttribute("data-writing")).toBe(false);
    act(() => screen.getByLabelText("Why you").focus());
    expect(document.documentElement.hasAttribute("data-writing"), "the corner sets the mark its rule asks for (whileWriting.ts)").toBe(true);
  });

  it("steps the button out for a phone-only focused task, exactly below md", () => {
    const blocks = mediaBlocks.filter((b) => b.body.includes("[data-hides-fab-phone]"));
    expect(blocks.length).toBe(1);
    expect(blocks[0].cond).toBe(`(width < ${md})`);

    // jsdom applies no media queries, so apply the block's own body: this is
    // the phone half of the rule, as shipped.
    const style = document.createElement("style");
    style.textContent = blocks[0].body;
    document.head.appendChild(style);
    try {
      const { rerender } = render(withRouter(<MobileFab />));
      for (const el of corners()) expect(getComputedStyle(el).visibility).not.toBe("hidden");
      rerender(withRouter(<><MobileFab /><div data-hides-fab-phone /></>));
      for (const el of corners()) expect(getComputedStyle(el).visibility).toBe("hidden");
    } finally {
      style.remove();
    }
  });

  /* The keyboard pushes a corner up onto the very field being filled (verify B11): both step out while one has focus. */
  it("steps both corners out while a text field has focus on a phone, exactly below md", () => {
    const blocks = mediaBlocks.filter((b) => b.body.includes("contenteditable"));
    expect(blocks.length).toBe(1);
    expect(blocks[0].cond).toBe(`(width < ${md})`);
    const style = document.createElement("style");
    style.textContent = blocks[0].body;
    document.head.appendChild(style);
    try {
      render(withRouter(<><MobileFab /><input aria-label="A field" /></>));
      for (const el of corners()) expect(getComputedStyle(el).visibility).not.toBe("hidden");
      screen.getByRole("textbox", { name: "A field" }).focus();
      for (const el of corners()) expect(getComputedStyle(el).visibility).toBe("hidden");
    } finally {
      style.remove();
    }
  });

  it("rides above a role proposal's Back/Next bar at every width", () => {
    const rule = INDEX_CSS.match(/:root:has\(\[data-step-bar\]\) \[data-mobile-fab\] \{[^}]*\}/);
    expect(rule).not.toBeNull();
    const style = document.createElement("style");
    style.textContent = rule![0];
    document.head.appendChild(style);
    try {
      render(withRouter(<><MobileFab /><div data-step-bar="" /></>));
      for (const el of corners()) expect(getComputedStyle(el).bottom).toMatch(/136px|8\.5rem/);
    } finally {
      style.remove();
    }
  });
});
