// @vitest-environment jsdom
/**
 * The approval inbox (role journey L13). Pinned:
 *   1. A card says who proposed it and shows the before and after.
 *   2. Approve and Decline post to that proposal's own door; nothing is posted by opening the inbox.
 *   3. Several can be ticked and approved together in one request.
 *   4. A refusal from the route is shown as the route said it.
 *   5. A person the inbox is not for is told so, and a failed read says so.
 *   6. An approved card that can be put back offers it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ApprovalInbox from "./ApprovalInbox";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  toast.success.mockClear();
  toast.error.mockClear();
});

const A = { id: "prop_a", kind: "setting", title: "Set Start after open to 14", by: "Ana", at: "2026-12-01T10:00:00.000Z", expiresAt: "2026-12-08T10:00:00.000Z", words: { what: "Start after open", before: "7", after: "14" }, canRevert: true, decision: null, state: "waiting" };
const B = { ...A, id: "prop_b", title: "Change the words on home", words: { what: "Page words: home", before: "Welcome home", after: "Welcome back" } };
const DONE = { ...A, id: "prop_c", title: "Public proposals for this moon", state: "approved", decision: { state: "approved", by: "u1", at: "2026-12-02T10:00:00.000Z" } };

function stub(opts: { status?: number; waiting?: unknown[]; postStatus?: number; postBody?: unknown } = {}) {
  const calls: Array<{ url: string; method: string; body: any }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (method === "GET") return { ok: (opts.status ?? 200) === 200, status: opts.status ?? 200, json: async () => ({ waiting: opts.waiting ?? [A, B], decided: [DONE] }) };
    return { ok: (opts.postStatus ?? 200) < 300, status: opts.postStatus ?? 200, json: async () => opts.postBody ?? { success: true } };
  }));
  return calls;
}

/** Open every folded card, the way a person reads them: a card opens to its line's button. */
const openAll = () => {
  for (const b of screen.getAllByTestId(/^open-/)) if (b.getAttribute("aria-expanded") === "false") fireEvent.click(b);
};

