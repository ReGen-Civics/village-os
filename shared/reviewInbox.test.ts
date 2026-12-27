import { describe, expect, it } from "vitest";
import { decisionCounts, decisionsByDoor, doorPath, fromForms, LISTED_NOT_COUNTED } from "./reviewInbox";
import { findInInbox, fromAgentWaiting, fromApprovals, fromClaims, fromConnector, fromOrgDrafts, fromReviewQueue, fromSeraDifferences, INBOX_PAGE, INBOX_ROWS_MAX, mergeSections, orderInbox, pageInbox, rowsAsked, searchedCode, SERA_ROW_KEY, stateOfStatus, unlistedFromFeedback, unlistedFromReviewQueue } from "./reviewInbox";
import type { InboxItem } from "./reviewInbox";

const connector = {
  timezone: "UTC",
  batches: [{ id: "pcb_1", code: "B-71", title: "Phase A words", by: "Helper", byKind: "agent", at: "2026-11-20T10:00:00.000Z" }],
  changes: [
    { id: "pc_1", code: "B-71.1", batchId: "pcb_1", batchCode: "B-71", kind: "page_content", summary: "Reword the home headline.", body: { secret: "x" }, live: { y: 1 }, at: "2026-11-20T10:00:00.000Z" },
    { id: "pc_2", code: "B-71.2", batchId: "pcb_1", batchCode: "B-71", kind: "faq_add", summary: "Add an FAQ.", at: "2026-11-20T10:00:01.000Z" },
  ],
  decided: [],
};

