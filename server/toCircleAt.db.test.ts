/**
 * THE GATE'S COUNTS AND ITS CHIPS AGREE ON WHEN A PROPOSAL WENT TO THE CIRCLE (the admin phone pass, 7 Dec 2026). The
 * "Right now" counts read the role measures (`applicationFacts`, server/repos/roleMeasures.ts) and a card's chip reads its
 * stage facts (`stageFactsOf`, server/repos/applicationReview.ts). Both now call one rule (shared/applicationStageTiming.ts
 * `toCircleAtOf`); this holds them to it on a real schema, for a proposal sent to the circle and for ones not sent.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { applicationFacts } from "./repos/roleMeasures";
import { stageFactsOf } from "./repos/applicationReview";

const configured = testDbConfigured();
if (!configured) console.warn("[toCircleAt.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const at = (minute: number) => `2026-11-20 10:${String(minute).padStart(2, "0")}:00.000`;
const msOf = (minute: number) => Date.parse(`2026-11-20T10:${String(minute).padStart(2, "0")}:00.000Z`);

describe.skipIf(!configured)("the counts and the chips place a proposal at the circle by one rule", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  const step = (ref: string, kind: string, minute: number) =>
    pool.query("INSERT INTO application_steps (application_ref, kind, subject, stamped_at, detail_json) VALUES (?, ?, '', ?, '{}')", [ref, kind, at(minute)]); // module-review-ok: fixture rows on the scratch schema
  const talk = (ref: string, scoredMinute: number) =>
    pool.query("INSERT INTO application_interviews (application_ref, position, interviewer_role_id, is_final, state, opened_at, scored_at) VALUES (?, 1, 'r-test', 1, 'scored', ?, ?)", [ref, at(scoredMinute - 1), at(scoredMinute)]); // module-review-ok: fixture rows

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    await pool.query("SET time_zone = '+00:00'"); // module-review-ok: the scratch session reads its stamps in UTC
    // Sent to the circle: the send's time, on both.
    await step("op-sent", "confirmed", 1);
    await talk("op-sent", 3);
    await step("op-sent", "scores_in", 4);
    await step("op-sent", "consent", 5);
    await step("op-sent", "to_circle", 7);
    // Not sent, a conversation written up and its consent round open: the round stands in, on both.
    await step("op-round", "confirmed", 1);
    await talk("op-round", 3);
    await step("op-round", "scores_in", 4);
    await step("op-round", "consent", 6);
    // Not sent and no conversation at all: the round is no step, so not at the circle, on both. The counts once said yes.
    await step("op-none", "confirmed", 1);
    await step("op-none", "scores_in", 2);
    await step("op-none", "consent", 2);
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop?.();
  });

  it("gives the same moment from the counts' facts and the chip's facts, sent and not sent", async () => {
    const counts = await applicationFacts(pool as any);
    // applicationFacts carries no ref, so match each by its confirmation (all confirmed together) and its own send.
    const countsAt = counts.map((f) => f.toCircleAt ?? null).sort((a, b) => (a ?? -1) - (b ?? -1));
    const chips = await Promise.all(["op-none", "op-round", "op-sent"].map(async (ref) => (await stageFactsOf(pool as any, ref))?.toCircleAt ?? null));
    expect(chips).toEqual([null, msOf(6), msOf(7)]);
    expect(countsAt).toEqual([null, msOf(6), msOf(7)]);
  });
});
