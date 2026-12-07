// @vitest-environment jsdom
/**
 * THE STORE ON A PHONE (the admin phone pass, 7 Dec 2026). Invented names and figures. What it holds:
 *
 *   - a module that is off is said as the design says it ("This opens when ... is on." and a door to its leaf), once on
 *     the page, and its code `module_disabled` is never shown;
 *   - the rail draws nothing beside the command centre, which says Find a person and Needs you itself;
 *   - the rail's This moon says a members-only refusal in one line with its door; the whole sentence is the page's;
 *   - the record's filters fold behind one Filter button, and its chips are 44px tall.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { moduleLeafHref, moduleOffOf } from "@/lib/moduleOff";
import { answerFacts } from "./storeReads";
import { railDraws } from "./panel";

vi.mock("@/components/admin/gardenMount/useLanterns", () => ({ useLanterns: () => ({ phase: "loading" }) }));

const SIGN = "The budget is read by members of the village. Sign the membership agreement, and once the village accepts your signing the budget opens to you.";
let routes: Record<string, { status: number; body: unknown }> = {};
beforeEach(() => {
  routes = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      const hit = Object.entries(routes).find(([path]) => u.includes(path));
      if (hit) return new Response(JSON.stringify(hit[1].body), { status: hit[1].status });
      // Every read this test does not name failed: the page says so, and nothing is drawn from a made-up body.
      return new Response(JSON.stringify({}), { status: 500 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a module that is off", () => {
  it("is read from the answer's code and module, and nothing else is", () => {
    expect(moduleOffOf("module_disabled", "moon-review")).toBe("moon-review");
    expect(moduleOffOf("module_disabled", null, "comms")).toBe("comms");
    expect(moduleOffOf("module_disabled", null)).toBe("");
    expect(moduleOffOf("members_only", "moon-review")).toBeNull();
    expect(moduleOffOf(null, null)).toBeNull();
    expect(moduleLeafHref("moon-review")).toBe("/admin?tab=modules&module=moon-review");
    expect(moduleLeafHref("")).toBe("/admin?tab=modules");
  });
  it("a refusing answer keeps its code, its module and a door inside this site only", () => {
    expect(answerFacts({ error: "module_disabled", module: "redemption" })).toEqual({ code: "module_disabled", module: "redemption", fixAt: null });
    expect(answerFacts({ error: "members_only", message: SIGN, fixAt: "/love-letter" }).fixAt).toBe("/love-letter");
    expect(answerFacts({ fixAt: "https://elsewhere.example" }).fixAt).toBeNull();
    expect(answerFacts({ fixAt: "//elsewhere.example" }).fixAt).toBeNull();
    expect(answerFacts(null)).toEqual({ code: null, module: null, fixAt: null });
  });
  it("Held, owed, promised says each module once with its door, each row it closes in one line, and never the code", async () => {
    routes = {
      "/moon-review/": { status: 404, body: { error: "module_disabled", module: "moon-review" } },
      "/admin/redemptions": { status: 404, body: { error: "module_disabled", module: "redemption" } },
    };
    const { default: NowView } = await import("./NowView");
    const { container } = render(<NowView token="tok" />);
    await waitFor(() => expect(container.querySelector('[data-module-off="moon-review"]')).not.toBeNull());
    await waitFor(() => expect(container.querySelector('[data-module-off="redemption"]')).not.toBeNull());
    expect(container.querySelectorAll('[data-module-off="moon-review"]').length).toBe(1);
    expect(container.querySelector('[data-module-off="moon-review"] a')!.getAttribute("href")).toBe("/admin?tab=modules&module=moon-review");
    expect(container.querySelector('[data-module-off="moon-review"]')!.textContent).toContain("This opens when End-of-Moon Review is on.");
    expect(container.querySelectorAll('[data-module-off-line="moon-review"]').length).toBeGreaterThan(1);
    expect(container.textContent).not.toContain("module_disabled");
  });
  it("a failure that is not a module off still says it could not be read, and never shows a bare code", async () => {
    routes = { "/moon-review/pay-board": { status: 500, body: { error: "board_down" } } };
    const { default: NowView } = await import("./NowView");
    const { container } = render(<NowView token="tok" />);
    await screen.findByText("Could not be read from the pay board, so it is not shown.");
    expect(container.querySelector("[data-module-off]")).toBeNull();
    expect(container.textContent).not.toContain("board_down");
  });
});

describe("the rail", () => {
  it("draws beside every page but the command centre, which the shell names by its key or by none", () => {
    expect(railDraws(null)).toBe(false);
    expect(railDraws("now")).toBe(false);
    expect(railDraws("")).toBe(false);
    expect(railDraws("books")).toBe(true);
    expect(railDraws("record")).toBe(true);
    // The Store's own frame passes no view: it has already chosen to draw it.
    expect(railDraws(undefined)).toBe(true);
  });
  it("beside the command centre it draws nothing at all", async () => {
    const { Rail } = await import("./panel");
    const { container } = render(<Rail view={null} />);
    expect(container.innerHTML).toBe("");
  });
  it("says a members-only budget in one line with the door to sign, and leaves the whole sentence to its page", async () => {
    routes = { "/budgets": { status: 403, body: { error: "members_only", message: SIGN, fixAt: "/love-letter" } } };
    const { Rail } = await import("./panel");
    const { container } = render(<Rail view="books" />);
    await screen.findByText("Open to members of the village.");
    expect(container.querySelector("[data-store-moon-sign]")!.getAttribute("href")).toBe("/love-letter");
    expect(container.textContent).not.toContain("Sign the membership agreement");
  });
});

describe("the record on a phone", () => {
  it("folds its filters behind one Filter button that says how many are chosen, with 44px chips", async () => {
    const { default: RecordView } = await import("./RecordView");
    const { container } = render(<RecordView token="tok" params={{ kind: "cash" }} onOpenView={() => {}} />);
    const toggle = await screen.findByRole("button", { name: "Filter, 1 chosen" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    const body = container.querySelector("[data-phone-filter-body]")!;
    expect(body.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(body.className).toContain("sm:flex");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(body.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    for (const chip of Array.from(body.querySelectorAll("[aria-pressed]"))) expect(chip.className).toContain("min-h-11");
  });
});
