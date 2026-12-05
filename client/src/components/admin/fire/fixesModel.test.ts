/**
 * THE FIRE'S BOARD AS DATA (docs/FIX_DESK_SPEC.md section 7): the columns, Waiting on you's order, repeats inside their
 * root, the vitals, the green lane's tally, who may accept and lower a lane, and a failed read never drawn as a board.
 */
import { describe, expect, it } from "vitest";
import { acceptOpen, fixBoardOf, cameBack, columnOf, greenTally, laneChoice, pageLink, readFixes, sameAsChoices, vitalsOf, TALLY_OF, type FixRow } from "./fixesModel";
const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: "bug",
  title: `Report ${id}`,
  detail: "Words",
  status: "new",
  created_at: "2026-12-01T10:00:00.000Z",
  submitted_by: "m-ana",
  submitter_name: "Ana",
  repeats: 0,
  notes: [],
  ...over,
});
const rows = (...items: Record<string, unknown>[]): FixRow[] => readFixes({ items })!.rows;

describe("reading the feedback list", () => {
  it("a body that is not the list is a failed read, never an empty board", () => {
    for (const bad of [null, {}, { items: "x" }, [], "x"]) expect(readFixes(bad)).toBeNull();
    expect(readFixes({ items: [] })).toMatchObject({ rows: [], total: null, desk: null });
  });

  it("reads every kind of note the desk keeps, the desk's word for the builder among them, and drops a kind it does not know", () => {
    const notes = [
      { id: "n1", authorKind: "reporter", body: "r", createdAt: "t" },
      { id: "n2", authorKind: "for_builder", body: "Looked at the builder's before and after pictures: not yet.", createdAt: "t" },
      { id: "n3", authorKind: "stranger", body: "s", createdAt: "t" },
    ];
    expect(rows(item("a", { notes }))[0].notes.map((n) => n.authorKind)).toEqual(["reporter", "for_builder"]);
  });

  it("keeps every field the old tab showed, and the dials", () => {
    const r = readFixes({ items: [item("a", { screenshot_file: "fb-1.png", page_url: "/wall", relayed_at: "2026-12-02T00:00:00.000Z", judge_lane: "red", reporter_verdict: "fixed" })], totals: { all: 900 }, relayOn: true, relayDialOn: true, hubConfigured: true, desk: { on: true, greenLane: "auto" } })!;
    expect(r.total).toBe(900);
    expect(r.desk).toEqual({ on: true, greenLane: "auto" });
    expect(r.rows[0]).toMatchObject({ kind: "bug", title: "Report a", detail: "Words", submitterName: "Ana", signed: true, hasPicture: true, pageUrl: "/wall", relayedAt: "2026-12-02T00:00:00.000Z", lane: "red", verdict: "fixed", status: "new" });
    // An unknown lane or state is read as none, never passed through.
    expect(rows(item("b", { judge_lane: "purple", work_state: "flying" }))[0]).toMatchObject({ lane: null, workState: null });
  });
});

