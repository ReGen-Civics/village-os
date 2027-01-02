// @vitest-environment jsdom
/**
 * THE OUTSIDE SERVICE'S LIST, IN PLACE ON /review.
 *
 * components/review/SeraDifferences.test.tsx holds the section to its boards.
 * This file holds the page around it to three rules the section cannot see
 * from inside:
 *
 *   - Once the list holds the service's records, its old batch cards fold
 *     under "Earlier Sera arrivals, now listed above" with no accept, so the
 *     same records are never offered twice (spec US1.7; retiring them is R28,
 *     later). Every other module's batches keep their cards.
 *   - A member the queue refuses is still shown how many changes wait and who
 *     decides them (R38), where the page used to refuse whole.
 *   - "Nothing waiting" is never said while the list holds changes.
 *
 * `Layout` is a passthrough, as in Review.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "wouter";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
// The module is on in these tests (the hook asks nothing while it is off: see the off case in SeraDifferences.test.tsx).
vi.mock("@/modules/ModuleProvider", async (orig) => {
  const real = await orig<typeof import("@/modules/ModuleProvider")>();
  return { ...real, useModuleOn: (id: string) => (id === "saberra" ? true : real.useModuleOn(id)) };
});
vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-token", useGameConfig: () => ({ currency: { names: {} } }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import Review from "./Review";
import { listed } from "@/test/seraDifferences";

type Answer = [status: number, body: unknown];

const EMPTY = { batches: [], quests: [], drops: [], counts: { proposals: 0, quests: 0 } };
const COUNT = {
  total: 2, toDecide: 2, small: 0, facts: 0, lanes: { facts: 0, lowRisk: 0, decision: 2 }, conflicts: 0, checkFirst: 0, oursAhead: 0,
  decides: { by: "holders", labels: ["Ops lead (Rye)"], more: 0, stewards: true, others: 0 }, paySetBy: { by: "admins" },
};

const item = (id: string, batchId: string, moduleId: string) => ({
  id,
  batchId,
  moduleId,
  kind: "org.proposed",
  payload: { seats: [{ name: "Water Steward" }] },
  quote: null,
  sourceRef: null,
  sourceOccurredAt: null,
  evidence: "absent",
  audience: "steward",
  trustTier: "extracted_unreviewed",
  confidence: null,
  significance: null,
  subjectRef: null,
  receivedAt: "2026-11-05T10:00:00.000Z",
  correlationId: null,
});

const QUEUE = {
  ...EMPTY,
  counts: { proposals: 2, quests: 0 },
  batches: [
    { batchId: "sync-abc", moduleId: "saberra", receivedAt: "2026-11-05T10:00:00.000Z", items: [item("p1", "sync-abc", "saberra")] },
    { batchId: "v1", moduleId: "vendor", receivedAt: "2026-11-04T10:00:00.000Z", items: [item("p2", "v1", "vendor")] },
  ],
};

const LIST = {
  agent: "Sera",
  lastReadAt: "2026-11-06T14:05:00.000Z",
  lastReadWhole: true,
  reads: { circles: "whole", roles: "whole" },
  count: COUNT,
  differences: [listed({ subject: { name: "Water Steward" } }), listed({ kind: "roleRest", field: null, sera: "gone", ours: "live", subject: { name: "Dish Rota" } })].map((d) => ({ ...d, batchId: "sync-abc" })),
  heldBatches: ["sync-abc"],
};

function serve(r: { queue: Answer; claims?: Answer; count?: Answer; list?: Answer; guide?: Answer; powers?: Answer; afterSync?: { queue: Answer; list: Answer } }) {
  let synced = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string }) => {
      if (String(url) === "/api/saberra/sync" && init?.method === "POST") {
        synced = true;
        return { ok: true, status: 200, json: async () => ({}) };
      }
      if (synced && r.afterSync && String(url) === "/api/review/queue") return { ok: true, status: 200, json: async () => r.afterSync!.queue[1] };
      if (synced && r.afterSync && String(url) === "/api/saberra/differences") return { ok: true, status: 200, json: async () => r.afterSync!.list[1] };
      const path = String(url);
      const [status, body]: Answer = path.startsWith("/api/admin/quest-claims/owed")
        ? [200, []]
        : path.startsWith("/api/admin/quest-claims")
          ? (r.claims ?? [403, { error: "Consenting to finished work is for stewards" }])
          : path === "/api/saberra/differences/count"
            ? (r.count ?? [200, { ...COUNT, lastReadAt: LIST.lastReadAt, lastReadWhole: true }])
            : path === "/api/saberra/differences"
              ? (r.list ?? [200, LIST])
              : path === "/api/guide"
                ? (r.guide ?? [404, {}])
                : path === "/api/village/powers"
                  ? (r.powers ?? [404, {}])
                  : path === "/api/review/queue"
                    ? r.queue
                    : // The approval inbox (Your work's Approvals section) refuses a member who holds none of its keys, as the route does.
                      path === "/api/approval-inbox"
                      ? [401, { error: "auth_required" }]
                      : [404, {}];
      return { ok: status >= 200 && status < 300, status, json: async () => body };
    }),
  );
}

/**
 * Every desk group starts folded (the lead, 8 Dec 2026). These cases are about what each section does once open, so the
 * page is drawn and then every group is opened, the way a person would before working.
 */
