// @vitest-environment jsdom
/** A day and a moment as a person says them (whenWords.ts): no seconds, no slashes, the year only when it is another one. */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWhenWords } from "./whenWords";

const at = (...parts: [number, number, number, number, number, number]) => new Date(...parts).toISOString();

describe("when something happened", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 23, 15, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("today is said with its time, an earlier day with its date and time, and another year with its year", () => {
    const { result } = renderHook(() => useWhenWords());
    expect(result.current.moment(at(2026, 11, 23, 11, 57, 41))).toBe("today at 11:57");
    expect(result.current.moment(at(2026, 11, 22, 23, 59, 0))).toBe("on 22 December at 23:59");
    expect(result.current.moment(at(2025, 0, 5, 9, 0, 0))).toBe("on 5 January 2025 at 9:00");
    expect(result.current.day("2026-12-03")).toBe("3 December");
    expect(result.current.day("2025-12-03")).toBe("3 December 2025");
  });

  it("what does not read as a date is said as it was served", () => {
    const { result } = renderHook(() => useWhenWords());
    expect([result.current.moment("soon"), result.current.day("")]).toEqual(["soon", ""]);
  });
});
