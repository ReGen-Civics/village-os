// @vitest-environment jsdom
/**
 * THE FIRE'S BOARD, DRAWN (docs/FIX_DESK_SPEC.md section 7): the four columns and the vitals from one read, a failed read
 * said as failed, the open card's acts, and every sentence after a press read off the route's answer.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import FixesView from "./FixesView";

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: "bug",
  title: `Report ${id}`,
  detail: `Words of ${id}`,
  status: "new",
  created_at: "2026-12-01T10:00:00.000Z",
  submitted_by: "m-ana",
  submitter_name: "Ana",
  repeats: 0,
  notes: [],
  ...over,
});

const BODY = {
  items: [
    item("w1", { judge_lane: "red", judge_note: "Near sign-in.", judged_at: "2026-12-01T10:05:00.000Z" }),
    item("w2", { repeats: 1, page_url: "/wall", context: { v: 1, path: "/wall", viewport: { w: 390, h: 844, dpr: 3 }, touch: true, theme: "dark", locale: "es", browser: "Safari 17", bundle: "index-x", scrollY: 0, errors: [], failed: [], trail: ["/"], capturedAt: "2026-12-01T10:00:00.000Z", server: { version: "1.9.0", build: "b1" } } }),
    item("w2r", { duplicate_of: "w2", submitter_name: "Ben" }),
    item("b1", { status: "planned", work_state: "in_review", work_ref: "owner/repo#12" }),
    item("l1", { status: "done", work_state: "live", reporter_verdict: "fixed" }),
    item("d1", { status: "declined" }),
    item("back", { status: "seen", work_state: "gave_up", judge_lane: "yellow", judged_at: "2026-12-01T10:05:00.000Z", notes: [{ id: "n1", authorKind: "builder", body: "The map code is shared with the members' page; I stopped.", createdAt: "2026-12-02T00:00:00.000Z" }] }),
  ],
  totals: { all: 6, waiting: 3 },
  relayOn: false,
  relayDialOn: false,
  hubConfigured: false,
  desk: { on: false, greenLane: "hold" },
};

type Call = { url: string; method: string; body: unknown };

function serve(answers: Record<string, { status: number; body: unknown }> = {}, list: unknown = BODY, listStatus = 200): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
      const key = `${method} ${String(url).replace(/^.*\/api/, "/api")}`;
      const a = answers[key];
      if (a) return new Response(JSON.stringify(a.body), { status: a.status });
      return new Response(JSON.stringify(list), { status: listStatus });
    }),
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a live fix whose page had more errors after it went live (docs/FIX_DESK_SPEC.md 7c)", () => {
  it("stands in Waiting on you with a line that says why, and counts in the waiting vital", async () => {
    const note = JSON.stringify({ v: 1, page: "/roles", before: 2, after: 9 });
    serve({}, { ...BODY, items: [...BODY.items, item("l2", { status: "done", work_state: "live", live_at: "2026-12-03T10:00:00.000Z", watch_note: note })] });
    const { container } = render(<FixesView token="t" open={null} onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-col="waiting"]')).not.toBeNull());
    const ids = (col: string) => Array.from(container.querySelectorAll(`[data-fixes-col="${col}"] [data-fixes-card]`)).map((e) => e.getAttribute("data-fixes-card"));
    expect(ids("waiting")).toContain("l2");
    expect(ids("live")).toEqual(["l1"]);
    expect(container.querySelector('[data-fixes-card="l2"] [data-fixes-face-watch]')!.textContent).toBe("Live, and its page has more errors since");
    expect(container.querySelector('[data-fixes-card="l1"] [data-fixes-face-watch]')).toBeNull();
    expect(container.querySelector('[data-fixes-vital="waiting"] .fx-vital-n')!.textContent).toBe("4");
  });
});

describe("the Fire's board of Fixes & features", () => {
  it("draws four columns and the vitals from one read, repeats inside their root, and the desk-off line", async () => {
    serve();
    const { container } = render(<FixesView token="t" open={null} onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-col="waiting"]')).not.toBeNull());
    const ids = (col: string) => Array.from(container.querySelectorAll(`[data-fixes-col="${col}"] [data-fixes-card]`)).map((e) => e.getAttribute("data-fixes-card"));
    expect(ids("waiting")).toEqual(["w1", "w2", "back"]);
    expect(ids("building")).toEqual(["b1"]);
    expect(ids("live")).toEqual(["l1"]);
    expect(ids("declined")).toEqual(["d1"]);
    expect(container.querySelector('[data-fixes-card="w2"]')!.textContent).toContain("2 people reported this");
    expect(container.querySelector('[data-fixes-card="b1"]')!.textContent).toContain("In review: owner/repo#12");
    expect(container.querySelector('[data-fixes-vital="waiting"] .fx-vital-n')!.textContent).toBe("3");
    expect(container.querySelector('[data-fixes-vital="verdicts"]')!.textContent).toContain("1 fixed");
    expect(container.querySelector("[data-fixes-desk-off]")).not.toBeNull();
    // Plain words first, the machinery behind "How to change this".
    const relay = container.querySelector('[data-fixes-relay="off"]')!;
    expect(relay.querySelector(".fx-relay-lead")!.textContent).toBe("Reports stay in this village. Nothing is sent to the platform's team.");
    expect(relay.querySelector("details")!.textContent).toContain("platform.feedback_relay");
    // The lane is a word, never colour alone.
    expect(container.querySelector('[data-fixes-card="w1"]')!.textContent).toContain("Red: a founder decides");
  });

  it("a card that came back offers Build it again in one press while the desk is on, and says the desk is off otherwise", async () => {
    const calls = serve({ "POST /api/admin/feedback/back/requeue": { status: 200, body: { success: true, queued: true, told: 1 } } }, { ...BODY, desk: { on: true, greenLane: "hold" } });
    const { container } = render(<FixesView token="t" open="back" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-act="requeue"]')).not.toBeNull());
    expect(container.querySelector('[data-fixes-act="accept"]')).toBeNull();
    expect(container.querySelector('[data-fixes-card="back"]')!.textContent).toContain("A builder gave it up");
    fireEvent.click(container.querySelector('[data-fixes-act="requeue"]')!);
    await waitFor(() => expect(container.querySelector('[data-fixes-open="back"] [data-fixes-said="ok"]')).not.toBeNull());
    expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/admin/feedback/back/requeue"]);
    expect(container.querySelector('[data-fixes-open="back"] [data-fixes-said]')!.textContent).toBe("Sent to be built again. The person who reported it was told in their notifications.");
    cleanup();
    serve();
    const off = render(<FixesView token="t" open="back" onOpen={() => {}} />);
    await waitFor(() => expect(off.container.querySelector('[data-fixes-accept-why="desk-off"]')).not.toBeNull());
    expect(off.container.querySelector('[data-fixes-act="requeue"]')).toBeNull();
    expect(off.container.querySelector('[data-fixes-act="accept"]')).toBeNull();
  });

  it("says one dial note at a time: the desk's while it is off, the green lane's once it is on (the admin phone pass)", async () => {
    serve();
    const off = render(<FixesView token="t" open={null} onOpen={() => {}} />);
    await waitFor(() => expect(off.container.querySelector("[data-fixes-tally]")).not.toBeNull());
    expect(off.container.querySelector("[data-fixes-desk-off] .fx-door")).not.toBeNull();
    expect(off.container.querySelector("[data-fixes-green-dial]")).toBeNull();
    cleanup();
    // The control: with the desk on, the green lane's dial is the one note.
    serve({}, { ...BODY, desk: { on: true, greenLane: "hold" } });
    const on = render(<FixesView token="t" open={null} onOpen={() => {}} />);
    await waitFor(() => expect(on.container.querySelector("[data-fixes-tally]")).not.toBeNull());
    expect(on.container.querySelector("[data-fixes-desk-off]")).toBeNull();
    expect(on.container.querySelector("[data-fixes-green-dial]")?.textContent).toBe("The dial is in the Greenhouse");
  });

  it("a reader the list is closed to reads why, and whom to ask", async () => {
    serve({}, { error: "auth_required" }, 401);
    const { container } = render(<FixesView token="t" open={null} onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-fixes-closed]")).not.toBeNull());
    expect(container.querySelector("[data-fixes-closed]")!.textContent).toContain("ask a founder");
    expect(container.textContent).not.toContain("auth_required");
  });

  it("a refusal the board has no words for is said plainly, never as a status or a server word", async () => {
    serve({ "PUT /api/admin/feedback/w2": { status: 400, body: { error: "unknown status" } } });
    const { container } = render(<FixesView token="t" open="w2" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-status-to="seen"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-fixes-status-to="seen"]')!);
    await waitFor(() => expect(container.querySelector('[data-fixes-said="no"]')).not.toBeNull());
    const said = container.querySelector('[data-fixes-open="w2"] [data-fixes-said]')!.textContent!;
    expect(said).toBe("That did not go through, and nothing changed. Reload the board and try again.");
    expect(said).not.toMatch(/unknown|status|400/);
  });

  it("says a failed read as failed, never as an empty board", async () => {
    serve({}, { error: "x" }, 500);
    const { container } = render(<FixesView token="t" open={null} onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-read-failed]")).not.toBeNull());
    expect(container.querySelector("[data-fixes-empty]")).toBeNull();
    expect(container.querySelector("[data-fixes-col]")).toBeNull();
  });

  it("an open red card shows Accept only to a founder and says why to everyone else", async () => {
    serve();
    const { container } = render(<FixesView token="t" open="w1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-open="w1"]')).not.toBeNull());
    expect(container.querySelector('[data-fixes-act="accept"]')).toBeNull();
    expect(container.querySelector('[data-fixes-accept-why="red"]')).not.toBeNull();
    expect(container.querySelector('[data-fixes-lane-why="red"]')).not.toBeNull();
    expect((container.querySelector('[data-fixes-lane-choice="green"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector("[data-fixes-judge-note]")!.textContent).toContain("Near sign-in.");
  });

  it("Accept is one press, and what it says comes from the answer: told, or the refusal's sentence", async () => {
    const calls = serve({ "POST /api/admin/feedback/w2/accept": { status: 200, body: { success: true, queued: false, told: 2 } } });
    const { container } = render(<FixesView token="t" open="w2" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-act="accept"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-fixes-act="accept"]')!);
    await waitFor(() => expect(container.querySelector('[data-fixes-open="w2"] [data-fixes-said="ok"]')).not.toBeNull());
    expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/admin/feedback/w2/accept"]);
    expect(container.querySelector('[data-fixes-open="w2"] [data-fixes-said]')!.textContent).toBe("Accepted. The 2 people who reported it were told in their notifications.");
    cleanup();

    serve({ "POST /api/admin/feedback/w2/accept": { status: 409, body: { reason: "day_cap", error: "server words" } } });
    const again = render(<FixesView token="t" open="w2" onOpen={() => {}} />);
    await waitFor(() => expect(again.container.querySelector('[data-fixes-act="accept"]')).not.toBeNull());
    fireEvent.click(again.container.querySelector('[data-fixes-act="accept"]')!);
    await waitFor(() => expect(again.container.querySelector('[data-fixes-said="no"]')).not.toBeNull());
    expect(again.container.querySelector('[data-fixes-said="no"]')!.textContent).toContain("Today's work orders are used up.");
  });

  it("Decline opens a box for the sentence and sends it in one press; the line after it reads the answer", async () => {
    const calls = serve({ "PUT /api/admin/feedback/w2": { status: 200, body: { success: true, notified: true, noted: true } } });
    const { container } = render(<FixesView token="t" open="w2" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-act="decline"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-fixes-act="decline"]')!);
    const box = container.querySelector("[data-fixes-reply]") as HTMLTextAreaElement;
    expect(box).not.toBeNull();
    fireEvent.change(box, { target: { value: "Not this season." } });
    fireEvent.click(container.querySelector('[data-fixes-send="decline"]')!);
    await waitFor(() => expect(container.querySelector('[data-fixes-said="ok"]')).not.toBeNull());
    expect(calls.find((c) => c.method === "PUT")!.body).toEqual({ status: "declined", reply: "Not this season." });
    expect(container.querySelector('[data-fixes-open="w2"] [data-fixes-said]')!.textContent).toBe("Declined. The reporter was told, in your words.");
  });

  it("Ask sends the question, and a repeat's words and sender stay inside the root's card", async () => {
    const calls = serve({ "POST /api/admin/feedback/w2/ask": { status: 200, body: { success: true, noteId: "n1", told: 0 } } });
    const { container } = render(<FixesView token="t" open="w2" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-fixes-repeats]")).not.toBeNull());
    expect(container.querySelector("[data-fixes-repeats]")!.textContent).toContain("Words of w2r");
    expect(container.querySelector("[data-fixes-repeats]")!.textContent).toContain("Ben");
    expect(container.querySelector("[data-fixes-context]")!.textContent).toContain("390 by 844");
    fireEvent.click(container.querySelector('[data-fixes-act="ask"]')!);
    fireEvent.change(container.querySelector("[data-fixes-question]")!, { target: { value: "Which wall?" } });
    fireEvent.click(container.querySelector('[data-fixes-send="ask"]')!);
    await waitFor(() => expect(container.querySelector('[data-fixes-said="ok"]')).not.toBeNull());
    expect(calls.find((c) => c.url.endsWith("/ask"))!.body).toEqual({ body: "Which wall?" });
    // The answer said it told nobody, so the card says so.
    expect(container.querySelector('[data-fixes-open="w2"] [data-fixes-said]')!.textContent).toBe("Asked. Nobody signed it, so nobody was told.");
  });
});
