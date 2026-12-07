// @vitest-environment jsdom
/**
 * THE STAGE'S INVESTORS AND THE VISITOR'S LIST (design STAGE.md 2.7 and 2.4; the rooms audit, 1 and 2 Dec 2026).
 *
 * The Stage's investors view is two doors now: new interest at the Gate's board, on its Investors tab; everyone let in
 * in the Store's investors room. Letting someone in and closing a door live in those places, not here. The key holder
 * test and the groups are pure and stay here, read by the Store's room.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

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
let keys: unknown = null;
beforeEach(() => {
  localStorage.clear();
  calls = [];
  keys = null;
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
      if (String(url).includes("/admin/investor-access")) return keys === null ? new Response("{}", { status: 401 }) : new Response(JSON.stringify({ keys }), { status: 200 });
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

describe("the Stage's investors, two doors (the rooms audit, 2 Dec 2026)", () => {
  it("names the Gate for new interest and the Store for everyone let in, and reads no answer itself", async () => {
    const { container } = draw("investors");
    const gate = container.querySelector('[data-stage-investors-door="gate"]') as HTMLAnchorElement;
    const store = container.querySelector('[data-stage-investors-door="store"]') as HTMLAnchorElement;
    expect(gate.getAttribute("href")).toBe("/admin?place=gate&view=board&type=investor-interest");
    expect(store.getAttribute("href")).toBe("/admin?place=store&view=investors");
    // Nothing to decide here: no let-in, no close, and the answers are never read.
    expect(container.querySelector("[data-stage-let-in], [data-stage-close], [data-stage-close-key]")).toBeNull();
    const asked = (vi.mocked(fetch).mock.calls as Array<[string]>).map(([u]) => String(u));
    expect(asked.some((u) => u.includes("/admin/submissions") || u.includes("/admin/investor-access"))).toBe(false);
  });

  it("opens a door inside Admin, the address changing as a person's own move", async () => {
    const { container } = draw("investors");
    const heard: string[] = [];
    const listen = () => heard.push(window.location.pathname + window.location.search);
    window.addEventListener("popstate", listen);
    fireEvent.click(container.querySelector('[data-stage-investors-door="store"]') as HTMLElement);
    window.removeEventListener("popstate", listen);
    expect(heard).toEqual(["/admin?place=store&view=investors"]);
    window.history.replaceState(null, "", "/");
  });

  it("says plainly when the story pages hide the investor page from everyone", async () => {
    config = { brochurePages: false, brochureHidden: [], brochureOpen: [] };
    const { container } = draw("investors");
    expect(container.querySelector("[data-stage-investor-unreachable]")).toBeTruthy();
  });
});

describe("who holds a key, read from the keys (Rye, 30 Nov 2026)", () => {
  const KEY = (over: Record<string, unknown>) => ({ key: "k", kind: "account", userId: null, emailKey: null, submissionId: null, grantedAt: "2026-11-15T10:00:00Z", name: null, ...over });

  it("holds the accepted answers whose key is open, and shows a key no answer names", () => {
    const g = investorGroups(ROWS, [
      KEY({ key: "visitor:abc", kind: "visitor", emailKey: "i@x.test", submissionId: "d" }) as any,
      KEY({ key: "user:u9", userId: "u9", name: "Ola Brook" }) as any,
    ]);
    expect(g.fromKeys).toBe(true);
    expect(g.holding.map((p) => p.id)).toEqual(["d"]);
    expect(g.keyClosed).toEqual([]);
    expect(g.keysAlone.map((k) => k.key)).toEqual(["user:u9"]);
  });

  it("says an accepted answer's key was closed, and offers nothing that would not work", () => {
    const g = investorGroups(ROWS, []);
    expect(g.holding).toEqual([]);
    expect(g.keyClosed.map((p) => p.id)).toEqual(["d"]);
  });

  it("control: with no read of the keys, the holders come from the answers, as before", () => {
    const g = investorGroups(ROWS, null);
    expect(g.fromKeys).toBe(false);
    expect(g.holding.map((p) => p.id)).toEqual(["d"]);
    expect(g.keysAlone).toEqual([]);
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

  it("says why a page is not there, never just not found (admin phone pass, 7 Dec 2026)", () => {
    config = { brochurePages: false, brochureHidden: ["/housing"], brochureOpen: [] };
    const { container } = draw("visitor");
    expect(container.querySelector('[data-stage-visitor-row="/housing"]')?.textContent).toMatch(/hidden by its own switch/);
    // Control: a page whose own switch is on is hidden with the story pages, the other reason.
    expect(container.querySelector('[data-stage-visitor-row="/team"]')?.textContent).toMatch(/hidden with the story pages/);
    expect(container.textContent).not.toMatch(/not found/);
  });
});
