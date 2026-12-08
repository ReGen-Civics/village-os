// @vitest-environment jsdom
/**
 * TODAY, DRAWN (design/FIRE.md 2.4, 2.8, 2.15): the sentence counts places, the Next card is the first row and opens it
 * in one press, applications carry no number, the all clear is never said while a queue is unknown, a failed read is
 * said as failed.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TodayView from "./TodayView";

const it_ = (source: string, n: number, decideAt: string, filedAt = `2026-11-${10 + n}T10:00:00Z`) => ({ key: `${source}:${n}`, source, kind: source, code: null, summary: `The ${source} ${n}`, filedAt, batch: null, decideAt, touchesPerson: false });

function serve(body: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
}

const BODY = {
  items: [it_("form", 1, "/admin?tab=submissions"), it_("assistant", 2, "/admin"), it_("cash", 3, "/governance/treasury#cash"), { ...it_("application", 4, "/role-applications/4"), touchesPerson: true }],
  sections: ["form", "assistant", "cash", "application"].map((source) => ({ source, state: "ok", count: 1 })),
  counts: { decisions: 3, applications: 1, blocked: 0, unknown: [], waiting: 4 },
  byPlace: { fire: 1, hall: 1, store: 1 },
  firstAt: {},
  bySource: { form: 1, assistant: 1, cash: 1 },
  // What the route sends beside it: the application waiting on this person lights the Gate by its kind's name alone.
  blockedBySource: {},
  listedSources: ["application"],
  failedSources: [],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Today", () => {
  it("says how many places need you, agrees with the plaques, and opens the first thing in one press", async () => {
    serve(BODY);
    const pushed: string[] = [];
    const push = vi.spyOn(window.history, "pushState").mockImplementation((_s, _t, url) => { pushed.push(String(url)); });
    const { container } = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fire-today="ready"]')).not.toBeNull());
    const root = container.querySelector("[data-fire-today]")!;
    expect(root.getAttribute("data-fire-agree")).toBe("true");
    // The places a row stands in, the Gate's application among them. The form waits at the Fire itself since All forms
    // moved there (rooms audit, 1 Dec 2026), so the Fire is one of them, as it already was for feedback and reports.
    expect(root.getAttribute("data-fire-lit")).toBe("fire hall gate store");
    expect(container.querySelector('[data-fire-sentence="lit"]')?.textContent).toContain("4 places need you.");
    expect(container.querySelector("[data-fire-next]")?.getAttribute("data-fire-next")).toBe("form:1");
    fireEvent.click(container.querySelector("[data-fire-next] button")!);
    expect(pushed).toEqual(["/admin?tab=submissions"]);
    // The guide's drafts row opens its tab, never the bare admin. (Feedback and reports moved to the Fire (rooms audit, 1 Dec 2026); the guide's drafts stay a Hall kind.)
    expect(container.querySelector('[data-fire-row="assistant:2"] [data-fire-door]')?.getAttribute("data-fire-door")).toBe("/admin?tab=drafts");
    push.mockRestore();
  });

  it("lists applications apart with no number in the heading or its line", async () => {
    serve(BODY);
    const { container } = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-fire-applications]")).not.toBeNull());
    const section = container.querySelector("[data-fire-applications]")!;
    expect(section.querySelector("h3")!.textContent).not.toMatch(/\d/);
    expect(section.querySelector("h3 + p")!.textContent).not.toMatch(/\d/);
    expect(container.querySelector('[data-fire-row="application:4"]')).not.toBeNull();
    // The count line leaves applications out.
    expect(container.querySelector("[data-fire-count]")!.textContent).not.toMatch(/application/i);
  });

  it("says the all clear only when every queue answered", async () => {
    serve({ ...BODY, items: [], sections: [], counts: { decisions: 0, applications: 0, blocked: 0, unknown: [], waiting: 0 }, byPlace: {}, bySource: {}, listedSources: [] });
    const { container, unmount } = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fire-sentence="clear"]')).not.toBeNull());
    // With nothing for them, the way to ask the guide which power or role fits (the lead, 30 Nov and 1 Dec 2026).
    expect(container.querySelector("[data-fire-ask] button")?.textContent).toMatch(/^Want more to do here\? Ask .+ which power or role fits$/);
    unmount();
    serve({ ...BODY, items: [], sections: [{ source: "cash", state: "failed" }], counts: { decisions: 0, applications: 0, blocked: 0, unknown: ["cash"], waiting: 0 }, byPlace: {}, bySource: {}, listedSources: [], failedSources: ["cash"] });
    const again = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(again.container.querySelector('[data-fire-sentence="unknown"]')).not.toBeNull());
    expect(again.container.textContent).toContain("The Store");
    expect(again.container.querySelector('[data-fire-sentence="clear"]')).toBeNull();
  });

  it("under the all clear, says the proposals listed below wait on others, with no number (the admin phone pass)", async () => {
    // Proposals from outside, none waiting on this person: the clear stands, and it must not read as an empty Fire.
    const open = (n: number) => ({ ...it_("open", n, `/open/${n}`), touchesPerson: false });
    serve({ ...BODY, items: [open(1), open(2)], sections: [{ source: "open", state: "ok", count: 2 }], counts: { decisions: 0, applications: 2, applicationsYours: 0, blocked: 0, unknown: [], waiting: 2 }, byPlace: {}, bySource: {}, listedSources: [] });
    const { container, unmount } = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fire-sentence="clear"]')).not.toBeNull());
    expect(container.querySelector("[data-fire-applications]")).not.toBeNull();
    const apart = container.querySelector('[data-fire-sentence="clear"] [data-fire-apart]');
    expect(apart?.textContent).toBe("The proposals listed below wait on others.");
    expect(apart?.textContent).not.toMatch(/\d/);
    unmount();
    // The control: with nothing listed, the clear is said alone.
    serve({ ...BODY, items: [], sections: [], counts: { decisions: 0, applications: 0, blocked: 0, unknown: [], waiting: 0 }, byPlace: {}, bySource: {}, listedSources: [] });
    const quiet = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(quiet.container.querySelector('[data-fire-sentence="clear"]')).not.toBeNull());
    expect(quiet.container.querySelector("[data-fire-apart]")).toBeNull();
  });

  it("says a failed read as failed, with a way to read again", async () => {
    serve({ error: "too_many" }, 429);
    const { container } = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fire-today="failed"]')).not.toBeNull());
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("keeps Home one press away, for the parts Today does not draw yet", async () => {
    // An admin's read carries the queue only an admin's read holds (`invite`), which is what opens the Home room.
    serve({ ...BODY, sections: [...BODY.sections, { source: "invite", state: "ok", count: 0 }] });
    const opened: string[] = [];
    const { container } = render(<TodayView onOpenTab={(t) => opened.push(t)} />);
    await waitFor(() => expect(container.querySelector("[data-fire-home]")).not.toBeNull());
    fireEvent.click(container.querySelector("[data-fire-home]")!);
    expect(opened).toEqual(["home"]);
  });
});

describe("the Fire as one list (6B step 5)", () => {
  it("draws the vitals, the bands in the server's order, one pointer row per other place, and filters to what is due", async () => {
    const soon = new Date(Date.now() + 24 * 3600_000).toISOString();
    const body = {
      ...BODY,
      items: [
        it_("change", 1, "/admin/review?find=C-1"),
        { ...it_("approval", 2, "/governance/work"), lapsesAt: soon },
        it_("task", 3, "/tasks/3"),
        it_("form", 4, "/admin?tab=submissions"),
        it_("cash", 5, "/governance/treasury#cash"),
        it_("owed", 6, "/governance/treasury#owed"),
      ],
      sections: [...["change", "approval", "task", "form", "cash", "owed"].map((source) => ({ source, state: "ok", count: 1 })), { source: "connector", state: "ok", count: 0 }],
      counts: { decisions: 6, applications: 0, blocked: 0, unknown: [], waiting: 6 },
      byPlace: { fire: 3, hall: 1, store: 2 },
      bySource: { change: 1, approval: 1, task: 1, form: 1, cash: 1, owed: 1 },
      listedSources: [],
    };
    serve(body);
    const views: string[] = [];
    const { container } = render(<TodayView onOpenTab={() => {}} onOpenView={(v) => views.push(v)} />);
    await waitFor(() => expect(container.querySelector('[data-fire-today="ready"]')).not.toBeNull());
    // The vitals: four wait here (the Store's two are its own), one yours, two to review, one to sign; one is due.
    expect(container.querySelector('[data-fire-vital="waiting"]')?.textContent).toContain("4");
    expect(container.querySelector('[data-fire-vital="waiting"]')?.textContent).toContain("1 yours, 2 to review, 1 to sign");
    expect(container.querySelector('[data-fire-vital="due"]')?.textContent).toContain("1");
    // The first row is the Next card; the bands hold the rest in the server's order.
    expect(container.querySelector("[data-fire-next]")?.getAttribute("data-fire-next")).toBe("change:1");
    const keys = (b: string) => Array.from(container.querySelectorAll(`[data-fire-band="${b}"] [data-fire-row]`)).map((e) => e.getAttribute("data-fire-row"));
    expect(keys("review")).toEqual(["form:4"]);
    expect(keys("sign")).toEqual(["approval:2"]);
    expect(keys("yours")).toEqual(["task:3"]);
    // The Store's work is one pointer row with its number, and its acts are not drawn here.
    const pointer = container.querySelector('[data-fire-pointer="store"]');
    expect(pointer?.textContent).toContain("2 things wait on you.");
    expect(container.querySelector('[data-fire-row="cash:5"]')).toBeNull();
    // The due vital is a door: the list narrows to what lapses within 48 hours.
    fireEvent.click(container.querySelector('[data-fire-vital="due"]')!);
    expect(container.querySelector('[data-fire-chip="due"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(Array.from(container.querySelectorAll("[data-fire-band] [data-fire-row]")).map((e) => e.getAttribute("data-fire-row"))).toEqual(["approval:2"]);
    expect(container.querySelector("[data-fire-next]")).toBeNull();
    // The rooms open the Fire's own views. Held is not one of them any more: it retired into the approvals desk (8 Dec 2026).
    expect(container.querySelector('[data-fire-room="held"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-fire-room="batches"]')!);
    expect(views).toEqual(["batches"]);
  });
});

describe("the Fire's rooms show only where a person can act (the lead, 30 Nov 2026, answer 12)", () => {
  it("a plain member whose read refuses every admin queue sees only the rooms their read opens", async () => {
    serve({
      ...BODY,
      items: [],
      sections: [
        { source: "connector", state: "refused", count: null },
        { source: "approval", state: "refused", count: null },
        { source: "change", state: "refused", count: null },
        { source: "invite", state: "refused", count: null },
        { source: "vote", state: "ok", count: 0 },
      ],
      counts: { decisions: 0, applications: 0, blocked: 0, unknown: [], waiting: 0 },
      byPlace: {}, bySource: {}, listedSources: [],
    });
    const { container } = render(<TodayView onOpenTab={() => {}} onOpenView={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fire-today="ready"]')).not.toBeNull());
    expect(Array.from(container.querySelectorAll("[data-fire-room]")).map((e) => e.getAttribute("data-fire-room"))).toEqual(["decisions"]);
    expect(container.querySelector("[data-fire-ask]")).not.toBeNull();
  });

  it("draws no row of rooms at all when the read opens none of them", async () => {
    serve({ ...BODY, items: [], sections: [{ source: "connector", state: "refused", count: null }], counts: { decisions: 0, applications: 0, blocked: 0, unknown: [], waiting: 0 }, byPlace: {}, bySource: {}, listedSources: [] });
    const { container } = render(<TodayView onOpenTab={() => {}} onOpenView={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fire-today="ready"]')).not.toBeNull());
    expect(container.querySelector("[data-fire-rooms]")).toBeNull();
  });

  // ── 6B item 4: the ask for a power, for every member ─────────────────────────

  it("offers every member the guide's ask, rows waiting or not, with the ask already in her box; she names what fits and links where it is asked", async () => {
    const posted: any[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes("/api/guide/powers")) {
          posted.push(JSON.parse(String(init?.body)));
          return new Response(JSON.stringify({ reply: "Telling the story fits.", powers: [{ key: "story.tell", label: "Tell the village's story", held: false, recommended: true, handUp: false }], roles: ["Storyteller"], guide: { id: "village", name: "Maia" } }), { status: 200 });
        }
        return new Response(JSON.stringify(BODY), { status: 200 });
      }),
    );
    const { container } = render(<TodayView onOpenTab={() => {}} />);
    // Rows wait here, and the door is still drawn: it is for everyone, not only the all clear.
    await waitFor(() => expect(container.querySelector('[data-fire-today="ready"]')).not.toBeNull());
    expect(container.querySelector('[data-fire-sentence="lit"]')).not.toBeNull();
    fireEvent.click(container.querySelector("[data-fire-ask] button")!);
    const box = container.querySelector<HTMLTextAreaElement>("[data-fire-ask-box]")!;
    expect(box.value).toBe("I'd like to do more here. I want to ");
    fireEvent.change(box, { target: { value: "I'd like to do more here. I want to write the village's news." } });
    fireEvent.click(container.querySelector("[data-fire-ask-send]")!);
    await waitFor(() => expect(container.querySelector("[data-fire-ask-reply]")).not.toBeNull());
    expect(posted[0].messages).toEqual([{ role: "user", content: "I'd like to do more here. I want to write the village's news." }]);
    expect(container.querySelector('[data-fire-ask-power="story.tell"]')?.getAttribute("href")).toBe("/powers");
    expect(container.querySelector('[data-fire-ask-role="Storyteller"]')?.getAttribute("href")).toBe("/roles");
    expect(container.querySelector("[data-fire-ask-powers]")?.getAttribute("href")).toBe("/powers");
    // Nothing on the panel grants or raises a hand: its only acts are asking her and opening a page.
    expect(Array.from(container.querySelectorAll("[data-fire-ask] button")).map((b) => b.textContent)).toEqual([expect.stringMatching(/^Ask /)]);
  });

  it("says plainly when the guide cannot answer, keeps the words in the box, and the powers page stays one press away", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("/api/guide/powers")
          ? new Response(JSON.stringify({ error: "The guide can't answer right now. The powers page lists every power and how it opens." }), { status: 503 })
          : new Response(JSON.stringify(BODY), { status: 200 }),
      ),
    );
    const { container } = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-fire-ask] button")).not.toBeNull());
    fireEvent.click(container.querySelector("[data-fire-ask] button")!);
    fireEvent.click(container.querySelector("[data-fire-ask-send]")!);
    await waitFor(() => expect(container.querySelector("[data-fire-ask-error]")?.textContent).toMatch(/can't answer right now/));
    expect(container.querySelector<HTMLTextAreaElement>("[data-fire-ask-box]")!.value).toBe("I'd like to do more here. I want to");
    expect(container.querySelector("[data-fire-ask-powers]")?.getAttribute("href")).toBe("/powers");
  });

  // ── 6B item 5: waiting on others and decided this week ──────────────────────

  it("draws Waiting on others and Decided this week from the member's own reads, each a door to where they live", async () => {
    const recent = new Date(Date.now() - 60_000).toISOString();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.startsWith("/api/governance/now")) return new Response(JSON.stringify({ waiting: [], closingSoon: [], yours: [{ kind: "change", state: "voting" }, { kind: "hand", state: "new" }, { kind: "change", state: "closed" }], reads: [], voice: { rights: [] } }), { status: 200 });
        if (u.startsWith("/api/governance/ballots")) return new Response(JSON.stringify([{ status: "passed", subjectType: "mechanic", closedAt: recent }, { status: "passed", subjectType: "role_application", closedAt: recent }]), { status: 200 });
        return new Response(JSON.stringify(BODY), { status: 200 });
      }),
    );
    const pushed: string[] = [];
    const push = vi.spyOn(window.history, "pushState").mockImplementation((_s, _t, url) => { pushed.push(String(url)); });
    const { container } = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fire-vital="others"][data-fire-vital-state="ok"]')).not.toBeNull());
    await waitFor(() => expect(container.querySelector('[data-fire-vital="decided"][data-fire-vital-state="ok"]')).not.toBeNull());
    expect(container.querySelector('[data-fire-vital="others"] .fire-tile-n')!.textContent).toBe("2");
    // The application's vote is never counted.
    expect(container.querySelector('[data-fire-vital="decided"] .fire-tile-n')!.textContent).toBe("1");
    // All four are doors.
    expect(Array.from(container.querySelectorAll("[data-fire-vital]")).map((e) => e.tagName)).toEqual(["BUTTON", "BUTTON", "BUTTON", "BUTTON"]);
    push.mockRestore();
  });

  it("draws no tile for a read refused to this person, and says a failed read failed, never a nought", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.startsWith("/api/governance/now")) return new Response(JSON.stringify({ error: "members_only" }), { status: 403 });
        if (u.startsWith("/api/governance/ballots")) return new Response("{}", { status: 500 });
        return new Response(JSON.stringify(BODY), { status: 200 });
      }),
    );
    const { container } = render(<TodayView onOpenTab={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fire-vital="decided"][data-fire-vital-state="failed"]')).not.toBeNull());
    expect(container.querySelector('[data-fire-vital="others"]')).toBeNull();
    expect(container.querySelector('[data-fire-vital="decided"]')!.textContent).toMatch(/Didn't load/);
    expect(container.querySelector('[data-fire-vital="decided"] .fire-tile-n')!.textContent).not.toMatch(/\d/);
  });
});
