// @vitest-environment jsdom
/**
 * INVESTORS, AT THE STORE (Rye, 30 Nov 2026). Invented names and addresses. What it holds:
 *
 *   - who holds a key is the Stage's own list, from the same read through the same function, so the two never disagree;
 *   - a yes to an address nobody proved is said, and opens the page to nobody;
 *   - new interest is never counted here, and nothing here lets anyone in or closes a key;
 *   - capital plans are never an investor's;
 *   - a read that fails or is refused says so, never an empty list; the holders' vital is closed to a closed room.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import InvestorsRoom from "./InvestorsRoom";
import { investorGroups, type InterestRow } from "../stage/investorList";

const ROWS: InterestRow[] = [
  { id: "a", type: "investor-interest", status: "accepted", submittedAt: "2026-10-12T10:00:00Z", userId: "u7", userName: "Mara Field", data: { name: "Mara Field" } },
  { id: "b", type: "investor-interest", status: "accepted", submittedAt: "2026-10-20T10:00:00Z", data: { name: "Jon Park", identity: "visitor", provenEmail: "j@x.test" } },
  { id: "c", type: "investor-interest", status: "accepted", submittedAt: "2026-10-21T10:00:00Z", data: { name: "Lee Moss", identity: "unverified" } },
  { id: "d", type: "investor-interest", status: "new", submittedAt: "2026-11-21T10:00:00Z", userId: "u8", data: { name: "Paz Stone" } },
];

const KEYS = [
  { key: "user:u7", kind: "account", userId: "u7", emailKey: null, submissionId: "a", grantedAt: "2026-10-12T10:00:00Z", name: "Mara Field" },
  { key: "visitor:j@x.test", kind: "visitor", userId: null, emailKey: "j@x.test", submissionId: "b", grantedAt: "2026-10-20T10:00:00Z", name: "Jon Park" },
];
let keys: unknown[] | null = KEYS;
let rowsStatus = 200;
let calls: Array<{ url: string; method: string; body: unknown }> = [];
let vitalState: unknown = { state: "known", fact: { holders: 2, fromKeys: true, waiting: 1 } };
beforeEach(() => {
  rowsStatus = 200;
  keys = KEYS;
  vitalState = { state: "known", fact: { holders: 2, fromKeys: true, waiting: 1 } };
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      if (method !== "GET") {
        calls.push({ url: u, method, body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (u.includes("/admin/investor-access")) return keys ? new Response(JSON.stringify({ keys }), { status: 200 }) : new Response(JSON.stringify({ error: "auth_required" }), { status: 401 });
      if (u.includes("/admin/submissions")) return rowsStatus === 200 ? new Response(JSON.stringify(ROWS), { status: 200 }) : new Response(JSON.stringify({ error: "x" }), { status: rowsStatus });
      if (u.includes("/garden/vitals")) return new Response(JSON.stringify({ at: "2026-11-30T14:05:00.000Z", vitals: { "store.investors": vitalState } }), { status: 200 });
      if (u.includes("/admin/variables")) return new Response(JSON.stringify({ categories: [{ variables: [{ key: "investors.gate", value: true }] }] }), { status: 200 });
      return new Response("{}", { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("who holds a key", () => {
  it("is exactly the Stage's list, in the order they asked", async () => {
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-keys="ready"]')).toBeTruthy());
    const shown = Array.from(document.querySelectorAll("[data-store-holder]")).map((e) => e.getAttribute("data-store-holder"));
    expect(shown).toEqual(investorGroups(ROWS, KEYS as never).holding.map((h) => h.id));
    expect(shown).toEqual(["a", "b"]);
  });
  it("says a yes to an address nobody proved", async () => {
    render(<InvestorsRoom token="tok" />);
    expect(await screen.findByText("1 yes was given to an address nobody proved. It opens the page to nobody.")).toBeTruthy();
  });
  it("a failed read says so, never an empty list", async () => {
    rowsStatus = 500;
    render(<InvestorsRoom token="tok" />);
    expect(await screen.findByText("Who holds a key could not be read just now.")).toBeTruthy();
    expect(screen.queryByText("Nobody holds a key yet.")).toBeNull();
  });
  it("a refused read says the answers are closed", async () => {
    rowsStatus = 403;
    vitalState = { state: "refused" };
    render(<InvestorsRoom token="tok" />);
    expect(await screen.findByText("The investor answers are closed to you.")).toBeTruthy();
    await waitFor(() => expect(document.querySelector('[data-vital="store.investors"]')?.getAttribute("data-state")).toBe("refused"));
    expect(document.querySelector('[data-vital="store.investors"] [data-vital-value]')!.textContent).not.toMatch(/\d/);
    // Refused the answers, so no count of new interest either.
    expect(document.querySelector('[data-vital="store.investor-interest"]')?.getAttribute("data-state")).toBe("refused");
    expect(document.querySelector('[data-vital="store.investor-interest"] [data-vital-value]')!.textContent).not.toMatch(/\d/);
  });
});

describe("what the room never does", () => {
  it("counts new interest from the vital, opens the Gate for it, and never lets anyone in here", async () => {
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-keys="ready"]')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('[data-vital="store.investor-interest"] [data-vital-value]')!.textContent).toBe("1 waits"));
    expect(document.querySelector('[data-vital="store.investor-interest"] a')!.getAttribute("href")).toBe("/admin?place=gate&view=board&type=investor-interest");
    expect(screen.queryByRole("button", { name: /let .* in|accept/i })).toBeNull();
    // Someone new (Paz) lives at the Gate, never here.
    expect(document.body.textContent).not.toContain("Paz Stone");
  });
  it("says capital plans are never an investor's", async () => {
    render(<InvestorsRoom token="tok" />);
    expect(await screen.findByText("Never. The Store only")).toBeTruthy();
  });
});

describe("a closed key (#2029: a key can be closed on the Stage)", () => {
  it("drops out of the Store's list exactly as it drops out of the Stage's", async () => {
    keys = [KEYS[0]];
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-keys="ready"]')).toBeTruthy());
    const shown = Array.from(document.querySelectorAll("[data-store-holder]")).map((e) => e.getAttribute("data-store-holder"));
    expect(shown).toEqual(["a"]);
    expect(shown).toEqual(investorGroups(ROWS, [KEYS[0]] as never).holding.map((h) => h.id));
    expect(document.querySelector('[data-store-keys-from="answers"]')).toBeNull();
  });
  it("a key no answer names is still a holder", async () => {
    keys = [...KEYS, { key: "user:u99", kind: "account", userId: "u99", emailKey: null, submissionId: null, grantedAt: "2026-11-01T00:00:00Z", name: "Ida Reed" }];
    render(<InvestorsRoom token="tok" />);
    expect(await screen.findByText("Ida Reed")).toBeTruthy();
  });
  it("when the keys cannot be read, the answers decide and the page says so", async () => {
    keys = null;
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-keys-from="answers"]')).toBeTruthy());
    const shown = Array.from(document.querySelectorAll("[data-store-holder]")).map((e) => e.getAttribute("data-store-holder"));
    expect(shown).toEqual(["a", "b"]);
  });
});

describe("the investors' home (the lead, 1 Dec 2026): since when, what they read, and closing the door", () => {
  it("each card says the day the key was opened and what they can read", async () => {
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-keys="ready"]')).toBeTruthy());
    const mara = document.querySelector('[data-store-holder="a"]')!;
    expect(mara.textContent).toContain("Let in on Oct 12, 2026.");
    expect(mara.querySelector("[data-store-holder-reads]")!.textContent).toBe("Can read: the investor page, the summary and the packet.");
  });
  it("the oldest key first, whatever order the answers came in", async () => {
    keys = [{ ...KEYS[0], grantedAt: "2026-11-30T00:00:00Z" }, KEYS[1]];
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-keys="ready"]')).toBeTruthy());
    expect(Array.from(document.querySelectorAll("[data-store-holder]")).map((e) => e.getAttribute("data-store-holder"))).toEqual(["b", "a"]);
  });
  it("closing the door for someone with an answer moves the answer to no, the Stage's own act, with what it does said above", async () => {
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-close="a"]')).toBeTruthy());
    const card = document.querySelector('[data-store-holder="a"]')!;
    expect(card.textContent).toContain("They can no longer read the investor page.");
    expect(card.textContent).toContain("Nobody is sent a message.");
    fireEvent.click(document.querySelector('[data-store-close="a"]')!);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ url: "/api/admin/submissions/a/status", method: "PUT", body: { status: "declined" } });
  });
  it("closing the door on a key no answer names takes that key back alone", async () => {
    keys = [...KEYS, { key: "user:u99", kind: "account", userId: "u99", emailKey: null, submissionId: null, grantedAt: "2026-11-01T00:00:00Z", name: "Ida Reed" }];
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-close="user:u99"]')).toBeTruthy());
    fireEvent.click(document.querySelector('[data-store-close="user:u99"]')!);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ url: "/api/admin/investor-access/user%3Au99", method: "DELETE", body: null });
  });
  it("a closed key's person is listed under doors closed, never as a holder", async () => {
    keys = [KEYS[0]];
    render(<InvestorsRoom token="tok" />);
    await waitFor(() => expect(document.querySelector('[data-store-doors-closed]')).toBeTruthy());
    expect(document.querySelector('[data-store-closed="b"]')).toBeTruthy();
    expect(document.querySelector('[data-store-holder="b"]')).toBeNull();
  });
});
