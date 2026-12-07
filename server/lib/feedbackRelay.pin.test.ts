/**
 * THE RELAY DOES NOT CHANGE (docs/FIX_DESK_SPEC.md section 4.1; docs/FEEDBACK_HUB_CONTRACT.md).
 *
 * The fix desk adds the page's state, the guide's answers, a read-back, the desk's notes, a lane, a work order and a
 * promise about the picture to every report. None of it may travel to the hub: the relay sends the words of a report
 * and nothing else. So this pins the relayed item's keys to exactly the list the contract names, and the columns the
 * relay reads to exactly the ones it needs, with a pool that offers every column the table now has.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: unknown[] = [];
vi.mock("./toolcheck", () => ({
  guardedFetchJson: vi.fn(async (_url: string, _ms: number, init: { body: unknown }) => {
    sent.push(init.body);
    return {};
  }),
}));

import { relayFeedback } from "./feedback";

/** Today's relayed item, as the contract states it. */
const RELAYED_KEYS = ["localId", "kind", "title", "detail", "pageUrl", "fingerprint", "createdAt"];
/** The columns the relay reads. */
const RELAY_COLUMNS = ["id", "kind", "title", "detail", "page_url", "fingerprint", "created_at"];

/** Every column feedback_items has after the fix desk's migration, each holding something a leak would show. */
const FULL_ROW: Record<string, unknown> = {
  id: "fb-1",
  kind: "bug",
  title: "The wall is blank",
  detail: "The gratitude wall shows nothing after a week.",
  page_url: "https://village.example/wall",
  submitted_by: "m-ana",
  fingerprint: "f".repeat(40),
  status: "new",
  relayed_at: null,
  created_at: new Date("2026-12-04T10:00:00.000Z"),
  may_relay: 1,
  screenshot_file: "feedbackshot-1764100000000-aaaa1111.webp",
  context_json: "{\"v\":1,\"path\":\"/wall\"}",
  understood: "The wall shows nothing.",
  answers_json: "[{\"q\":\"Which week?\",\"a\":\"This one\"}]",
  duplicate_of: "fb-0",
  judge_lane: "green",
  judge_note: "One page, words pin it down.",
  judged_at: new Date(),
  accepted_how: "person",
  accepted_by: "m-founder",
  accepted_at: new Date(),
  work_state: "queued",
  work_ref: "1234",
  work_brief: "Fix the blank wall.",
  reporter_verdict: "fixed",
  picture_to_builders: 1,
};

let selectSql = "";
const pool = {
  async query(sql: string) {
    if (sql.startsWith("SELECT")) {
      selectSql = sql;
      return [[FULL_ROW]];
    }
    return [{ affectedRows: 1 }];
  },
};

beforeEach(() => {
  sent.length = 0;
  selectSql = "";
});

/** The relay's own SELECT list, read off the statement it sends. */
function selectedColumns(sql: string): string[] {
  const m = /^SELECT\s+(.+?)\s+FROM\s+feedback_items/i.exec(sql);
  return m ? m[1].split(",").map((c) => c.trim().replace(/`/g, "")) : [];
}

/** The pin itself, so the control below can run it against a payload that leaks. */
function pinRelayedItem(item: Record<string, unknown>): void {
  expect(Object.keys(item)).toEqual(RELAYED_KEYS);
}

describe("the relayed item is exactly today's", () => {
  it("sends these keys, and nothing the fix desk added", async () => {
    const r = await relayFeedback(pool as never, "https://hub.example/ingest", { instanceId: "i-1", version: "1.4.46", build: "dev", name: "Hollow Oak" });
    expect(r.sent).toBe(1);
    const payload = sent[0] as { instance: unknown; items: Record<string, unknown>[] };
    expect(Object.keys(payload)).toEqual(["instance", "items"]);
    pinRelayedItem(payload.items[0]);
    const text = JSON.stringify(payload);
    for (const leak of ["m-ana", "m-founder", "feedbackshot", "Which week", "The wall shows nothing.", "Fix the blank wall", "fb-0", "queued"]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it("reads only the columns it needs", async () => {
    await relayFeedback(pool as never, "https://hub.example/ingest", { instanceId: "i-1", version: "1.4.46", build: "dev", name: "Hollow Oak" });
    expect(selectedColumns(selectSql)).toEqual(RELAY_COLUMNS);
  });

  it("CONTROL: the pin fails on an item that carries one more key", () => {
    const leaking = { localId: "fb-1", kind: "bug", title: "t", detail: "d", pageUrl: null, fingerprint: "f", createdAt: "x", context: { path: "/wall" } };
    expect(() => pinRelayedItem(leaking)).toThrow();
  });
});
