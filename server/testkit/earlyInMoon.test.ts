/**
 * server/testkit/earlyInMoon.ts: the suites that send a moon proposal run early in a moon on any real date, in the
 * test process and in a child server alike.
 */
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { CLOCK_SHIFT_ENV, CLOCK_SHIFT_PRELOAD, clockShiftEnv, earlyInMoonShiftMs, isEarlyInMoon } from "./earlyInMoon";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("the early-in-a-moon clock", () => {
  it("lands one day and an hour into the moon, from every hour of two lunar months", () => {
    const from = Date.UTC(2026, 10, 1);
    for (let t = from; t < from + 60 * DAY; t += HOUR) {
      const real = new Date(t);
      const at = new Date(t + earlyInMoonShiftMs(real));
      expect(isEarlyInMoon(at), real.toISOString()).toBe(true);
      expect(at.getTime() - LUNAR_CLOCK.boundsFor(real).startsAt.getTime()).toBe(DAY + HOUR);
    }
  });

  it("CONTROL: 2 Dec 2026, the day the suites went red, is late in its moon, and is moved back into it", () => {
    const real = new Date("2026-12-02T01:41:00Z");
    expect(isEarlyInMoon(real)).toBe(false);
    const shift = earlyInMoonShiftMs(real);
    expect(shift).toBeLessThan(0);
    expect(isEarlyInMoon(new Date(real.getTime() + shift))).toBe(true);
  });

  it("moves a child server's clock by the shift through the preload, and leaves it alone without one", () => {
    const read = (env: Record<string, string>) =>
      spawnSync(process.execPath, ["--import", pathToFileURL(CLOCK_SHIFT_PRELOAD).href, "-e", "console.log(JSON.stringify([Date.now(), new Date().getTime(), new Date(5).getTime()]))"], {
        encoding: "utf8",
        env: { ...process.env, [CLOCK_SHIFT_ENV]: "", ...env },
      });
    const before = Date.now();
    const shifted = JSON.parse(read(clockShiftEnv(-10 * DAY)).stdout);
    expect(shifted[0]).toBeLessThan(before - 10 * DAY + 60_000);
    expect(shifted[0]).toBeGreaterThan(before - 10 * DAY - 60_000);
    expect(Math.abs(shifted[1] - shifted[0])).toBeLessThan(1000);
    expect(shifted[2]).toBe(5);
    const plain = JSON.parse(read({}).stdout);
    expect(Math.abs(plain[0] - Date.now())).toBeLessThan(60_000);
  });
});
