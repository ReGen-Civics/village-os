/**
 * The `gratitude-nudge` job, through its real registration: it nudges only
 * while a send would be taken. Before the Game starts `sendGratitude` refuses
 * every send (`issuanceRefusal`), and the job asks the same question.
 *
 * Pure: the pool answers the one `app_config` row the question reads.
 */
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jobs = vi.hoisted(() => new Map<string, () => Promise<string | void>>());
vi.mock("../lib/scheduler", () => ({
  registerJob: (name: string, _everyMs: number, fn: () => Promise<string | void>) => void jobs.set(name, fn),
}));

import { cycleWindow } from "../lib/economy";
import { presenceTest } from "../lib/memberPresence";
import { GRATITUDE_NUDGE_JOB, register } from "./gratitudeNudge";

describe("the gratitude-nudge job", () => {
  let started = false;
  const told: string[] = [];

  beforeEach(() => {
    started = false;
    told.length = 0;
    // One day before the cycle closes, inside the three-day lead.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(cycleWindow(new Date()).endsAt.getTime() - 86_400_000));
    const pool = {
      query: async (sql: string) => {
        if (!sql.includes("app_config")) return [[]];
        return [started ? [{ value: JSON.stringify({ startedAt: "2026-01-01T00:00:00.000Z" }) }] : []];
      },
    };
    register(express(), {
      getPool: () => pool,
      authedUser: async () => null,
      members: { all: async () => [{ id: "u-ana", passwordHash: "h" }], byId: async () => null },
      notifyDeps: { isPresent: presenceTest("gratitude-nudge-route-test") },
      notify: async (n: { userId: string }) => {
        told.push(n.userId);
        return { fresh: true };
      },
      remainingFor: async () => 40,
    } as any);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells nobody before the Game has started, and says why", async () => {
    const line = await jobs.get(GRATITUDE_NUDGE_JOB)!();
    expect(told).toEqual([]);
    expect(line).toContain("waiting for the Game to start");
  });

  it("nudges in the same cycle once the Game has started", async () => {
    await jobs.get(GRATITUDE_NUDGE_JOB)!();
    started = true;
    const line = await jobs.get(GRATITUDE_NUDGE_JOB)!();
    expect(told).toEqual(["u-ana"]);
    expect(line).toContain("1 of 1 nudged");
  });
});