function openTheDesk(r: ReturnType<typeof render>) {
  // The page draws its groups after its first read, so each one is opened as it appears, once: a test that folds one
  // keeps it folded.
  const opened = new Set<string>();
  const open = () => {
    for (const b of Array.from(r.container.querySelectorAll('[data-testid^="desk-toggle-"]'))) {
      const id = b.getAttribute("data-testid")!;
      if (opened.has(id)) continue;
      opened.add(id);
      if (b.getAttribute("aria-expanded") === "false") fireEvent.click(b);
    }
  };
  open();
  new MutationObserver(open).observe(r.container, { childList: true, subtree: true });
  return r;
}

const renderReview = () =>
  openTheDesk(
    render(
      <Router>
        <Review />
      </Router>,
    ),
  );

beforeEach(() => {
  vi.restoreAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the service's old batches, once the list holds them", () => {
  it("fold under Earlier Sera arrivals with no accept, and every other module keeps its card", async () => {
    serve({ queue: [200, QUEUE] });
    renderReview();
    const summary = await screen.findByText("Earlier Sera arrivals, now listed above");
    const fold = summary.closest("details") as HTMLElement;
    expect(fold.hasAttribute("open")).toBe(false);
    expect(within(fold).queryByRole("button", { name: /Accept/ })).toBeNull();
    expect(within(fold).queryByRole("textbox")).toBeNull();
    expect(within(fold).getByRole("link", { name: "Review it as one structure change" }).getAttribute("href")).toBe("/review/structure/sync-abc");
    // Accept appears once in the whole page: the other module's own batch.
    expect(screen.getAllByRole("button", { name: /^Accept all/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Accept all 1, with my edits" })).toBeTruthy();
    // PR C: the list's rows act on the page, so no row leads to the structure
    // review any more; the folded arrival keeps its own link (above).
    expect(screen.queryByRole("link", { name: "Decide it in the structure review" })).toBeNull();
  });

  it("never fold a batch carrying a note, which keeps Accept, Reject and its text box (S1)", async () => {
    const tension = { ...item("p3", "sync-abc", "saberra"), kind: "tension.observed", payload: { title: "The well runs dry in May" } };
    serve({ queue: [200, { ...QUEUE, batches: [{ ...QUEUE.batches[0], items: [...QUEUE.batches[0].items, tension] }, QUEUE.batches[1]] }] });
    renderReview();
    await screen.findByRole("heading", { level: 2, name: "Sera suggests 2 changes for you to decide" });
    expect(screen.queryByText("Earlier Sera arrivals, now listed above")).toBeNull();
    const box = screen.getAllByRole("textbox").find((t) => (t as HTMLTextAreaElement).value.includes("The well runs dry"));
    const card = box?.closest("div.border") as HTMLElement;
    expect(within(card).getByRole("button", { name: "Accept this one" })).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Reject" })).toBeTruthy();
  });

  it("never fold a batch the newest read does not hold, such as one landed after a failed snapshot", async () => {
    serve({ queue: [200, QUEUE], list: [200, { ...LIST, heldBatches: [] }] });
    renderReview();
    await screen.findByRole("heading", { level: 2, name: "Sera suggests 2 changes for you to decide" });
    expect(screen.queryByText("Earlier Sera arrivals, now listed above")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Accept all/ })).toHaveLength(2);
  });

  it("keep their cards when the list did not load, so nothing goes unseen", async () => {
    serve({ queue: [200, QUEUE], list: [500, { error: "Could not read the differences." }] });
    renderReview();
    expect(await screen.findByText("The list of changes did not load")).toBeTruthy();
    expect(screen.queryByText(/now listed above/)).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Accept all/ })).toHaveLength(2);
  });
});

describe("Check again (R3-2)", () => {
  it("reads the queue again after the sync, so a moved batch never comes back unfolded with Accept", async () => {
    const failedList = { ...LIST, lastReadWhole: false, reads: { circles: "failed", roles: "failed" } };
    // The sync moved the waiting proposals into its own batch, which the newest read holds.
    const moved = { ...QUEUE, batches: [{ ...QUEUE.batches[0], batchId: "sync-new" }, QUEUE.batches[1]] };
    const afterList = { ...LIST, lastReadAt: "2026-11-06T16:05:00.000Z", heldBatches: ["sync-new"] };
    serve({ queue: [200, QUEUE], list: [200, failedList], afterSync: { queue: [200, moved], list: [200, afterList] } });
    renderReview();
    fireEvent.click(await screen.findByRole("button", { name: "Check again" }));
    await waitFor(() => expect(screen.getByText("Earlier Sera arrivals, now listed above")).toBeTruthy());
    const fold = screen.getByText("Earlier Sera arrivals, now listed above").closest("details") as HTMLElement;
    expect(within(fold).getByRole("link", { name: "Review it as one structure change" }).getAttribute("href")).toBe("/review/structure/sync-new");
    // Only the other module's batch keeps its Accept all.
    expect(screen.getAllByRole("button", { name: /^Accept all/ })).toHaveLength(1);
  });
});

