// @vitest-environment jsdom
/** Admin's waiting screen: it says what is coming, and after a while that it is slow, with a way to try again. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import AdminWait, { GARDEN_SLOW_MS } from "./AdminWait";

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Admin's waiting screen", () => {
  it("offers nothing to press until opening is slow, then says so and offers another try", () => {
    vi.useFakeTimers();
    const again = vi.fn();
    render(<AdminWait onRetry={again} />);
    expect(screen.getByText("Opening your village's admin")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    act(() => { vi.advanceTimersByTime(GARDEN_SLOW_MS); });
    expect(screen.getByText("This is taking longer than usual. You can wait, or try again.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(again).toHaveBeenCalledOnce();
  });
});
