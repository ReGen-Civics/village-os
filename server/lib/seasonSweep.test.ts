/**
 * THE LAST AGREEMENT STARTS THE ROLE, and the answer waits for it: the page reads itself again the moment an align is
 * answered, so an answer sent while the sweep was still seating somebody left them reading "No role yet".
 */
import { describe, expect, it, vi } from "vitest";
import { START_NOW_MS, startWaitingRoles, whenSeasonsSaved } from "./seasonSweep";

let sweep: () => Promise<unknown> = async () => undefined;
whenSeasonsSaved(() => sweep());

describe("startWaitingRoles", () => {
  it("answers once the sweep has seated whoever was waiting", async () => {
    let seated = false;
    sweep = async () => {
      await new Promise((done) => setTimeout(done, 20));
      seated = true;
    };
    await startWaitingRoles();
    expect(seated).toBe(true);
  });

  it("answers anyway when the sweep is slow, and leaves it to finish", async () => {
    vi.useFakeTimers();
    try {
      let seated = false;
      sweep = () => new Promise<void>((done) => setTimeout(() => { seated = true; done(); }, START_NOW_MS * 4));
      let answered = false;
      const waiting = startWaitingRoles().then(() => { answered = true; });
      await vi.advanceTimersByTimeAsync(START_NOW_MS - 1);
      expect(answered).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await waiting;
      expect(seated).toBe(false);
      await vi.advanceTimersByTimeAsync(START_NOW_MS * 4);
      expect(seated).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("answers when the sweep fails: the align itself is kept, and the hourly job tries again", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    sweep = async () => { throw new Error("the database went away"); };
    await expect(startWaitingRoles()).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