describe("whoever sets pay, refused every queue here (Rye, 28 Nov 2026)", () => {
  const pay = listed({
    kind: "pay",
    field: "pay",
    ours: "none",
    sera: "stipend|1200",
    bulkEligible: false,
    takeable: false,
    params: { model: "Stipend", monthlyUsd: 1200, standing: "pending" },
    subject: { name: "Cook", ourId: "r-cook" },
  });
  const countFor = (maySetPay: boolean) => [200, { ...COUNT, lastReadAt: LIST.lastReadAt, lastReadWhole: true, reader: { mayRead: false, decides: false, maySetPay } }] as Answer;

  it("SEES SERA'S PAY ROWS IN PLACE OF THE REFUSAL, the list read as the pay route lets them", async () => {
    serve({ queue: [403, { error: "auth_required" }], count: countFor(true), list: [200, { ...LIST, differences: [pay], heldBatches: [], payOnly: true }] });
    renderReview();
    expect(await screen.findByText(pay.words.sentence)).toBeTruthy();
    expect(screen.queryByText("This queue is not open to you yet")).toBeNull();
    expect((fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.some((c) => String(c[0]) === "/api/saberra/differences")).toBe(true);
  });

  it("the control: a reader the pay route refuses is never sent to the list, and the page refuses as before", async () => {
    serve({ queue: [403, { error: "auth_required" }], count: countFor(false), list: [200, { ...LIST, differences: [pay], heldBatches: [], payOnly: true }] });
    renderReview();
    // A member's count, in place of the refusal, as for any member: how many wait and who decides, never a row.
    expect(await screen.findByText("Ops lead (Rye) and the stewards decide them.")).toBeTruthy();
    expect(screen.queryByText(pay.words.sentence)).toBeNull();
    expect((fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.some((c) => String(c[0]) === "/api/saberra/differences")).toBe(false);
  });
});

describe("a member the queue refuses", () => {
  it("is shown how many changes wait and who decides them, in place of the refusal", async () => {
    serve({
      queue: [403, { error: "auth_required" }],
      list: [401, { error: "auth_required" }],
      guide: [200, { options: [{ id: "saberra", name: "Sera" }] }],
    });
    renderReview();
    expect(await screen.findByRole("heading", { level: 2, name: "Sera suggests 2 changes for the chart" })).toBeTruthy();
    expect(await screen.findByText("Ops lead (Rye) and the stewards decide them.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Waiting on you" })).toBeTruthy();
    expect(screen.queryByText("This queue is not open to you yet")).toBeNull();
    expect(screen.queryByText(/Water Steward/)).toBeNull();
  });

  it("still sees the refusal when the module is off", async () => {
    serve({ queue: [403, { error: "auth_required" }], count: [404, { error: "module_disabled" }] });
    renderReview();
    expect(await screen.findByText("This queue is not open to you yet")).toBeTruthy();
  });
});

describe("the page around the list", () => {
  it("never says Nothing waiting while the list holds changes", async () => {
    serve({ queue: [200, EMPTY] });
    renderReview();
    expect(await screen.findByRole("heading", { level: 2, name: "Sera suggests 2 changes for you to decide" })).toBeTruthy();
    expect(screen.queryByText("Nothing waiting")).toBeNull();
  });

  it("says the list's headline once: the group's bar shows it, the list keeps it for a screen reader only", async () => {
    serve({ queue: [200, EMPTY] });
    renderReview();
    const h = await screen.findByRole("heading", { level: 2, name: "Sera suggests 2 changes for you to decide" });
    expect(h.className).toBe("sr-only");
  });

  it("opens with the summary line, a jump link to each section that waits", async () => {
    const claim = { id: "c1", questId: "q1", questTitle: "Beds", userId: "u2", userName: "Ada Moss", status: "submitted", note: null, artifactUrl: null, amount: null, claimedAt: null, submittedAt: null, pay: null };
    serve({ queue: [200, EMPTY], claims: [200, [claim, { ...claim, id: "c2" }]] });
    renderReview();
    const line = await screen.findByText(/^Waiting for you:/);
    await waitFor(() => expect(line.textContent).toBe("Waiting for you: 2 Sera changes · 2 finished Quests to witness"));
    expect(within(line).getByRole("link", { name: "2 Sera changes" }).getAttribute("href")).toBe("#sera-changes");
    expect(within(line).getByRole("link", { name: "2 finished Quests to witness" }).getAttribute("href")).toBe("#witness");
    expect(document.getElementById("witness")?.textContent).toContain("Finished work waiting for a witness");
  });
});