describe("reading each queue's answer", () => {
  it("keeps a connector change's code, its batch's code and title, and never its body or live value", () => {
    const items = fromConnector(connector);
    expect(items.map((i) => [i.key, i.code, i.batch?.code, i.batch?.title])).toEqual([
      ["connector:pc_1", "B-71.1", "B-71", "Phase A words"],
      ["connector:pc_2", "B-71.2", "B-71", "Phase A words"],
    ]);
    expect(JSON.stringify(items)).not.toContain("secret");
  });

  it("reads intake cards by their payload's title, and quest ideas by their prose title", () => {
    const { intake, quest } = fromReviewQueue({
      batches: [{ batchId: "eb_1", items: [{ id: "ep_1", kind: "role.proposed", payload: { name: "Water Steward" }, receivedAt: "2026-11-19T00:00:00.000Z" }, { id: "ep_2", kind: "risk.observed", payload: {}, receivedAt: "2026-11-19T00:00:01.000Z" }] }],
      quests: [{ id: "qp_1", prose: { title: "Seed library" }, receivedAt: "2026-11-18T00:00:00.000Z" }],
    });
    expect(intake.map((i) => i.summary)).toEqual(["Water Steward", "risk observed"]);
    expect(intake[0].batch?.key).toBe("intake:eb_1");
    expect(quest.map((i) => [i.key, i.summary])).toEqual([["quest:qp_1", "Seed library"]]);
  });

  it("keeps only the finished work that waits for a witness", () => {
    const items = fromClaims([
      { id: "c1", status: "submitted", questTitle: "Mend the fence", submittedAt: "2026-11-21T00:00:00.000Z" },
      { id: "c2", status: "claimed", questTitle: "Not yet done" },
      { id: "c3", status: "consented", questTitle: "Already witnessed" },
    ]);
    expect(items.map((i) => i.key)).toEqual(["claim:c1"]);
  });

  it("files the approvals read's seatings and role-change drafts under the agent, as the agent read names them", () => {
    const fromApproval = fromApprovals({ waiting: [{ id: "ap_1", kind: "setting", title: "Turn a dial", at: "2026-11-20T00:00:00.000Z" }, { id: "ap_2", kind: "seating", title: "Seat someone", at: "2026-11-20T00:00:01.000Z" }, { id: "draft:d1", kind: "role_change", title: "Move a role", at: null }] });
    const fromAgent = fromAgentWaiting({ roleChanges: [{ draftId: "d1", title: "Move a role" }], seatings: [{ id: "ap_2", title: "Seat someone", createdAt: "2026-11-20T00:00:01.000Z" }] });
    expect(fromApproval.map((i) => i.key)).toEqual(["approval:ap_1", "agent:seating:ap_2", "structure:d1"]);
    expect(fromAgent.map((i) => i.key).sort()).toEqual(["agent:seating:ap_2", "structure:d1"]);
    // An agent's role draft is the same draft the org drafts read lists: one key, so it is listed once.
    expect(fromOrgDrafts([{ id: "d1", title: "Add a role", status: "open", changes: [{}] }]).map((i) => i.key)).toEqual(["structure:d1"]);
    expect(fromApproval.find((i) => i.kind === "seating")?.touchesPerson).toBe(true);
    // An approval lapses seven days after it was filed, and says when; a draft waits until it is decided.
    expect(fromApproval.find((i) => i.key === "approval:ap_1")?.lapsesAt).toBe("2026-11-27T00:00:00.000Z");
    expect(fromApproval.find((i) => i.key === "structure:d1")?.lapsesAt).toBeNull();
    expect(fromAgent.find((i) => i.kind === "seating")).toMatchObject({ lapsesAt: "2026-11-27T00:00:01.000Z", decideAt: "/governance/work#approvals" });
  });

  it("reads Sera's differences as ONE row holding what waits for a person, dated by the oldest, and never one row each", () => {
    const d = (key: string, lane: string, state: string, editedAt: string | null) => ({ key, kind: "rename", lane, state, words: { sentence: `Sera says ${key}.` }, source: { editedAt }, batchId: "eb_1" });
    const items = fromSeraDifferences({
      differences: [
        d("a", "decision", "theirsAhead", "2026-11-19T00:00:00.000Z"),
        d("b", "lowRisk", "theirsAhead", "2026-11-17T00:00:00.000Z"),
        d("c", "facts", "conflict", null),
        // Facts, and what is ahead here, wait for nobody (shared/seraWaiting.ts), so the row does not count them.
        d("d", "facts", "theirsAhead", "2026-11-01T00:00:00.000Z"),
        d("e", "decision", "oursAhead", "2026-11-02T00:00:00.000Z"),
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ key: SERA_ROW_KEY, source: "sera", holds: 3, filedAt: "2026-11-17T00:00:00.000Z", decideAt: "/review", touchesPerson: false, batch: null });
    // One that waits keeps its own sentence; nothing that waits is no row at all.
    expect(fromSeraDifferences({ differences: [d("a", "decision", "theirsAhead", null)] })[0]).toMatchObject({ holds: 1, summary: "Sera says a.", filedAt: null });
    expect(fromSeraDifferences({ differences: [d("d", "facts", "theirsAhead", null)] })).toEqual([]);
    expect(fromSeraDifferences({ differences: [] })).toEqual([]);
  });

  it("tolerates an answer of the wrong shape as an empty one, never as a crash", () => {
    for (const bad of [null, 5, "x", [], { changes: "no" }]) {
      expect(fromConnector(bad)).toEqual([]);
      expect(fromClaims(bad)).toEqual([]);
      expect(fromReviewQueue(bad)).toEqual({ intake: [], quest: [] });
    }
  });
});

describe("one list", () => {
  it("reads 401 and 403 as refused, 404 as a module that is off, and anything else unhappy as failed", () => {
    expect([200, 401, 403, 404, 429, 500, 504].map(stateOfStatus)).toEqual(["ok", "refused", "refused", "off", "failed", "failed", "failed"]);
  });

  it("lists an item two queues share once, oldest first, untimed last, keeps what a half-failed queue did read, and nothing from one that refused or is off", () => {
    const seat = { key: "agent:seating:s1", source: "agent" as const, kind: "seating", code: null, summary: "Seat", filedAt: "2026-11-20T00:00:00.000Z", batch: null, decideAt: "/review", touchesPerson: true };
    const draft = { ...seat, key: "structure:d1", kind: "role_change", filedAt: null, touchesPerson: false };
    const old = { ...seat, key: "connector:pc_0", source: "connector" as const, filedAt: "2026-11-01T00:00:00.000Z", touchesPerson: false };
    const merged = mergeSections([
      { source: "approval", state: "ok", items: [seat] },
      { source: "agent", state: "ok", items: [draft, seat] },
      { source: "connector", state: "ok", items: [old] },
      { source: "claim", state: "failed", items: [{ ...seat, key: "claim:x" }] },
      { source: "quest", state: "refused", items: [{ ...seat, key: "quest:r" }] },
      { source: "sera", state: "off", items: [{ ...seat, key: "sera:o" }] },
    ]);
    expect(merged.map((i) => i.key)).toEqual(["connector:pc_0", "agent:seating:s1", "claim:x", "structure:d1"]);
  });

  // ── The hall relief (27 Nov 2026) ─────────────────────────────────────────
  const row = (key: string, over: Partial<InboxItem> = {}): InboxItem => ({ key, source: key.slice(0, key.indexOf(":")) as InboxItem["source"], kind: "k", code: null, summary: key, filedAt: null, batch: null, decideAt: "/review", touchesPerson: false, ...over });

  it("THE ORDER: what lapses first, soonest lapse first; then the oldest; then what carries no date, as its queue listed it", () => {
    const ordered = orderInbox([
      row("claim:undated-first"),
      row("claim:new", { filedAt: "2026-11-25T00:00:00.000Z" }),
      row("agent:lapses-later", { filedAt: "2026-11-01T00:00:00.000Z", lapsesAt: "2026-11-30T00:00:00.000Z" }),
      row("claim:old", { filedAt: "2026-11-02T00:00:00.000Z" }),
      row("claim:undated-second"),
      // Filed last of all, and still first: a real deadline is the only clock on the list.
      row("agent:lapses-soon", { filedAt: "2026-11-26T00:00:00.000Z", lapsesAt: "2026-11-28T00:00:00.000Z" }),
    ]);
    expect(ordered.map((i) => i.key)).toEqual(["agent:lapses-soon", "agent:lapses-later", "claim:old", "claim:new", "claim:undated-first", "claim:undated-second"]);
  });

  it("PAGING: a queue is sent its first page with its whole number, more rows when asked, and never more than the cap", () => {
    const claims = Array.from({ length: 23 }, (_, n) => row(`claim:c${String(n).padStart(2, "0")}`, { filedAt: `2026-11-${String(n + 1).padStart(2, "0")}T00:00:00.000Z` }));
    const sections = [
      { source: "claim" as const, state: "ok" as const, items: [...claims].reverse() },
      { source: "quest" as const, state: "ok" as const, items: [row("quest:q1")] },
    ];
    const first = pageInbox(sections);
    expect(first.items.filter((i) => i.source === "claim").map((i) => i.key)).toEqual(claims.slice(0, INBOX_PAGE).map((i) => i.key));
    expect(first.sections).toEqual([
      { source: "claim", state: "ok", count: 23, atLeast: 23, blocked: 0, more: true },
      { source: "quest", state: "ok", count: 1, atLeast: 1, blocked: 0, more: false },
    ]);
    // The number is every item, sent or not: a page never counts the rows it was sent.
    expect(first.waiting).toBe(24);
    expect(first.items).toHaveLength(INBOX_PAGE + 1);
    const second = pageInbox(sections, rowsAsked("claim:20"));
    expect(second.items.filter((i) => i.source === "claim")).toHaveLength(20);
    expect(second.sections[0]).toMatchObject({ count: 23, more: true });
    const all = pageInbox(sections, rowsAsked("claim:30"));
    expect(all.items.filter((i) => i.source === "claim")).toHaveLength(23);
    expect(all.sections[0].more).toBe(false);
  });

  it("?rows= names real queues only, never fewer than a page, never more than the cap", () => {
    expect(Array.from(rowsAsked("claim:20,nonsense:50,quest:3,vote:99999,cash:abc"))).toEqual([["claim", 20], ["quest", INBOX_PAGE], ["vote", INBOX_ROWS_MAX]]);
    for (const bad of [undefined, null, 5, ["claim:20"], ""]) expect(rowsAsked(bad).size).toBe(0);
  });

  it("UNKNOWN, NEVER ZERO: a queue that did not load has no number, and what its other read gave is a floor", () => {
    const paged = pageInbox([
      { source: "sera", state: "failed", items: [] },
      { source: "open", state: "failed", items: [row("open:o1")] },
      { source: "claim", state: "ok", items: [] },
      { source: "quest", state: "refused", items: [row("quest:hidden")] },
    ]);
    expect(paged.sections).toEqual([
      { source: "sera", state: "failed", count: null, atLeast: 0, blocked: 0, more: false },
      { source: "open", state: "failed", count: null, atLeast: 1, blocked: 0, more: false },
      { source: "claim", state: "ok", count: 0, atLeast: 0, blocked: 0, more: false },
      { source: "quest", state: "refused", count: 0, atLeast: 0, blocked: 0, more: false },
    ]);
    expect(paged.items.map((i) => i.key)).toEqual(["open:o1"]);
  });

  it("THE ONE COUNT: decisions waiting on you, with applications listed and never counted, blocked rows beside it", () => {
    const items = [
      row("vote:v1"),
      row("connector:c1"),
      // Sera's whole list is one row, so it is one decision to open, whatever it holds.
      row("sera:differences", { holds: 159 }),
      row("form:f1", { touchesPerson: true }),
      // A person's application, and a proposal from outside for a role: listed, never counted.
      row("application:a1", { touchesPerson: true }),
      row("application:a2", { touchesPerson: true }),
      row("open:o1", { touchesPerson: true }),
      // Blocked: it needs a hand before anyone can decide it, so it is beside the count.
      row("structure:d1", { blocked: { count: 1, reads: null, why: "That role no longer exists" } }),
    ];
    const sections = [
      { source: "vote" as const, state: "ok" as const },
      { source: "quest" as const, state: "failed" as const },
      { source: "mint" as const, state: "refused" as const },
    ];
    expect(decisionCounts(items, sections)).toEqual({ decisions: 4, applications: 3, applicationsYours: 3, blocked: 1, unknown: ["quest"] });
    expect(LISTED_NOT_COUNTED).toEqual(["application", "open"]);
    // Nothing waiting is a real zero, and a paged list carries the same count as the whole one.
    expect(decisionCounts([], [])).toEqual({ decisions: 0, applications: 0, applicationsYours: 0, blocked: 0, unknown: [] });
    const paged = pageInbox([{ source: "form", state: "ok", items: Array.from({ length: 23 }, (_, n) => row(`form:f${n}`)) }, { source: "application", state: "ok", items: [row("application:a1")] }]);
    expect(paged.items.filter((i) => i.source === "form")).toHaveLength(INBOX_PAGE);
    expect(paged.counts).toEqual({ decisions: 23, applications: 1, applicationsYours: 0, blocked: 0, unknown: [] });
  });

  it("BY DOOR: the one count split by the page each decision is made on, so a number on a door equals what that page lists", () => {
    const items = [
      row("claim:c1", { decideAt: "/review" }),
      row("quest:q1", { decideAt: "/review" }),
      // The search and the anchor are not the page: both of these are decided on /governance/work.
      row("approval:a1", { decideAt: "/governance/work#approvals" }),
      row("approval:a2", { decideAt: "/governance/work?x=1#approvals" }),
      row("form:f1", { decideAt: "/admin?tab=submissions" }),
      row("vote:v1", { decideAt: "/decisions/v1" }),
      // Neither an application nor a blocked row is a decision, on any door.
      row("application:p1", { decideAt: "/role-applications/p1" }),
      row("structure:d1", { decideAt: "/review", blocked: { count: 1, reads: null, why: "That role no longer exists" } }),
    ];
    const byDoor = decisionsByDoor(items);
    expect(byDoor).toEqual({ "/review": 2, "/governance/work": 2, "/admin": 1, "/decisions/v1": 1 });
    // Nothing twice and nothing left out: the doors add up to the one count.
    expect(Object.values(byDoor).reduce((a, b) => a + b, 0)).toBe(decisionCounts(items, []).decisions);
    expect(doorPath("/governance/work#approvals")).toBe("/governance/work");
    expect(decisionsByDoor([])).toEqual({});
    // A paged list carries the split of every decision, not only of the rows it sends.
    const paged = pageInbox([{ source: "claim", state: "ok", items: Array.from({ length: 23 }, (_, n) => row(`claim:c${n}`, { decideAt: "/review" })) }]);
    expect(paged.items).toHaveLength(INBOX_PAGE);
    expect(paged.byDoor).toEqual({ "/review": 23 });
  });

  it("forms: only those nobody has answered, named by the kind of form and its day, never by who sent it", () => {
    const items = fromForms([
      { id: "s1", type: "membership-request", name: "Ana Applicant", email: "ana@example.org", status: "new", submittedAt: "2026-11-20T10:00:00.000Z" },
      { id: "s2", type: "visit", name: "Ben Visitor", submittedAt: "2026-11-21T10:00:00.000Z" },
      { id: "s3", type: "visit", name: "Cy Done", status: "accepted" },
      { id: "s4", type: "visit", name: "Di Declined", status: "Declined" },
      { id: "s5", name: "No Type", status: "reviewing" },
    ]);
    expect(items.map((i) => [i.key, i.summary, i.filedAt])).toEqual([
      ["form:s1", "Membership request", "2026-11-20T10:00:00.000Z"],
      ["form:s2", "Visit", "2026-11-21T10:00:00.000Z"],
      ["form:s5", "Request", null],
    ]);
    expect(items.every((i) => i.source === "form" && i.touchesPerson && i.decideAt === "/admin?tab=submissions")).toBe(true);
    expect(JSON.stringify(items)).not.toMatch(/Ana|Ben|No Type|example\.org/);
    for (const bad of [null, 5, "x", {}, { submissions: [] }]) expect(fromForms(bad)).toEqual([]);
  });

  it("A QUEUE LONGER THAN ONE READ WILL SEND says so: no Show more that does nothing, and every row up to the cap can be reached", () => {
    const many = (n: number) => [{ source: "quest" as const, state: "ok" as const, items: Array.from({ length: n }, (_, k) => row(`quest:q${k}`)) }];
    // 238 quest ideas (QA, 28 Nov 2026): asked for all of them, all of them come, and nothing more is offered.
    const all = pageInbox(many(238), rowsAsked("quest:238"));
    expect(all.items).toHaveLength(238);
    expect(all.sections[0]).toEqual({ source: "quest", state: "ok", count: 238, atLeast: 238, blocked: 0, more: false });
    // Past the cap the answer says it is capped, and `more` is false: a press would bring nothing.
    const capped = pageInbox(many(INBOX_ROWS_MAX + 5), rowsAsked(`quest:${INBOX_ROWS_MAX + 500}`));
    expect(capped.items).toHaveLength(INBOX_ROWS_MAX);
    expect(capped.sections[0]).toMatchObject({ count: INBOX_ROWS_MAX + 5, more: false, capped: true });
    // Below the cap, more is still offered and nothing is marked capped.
    expect(pageInbox(many(INBOX_ROWS_MAX + 5)).sections[0]).toEqual({ source: "quest", state: "ok", count: INBOX_ROWS_MAX + 5, atLeast: INBOX_ROWS_MAX + 5, blocked: 0, more: true });
  });

  it("A QUEUE WHOSE OWN READ STOPPED AT ITS LIMIT counts what it holds, not what it sent (polish after train 148: 612 ideas counted 500)", () => {
    const sent = Array.from({ length: 500 }, (_, k) => row(`quest:q${k}`));
    const cut = [{ source: "quest" as const, state: "ok" as const, items: sent, unlisted: 112 }];
    // The number is the queue's true one; the rows that can ever be listed are the ones sent.
    const first = pageInbox(cut);
    expect(first.sections[0]).toEqual({ source: "quest", state: "ok", count: 612, atLeast: 500, blocked: 0, more: true });
    expect(first.waiting).toBe(612);
    expect(first.counts.decisions).toBe(612);
    // Asking for every row brings the 500 there are, and then the page is told the list stops: no Show more that does nothing.
    const all = pageInbox(cut, rowsAsked("quest:612"));
    expect(all.items).toHaveLength(500);
    expect(all.sections[0]).toMatchObject({ count: 612, atLeast: 500, more: false, capped: true });
    // Without the rows left out, the same queue is what it always was.
    expect(pageInbox([{ source: "quest", state: "ok", items: sent }]).sections[0]).toEqual({ source: "quest", state: "ok", count: 500, atLeast: 500, blocked: 0, more: true });
    // A queue that did not load has no number at all, whatever it was told it left out.
    expect(pageInbox([{ source: "quest", state: "failed", items: [], unlisted: 112 }]).sections[0]).toMatchObject({ count: null, atLeast: 0 });
    // The one count adds the rows left out, for a queue that is counted and for one that is listed and never counted.
    expect(decisionCounts(sent, cut)).toEqual({ decisions: 612, applications: 0, applicationsYours: 0, blocked: 0, unknown: [] });
    const apps = [row("application:a1")];
    // The waiting-on-me queue's held-back rows all wait on the reader; the listed row here is one they may only read.
    expect(decisionCounts(apps, [{ source: "application", state: "ok", unlisted: 4 }])).toEqual({ decisions: 0, applications: 5, applicationsYours: 4, blocked: 0, unknown: [] });
    expect(decisionCounts(sent, [{ source: "quest", state: "failed", unlisted: 112 }]).decisions).toBe(500);
    // QA #7: an admin with no seat reads the desk, and none of it waits on them; a blocked row waits on nobody yet.
    const desk = [row("open:o1"), row("open:o2"), row("open:o3", { touchesPerson: true }), row("open:o4", { touchesPerson: true, blocked: { count: 1, reads: null, why: "x" } })];
    expect(decisionCounts(desk, [])).toMatchObject({ applications: 4, applicationsYours: 1, decisions: 0 });
  });

  it("the review queue says how many it holds beyond the rows it sent, and an older answer says nothing is left out", () => {
    const body = (totals: unknown) => ({
      batches: [{ batchId: "eb_1", items: [{ id: "ep_1", kind: "role.proposed", payload: { name: "Water Steward" }, receivedAt: "2026-11-19T00:00:00.000Z" }] }],
      quests: [{ id: "qp_1", prose: { title: "Seed library" } }, { id: "qp_2", prose: { title: "Compost" } }],
      ...(totals === undefined ? {} : { totals }),
    });
    expect(unlistedFromReviewQueue(body({ proposals: 1, quests: 2 }))).toEqual({ intake: 0, quest: 0 });
    expect(unlistedFromReviewQueue(body({ proposals: 501, quests: 612 }))).toEqual({ intake: 500, quest: 610 });
    // A total below what was sent (a row decided between the two reads), a missing one and a nonsense one say nothing.
    expect(unlistedFromReviewQueue(body({ proposals: 0, quests: 1 }))).toEqual({ intake: 0, quest: 0 });
    for (const bad of [undefined, null, "x", { quests: "many" }, {}]) expect(unlistedFromReviewQueue(body(bad))).toEqual({ intake: 0, quest: 0 });
    for (const bad of [null, 5, "x"]) expect(unlistedFromReviewQueue(bad)).toEqual({ intake: 0, quest: 0 });
    // The route that feeds both queues names how to read it.
    const read = INBOX_READS.find((r) => r.path === "/api/review/queue");
    expect(read?.unlisted).toBe(unlistedFromReviewQueue);
  });

  it("Sera's one row is still found by the id of a batch her differences came in on", () => {
    const d = (key: string, batchId: string | null) => ({ key, lane: "decision", state: "theirsAhead", words: { sentence: `Sera says ${key}.` }, source: { editedAt: null }, batchId });
    const [sera] = fromSeraDifferences({ differences: [d("a", "eb_batch_one_long_id"), d("b", "eb_batch_one_long_id"), d("c", "eb_batch_two_long_id"), d("e", null)] });
    expect(sera.finds).toEqual(["eb_batch_one_long_id", "eb_batch_two_long_id"]);
    expect(findInInbox([sera], "eb_batch_two_long_id").map((i) => i.key)).toEqual([SERA_ROW_KEY]);
    expect(findInInbox([sera], "eb_batch_nine_long_id")).toEqual([]);
  });

  it("BLOCKED rows are counted per queue and in all, and come FIRST, so a page that says blocked shows them without a press", () => {
    const paged = pageInbox([
      { source: "structure", state: "ok", items: [row("structure:d1"), row("structure:d2", { blocked: { count: 2, reads: "Retire the Water Steward", why: "That role no longer exists" } })] },
    ]);
    expect(paged.sections[0]).toMatchObject({ count: 2, blocked: 1 });
    expect(paged.blocked).toBe(1);
    expect(paged.items.map((i) => i.key)).toEqual(["structure:d2", "structure:d1"]);
    // Twelve drafts, the blocked one listed last by its queue: it is still on the first page.
    const twelve = pageInbox([{ source: "structure", state: "ok", items: [...Array.from({ length: 11 }, (_, n) => row(`structure:ok${n}`)), row("structure:stuck", { blocked: { count: 1, reads: null, why: "That role no longer exists" } })] }]);
    expect(twelve.items).toHaveLength(INBOX_PAGE);
    expect(twelve.items[0].key).toBe("structure:stuck");
    // Blocked first, and inside each part the order holds: what lapses, then the oldest, then undated.
    expect(orderInbox([row("claim:new", { filedAt: "2026-11-25T00:00:00.000Z" }), row("agent:lapses", { lapsesAt: "2026-11-28T00:00:00.000Z" }), row("structure:stuck", { blocked: { count: 1, reads: null, why: "x" } })]).map((i) => i.key)).toEqual(["structure:stuck", "agent:lapses", "claim:new"]);
  });

  it("finds a batch by its code, one change by its code, and nothing for a code it does not hold", () => {
    const items = fromConnector(connector);
    expect(findInInbox(items, "B-71").map((i) => i.code)).toEqual(["B-71.1", "B-71.2"]);
    expect(findInInbox(items, "b71.2").map((i) => i.code)).toEqual(["B-71.2"]);
    expect(findInInbox(items, "B-99")).toEqual([]);
    expect(findInInbox(items, "")).toEqual([]);
    expect(searchedCode("b 71")).toBe("B-71");
    expect(searchedCode("water")).toBeNull();
  });
});

// ── Every queue a person decides from (lane 4a's completeness pass) ─────────

import {
  fromAssistantDrafts,
  fromBallots,
  fromCashOwed,
  fromChangeRequests,
  fromCycles,
  fromErasure,
  fromFeedback,
  fromHandoffs,
  fromHands,
  fromLetters,
  fromMintRequests,
  fromMoonQueue,
  fromOpenProposalDesk,
  fromOwedPostings,
  fromPlanting,
  fromSuggestions,
  fromVouches,
  fromWaitingOnMe,
  INBOX_ORDER,
  INBOX_READS,
  INBOX_SOURCES,
} from "./reviewInbox";

const keys = (items: { key: string }[]) => items.map((i) => i.key);

describe("every queue a person decides from", () => {
  it("reads every source from at least one route, and draws every source in one place on the page", () => {
    const read = new Set(INBOX_READS.flatMap((r) => r.sources));
    expect([...INBOX_SOURCES].filter((s) => !read.has(s))).toEqual([]);
    expect([...INBOX_ORDER].sort()).toEqual([...INBOX_SOURCES].sort());
    expect(new Set(INBOX_ORDER).size).toBe(INBOX_ORDER.length);
    // Each route is read once.
    expect(new Set(INBOX_READS.map((r) => r.path)).size).toBe(INBOX_READS.length);
  });

  it("every reader answers a body of the wrong shape with nothing, never a crash", () => {
    for (const r of INBOX_READS) {
      for (const bad of [null, 0, "x", [], {}, { rows: "no", items: 3 }]) expect(r.read(bad), r.path).toEqual([]);
    }
  });

  it("waiting-on-me: applications, consent rounds, open proposals, drafts, done work and tensions, each with its own door; applicants are never named", () => {
    const items = fromWaitingOnMe({
      applications: [{ id: "ap1", href: "/role-applications/ap1", seats: ["Water Steward"], circles: ["Water"], applicant: "Ana", appliedOn: "2026-11-20" }],
      toConsent: [{ proposalId: "rp1", applicationId: "ap2", href: "/role-applications/ap2", roles: ["Seed Keeper"], circle: "Garden", applicant: "Ben", closesOn: "2026-11-28" }],
      openProposals: [{ id: "op1", href: "/open-proposals/op1", roles: ["Builder"], circles: [], proposer: "Cy", ask: "adopt", closesOn: null, confirmedOn: "2026-11-19" }],
      drafts: [{ id: "d1", title: "A new circle", circles: 1, seats: 2, href: "/review/structure/b1" }],
      toAccept: [{ entryId: 7, text: "Mend the fence", role: "Builder", circle: null, doneOn: "2026-11-21" }],
      raisedWithYou: [{ id: "t1", roleId: "r1", role: "Builder", circle: "Garden", text: "The tools are missing", status: "open", raisedOn: "2026-11-22", overdue: false }],
    });
    expect(items.map((i) => [i.key, i.decideAt])).toEqual([
      ["application:ap1", "/role-applications/ap1"],
      ["consent:rp1", "/role-applications/ap2"],
      ["open:op1", "/open-proposals/op1"],
      ["structure:d1", "/governance/decisions/drafts/d1"],
      ["task:7", "/profile"],
      ["tension:t1", "/profile"],
    ]);
    const words = JSON.stringify(items);
    for (const name of ["Ana", "Ben", "Cy"]) expect(words).not.toContain(name);
    expect(items.filter((i) => i.touchesPerson).map((i) => i.source)).toEqual(["application", "consent", "open"]);
  });

  it("ballots: only a running vote this person may cast and has not", () => {
    const items = fromBallots([
      { id: "b1", subjectType: "power_return", title: "Give back the dial power", status: "running", myWeight: 1, myVote: null, opensAt: "2026-11-20T00:00:00.000Z" },
      { id: "b2", subjectType: "mechanics", title: "Already voted", status: "running", myWeight: 1, myVote: "yes" },
      { id: "b3", subjectType: "mechanics", title: "Not mine to vote", status: "running", myWeight: null, myVote: null },
      { id: "b4", subjectType: "mechanics", title: "Closed", status: "carried", myWeight: 1, myVote: null },
    ]);
    expect(items.map((i) => [i.key, i.kind, i.decideAt])).toEqual([["vote:b1", "power_return", "/decisions/b1"]]);
  });

  it("moon recaps: only those still waiting on a stage, named by role and never by amount", () => {
    const items = fromMoonQueue({ rows: [
      { recapId: "m1", name: "Ana", waitingOn: "work", roles: [{ roleId: "r1", name: "Water Steward", itemCount: 3 }], invoice: { total: 900 } },
      { recapId: "m2", name: "Ben", waitingOn: null, roles: [] },
    ] });
    expect(items.map((i) => [i.key, i.summary])).toEqual([["recap:m1", "A moon recap for Water Steward"]]);
    expect(JSON.stringify(items)).not.toContain("900");
  });

  it("change requests: those open for review or a vote, the reader's own left out", () => {
    expect(keys(fromChangeRequests({ open: [{ id: "c1", title: "Shorter quiet hours", state: "review" }, { id: "c2", title: "Mine", yours: true }] }))).toEqual(["change:c1"]);
  });

  it("suggested edits, raised hands, handoffs: only what is open and this reader's to act on", () => {
    expect(keys(fromSuggestions({ suggestions: [{ id: "s1", controlLabel: "Quiet hours", status: "open" }, { id: "s2", controlLabel: "Done", status: "accepted" }] }))).toEqual(["suggestion:s1"]);
    expect(keys(fromHands({ hands: [{ id: "h1", powerLabel: "Turn the dials", youMayPut: true }, { id: "h2", powerLabel: "Not mine", youMayPut: false }] }))).toEqual(["hand:h1"]);
    expect(keys(fromHandoffs({ waiting: [{ id: "w1", title: "Water the beds", sentOn: "2026-11-23" }] }))).toEqual(["handoff:w1"]);
  });

  it("the money desks: cash owed, postings owed, pending mint requests, cycles to settle, by title and never by amount", () => {
    const items = [
      ...fromCashOwed({ unpaid: [{ id: "co1", workTitle: "Fence repair", amountMinor: 50000, currency: "CRC", owedAt: "2026-11-20" }], paid: [{ id: "co2" }] }),
      ...fromOwedPostings([{ key: "k1", claimId: "c1", questTitle: "Mend the fence", units: 30, createdAt: "2026-11-21" }]),
      ...fromMintRequests({ requests: [{ id: "mr1", reason: "Founders' seed", amount: 1000, status: "pending" }, { id: "mr2", status: "approved" }] }),
      ...fromCycles({ due: [{ id: "cy1", label: "Moon of November" }], pool: { size: 100 } }),
    ];
    expect(keys(items)).toEqual(["cash:co1", "owed:k1", "mint:mr1", "cycle:cy1"]);
    // Each opens where it is decided: the grant at the Treasury's mint desk (the second signature asks token.mint),
    // the cycle on Cycle close. `/admin/mint` holds no grant and bare `/admin` opens Home.
    expect(items.find((i) => i.key === "mint:mr1")?.decideAt).toBe("/governance/treasury#mint");
    expect(items.find((i) => i.key === "cycle:cy1")?.decideAt).toBe("/admin?tab=cycles");
    const words = JSON.stringify(items);
    for (const amount of ["50000", "1000", "\"units\""]) expect(words).not.toContain(amount);
  });

  it("the admin desks: co-signs, letters (by subject), the assistant's drafts, unread feedback, the intake's open proposals", () => {
    expect(keys(fromPlanting({ waiting: [{ id: "p1", title: "Payments key", requestedAt: Date.parse("2026-11-20T00:00:00Z") }] }))).toEqual(["cosign:p1"]);
    // A planter is never asked to co-sign their own key; somebody else is.
    const two = { me: "u-ada", waiting: [{ id: "p1", title: "Payments key", requestedBy: "u-ada" }, { id: "p2", title: "Mail key", requestedBy: "u-ben" }] };
    expect(keys(fromPlanting(two))).toEqual(["cosign:p2"]);
    expect(keys(fromPlanting({ ...two, me: "u-cal" }))).toEqual(["cosign:p1", "cosign:p2"]);
    const letters = fromLetters({ letters: [{ id: "l1", kind: "welcome", subject: "Your application", body: "Dear Ana", applicationRef: "ap1", to: { email: "ana@example.test", name: "Ana" } }] });
    expect(keys(letters)).toEqual(["letter:l1"]);
    expect(JSON.stringify(letters)).not.toMatch(/Ana|example\.test/);
    expect(letters[0].touchesPerson).toBe(true);
    expect(keys(fromAssistantDrafts({ drafts: [{ id: "ad1", kind: "role", rationale: "A role the meetings keep naming", proposedAt: "2026-11-18" }] }))).toEqual(["assistant:ad1"]);
    expect(keys(fromFeedback({ items: [{ id: 3, title: "The map is slow", status: "new" }, { id: 4, title: "Read", status: "seen" }] }))).toEqual(["feedback:3"]);
    // The fix desk (docs/FIX_DESK_SPEC.md 7): a report that came back, and one whose reporter answered the desk, wait too.
    const fixDesk = fromFeedback({
      items: [
        { id: 10, title: "Unread", status: "new", notes: [] },
        { id: 11, title: "Reopened", status: "planned", work_state: "reopened" },
        { id: 12, title: "Given up", status: "planned", work_state: "gave_up" },
        { id: 19, title: "Given up by a builder", status: "seen", work_state: "gave_up", notes: [{ authorKind: "builder" }] },
        { id: 13, title: "Being built", status: "planned", work_state: "queued" },
        { id: 14, title: "Answered", status: "seen", notes: [{ authorKind: "desk" }, { authorKind: "reporter" }] },
        { id: 15, title: "Asked, no answer yet", status: "seen", notes: [{ authorKind: "reporter" }, { authorKind: "desk" }] },
        { id: 16, title: "Answered while built", status: "planned", work_state: "claimed", notes: [{ authorKind: "reporter" }] },
        { id: 17, title: "Thanks on a live fix", status: "done", work_state: "live", notes: [{ authorKind: "reporter" }] },
        { id: 18, title: "Pushback on a decline", status: "declined", notes: [{ authorKind: "reporter" }] },
        // 7c: a live fix whose page's errors rose waits for a person; once Seen empties the note, it does not.
        { id: 20, title: "Errors rose after it went live", status: "done", work_state: "live", watch_note: '{"v":1,"page":"/roles","before":2,"after":9}' },
        { id: 21, title: "Seen", status: "done", work_state: "live", watch_note: null },
      ],
    });
    expect(keys(fixDesk)).toEqual(["feedback:10", "feedback:11", "feedback:12", "feedback:19", "feedback:14", "feedback:16", "feedback:20"]);
    const desk = fromOpenProposalDesk({ proposals: [{ id: "op1", roles: ["Builder"], name: "Cy", email: "cy@example.test", stage: { key: "consent" } }] });
    expect(keys(desk)).toEqual(["open:op1"]);
    expect(JSON.stringify(desk)).not.toMatch(/Cy|example\.test/);
  });

  it("vouches: only when this reader may vouch, and never their own place; erasures: one line with the count", () => {
    expect(keys(fromVouches({ mayVouch: true, pins: [{ id: "pin1", title: "Old spring", mine: false }, { id: "pin2", mine: true }] }))).toEqual(["vouch:pin1"]);
    expect(fromVouches({ mayVouch: false, pins: [{ id: "pin1", mine: false }] })).toEqual([]);
    expect(fromErasure({ local: { count: 2, oldestSince: "2026-11-01" } }).map((i) => i.summary)).toEqual(["2 erasures wait to be retried"]);
    expect(fromErasure({ local: { count: 0 } })).toEqual([]);
  });
});

describe("every Open door leads somewhere", () => {
  it("each door a reader writes is a route the app draws, and a door a queue hands back is kept only inside the app", async () => {
    const { readFileSync } = await import("node:fs");
    const app = readFileSync("client/src/App.tsx", "utf8");
    const routes = [...app.matchAll(/<Route path="([^"]+)"/g)].map((m) => new RegExp(`^${m[1].replace(/:[A-Za-z]+/g, "[^/]+")}$`));
    const src = readFileSync("shared/reviewInbox.ts", "utf8");
    const doors = [...src.matchAll(/decideAt: (?:inApp\([^)]*\) \?\? )?[`"]([^`"]+)[`"]/g)].map((m) => m[1].replace(/\$\{[^}]*\}/g, "x"));
    expect(doors.length).toBeGreaterThan(20);
    for (const d of doors) expect(routes.some((r) => r.test(d.split(/[?#]/)[0])), d).toBe(true);
    const handed = fromWaitingOnMe({ applications: [
      { id: "a", href: "https://elsewhere.test/x" }, { id: "b", href: "//elsewhere.test" }, { id: "c", href: "/role-applications/c" },
    ] });
    expect(handed.map((i) => i.decideAt)).toEqual(["/role-applications/a", "/role-applications/b", "/role-applications/c"]);
  });
});

describe("no row opens bare /admin (polish after train 148, D2)", () => {
  it("the five kinds that did now open the page that decides them, and a suggested edit says no page does", async () => {
    const { ADMIN_TABS } = await import("./adminTabs");
    const tab = (door: string) => new URLSearchParams(door.split("?")[1] ?? "").get("tab");
    const cycles = fromCycles({ due: [{ id: "c1", label: "Moon 4" }] });
    const letters = fromLetters({ letters: [{ id: "l1", subject: "A letter", createdAt: "2026-11-20T00:00:00.000Z" }] });
    const drafts = fromAssistantDrafts({ drafts: [{ id: "d1", kind: "page", rationale: "A draft", proposedAt: "2026-11-20T00:00:00.000Z" }] });
    const feedback = fromFeedback({ items: [{ id: 1, kind: "idea", title: "An idea", status: "new", created_at: "2026-11-20T00:00:00.000Z" }] });
    const suggestions = fromSuggestions({ suggestions: [{ id: "g1", control: "budget_lines", controlLabel: "Budget lines", status: "open", suggestedAt: "2026-11-20T00:00:00.000Z" }] });
    expect([cycles, letters, drafts, feedback].map((r) => r.map((i) => i.decideAt))).toEqual([["/admin?tab=cycles"], ["/admin?tab=players&agent=letters"], ["/admin?tab=drafts"], ["/admin?tab=feedback"]]);
    // Each tab is a real Admin tab, so the door lands on a page that has something to press.
    for (const door of [...cycles, ...letters, ...drafts, ...feedback].map((i) => i.decideAt)) expect(ADMIN_TABS.some((t) => t.key === tab(door)), door).toBe(true);
    // A suggested edit has no deciding page yet: its row is on the list, with no door, and says nothing leads anywhere.
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({ noDoor: true, decideAt: "/admin/review" });
    // Every other row that a reader writes keeps no door-less flag.
    for (const i of [...cycles, ...letters, ...drafts, ...feedback]) expect(i.noDoor, i.key).toBeUndefined();
  });

  it("no door a reader writes is the bare /admin, which lands on Home with nothing to press", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("shared/reviewInbox.ts", "utf8");
    const doors = [...src.matchAll(/decideAt: (?:inApp\([^)]*\) \?\? )?[`"]([^`"]+)[`"]/g)].map((m) => m[1]);
    expect(doors.length).toBeGreaterThan(20);
    expect(doors.filter((d) => /^\/admin\/?$/.test(d))).toEqual([]);
  });
});

describe("find by code takes every shape a code is written in", () => {
  const base = { source: "connector" as const, kind: "page_content", summary: "x", filedAt: null, decideAt: "/admin/proposals", touchesPerson: false };
  const items = [
    { ...base, key: "connector:pc_long_change_id_1", code: "B-71.1", batch: { key: "batch:pcb_long_batch_id", code: "B-71", title: null } },
    { ...base, key: "connector:pc_long_change_id_2", code: "B-71.2", batch: { key: "batch:pcb_long_batch_id", code: "B-71", title: null } },
    { ...base, key: "connector:pc_other", code: "B-710.1", batch: { key: "batch:pcb_other", code: "B-710", title: null } },
    { ...base, source: "agent" as const, key: "agent:seating:ap_seating_123456", code: null, batch: null },
    { ...base, source: "vote" as const, key: "vote:ballot_abcdef99", code: null, batch: null },
    { ...base, source: "feedback" as const, key: "feedback:3", code: null, batch: null },
  ] as unknown as InboxItem[];
  const found = (q: string) => findInInbox(items, q).map((i) => i.key.split(":").pop());

  it("a batch code in any case or spacing brings every change in it, and only it", () => {
    for (const q of ["B-71", "b-71", "B71", "b 71", " B-071 "]) expect(found(q), q).toEqual(["pc_long_change_id_1", "pc_long_change_id_2"]);
  });
  it("a change code brings that one change", () => {
    for (const q of ["B-71.2", "b71.2", "B-71 . 2"]) expect(found(q), q).toEqual(["pc_long_change_id_2"]);
    expect(found("B-71.9")).toEqual([]);
  });
  it("a long id, whole or from its first six characters, finds any queue's item, including one whose key names its kind", () => {
    expect(found("ap_seating_123456")).toEqual(["ap_seating_123456"]);
    expect(found("ap_sea")).toEqual(["ap_seating_123456"]);
    expect(found("BALLOT_abc")).toEqual(["ballot_abcdef99"]);
    expect(found("pcb_long")).toEqual(["pc_long_change_id_1", "pc_long_change_id_2"]);
    expect(found("3")).toEqual(["3"]);
  });
  it("a short fragment of an id finds nothing, so a guess cannot sweep the list", () => {
    expect(found("ap_")).toEqual([]);
    expect(found("ballo")).toEqual([]);
    expect(searchedCode("b 71")).toBe("B-71");
    expect(searchedCode("ballot")).toBeNull();
  });
});

describe("the routes the inbox reads are the queues' own", () => {
  it("names the three queues whose path lives in a constant by that constant's value, so a moved route fails here", async () => {
    const { WAITING_URL } = await import("./waitingOnYou");
    const { MOON_ROUTES } = await import("./moonRecap");
    const { HANDOFFS_WAITING_URL } = await import("./roleTaskHandoff");
    const paths = INBOX_READS.map((r) => r.path);
    for (const p of [WAITING_URL, MOON_ROUTES.queue, HANDOFFS_WAITING_URL]) expect(paths).toContain(p);
  });
});

describe("org chart drafts (lane 4c: the lead could not find where to publish)", () => {
  it("lists every open draft from the admin's own read, by title, with a door to the draft's own page", async () => {
    const { fromOrgDrafts } = await import("./reviewInbox");
    const items = fromOrgDrafts([
      { id: "d1", status: "open", title: "Add a Seed Keeper role", changes: [{ id: "c1" }] },
      { id: "d2", status: "open", title: "", changes: [{ id: "c2" }, { id: "c3" }] },
      { id: "d3", status: "published", title: "Done" },
    ]);
    expect(items.map((i) => [i.key, i.source, i.summary, i.decideAt])).toEqual([
      ["structure:d1", "structure", "Add a Seed Keeper role", "/governance/decisions/drafts/d1"],
      ["structure:d2", "structure", "An org chart draft with 2 changes", "/governance/decisions/drafts/d2"],
    ]);
  });
});

describe("the feedback queue's rows beyond the 300 its list sends", () => {
  const item = (id: string, status: string) => ({ id, kind: "bug", title: `Report ${id}`, status, created_at: "2026-11-27T00:00:00.000Z" });
  const body = (totals: unknown, items = [item("a", "new"), item("b", "seen")]) => ({ items, ...(totals === undefined ? {} : { totals }) });

  it("says how many unread wait beyond the unread rows it sent", () => {
    // Two sent, one of them unread; the table holds 611 unread, so 610 are not in the list.
    expect(unlistedFromFeedback(body({ all: 1204, waiting: 611 }))).toEqual({ feedback: 610 });
    expect(unlistedFromFeedback(body({ all: 2, waiting: 1 }))).toEqual({ feedback: 0 });
  });

  it("takes only the unread rows sent from the unread total, never a reopened report the list also holds", () => {
    // Three listed (one unread, one reopened, one answered); the table holds 5 unread, so 4 unread are beyond the list.
    const reopened = { ...item("c", "planned"), work_state: "reopened" };
    const answered = { ...item("d", "seen"), notes: [{ authorKind: "reporter" }] };
    expect(unlistedFromFeedback(body({ all: 40, waiting: 5 }, [item("a", "new"), reopened, answered]))).toEqual({ feedback: 4 });
  });

  it("says nothing is left out for a total below what was sent, a missing one and a nonsense one", () => {
    expect(unlistedFromFeedback(body({ all: 2, waiting: 0 }))).toEqual({ feedback: 0 });
    for (const bad of [undefined, null, "x", {}, { waiting: "many" }, { waiting: Number.NaN }]) expect(unlistedFromFeedback(body(bad))).toEqual({ feedback: 0 });
    for (const bad of [null, 5, "x"]) expect(unlistedFromFeedback(bad)).toEqual({ feedback: 0 });
  });

  it("the feedback read names how to count it", () => {
    expect(unlistedFromFeedback).toBeTypeOf("function");
    expect(INBOX_READS.find((r) => r.path === "/api/admin/feedback")?.unlisted).toBe(unlistedFromFeedback);
  });
});

describe("the Gate's lantern (QA P4-1): lit only by a row that waits on the person", () => {
  it("P4-1: an admin who may SEE the desk, with nothing in waiting-on-me, lights nothing; a desk row waiting-on-me also lists lights the Gate", async () => {
    const { fromOpenProposalDesk, fromWaitingOnMe } = await import("./reviewInbox");
    const { listedSources } = await import("./gardenInboxPlaces");
    const desk = fromOpenProposalDesk({ proposals: [{ id: "p1", roles: ["Ops"], confirmedAt: "2026-11-20T00:00:00Z" }] });
    const seenOnly = mergeSections([
      { source: "open", state: "ok", items: [...fromWaitingOnMe({ openProposals: [] }), ...desk] },
    ]);
    expect(listedSources(seenOnly)).toEqual([]);
    // The same proposal from both reads, in either order, waits on the person.
    for (const items of [[...desk, ...fromWaitingOnMe({ openProposals: [{ id: "p1" }] })], [...fromWaitingOnMe({ openProposals: [{ id: "p1" }] }), ...desk]]) {
      expect(listedSources(mergeSections([{ source: "open", state: "ok", items }]))).toEqual(["open"]);
    }
  });
});
