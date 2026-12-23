// @vitest-environment jsdom
/**
 * /admin/proposals, as cards (16 Nov 2026). Pinned:
 *   1. A batch is a card: its title, who proposed it, how many changes, the kinds; waiting batches read OLDEST first
 *      and the oldest is open.
 *   2. Each kind reads as before and after: page words word by word, a variable before and after, an event as a
 *      small card, season goals row by row with a reorder and a rewording, a whole document with a field taken out.
 *   3. Flags come off the route: whole document, public page, money words, a calendar event, priorities.
 *   4. Edit words opens today's editor, and an edit saves as a draft.
 *   5. Accept checks first; a problem shows on its card and nothing is accepted. Accept sends the edited body.
 *   6. Accept all and Discard all ask once on the card, then act on every change in the batch.
 *   7. A failure keeps its reason on its card; an accept that did not finish says so.
 *   8. The filters narrow by status, kind, page and proposer.
 *   9. The history shows who decided, what went live, the reader's edits and a reason a change did not land.
 *  11. Conflicts (17 Nov 2026): two waiting changes that write the same thing name each other, a stale one says it
 *      would put back older words, a summary counts them, and accepting the older asks once and never blocks.
 *  10. An accepted change offers "Propose putting it back" when it kept what was live before, which files a new
 *      proposal; otherwise one plain line says why. A waiting put-back says what it is.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ loading: false, user: { id: "u1" } }) }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "t" }));

// The desk is the review page's Batches view now; drawn on its own it is the old page, whole, and every case below holds.
import { ProposalsDesk as ProposedChanges } from "./ProposedChanges";

afterEach(() => {
  cleanup();
  BATCHES_SERVED = null;
  vi.unstubAllGlobals();
});

const base = { draft: null, status: "proposed", error: null, by: "Sera Companion", byKind: "agent", at: "2026-11-12T10:00:00.000Z", target: {}, labels: {} };
const ROLE = {
  ...base,
  id: "pc_role",
  batchId: "pcb_1",
  position: 0,
  kind: "role_card",
  target: { roleId: "fin" },
  targetLabel: "Lead Finance Steward card",
  route: { method: "POST", path: "/api/org/role-edit/fin" },
  summary: "Give the card a clearer aim.",
  body: { words: { aim: "Hold the money.", accountabilities: ["Books each moon"] } },
  live: { words: { aim: "Keep the books.", accountabilities: ["Pay bills"] } },
  labels: { "words.aim": "Aim", "words.accountabilities": "What you can count on me for" },
  where: { label: "Roles page", href: "/roles?seat=fin" },
};
const PAGE = {
  ...base,
  id: "pc_page",
  batchId: "pcb_1",
  position: 1,
  kind: "page_content",
  target: { section: "page-home" },
  targetLabel: "Home page",
  route: { method: "PUT", path: "/api/admin/content/page-home" },
  summary: "Reword the headline.",
  body: { hero: { headline: "A home for families", badge: "Open" } },
  live: { hero: { headline: "Welcome home", badge: "Open" } },
  labels: { "hero.headline": "Top: Headline", "hero.badge": "Top: Badge" },
  where: { label: "Home page", href: "/" },
};
const DIAL = {
  ...base,
  id: "pc_dial",
  batchId: "pcb_2",
  kind: "variable",
  target: { key: "org.applicant_reply_days" },
  targetLabel: "Reply within",
  route: { method: "PUT", path: "/api/admin/variables/org.applicant_reply_days" },
  summary: "Promise a reply within ten days.",
  body: { value: "10" },
  live: { value: "14" },
  labels: { value: "Reply within" },
  where: { label: "Admin, Variables", href: "/admin?tab=variables" },
};
const EVENT = {
  ...base,
  id: "pc_event",
  batchId: "pcb_2",
  kind: "setting",
  target: { method: "POST", path: "/api/admin/events" },
  targetLabel: "/api/admin/events",
  route: { method: "POST", path: "/api/admin/events" },
  summary: "Put the land tour on the calendar.",
  body: { title: "Land tour", startsAt: "2026-11-20T15:00:00.000Z", endsAt: "2026-11-20T17:00:00.000Z", recurrence: { freq: "weekly", byWeekday: [5] }, link: "https://example.test/tour", status: "scheduled" },
  live: null,
  where: { label: "Calendar", href: "/events" },
};
const GOALS = {
  ...base,
  id: "pc_goals",
  batchId: "pcb_2",
  kind: "season_goals",
  target: { seasonId: "s1" },
  targetLabel: "Autumn goals",
  route: { method: "PUT", path: "/api/admin/seasons" },
  summary: "Put the food forest first and sharpen the school goal.",
  body: { goals: [{ text: "Plant the food forest" }, { text: "Water for every home" }, { text: "Open the village land school" }] },
  live: { goals: [{ text: "Water for every home", done: false }, { text: "Open the land school", done: false }, { text: "Plant the food forest", done: false }] },
  where: { label: "Season", href: "/admin?tab=season" },
};
const INVESTOR = {
  ...base,
  id: "pc_inv",
  batchId: "pcb_2",
  kind: "setting",
  target: { method: "PUT", path: "/api/admin/investor-summary" },
  targetLabel: "/api/admin/investor-summary",
  route: { method: "PUT", path: "/api/admin/investor-summary" },
  summary: "Rewrite the investor summary.",
  body: { headline: "A village on the land" },
  live: { headline: "An invitation", footnote: "Figures are estimates." },
  where: { label: "Investor page", href: "/investor" },
};

let BATCHES_SERVED: unknown[] | null = null;
const BATCHES = [
  { id: "pcb_1", title: "Phase A content", by: "Sera Companion", byKind: "agent", at: "2026-11-12T10:00:00.000Z" },
  { id: "pcb_2", title: "Season and calendar", by: "Fern", byKind: "person", at: "2026-11-14T10:00:00.000Z" },
];
const DECIDED = [
  {
    id: "pc_old1", batchId: "pcb_0", batchTitle: "Last week's words", kind: "page_content", target: { section: "page-steward" }, targetLabel: "Steward page",
    route: { method: "PUT", path: "/api/admin/content/page-steward" }, summary: "Warm up the steward intro.", body: { intro: { lede: "Join the team that will build it." } },
    accepted: { intro: { lede: "Join the team that will build the village." } }, labels: {}, where: { label: "Steward page", href: "/steward" }, status: "accepted", error: null,
    proposedBy: "Sera Companion", proposedByKind: "agent", proposedAt: "2026-11-01T10:00:00.000Z", by: "Fern", at: "2026-11-02T10:00:00.000Z", edited: 1,
  },
  {
    id: "pc_old2", batchId: "pcb_0", batchTitle: "Last week's words", kind: "variable", target: { key: "x" }, targetLabel: "A dial", route: { method: "PUT", path: "/api/admin/variables/x" },
    summary: "Turn a dial.", body: { value: "3" }, accepted: null, labels: {}, where: { label: "Admin, Variables", href: "/admin?tab=variables" }, status: "discarded",
    error: "This needs the power to turn the village's dials.", proposedBy: "Sera Companion", proposedByKind: "agent", by: "Fern", at: "2026-11-02T09:00:00.000Z", edited: 0,
  },
];

function stub(opts: { changes?: unknown[]; check?: unknown[]; accept?: unknown[]; acceptBroken?: boolean; decided?: unknown[] } = {}) {
  const calls: Array<{ url: string; method: string; body: any }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
      const json = (b: unknown) => ({ ok: true, status: 200, json: async () => b });
      if (url === "/api/admin/proposals" && method === "GET") return json({ timezone: "America/Costa_Rica", batches: BATCHES_SERVED ?? BATCHES, changes: opts.changes ?? [ROLE, PAGE], decided: opts.decided ?? [] });
      if (String(url).endsWith("/check")) return json({ results: opts.check ?? [] });
      if (String(url).endsWith("/accept")) return opts.acceptBroken ? { ok: false, status: 500, json: async () => ({ error: "Internal error" }) } : json({ results: opts.accept ?? [] });
      if (String(url).endsWith("/discard")) return json({ results: [] });
      return json({ success: true });
    }),
  );
  return calls;
}

const openBatch = (id: string) => fireEvent.click(screen.getByTestId(`batch-toggle-${id}`));

describe("a batch is a card", () => {
  it("names the batch, who proposed it, how many changes and the kinds, and opens the oldest", async () => {
    // Served newest first, read oldest first, and the page says so.
    stub({ changes: [DIAL, EVENT, PAGE, ROLE] });
    BATCHES_SERVED = [BATCHES[1], BATCHES[0]];
    render(<ProposedChanges />);
    const older = await screen.findByTestId("batch-pcb_1");
    const newer = screen.getByTestId("batch-pcb_2");
    expect(older.compareDocumentPosition(newer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("waiting-order").textContent).toBe("Oldest first, so you accept in the order they were proposed.");
    expect(within(older).getByRole("heading", { name: "Phase A content" })).toBeTruthy();
    expect(within(older).getByTestId("batch-summary").textContent).toMatch(/2 changes, landing on Roles page and Home page/);
    expect(within(older).getByTestId("batch-facts").textContent).toContain("Sera Companion, an agent");
    expect(within(older).getByTestId("batch-kinds").textContent).toMatch(/Role card.*Page words/);
    // The oldest batch is open, its changes in the batch's own order; the newer lists its changes in one line each until opened.
    const role = within(older).getByTestId("proposal-pc_role");
    expect(role.compareDocumentPosition(within(older).getByTestId("proposal-pc_page")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(newer).queryByTestId("proposal-pc_dial")).toBeNull();
    expect(within(newer).getByTestId("row-pc_dial").textContent).toContain("Promise a reply within ten days.");
    openBatch("pcb_2");
    expect(within(newer).getByTestId("proposal-pc_dial")).toBeTruthy();
  });
});

describe("each kind reads as before and after", () => {
  it("page words: the changed field only, old words struck and new words lit, a door to the page, no JSON until asked", async () => {
    stub();
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_page");
    expect(within(card).getByTestId("change-kind").textContent).toBe("Page words");
    const diffs = within(card).getByTestId("field-diffs");
    expect(diffs.querySelectorAll("[data-field-diff]").length).toBe(1);
    expect(diffs.querySelector("del")?.textContent).toBe("Welcome");
    expect(diffs.querySelector("ins")?.textContent).toContain("A");
    expect(within(card).getByTestId("see-live").getAttribute("href")).toBe("/");
    expect(card.textContent).not.toContain("{");
    fireEvent.click(within(card).getByRole("button", { name: /Show everything/ }));
    expect(diffs.querySelectorAll("[data-field-diff]").length).toBe(2);
    fireEvent.click(within(card).getByRole("button", { name: /Show JSON/ }));
    expect(card.textContent).toContain('"headline"');
  });

  it("a village setting reads before and after", async () => {
    stub({ changes: [DIAL] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_dial");
    expect(within(card).getByTestId("change-kind").textContent).toBe("Village setting");
    expect(card.querySelector("del")?.textContent).toBe("14");
    expect(card.querySelector("ins")?.textContent).toBe("10");
  });

  it("a calendar event is a small card in village time, flagged as creating an event", async () => {
    stub({ changes: [EVENT] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_event");
    expect(within(card).getByTestId("change-kind").textContent).toBe("Calendar event");
    const ev = within(card).getByTestId("event-card");
    expect(ev.textContent).toContain("Land tour");
    expect(ev.textContent).toContain("Every week on Friday");
    expect(ev.textContent).toContain("https://example.test/tour");
    expect(ev.textContent).toContain("On the calendar");
    // 15:00 UTC is 9:00 in Costa Rica.
    expect(ev.textContent).toMatch(/9:00/);
    expect(within(card).getByTestId("change-flags").textContent).toContain("Creates a calendar event");
  });

  it("season goals read row by row: a reorder and a rewording", async () => {
    stub({ changes: [GOALS] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_goals");
    expect(within(card).getByTestId("change-kind").textContent).toBe("Season priorities");
    const rows = Array.from(within(card).getByTestId("goals-diff").querySelectorAll("[data-row-op]"));
    expect(rows.map((r) => r.getAttribute("data-row-op"))).toEqual(["moved", "same", "reworded"]);
    expect(rows[0].textContent).toContain("Moved up from 3");
    expect(rows[2].querySelector("ins")?.textContent).toContain("village");
    expect(within(card).getByTestId("change-flags").textContent).toContain("Changes priorities and their links");
  });

  it("a whole document says so, and shows a field it leaves out as taken out", async () => {
    stub({ changes: [INVESTOR] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_inv");
    expect(within(card).getByTestId("change-kind").textContent).toBe("Admin setting");
    const flags = within(card).getByTestId("change-flags").textContent ?? "";
    expect(flags).toContain("Replaces the whole document");
    expect(flags).toContain("Public page");
    expect(flags).toContain("Affects money words");
    const taken = card.querySelector('[data-field-diff="footnote"]')!;
    expect(taken.textContent).toContain("Taken out");
    expect(taken.querySelector("del")?.textContent).toContain("Figures are estimates.");
  });
});

describe("acting on one change", () => {
  it("Edit words opens today's editor, and an edit saves as a draft", async () => {
    const calls = stub();
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_role");
    fireEvent.click(within(card).getByTestId("edit-pc_role"));
    expect(within(card).getByText("Keep the books.")).toBeTruthy();
    const box = within(card).getByLabelText("Aim") as HTMLTextAreaElement;
    expect(box.value).toBe("Hold the money.");
    fireEvent.change(box, { target: { value: "Hold the village's money with care." } });
    await waitFor(() => expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/pc_role/draft"))).toBe(true), { timeout: 3000 });
    expect(calls.find((c) => c.method === "PUT")!.body.body.words.aim).toBe("Hold the village's money with care.");
  });

  it("leaving the page before the draft's moment sends the last words at once, and nothing waits behind it", async () => {
    const calls = stub();
    const { unmount } = render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_role");
    fireEvent.click(within(card).getByTestId("edit-pc_role"));
    fireEvent.change(within(card).getByLabelText("Aim"), { target: { value: "Words typed just before leaving." } });
    unmount();
    const puts = () => calls.filter((c) => c.method === "PUT" && c.url.endsWith("/pc_role/draft"));
    expect(puts()).toHaveLength(1);
    expect(puts()[0].body.body.words.aim).toBe("Words typed just before leaving.");
    // the timer was cleared: no second save arrives after the moment has passed
    await new Promise((r) => setTimeout(r, 900));
    expect(puts()).toHaveLength(1);
  });

  it("Accept checks first: a problem shows on its card and nothing is accepted", async () => {
    const calls = stub({ changes: [PAGE], check: [{ id: "pc_page", ok: false, error: "A headline is needed.", field: "hero.headline" }] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_page");
    fireEvent.click(within(card).getByTestId("accept-pc_page"));
    expect(await within(card).findByText("A headline is needed.")).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith("/accept"))).toBe(false);
  });

  it("Accept sends exactly the edited body of that one change", async () => {
    const calls = stub({ changes: [ROLE], check: [{ id: "pc_role", ok: true }], accept: [{ id: "pc_role", ok: true }] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_role");
    fireEvent.click(within(card).getByTestId("edit-pc_role"));
    fireEvent.change(within(card).getByLabelText("Aim"), { target: { value: "Edited aim." } });
    fireEvent.click(within(card).getByTestId("accept-pc_role"));
    await screen.findByTestId("accept-outcome");
    const acc = calls.find((c) => c.url.endsWith("/accept"))!;
    expect(acc.body.items).toEqual([{ id: "pc_role", body: { words: { aim: "Edited aim.", accountabilities: ["Books each moon"] } } }]);
  });

  it("Discard puts that one change aside", async () => {
    const calls = stub({ changes: [PAGE] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_page");
    fireEvent.click(within(card).getByTestId("discard-pc_page"));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith("/discard"))?.body).toEqual({ ids: ["pc_page"] }));
  });

  it("a change that did not land keeps its reason on its card", async () => {
    stub({ changes: [{ ...PAGE, status: "failed", error: "This needs a power you do not hold." }] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_page");
    expect(within(card).getByTestId("last-try").textContent).toContain("Last try did not land: This needs a power you do not hold.");
  });
});

describe("acting on a batch", () => {
  it("Accept all asks once on the card, then accepts every change; one that fails says why on its card", async () => {
    const calls = stub({ check: [{ id: "pc_role", ok: true }, { id: "pc_page", ok: true }], accept: [{ id: "pc_role", ok: true }, { id: "pc_page", ok: false, error: "This needs a power you do not hold.", field: null }] });
    render(<ProposedChanges />);
    const batch = await screen.findByTestId("batch-pcb_1");
    fireEvent.click(within(batch).getByTestId("batch-accept-all"));
    expect(within(batch).getByTestId("batch-confirm").textContent).toContain("Accept all 2 changes?");
    expect(calls.some((c) => c.url.endsWith("/check"))).toBe(false);
    fireEvent.click(within(batch).getByTestId("batch-confirm-yes"));
    await screen.findByTestId("accept-outcome");
    expect(calls.find((c) => c.url.endsWith("/accept"))!.body.items.map((i: any) => i.id)).toEqual(["pc_role", "pc_page"]);
    expect(screen.getByTestId("accept-outcome").textContent).toMatch(/1 accepted, 1 did not land/);
    const card = await screen.findByTestId("proposal-pc_page");
    expect(within(card).getByText("This needs a power you do not hold.")).toBeTruthy();
  });

  it("Not yet takes the question back, and Discard all asks before putting every change aside", async () => {
    const calls = stub();
    render(<ProposedChanges />);
    const batch = await screen.findByTestId("batch-pcb_1");
    fireEvent.click(within(batch).getByTestId("batch-discard-all"));
    fireEvent.click(within(batch).getByTestId("batch-confirm-no"));
    expect(within(batch).queryByTestId("batch-confirm")).toBeNull();
    fireEvent.click(within(batch).getByTestId("batch-discard-all"));
    expect(within(batch).getByTestId("batch-confirm").textContent).toContain("Discard all 2 changes?");
    fireEvent.click(within(batch).getByTestId("batch-confirm-yes"));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith("/discard"))?.body).toEqual({ ids: ["pc_role", "pc_page"] }));
  });

  it("an accept that did not finish says so, and never reads as nothing landed", async () => {
    stub({ check: [{ id: "pc_role", ok: true }, { id: "pc_page", ok: true }], acceptBroken: true });
    render(<ProposedChanges />);
    const batch = await screen.findByTestId("batch-pcb_1");
    fireEvent.click(within(batch).getByTestId("batch-accept-all"));
    fireEvent.click(within(batch).getByTestId("batch-confirm-yes"));
    expect(await screen.findByText(/The accept did not finish/)).toBeTruthy();
    expect(screen.queryByTestId("accept-outcome")).toBeNull();
  });
});

describe("filters", () => {
  it("narrows by kind, page and proposer, and by waiting or decided", async () => {
    stub({ changes: [ROLE, PAGE, DIAL, EVENT], decided: DECIDED });
    render(<ProposedChanges />);
    await screen.findByTestId("batch-pcb_1");
    fireEvent.change(screen.getByTestId("filter-kind"), { target: { value: "calendar_event" } });
    expect(screen.queryByTestId("batch-pcb_1")).toBeNull();
    expect(within(screen.getByTestId("batch-pcb_2")).queryByTestId("proposal-pc_dial")).toBeNull();
    expect(screen.getByTestId("proposal-pc_event")).toBeTruthy();
    fireEvent.change(screen.getByTestId("filter-kind"), { target: { value: "" } });
    fireEvent.change(screen.getByTestId("filter-page"), { target: { value: "Home page" } });
    expect(screen.queryByTestId("batch-pcb_2")).toBeNull();
    // The only batch left is now the newest waiting one, so it is open.
    expect(screen.getByTestId("proposal-pc_page")).toBeTruthy();
    expect(screen.queryByTestId("proposal-pc_role")).toBeNull();
    fireEvent.change(screen.getByTestId("filter-page"), { target: { value: "" } });
    fireEvent.change(screen.getByTestId("filter-who"), { target: { value: "Fern" } });
    expect(screen.queryByTestId("batch-pcb_1")).toBeNull();
    expect(screen.getByTestId("batch-pcb_2")).toBeTruthy();
    fireEvent.change(screen.getByTestId("filter-who"), { target: { value: "" } });
    fireEvent.change(screen.getByTestId("filter-status"), { target: { value: "decided" } });
    expect(screen.queryByTestId("batch-pcb_1")).toBeNull();
    expect(screen.getByTestId("history-batch")).toBeTruthy();
    fireEvent.change(screen.getByTestId("filter-status"), { target: { value: "waiting" } });
    expect(screen.queryByTestId("history-batch")).toBeNull();
  });
});

describe("the history", () => {
  it("shows who decided, the reader's edits as before and after, and the reason a change did not land", async () => {
    stub({ changes: [], decided: DECIDED });
    render(<ProposedChanges />);
    const one = await screen.findByTestId("decided-pc_old1");
    expect(within(one).getByTestId("decided-status").textContent).toBe("Accepted by Fern");
    expect(one.textContent).toContain("Edited before it went live");
    expect(one.querySelector("ins")?.textContent).toContain("the village");
    const two = screen.getByTestId("decided-pc_old2");
    expect(within(two).getByTestId("decided-status").textContent).toBe("Discarded by Fern");
    expect(within(two).getByTestId("decided-error").textContent).toContain("This needs the power to turn the village's dials.");
    expect(screen.getByTestId("history-batch").textContent).toContain("Last week's words");
  });
});

describe("propose putting it back", () => {
  const accepted = DECIDED[0];
  const kept = { ...accepted, id: "pc_kept", putBack: { can: true } };
  const event = { ...accepted, id: "pc_ev", kind: "setting", target: { method: "POST", path: "/api/admin/events" }, route: { method: "POST", path: "/api/admin/events" }, putBack: { can: false, reason: "made_new" } };
  const old = { ...accepted, id: "pc_before" }; // an older server, or a change accepted before this release: no putBack

  it("offers it where a before value was kept, files a new proposal, and applies nothing", async () => {
    const calls = stub({ changes: [], decided: [kept] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("decided-pc_kept");
    fireEvent.click(within(card).getByTestId("put-back-pc_kept"));
    await waitFor(() => expect(screen.getByTestId("put-back-filed")).toBeTruthy());
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts.map((c) => c.url)).toEqual(["/api/admin/proposals/pc_kept/put-back"]);
    // The page reloads, so the new proposal shows up waiting.
    expect(calls.filter((c) => c.url === "/api/admin/proposals" && c.method === "GET").length).toBe(2);
  });

  it("says why in one plain line where it is not offered, and offers nothing on a discarded change", async () => {
    stub({ changes: [], decided: [event, old, DECIDED[1]] });
    render(<ProposedChanges />);
    const ev = await screen.findByTestId("decided-pc_ev");
    expect(within(ev).queryByTestId("put-back-pc_ev")).toBeNull();
    expect(within(ev).getByTestId("put-back-none").textContent).toBe("This change made something new. Taking it away is its own change, on its own page.");
    const before = screen.getByTestId("decided-pc_before");
    expect(within(before).getByTestId("put-back-none").getAttribute("data-reason")).toBe("not_kept");
    expect(within(before).getByTestId("put-back-none").textContent).toContain("nothing to put back");
    const discarded = screen.getByTestId("decided-pc_old2");
    expect(within(discarded).queryByTestId("put-back-none")).toBeNull();
  });

  it("a waiting proposal that puts a change back says so", async () => {
    stub({ changes: [{ ...DIAL, reverts: "pc_old" }] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_dial");
    expect(within(card).getByTestId("puts-back").textContent).toBe("Puts back an earlier change");
  });
});

describe("conflicts", () => {
  // Two waiting changes on the same card's aim, a day apart, and a third drafted before a later accept.
  const OLD_AIM = { ...ROLE, id: "pc_aim_old", batchId: "pcb_1", position: 0, summary: "Older aim", at: "2026-11-12T10:00:00.000Z" };
  const NEW_AIM = { ...ROLE, id: "pc_aim_new", batchId: "pcb_2", position: 0, summary: "Newer aim", at: "2026-11-14T10:00:00.000Z", body: { words: { aim: "Tend the money." } } };
  const STALE_PAGE = { ...PAGE, batchId: "pcb_2", position: 1, at: "2026-11-14T10:00:00.000Z", stale: [{ id: "pc_done", summary: "Warmer headline", acceptedAt: "2026-11-15T10:00:00.000Z" }] };

  it("names the other change on both cards, flags a stale one, and counts them at the top", async () => {
    stub({ changes: [NEW_AIM, OLD_AIM, STALE_PAGE] });
    render(<ProposedChanges />);
    const older = await screen.findByTestId("proposal-pc_aim_old");
    expect(within(older).getByTestId("conflict-flags").textContent).toBe("Also changed by “Newer aim”, proposed later. Accepting one sets the other aside.");
    openBatch("pcb_2");
    const newer = screen.getByTestId("proposal-pc_aim_new");
    expect(within(newer).getByTestId("conflict-flags").textContent).toBe("Also changed by “Older aim”, proposed earlier. Accepting one sets the other aside.");
    const page = screen.getByTestId("proposal-pc_page");
    expect(within(page).getByTestId("conflict-flags").textContent).toBe("Drafted before “Warmer headline” was accepted. Accepting it would put back older words.");
    const summary = screen.getByTestId("conflict-summary").textContent;
    expect(summary).toContain("One pair of waiting changes writes the same thing.");
    expect(summary).toContain("One waiting change was drafted before a later accept.");
  });

  it("a change on another field of the same card raises nothing", async () => {
    stub({ changes: [OLD_AIM, { ...NEW_AIM, body: { words: { domain: "The ledger." } } }] });
    render(<ProposedChanges />);
    const older = await screen.findByTestId("proposal-pc_aim_old");
    expect(within(older).queryByTestId("conflict-flags")).toBeNull();
    expect(screen.queryByTestId("conflict-summary")).toBeNull();
  });

  it("accepting either option asks once, Not yet takes it back, and Yes sends the choice over the other", async () => {
    const calls = stub({ changes: [OLD_AIM, NEW_AIM], check: [{ id: "pc_aim_old", ok: true }], accept: [{ id: "pc_aim_old", ok: true }] });
    render(<ProposedChanges />);
    const older = await screen.findByTestId("proposal-pc_aim_old");
    fireEvent.click(within(older).getByTestId("accept-pc_aim_old"));
    expect(within(older).getByTestId("conflict-confirm-pc_aim_old").textContent).toContain("Accept this one? The other change for the same thing is set aside, recorded as another option chosen.");
    expect(calls.some((c) => c.url.endsWith("/check") || c.url.endsWith("/accept"))).toBe(false);
    fireEvent.click(within(older).getByTestId("conflict-confirm-no-pc_aim_old"));
    expect(within(older).queryByTestId("conflict-confirm-pc_aim_old")).toBeNull();
    fireEvent.click(within(older).getByTestId("accept-pc_aim_old"));
    fireEvent.click(within(older).getByTestId("conflict-confirm-yes-pc_aim_old"));
    await screen.findByTestId("accept-outcome");
    expect(calls.find((c) => c.url.endsWith("/accept"))!.body.items).toEqual([{ id: "pc_aim_old", body: OLD_AIM.body, over: ["pc_aim_new"] }]);
  });

  it("the newer asks too: conflicts block both ways, and an accept that went live over a newer one says so", async () => {
    const calls = stub({ changes: [OLD_AIM, NEW_AIM], check: [{ id: "pc_aim_new", ok: true }], accept: [{ id: "pc_aim_new", ok: true, stale: [{ id: "pc_x", summary: "Someone else's aim" }] }] });
    render(<ProposedChanges />);
    await screen.findByTestId("proposal-pc_aim_old");
    openBatch("pcb_2");
    fireEvent.click(screen.getByTestId("accept-pc_aim_new"));
    fireEvent.click(screen.getByTestId("conflict-confirm-yes-pc_aim_new"));
    await screen.findByTestId("accept-outcome");
    expect(calls.find((c) => c.url.endsWith("/accept"))!.body.items[0].over).toEqual(["pc_aim_old"]);
    expect(screen.getByTestId("accept-older").textContent).toBe("“Newer aim” was drafted before “Someone else's aim” was accepted. Look at its page to check the words.");
  });

  it("a stale change offers See what is live now in place of Accept, and its accept then carries what was seen", async () => {
    const calls = stub({ changes: [STALE_PAGE], check: [{ id: "pc_page", ok: true }], accept: [{ id: "pc_page", ok: true }] });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_page");
    expect(within(card).queryByTestId("accept-pc_page")).toBeNull();
    fireEvent.click(within(card).getByTestId("see-live-pc_page"));
    const accept = await within(card).findByTestId("accept-pc_page");
    expect(within(card).getByTestId("seen-live-pc_page").textContent).toBe("Drawn against what is live now. Accept puts these words over it.");
    expect(calls.filter((c) => c.url.endsWith("/api/admin/proposals")).length, "seeing it read the page again").toBeGreaterThan(1);
    fireEvent.click(accept);
    await screen.findByTestId("accept-outcome");
    expect(calls.find((c) => c.url.endsWith("/accept"))!.body.items[0].seen).toBe("pc_done");
  });

  it("Accept all leaves out what waits on a choice, and says so in its one question", async () => {
    const calls = stub({ changes: [OLD_AIM, NEW_AIM, { ...PAGE, batchId: "pcb_1", position: 1 }], check: [{ id: "pc_page", ok: true }], accept: [{ id: "pc_page", ok: true }] });
    render(<ProposedChanges />);
    const batch = await screen.findByTestId("batch-pcb_1");
    fireEvent.click(within(batch).getByTestId("batch-accept-all"));
    expect(within(batch).getByTestId("batch-confirm-conflict").textContent).toBe("One of these waits on your choice on its own card, so it stays out of Accept all.");
    fireEvent.click(within(batch).getByTestId("batch-confirm-yes"));
    await screen.findByTestId("accept-outcome");
    expect(calls.find((c) => c.url.endsWith("/accept"))!.body.items.map((i: any) => i.id)).toEqual(["pc_page"]);
  });
});

describe("short codes (20 Nov 2026)", () => {
  const coded = [
    { ...ROLE, code: "B-1.1", batchCode: "B-1" },
    { ...PAGE, code: "B-1.2", batchCode: "B-1" },
    { ...DIAL, code: "B-2.1", batchCode: "B-2" },
  ];
  const serve = () => {
    BATCHES_SERVED = [
      { ...BATCHES[0], code: "B-1" },
      { ...BATCHES[1], code: "B-2" },
    ];
    stub({ changes: coded, decided: [{ ...DECIDED[0], code: "B-0.1", batchCode: "B-0" }] });
  };

  it("shows a batch's code and each change's code in the card's corner, and the summary stays the title", async () => {
    serve();
    render(<ProposedChanges />);
    const first = await screen.findByTestId("batch-pcb_1");
    expect(within(first).getAllByTestId("code-chip").map((c) => c.textContent)).toEqual(["B-1", "B-1.1", "B-1.2"]);
    expect(within(within(first).getByTestId("proposal-pc_role")).getByRole("heading", { name: "Give the card a clearer aim." })).toBeTruthy();
    // A folded batch lists its changes with their codes.
    expect(within(screen.getByTestId("batch-pcb_2")).getByTestId("row-pc_dial").textContent).toContain("B-2.1");
    // The history carries them too.
    expect(within(screen.getByTestId("history-batch")).getAllByTestId("code-chip").map((c) => c.textContent)).toEqual(["B-0", "B-0.1"]);
  });

  it("gives each code a 44px target round its small chip", async () => {
    serve();
    render(<ProposedChanges />);
    const chips = within(await screen.findByTestId("batch-pcb_1")).getAllByTestId("code-chip");
    for (const c of chips) expect(c.className.split(" ")).toEqual(expect.arrayContaining(["min-h-11", "min-w-11"]));
  });

  it("copies the code when it is tapped", async () => {
    serve();
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(<ProposedChanges />);
    const card = await screen.findByTestId("proposal-pc_role");
    fireEvent.click(within(card).getByTestId("code-chip"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("B-1.1"));
    await waitFor(() => expect(within(card).getByRole("status").textContent).toBe("Copied"));
  });

  it("finds a change by its code and rings it, a batch by its code, and a change by its old long id", async () => {
    serve();
    render(<ProposedChanges />);
    await screen.findByTestId("batch-pcb_1");
    const find = screen.getByTestId("filter-find");
    fireEvent.change(find, { target: { value: "b-1.2" } });
    expect(screen.getByTestId("proposal-pc_page").getAttribute("data-found")).toBe("true");
    expect(screen.queryByTestId("proposal-pc_role")).toBeNull();
    expect(screen.queryByTestId("batch-pcb_2")).toBeNull();
    fireEvent.change(find, { target: { value: "B-2" } });
    expect(screen.getByTestId("batch-pcb_2").getAttribute("data-found")).toBe("true");
    expect(screen.getByTestId("proposal-pc_dial")).toBeTruthy();
    expect(screen.queryByTestId("batch-pcb_1")).toBeNull();
    fireEvent.change(find, { target: { value: "pc_role" } });
    expect(screen.getByTestId("proposal-pc_role").getAttribute("data-found")).toBe("true");
    expect(screen.queryByTestId("proposal-pc_page")).toBeNull();
    fireEvent.change(find, { target: { value: "B-9" } });
    expect(screen.getByText("Nothing waiting matches these filters.")).toBeTruthy();
    fireEvent.change(find, { target: { value: "" } });
    expect(screen.getByTestId("batch-pcb_2")).toBeTruthy();
  });
});
