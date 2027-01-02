// @vitest-environment jsdom
/**
 * A read the profile runs again: once on arrival, once for every write announced, and never an old answer painted over
 * a newer one.
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { announceProfileChange } from "./profileRefresh";
import { useProfileRead } from "./useProfileRead";

type Ask = { current: () => boolean; again: boolean };

describe("useProfileRead", () => {
  it("reads on arrival, again when a write is announced, and on a retry", () => {
    const asks: Ask[] = [];
    const load = (current: () => boolean, again: boolean) => void asks.push({ current, again });
    const { result } = renderHook(() => useProfileRead(load));
    expect(asks.map((a) => a.again)).toEqual([false]);
    act(() => announceProfileChange());
    act(() => result.current());
    expect(asks.map((a) => a.again)).toEqual([false, true, true]);
  });

  it("wants only the newest answer, and none once the card has gone", () => {
    const asks: Ask[] = [];
    const load = (current: () => boolean, again: boolean) => void asks.push({ current, again });
    const { unmount } = renderHook(() => useProfileRead(load));
    act(() => announceProfileChange());
    // The first answer is still on its way when the second is asked for: landing late, it is not painted.
    expect(asks.map((a) => a.current())).toEqual([false, true]);
    unmount();
    expect(asks.map((a) => a.current())).toEqual([false, false]);
    act(() => announceProfileChange());
    expect(asks).toHaveLength(2);
  });

  it("reads again when what it reads changes", () => {
    const asked: string[] = [];
    const { rerender } = renderHook(({ load }) => useProfileRead(load), { initialProps: { load: () => void asked.push("one") } });
    rerender({ load: () => void asked.push("two") });
    expect(asked).toEqual(["one", "two"]);
  });
});
