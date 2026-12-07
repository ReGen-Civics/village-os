/**
 * A NEW RELEASE MARKS ITS FIXES LIVE AT ONCE (tested on a live village, 4 Dec 2026). The `fix-desk-live` job runs when
 * the scheduler finds it due (server/lib/scheduler.ts), at most every 15 minutes, so a deploy made a quarter of an
 * hour after the previous run left a released fix "planned" for about fifteen minutes. server/index.ts now runs the
 * same job once shortly after `listen`, the way it already runs other work whose WHERE makes a repeat a no-op. These
 * tests hold the boot run to that: once, after the delay, only where background work runs at all, and never a throw.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIX_DESK_LIVE_BOOT_DELAY_MS, fixDeskLiveAfterBoot } from "./fixDeskOrders";

describe("the fix desk's live job, once after boot", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("runs the job once, a short while after boot, and says what it did", async () => {
    const run = vi.fn(async () => "1 fix(es) live, 2 reporter(s) told");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const done = fixDeskLiveAfterBoot({ enabled: true, run });
    await vi.advanceTimersByTimeAsync(FIX_DESK_LIVE_BOOT_DELAY_MS - 1);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await done).toBe("1 fix(es) live, 2 reporter(s) told");
    expect(run).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.flat().join(" ")).toContain("1 fix(es) live");
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(run, "once per boot: the scheduler does the rest").toHaveBeenCalledTimes(1);
  });

  it("does nothing where background work is switched off (SCHEDULER_ENABLED=0, as the e2e suites set it)", async () => {
    const run = vi.fn(async () => "ran");
    const done = fixDeskLiveAfterBoot({ enabled: false, run });
    await vi.advanceTimersByTimeAsync(FIX_DESK_LIVE_BOOT_DELAY_MS * 4);
    expect(await done).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it("a failing run is logged and never throws into the boot", async () => {
    const run = vi.fn(async () => {
      throw new Error("the database went away");
    });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const done = fixDeskLiveAfterBoot({ enabled: true, run });
    await vi.advanceTimersByTimeAsync(FIX_DESK_LIVE_BOOT_DELAY_MS);
    expect(await done).toBeNull();
    expect(err.mock.calls.flat().map(String).join(" ")).toContain("the database went away");
  });
});
