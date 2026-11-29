// @vitest-environment jsdom
/**
 * THE INVESTOR DOOR AND THE VISITOR'S LIST (design STAGE.md 2.7 and 2.4; round two, steps 4 and 5).
 *
 * Letting someone in asks once, with the kit's full panel, and sends nothing until the yes; it goes through the desk's
 * own route as the person. An answer from an address nobody proved is never offered "Let them in". Closing the door
 * runs at once with what it does said above it. The key holder test is the server's own.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

let config: Record<string, unknown> | null = null;
vi.mock("@/lib/gameApi", async (original) => ({
  ...(await original<typeof import("@/lib/gameApi")>()),
  useGameConfig: () => config,
  useConfigFailed: () => false,
  refreshGameConfig: async () => null,
  useCatalyst: () => ({ aName: "Ada" }),
}));

import { View } from "./panel";
import { investorGroups, namesAHolder, type InterestRow } from "./investorList";

const ROWS: InterestRow[] = [
  { id: "a", type: "investor-interest", status: "new", submittedAt: "2026-11-20T10:00:00Z", userId: "u7", userName: "Mara Field", data: { name: "Mara Field", email: "m@x.test", identity: "account", horizon: "five years" } },
  { id: "b", type: "investor-interest", status: "new", submittedAt: "2026-11-21T10:00:00Z", data: { name: "Paz Stone", email: "p@x.test", identity: "visitor", provenEmail: "p@x.test" } },
  { id: "c", type: "investor-interest", status: "new", submittedAt: "2026-11-19T10:00:00Z", data: { name: "Lee Moss", email: "l@x.test", identity: "unverified" } },
  { id: "d", type: "investor-interest", status: "accepted", submittedAt: "2026-11-10T10:00:00Z", data: { name: "Ida Reed", email: "i@x.test", identity: "visitor", provenEmail: "i@x.test" } },
  { id: "e", type: "investor-interest", status: "accepted", submittedAt: "2026-11-11T10:00:00Z", data: { name: "Ben Ash", email: "b@x.test", identity: "unverified" } },
  { id: "f", type: "investor-interest", status: "declined", submittedAt: "2026-11-12T10:00:00Z", data: { name: "Una Vale", email: "u@x.test", identity: "unverified" } },
  { id: "g", type: "visit", status: "new", data: { name: "Not an investor" } },
];

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
beforeEach(() => {
  localStorage.clear();
  calls = [];
  config = { brochurePages: true, brochureHidden: [], brochureOpen: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method !== "GET") {
        calls.push({ url: String(url), method, body: JSON.parse(String(init?.body ?? "null")) });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (String(url).includes("/admin/submissions")) return new Response(JSON.stringify(ROWS), { status: 200 });
      return new Response(JSON.stringify({ categories: [{ variables: [{ key: "investors.gate", value: true }] }] }), { status: 200 });
    }),
  );
});
afterEach(cleanup);

const draw = (view: string) => render(<View view={view} params={{}} token="tok" onOpenTab={vi.fn()} onOpenView={vi.fn()} />);

describe("who holds a key", () => {
  it("is the server's own test: an account, or an address the entrance proved, and never an address nobody proved", () => {
    expect(namesAHolder(ROWS[0])).toBe(true);
    expect(namesAHolder(ROWS[1])).toBe(true);
    expect(namesAHolder(ROWS[2])).toBe(false);
    expect(namesAHolder({ id: "x", data: { identity: "visitor" } })).toBe(false);
  });

  it("groups people in the order they asked, counting and ranking nobody", () => {
    const g = investorGroups(ROWS);
    expect(g.asking.map((p) => p.id)).toEqual(["c", "a", "b"]);
    expect(g.holding.map((p) => p.id)).toEqual(["d"]);
    expect(g.acceptedNobody.map((p) => p.id)).toEqual(["e"]);
    expect(g.declined.map((p) => p.id)).toEqual(["f"]);
  });
});

describe("the investor door", () => {
  it("lets someone in only after the ask, with the full panel, through the desk's own route", async () => {
    const { container } = await (async () => {
      const r = draw("investors");
      await waitFor(() => expect(r.container.querySelector('[data-stage-investor="a"]')).toBeTruthy());
      return r;
    })();
    // The unproven answer is never offered the act, and says what to do instead.
    const lee = container.querySelector('[data-stage-investor="c"]') as HTMLElement;
    expect(within(lee).queryByRole("button", { name: "Let them in" })).toBeNull();
    expect(lee.textContent).toMatch(/confirm their email with the code/);
    fireEvent.click(container.querySelector('[data-stage-let-in="a"]') as HTMLElement);
    const ask = screen.getByRole("dialog", { name: "Let Mara Field read the whole investor page?" });
    expect(ask.textContent).toMatch(/Nothing else opens: no account, no invitation, no email\./);
    expect(ask.textContent).toMatch(/Who is told/);
    expect(ask.querySelector("[data-kit-act='lets-in']")).toBeTruthy();
    expect(calls).toHaveLength(0);
    fireEvent.click(within(ask).getByRole("button", { name: "Yes, let them in" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ method: "PUT", body: { status: "accepted" } });
    expect(calls[0].url).toMatch(/\/api\/admin\/submissions\/a\/status$/);
  });

  it("closes a door at once, with what it does said above the press", async () => {
    const { container } = draw("investors");
    await waitFor(() => expect(container.querySelector('[data-stage-close="d"]')).toBeTruthy());
    expect(container.textContent).toMatch(/They can no longer read the investor page\./);
    expect(container.textContent).toMatch(/Read from the answers you accepted\./);
    fireEvent.click(container.querySelector('[data-stage-close="d"]') as HTMLElement);
    await waitFor(() => expect(calls[0]?.body).toEqual({ status: "declined" }));
  });

  it("says plainly when the story pages hide the investor page from everyone", async () => {
    config = { brochurePages: false, brochureHidden: [], brochureOpen: [] };
    const { container } = draw("investors");
    expect(container.querySelector("[data-stage-investor-unreachable]")).toBeTruthy();
  });
});

describe("as a visitor", () => {
  it("lists what a signed-out visitor gets at each address, by the shared rule, and never draws a page as the admin", () => {
    config = { brochurePages: true, brochureHidden: ["/housing"], brochureOpen: [] };
    const { container } = draw("visitor");
    expect(container.querySelector('[data-stage-visitor-row="/"]')?.textContent).toMatch(/your home page/);
    expect(container.querySelector('[data-stage-visitor-row="/housing"]')?.getAttribute("data-stage-visitor-gets")).toBe("not-found");
    expect(container.querySelector('[data-stage-visitor-row="/team"]')?.getAttribute("data-stage-visitor-gets")).toBe("opens");
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.textContent).toMatch(/Each link opens the page as you, signed in/);
  });
});
