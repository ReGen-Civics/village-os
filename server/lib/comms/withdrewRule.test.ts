/**
 * THE `withdrew` STOP (server/lib/comms/conditions.ts), without a database: a missing answer ends a journey at a gathering that takes
 * answers, and leaves it alone at one that is being removed. The pool answers from a small record and keeps what it was asked.
 * eventEmails.db.test.ts holds the letter itself, on the real schema.
 */
import type { Pool } from "mysql2/promise";
import { describe, expect, it } from "vitest";
import { answerConditions, type ConditionContext } from "./conditions";

const asked: string[] = [];
const withdrew = async (answer: string | null, status: string | null, found = true) => {
  asked.length = 0;
  const pool = {
    query: async (sql: string) => {
      asked.push(sql);
      if (sql.startsWith("SELECT status FROM event_rsvps")) return [answer ? [{ status: answer }] : []];
      if (sql.startsWith("SELECT id FROM events")) return [status && sql.includes(`'${status}'`) ? [{ id: "ev-1" }] : []];
      throw new Error(`an unexpected read: ${sql}`);
    },
  } as unknown as Pool;
  const ctx = { getPool: () => pool, facts: { event: { eventId: "ev-1", occurrenceKey: "", found }, personKey: "una" } } as unknown as ConditionContext;
  return (await answerConditions(["withdrew"], ctx)).withdrew;
};

describe("withdrew", () => {
  it("holds when the answer is gone, or another one, at a gathering that takes answers", async () => {
    for (const status of ["scheduled", "postponed"]) for (const answer of [null, "maybe", "declined"]) expect(await withdrew(answer, status), `${answer} ${status}`).toBe(true);
  });

  it("does not hold for somebody who is going, and the gathering is not asked about", async () => {
    expect(await withdrew("going", "scheduled")).toBe(false);
    expect(asked).toHaveLength(1);
  });

  it("cannot tell while the gathering is closed for its removal, or once it is gone, so the journey carries on", async () => {
    expect(await withdrew(null, "draft")).toBeNull();
    expect(await withdrew(null, null)).toBeNull();
    // The answer first, and then the gathering: the removal closes before it drops the answers.
    expect(asked.map((s) => s.slice(0, 30))).toEqual(["SELECT status FROM event_rsvps", "SELECT id FROM events WHERE id"]);
    expect(await withdrew(null, "scheduled", false)).toBeNull();
  });
});
