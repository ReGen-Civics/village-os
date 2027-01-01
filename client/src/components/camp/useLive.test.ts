// @vitest-environment jsdom
/** A page left open reads itself again twice a day, though nobody wrote anything: what is signed for it ends. */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CAMP_POLL_MS } from "@shared/camp";

const { call } = vi.hoisted(() => ({ call: vi.fn(async () => ({ rev: 4 })) }));
vi.mock("./campApi", () => ({ campCall: call, CampRefused: class extends Error {} }));

import { STALE_MS, useLive } from "./useLive";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("reads again when the number moves, and once each half day when it does not", async () => {
  const reload = vi.fn();
  const { rerender, unmount } = renderHook(({ rev }) => useLive(rev, reload, () => {}), { initialProps: { rev: 4 } });
  await vi.advanceTimersByTimeAsync(CAMP_POLL_MS * 3);
  expect(reload).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(STALE_MS);
  expect(reload).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(CAMP_POLL_MS * 3);
  expect(reload, "and then leaves it alone").toHaveBeenCalledTimes(1);
  rerender({ rev: 3 });
  await vi.advanceTimersByTimeAsync(CAMP_POLL_MS);
  expect(reload).toHaveBeenCalledTimes(2);
  unmount();
});