describe("the columns", () => {
  it("Waiting on you holds new, seen, and what came back; Being built the rest of accepted; Live and Declined their own", () => {
    expect(columnOf({ status: "new", workState: null })).toBe("waiting");
    expect(columnOf({ status: "seen", workState: null })).toBe("waiting");
    expect(columnOf({ status: "planned", workState: "reopened" })).toBe("waiting");
    expect(columnOf({ status: "planned", workState: "gave_up" })).toBe("waiting");
    // A builder's give-up moves the status back to seen (the orders lane): still waiting, and it came back.
    expect(columnOf({ status: "seen", workState: "gave_up" })).toBe("waiting");
    expect([cameBack({ status: "seen", workState: "gave_up" }), cameBack({ status: "planned", workState: "reopened" }), cameBack({ status: "seen", workState: null }), cameBack({ status: "done", workState: "live" })]).toEqual([true, true, false, false]);
    for (const s of ["queued", "claimed", "in_review", null] as const) expect(columnOf({ status: "planned", workState: s })).toBe("building");
    expect(columnOf({ status: "done", workState: "live" })).toBe("live");
    expect(columnOf({ status: "declined", workState: null })).toBe("declined");
  });

  it("orders Waiting on you: red first, then by how many reported it, then the oldest", () => {
    const b = fixBoardOf(
      rows(
        item("old", { created_at: "2026-11-01T00:00:00.000Z" }),
        item("new", { created_at: "2026-12-03T00:00:00.000Z" }),
        item("many", { repeats: 3, created_at: "2026-12-04T00:00:00.000Z" }),
        item("red", { judge_lane: "red", created_at: "2026-12-04T00:00:00.000Z" }),
        item("red-old", { judge_lane: "red", created_at: "2026-11-20T00:00:00.000Z" }),
      ),
    );
    expect(b.columns.waiting.map((r) => r.id)).toEqual(["red-old", "red", "many", "old", "new"]);
  });

  it("draws a repeat inside its root, and on its own when its root is not on the board", () => {
    const b = fixBoardOf(rows(item("root", { repeats: 2 }), item("r1", { duplicate_of: "root" }), item("r2", { duplicate_of: "root" }), item("orphan", { duplicate_of: "far-away" })));
    expect(b.columns.waiting.map((r) => r.id).sort()).toEqual(["orphan", "root"]);
    expect(b.repeatsOf.get("root")?.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(b.byId.has("r1")).toBe(true);
  });
});

describe("a live fix the watch flagged (docs/FIX_DESK_SPEC.md 7c)", () => {
  const NOTE = JSON.stringify({ v: 1, page: "/roles", before: 2, after: 9 });
  const live = { status: "done", work_state: "live", live_at: "2026-12-03T10:00:00.000Z" };

  it("reads the note as data, and refuses one out of shape", () => {
    expect(rows(item("a", { ...live, watch_note: NOTE }))[0].watch).toEqual({ v: 1, page: "/roles", before: 2, after: 9 });
    for (const bad of [null, "", "not json", JSON.stringify({ v: 2, page: "/x", before: 1, after: 4 }), JSON.stringify({ v: 1, page: "x", before: 1, after: 4 }), JSON.stringify({ v: 1, page: "/x", before: -1, after: 4 })]) {
      expect(rows(item("b", { ...live, watch_note: bad }))[0].watch, String(bad)).toBeNull();
    }
  });

  it("waits on you, counts among what needs a person, and is still counted live; the review list's rule agrees", () => {
    const b = fixBoardOf(rows(item("w", { ...live, watch_note: NOTE }), item("l", live), item("n")));
    expect(b.columns.waiting.map((r) => r.id).sort()).toEqual(["n", "w"]);
    expect(b.columns.live.map((r) => r.id)).toEqual(["l"]);
    const v = vitalsOf(b, Date.parse("2026-12-04T00:00:00.000Z"));
    expect([v.waiting, v.live, v.liveRecent, v.unsaid]).toEqual([2, 2, 2, 2]);
    expect(rows(item("w", { ...live, watch_note: NOTE }))[0].waits).toBe(true);
    // Control: the same live fix with no note, or after Seen emptied it, is Live and waits on nobody.
    for (const over of [{}, { watch_note: null }]) {
      const r = rows(item("c", { ...live, ...over }))[0];
      expect([columnOf(r), r.waits]).toEqual(["live", false]);
    }
    // A note on a report that is not live does not move it.
    expect(columnOf(rows(item("d", { status: "declined", watch_note: NOTE }))[0])).toBe("declined");
  });
});

describe("the vitals and the tally", () => {
  it("counts each column once, and the reporters' word on live fixes, repeats included", () => {
    const b = fixBoardOf(
      rows(
        item("w"),
        item("b", { status: "planned", work_state: "queued" }),
        item("l", { status: "done", work_state: "live", reporter_verdict: "fixed", repeats: 2, live_at: "2026-12-01T00:00:00.000Z" }),
        item("old-live", { status: "done", work_state: "live", live_at: "2026-10-01T00:00:00.000Z" }),
        item("live-undated", { status: "done", work_state: "live" }),
        item("l1", { status: "new", duplicate_of: "l", reporter_verdict: "not_fixed" }),
        item("l2", { status: "new", duplicate_of: "l" }),
        item("d", { status: "declined" }),
      ),
    );
    // Live counts what went live in the last 30 days; the other two are live, older or undated, and counted in all.
    expect(vitalsOf(b, Date.parse("2026-12-04T00:00:00.000Z"))).toEqual({ waiting: 1, building: 1, live: 3, liveRecent: 1, fixed: 1, notFixed: 1, unsaid: 3 });
  });

  it("reads the last twenty a person decided, and how many green ones they accepted", () => {
    const decided = Array.from({ length: 25 }, (_, i) =>
      item(`p${i}`, {
        judge_lane: i % 2 === 0 ? "green" : "yellow",
        status: "planned",
        accepted_how: "person",
        accepted_at: new Date(Date.UTC(2026, 10, 1 + i)).toISOString(),
      }),
    );
    const others = [
      item("judge-accepted", { judge_lane: "green", status: "planned", accepted_how: "green", accepted_at: "2026-12-30T00:00:00.000Z" }),
      item("unjudged", { status: "declined" }),
      item("declined-green", { judge_lane: "green", status: "declined", created_at: "2026-12-29T00:00:00.000Z" }),
    ];
    const t = greenTally(rows(...decided, ...others));
    expect(t.decided).toBe(TALLY_OF);
    // The newest twenty: the green decline, then p24 down to p6. Green among them: the decline and p6, p8 ... p24 (10).
    expect(t.green).toBe(11);
    expect(t.greenAccepted).toBe(10);
    expect(greenTally([])).toEqual({ decided: 0, green: 0, greenAccepted: 0 });
  });
});

describe("who may press", () => {
  it("Accept: a red report only for a founder, a repeat never, and only while it waits", () => {
    const w = { workState: null };
    expect(acceptOpen({ ...w, lane: "red", duplicateOf: null, status: "new" }, false)).toBe("founder-only");
    expect(acceptOpen({ ...w, lane: "red", duplicateOf: null, status: "new" }, true)).toBe("ok");
    expect(acceptOpen({ ...w, lane: "yellow", duplicateOf: null, status: "seen" }, false)).toBe("ok");
    expect(acceptOpen({ ...w, lane: null, duplicateOf: "x", status: "new" }, true)).toBe("repeat");
    expect(acceptOpen({ ...w, lane: null, duplicateOf: null, status: "planned" }, true)).toBe("not-waiting");
  });

  it("a report that came back takes Build it again, only while the desk is on, a red one only for a founder", () => {
    // Sorted (a lane): a report with no lane is a founder's to build again (below).
    const back = { lane: "yellow" as const, duplicateOf: null, status: "seen" as const, workState: "gave_up" as const };
    expect(acceptOpen(back, false, true)).toBe("again");
    expect(acceptOpen(back, true, false)).toBe("again-desk-off");
    expect(acceptOpen({ ...back, status: "planned", workState: "reopened" }, false, true)).toBe("again");
    expect(acceptOpen({ ...back, lane: "red" }, false, true)).toBe("founder-only");
    expect(acceptOpen({ ...back, lane: "red" }, true, true)).toBe("again");
  });

  it("an unsorted report, desk on: Accept and Build it again are a founder's; desk off, Accept is plain triage", () => {
    const w = { workState: null, duplicateOf: null, lane: null, status: "new" as const };
    expect(acceptOpen(w, false, true)).toBe("unsorted");
    expect(acceptOpen(w, true, true)).toBe("ok");
    expect(acceptOpen(w, false, false)).toBe("ok");
    expect(acceptOpen({ ...w, lane: "yellow" }, false, true)).toBe("ok");
    const back = { lane: null, duplicateOf: null, status: "planned" as const, workState: "reopened" as const };
    expect(acceptOpen(back, false, true)).toBe("unsorted-again");
    expect(acceptOpen(back, true, true)).toBe("again");
  });

  it("how something felt: acknowledged while it waits, never built again", () => {
    const felt = { kind: "feedback", workState: null, duplicateOf: null, lane: null, status: "new" as const };
    expect(acceptOpen(felt, false, true)).toBe("felt");
    expect(acceptOpen({ ...felt, status: "planned", workState: "reopened" }, true, true)).toBe("not-waiting");
  });

  it("the lane on a report the judge has not sorted: a founder's alone", () => {
    expect(laneChoice(null, "green", false, false)).toBe("unsorted");
    expect(laneChoice(null, "green", true, false)).toBe("ok");
    expect(laneChoice("green", "yellow", false, true)).toBe("ok");
    expect(rows(item("j", { judged_at: "2026-12-04T10:00:00.000Z" }), item("u"))[0].judged).toBe(true);
    expect(rows(item("u"))[0].judged).toBe(false);
  });

  it("the lane: only a founder lowers red; anyone raises or keeps it", () => {
    expect(laneChoice("red", "yellow", false)).toBe("founder-only");
    expect(laneChoice("red", "green", false)).toBe("founder-only");
    expect(laneChoice("red", "red", false)).toBe("ok");
    expect(laneChoice("red", "green", true)).toBe("ok");
    expect(laneChoice("green", "red", false)).toBe("ok");
    expect(laneChoice(null, "green", false)).toBe("ok");
  });

  it("Same as: the open roots, never itself, never a repeat, never a closed report", () => {
    const all = rows(item("self"), item("open"), item("built", { status: "planned" }), item("rep", { duplicate_of: "open" }), item("live", { status: "done" }), item("no", { status: "declined" }));
    expect(sameAsChoices(all, all[0]).map((r) => r.id).sort()).toEqual(["built", "open"]);
  });
});

describe("the page as a link", () => {
  it("a path of this village only, from the context first", () => {
    expect(pageLink({ pageUrl: "https://elsewhere.example/x", context: null })).toBeNull();
    expect(pageLink({ pageUrl: "/wall?x=1", context: null })).toBe("/wall?x=1");
    expect(pageLink({ pageUrl: "//evil.example/x", context: null })).toBeNull();
    expect(pageLink({ pageUrl: null, context: { path: "/quests/q-1" } as never })).toBe("/quests/q-1");
  });
});
