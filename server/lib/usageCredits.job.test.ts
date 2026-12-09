/** The hourly usage-credit expiry job reads its dial at every run, and does nothing while the dial is off. */
import { describe, expect, it, vi } from "vitest";

const dial = { on: false };
vi.mock("./variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("./variables")>();
  return { ...real, boolVar: (key: string) => (key === "ledger.usage_expiry_on" ? dial.on : real.boolVar(key)) };
});

import { registerUsageCreditExpiry } from "./usageCredits";

describe("the usage-credit expiry job", () => {
  it("registers hourly, and touches no pool while ledger.usage_expiry_on is off", async () => {
    const jobs: Array<{ name: string; everyMs: number; fn: () => Promise<string | void> }> = [];
    const getPool = vi.fn(() => {
      throw new Error("the pool must not be reached while the dial is off");
    });
    registerUsageCreditExpiry((name, everyMs, fn) => jobs.push({ name, everyMs, fn }), { getPool: getPool as any, timezone: () => "UTC" });
    expect(jobs.map((j) => [j.name, j.everyMs])).toEqual([["usage-credit-expiry", 60 * 60 * 1000]]);
    await expect(jobs[0].fn()).resolves.toBeUndefined();
    expect(getPool).not.toHaveBeenCalled();

    dial.on = true;
    await expect(jobs[0].fn()).rejects.toThrow(/must not be reached/);
    expect(getPool).toHaveBeenCalledTimes(1);
  });
});