describe("the approval inbox", () => {
  it("shows who, the before and the after, and posts nothing by opening", async () => {
    const calls = stub();
    render(<ApprovalInbox headers={() => ({})} />);
    expect(await screen.findByText("Set Start after open to 14")).toBeTruthy();
    expect(screen.getAllByText(/By Ana/)).toHaveLength(2);
    // Folded, a card is its line: what changes is one press away.
    expect(screen.queryByText("Welcome back")).toBeNull();
    openAll();
    expect(screen.getByText("Welcome back")).toBeTruthy();
    expect(calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("approves and declines one through its own door", async () => {
    const calls = stub();
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Set Start after open to 14");
    openAll();
    fireEvent.click(screen.getByTestId("approve-prop_a"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/approval-inbox/prop_a/approve")).toBe(true));
    await screen.findByText("Set Start after open to 14");
    openAll();
    fireEvent.click(screen.getByTestId("decline-prop_b"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/approval-inbox/prop_b/decline")).toBe(true));
  });

  it("approves the ticked ones together in one request", async () => {
    const calls = stub({ postBody: { results: [{ id: "prop_a", ok: true }, { id: "prop_b", ok: true }] } });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Set Start after open to 14");
    fireEvent.click(screen.getByLabelText("Set Start after open to 14"));
    fireEvent.click(screen.getByLabelText("Change the words on home"));
    fireEvent.click(screen.getByText(/Approve 2 selected/));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/approval-inbox/approve-batch")).toBe(true));
    expect(calls.find((c) => c.url.endsWith("approve-batch"))?.body.ids).toEqual(["prop_a", "prop_b"]);
  });

  it("shows the route's own refusal", async () => {
    stub({ postStatus: 409, postBody: { message: "That needs a power you do not hold." } });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Set Start after open to 14");
    openAll();
    fireEvent.click(screen.getByTestId("approve-prop_a"));
    // It stays on screen until read: a refusal that left in four seconds read as "nothing happened" (7 Dec 2026).
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("That needs a power you do not hold.", expect.objectContaining({ duration: expect.any(Number) })));
  });

  it("a role change publishing would refuse says why, and offers no Approve and no tick (7 Dec 2026)", async () => {
    const R = { ...A, id: "draft:d1", kind: "role_change", title: "Proposed change to Gardener", expiresAt: null, canRevert: false, changes: 1, blocked: "This cannot be published as it is: A role answers for 3 to 6 things." };
    stub({ waiting: [A, R] });
    render(<ApprovalInbox headers={() => ({})} />);
    const card = await screen.findByTestId("inbox-draft:d1");
    // Folded, it says "Fix first" on its line.
    expect(within(card).getByTestId("fix-draft:d1").textContent).toBe("Fix first");
    openAll();
    expect(within(card).getByTestId("blocked-draft:d1").textContent).toContain("A role answers for 3 to 6 things");
    expect(within(card).queryByText("Approve")).toBeNull();
    expect(within(card).queryByRole("checkbox")).toBeNull();
    expect(within(card).getByText("Decline")).toBeTruthy();
    // Control: the card beside it keeps both.
    expect(within(screen.getByTestId("inbox-prop_a")).getByText("Approve")).toBeTruthy();
  });

  it("when several approved together are refused, it says how many and the first reason", async () => {
    stub({ postBody: { results: [{ id: "prop_a", ok: false, message: "Nobody holds that power." }, { id: "prop_b", ok: false, message: "Nobody holds that power." }] } });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Set Start after open to 14");
    fireEvent.click(screen.getByLabelText("Set Start after open to 14"));
    fireEvent.click(screen.getByLabelText("Change the words on home"));
    fireEvent.click(screen.getByText(/Approve 2 selected/));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("2 could not be approved. The first: Nobody holds that power.", expect.anything()));
  });

  it("offers to put an approved one back", async () => {
    const calls = stub();
    render(<ApprovalInbox headers={() => ({})} />);
    fireEvent.click(await screen.findByText("Put it back"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/approval-inbox/prop_c/revert")).toBe(true));
  });

  it("tells a person it is not for them, and says when the read fails", async () => {
    stub({ status: 401 });
    const { unmount } = render(<ApprovalInbox headers={() => ({})} />);
    expect(await screen.findByTestId("inbox-refused")).toBeTruthy();
    unmount();
    stub({ status: 500 });
    render(<ApprovalInbox headers={() => ({})} />);
    expect(await screen.findByTestId("inbox-failed")).toBeTruthy();
  });

  it("reads oldest first, by arrival alone, whatever order the server sends (decider calm)", async () => {
    const newer = { ...A, id: "prop_new", title: "The newer one", at: "2026-12-05T10:00:00.000Z" };
    const older = { ...A, id: "prop_old", title: "The older one", at: "2026-11-20T10:00:00.000Z" };
    stub({ waiting: [newer, older] });
    render(<ApprovalInbox headers={() => ({})} />);
    const first = await screen.findByText("The older one");
    const second = screen.getByText("The newer one");
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("closes a seating already made by hand through its own route, and names it Done by hand", async () => {
    const seat = { ...A, id: "prop_s", kind: "seating", title: "Seat Ana in Kitchen from 2026-12-01", canRevert: false };
    const done = { ...seat, id: "prop_t", title: "Seat Bo in Water", state: "taken", decision: null, resolvedAt: "2026-12-03T10:00:00.000Z" };
    const calls: Array<{ url: string; method: string; body: any }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (method === "GET") return { ok: true, status: 200, json: async () => ({ waiting: [seat, B], decided: [done] }) };
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    }));
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Seat Ana in Kitchen from 2026-12-01");
    openAll();
    // Only a seating offers it.
    expect(screen.getAllByRole("button", { name: "Already seated by hand" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Already seated by hand" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/agent-proposals/prop_s/resolve")).toBe(true));
    expect(calls.find((c) => c.url.endsWith("/resolve"))).toMatchObject({ method: "POST", body: { status: "taken" } });
    // Nothing was approved or declined on the way.
    expect(calls.some((c) => c.url.includes("/api/approval-inbox/prop_s/"))).toBe(false);
    expect(within(screen.getByTestId("decided-prop_t")).getByText("Done by hand")).toBeTruthy();
    // A close that writes no decision still says when it left the list.
    expect(screen.getByTestId("decided-prop_t").textContent).toContain(new Date("2026-12-03T10:00:00.000Z").toLocaleDateString("en", { day: "numeric", month: "short" }));
  });

  it("shows a connector role change's count and its draft, and offers no Approve for an empty draft", async () => {
    const full = { ...A, id: "draft:d1", kind: "role_change", title: "Kitchen Steward, new words", at: null, expiresAt: null, changes: 2 };
    const empty = { ...full, id: "draft:d2", title: "Asks on the Water role", changes: 0 };
    stub({ waiting: [full, empty] });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Kitchen Steward, new words");
    openAll();
    const one = screen.getByTestId("inbox-draft:d1");
    expect(within(one).getByTestId("draft-changes-draft:d1").textContent).toBe("2 changes");
    expect(within(one).getByRole("link", { name: /Read the draft/ }).getAttribute("href")).toBe("/governance/decisions/drafts/d1");
    expect(within(one).getByRole("button", { name: "Approve" })).toBeTruthy();
    const two = screen.getByTestId("inbox-draft:d2");
    expect(within(two).queryByRole("button", { name: "Approve" })).toBeNull();
    // Nothing to approve, so nothing to tick; and a group with one card that can be approved needs no tick either.
    expect(within(two).queryByRole("checkbox")).toBeNull();
    expect(within(one).queryByRole("checkbox")).toBeNull();
    expect(within(two).getByRole("button", { name: "Decline" })).toBeTruthy();
  });

  it("lights one gold act: a card's Approve is edged when several wait, gold when it is the only one", async () => {
    stub();
    const { unmount } = render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Set Start after open to 14");
    openAll();
    for (const b of screen.getAllByRole("button", { name: "Approve" })) expect(b.className).toContain("border-notice");
    unmount();
    stub({ waiting: [A] });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Set Start after open to 14");
    expect(screen.getByRole("button", { name: "Approve" }).className).toContain("bg-notice");
  });
  // ── The desk, folded by kind (the lead, 8 Dec 2026: option A) ─────────────────

  const R1 = { ...A, id: "draft:r1", kind: "role_change", title: "Gardener, new purpose", expiresAt: null, canRevert: false, changes: 1 };
  const R2 = { ...R1, id: "draft:r2", title: "Water keeper, new purpose" };
  const RX = { ...R1, id: "draft:rx", title: "Local Liaison, eight lines", blocked: "This cannot be published as it is: A role answers for 3 to 6 things." };
  const SEAT = { ...A, id: "prop_s", kind: "seating", title: "Seat Ana in Kitchen" };

  it("groups what waits by kind, in one order, each with its count", async () => {
    stub({ waiting: [A, SEAT, R1, B, RX] });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Gardener, new purpose");
    const names = screen.getAllByTestId(/^group-toggle-/).map((b) => b.getAttribute("data-testid"));
    expect(names).toEqual(["group-toggle-roles", "group-toggle-settings", "group-toggle-seatings"]);
    expect(screen.getByTestId("group-count-roles").textContent).toBe("2");
    expect(screen.getByTestId("group-count-settings").textContent).toBe("2");
    expect(within(screen.getByTestId("group-roles")).getByText("1 to fix first")).toBeTruthy();
  });

  it("folds a group away, and opens it again", async () => {
    stub({ waiting: [A, R1] });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Gardener, new purpose");
    fireEvent.click(screen.getByTestId("group-toggle-roles"));
    expect(screen.queryByText("Gardener, new purpose")).toBeNull();
    expect(screen.getByTestId("group-toggle-roles").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("Set Start after open to 14")).toBeTruthy();
    fireEvent.click(screen.getByTestId("group-toggle-roles"));
    expect(screen.getByText("Gardener, new purpose")).toBeTruthy();
  });

  it("keeps ticks inside one group: one press never approves two kinds", async () => {
    const calls = stub({ waiting: [A, B, R1, R2], postBody: { results: [{ id: "draft:r1", ok: true }, { id: "draft:r2", ok: true }] } });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Gardener, new purpose");
    fireEvent.click(screen.getByLabelText("Set Start after open to 14"));
    expect(screen.getByTestId("approve-picked-settings")).toBeTruthy();
    // Ticking in another group starts over there.
    fireEvent.click(screen.getByLabelText("Gardener, new purpose"));
    fireEvent.click(screen.getByLabelText("Water keeper, new purpose"));
    expect((screen.getByLabelText("Set Start after open to 14") as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByTestId("approve-picked-settings")).toBeNull();
    fireEvent.click(screen.getByTestId("approve-picked-roles"));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("approve-batch"))).toBe(true));
    expect(calls.find((c) => c.url.endsWith("approve-batch"))?.body.ids).toEqual(["draft:r1", "draft:r2"]);
  });

  it("filters by state: Fix first keeps what cannot be approved as it is, Ready for you keeps the rest", async () => {
    stub({ waiting: [A, R1, RX] });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Gardener, new purpose");
    expect(screen.getByTestId("filter-fix").textContent).toBe("Fix first1");
    fireEvent.click(screen.getByTestId("filter-fix"));
    expect(screen.getByTestId("filter-fix").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Local Liaison, eight lines")).toBeTruthy();
    expect(screen.queryByText("Gardener, new purpose")).toBeNull();
    expect(screen.queryByText("Set Start after open to 14")).toBeNull();
    fireEvent.click(screen.getByTestId("filter-ready"));
    expect(screen.queryByText("Local Liaison, eight lines")).toBeNull();
    expect(screen.getByText("Gardener, new purpose")).toBeTruthy();
    fireEvent.click(screen.getByTestId("filter-all"));
    expect(screen.getByText("Local Liaison, eight lines")).toBeTruthy();
  });
  it("keeps every act of the old card on the desk: page words that moved say Fix first, open to what changes, and file again through their own door", async () => {
    const plain = { changes: [{ kind: "field", where: "Home", field: "Heading", from: "Welcome home", to: "Welcome back" }], more: 0 };
    const today = { changes: [{ kind: "field", where: "Home", field: "Heading", from: "Welcome, friends", to: "Welcome back" }], more: 0 };
    const P = { ...A, id: "prop_p", kind: "page_copy", title: "Change the words on home", plain, moved: true, today, expiresAt: "2026-12-30T10:00:00.000Z" };
    const calls = stub({ waiting: [A, P] });
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Change the words on home");
    // Folded, its line says when it lapses and that it needs a fix first.
    expect(screen.getByTestId("inbox-prop_p").textContent).toContain("Lapses");
    expect(screen.getByTestId("fix-prop_p")).toBeTruthy();
    openAll();
    expect(screen.getByTestId("plain-prop_p").textContent).toContain("Heading changes from Welcome home to Welcome back");
    expect(screen.getByTestId("moved-prop_p")).toBeTruthy();
    expect(within(screen.getByTestId("inbox-prop_p")).queryByText("Approve")).toBeNull();
    fireEvent.click(screen.getByTestId("refile-prop_p"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/approval-inbox/prop_p/refile" && c.method === "POST")).toBe(true));
  });

  it("tries a failed read again from the desk", async () => {
    const calls = stub({ status: 500 });
    render(<ApprovalInbox headers={() => ({})} />);
    fireEvent.click(await screen.findByText("Try again"));
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/approval-inbox").length).toBe(2));
  });
  it("never strands the desk on an empty filter: when the chosen filter's last card leaves, it shows them all again (Night QA 2)", async () => {
    const R = { ...A, id: "draft:rx", kind: "role_change", title: "Local Liaison, eight lines", expiresAt: null, canRevert: false, changes: 1, blocked: "This cannot be published as it is: A role answers for 3 to 6 things." };
    let waiting: unknown[] = [A, R];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "GET") return { ok: true, status: 200, json: async () => ({ waiting, decided: [] }) };
      // Declining the blocked card takes it off the list.
      waiting = [A];
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    }));
    render(<ApprovalInbox headers={() => ({})} />);
    await screen.findByText("Local Liaison, eight lines");
    fireEvent.click(screen.getByTestId("filter-fix"));
    openAll();
    fireEvent.click(screen.getByTestId("decline-draft:rx"));
    // The one card left is shown, never "Nothing waiting is in this state" with no way back.
    expect(await screen.findByText("Set Start after open to 14")).toBeTruthy();
    expect(screen.queryByText(/in this state/)).toBeNull();
  });
});

describe("a setting that holds role ids (the lead, 8 Dec 2026)", () => {
  const ROLES = {
    ...A,
    id: "prop_r",
    title: "Set The roles that consent to a member's role proposal to the Source Steward and 2 more",
    words: { what: "The roles that consent to a member's role proposal", before: "No role named", after: "Source Steward, Gardener, unknown role" },
    roles: {
      before: { anchor: false, every: false, roles: [] },
      after: { anchor: false, every: false, roles: [{ id: "3830a88e-1111", name: "Source Steward" }, { id: "4c2b-2222", name: "Gardener" }, { id: "nope-0000", name: null }] },
    },
  };

  it("lists the roles by name, one per line, flags an unknown id, and keeps the ids behind a disclosure", async () => {
    stub({ waiting: [ROLES] });
    render(<ApprovalInbox headers={() => ({})} />);
    expect(await screen.findByText(/to the Source Steward and 2 more$/)).toBeTruthy();
    openAll();
    const after = screen.getByTestId("roles-after-prop_r");
    expect(within(after).getAllByRole("listitem").slice(0, 3).map((li) => li.textContent)).toEqual([
      "Source Steward",
      "Gardener",
      "Unknown roleNo role on the org chart has this id.",
    ]);
    expect(after.querySelector('[data-unknown-role="nope-0000"]')).toBeTruthy();
    const ids = after.querySelector("details") as HTMLDetailsElement;
    expect(ids.open).toBe(false);
    expect(within(ids).getByText("ids")).toBeTruthy();
    expect(ids.textContent).toContain("3830a88e-1111");
    expect(within(screen.getByTestId("roles-before-prop_r")).getByText("No role named")).toBeTruthy();
  });
});
