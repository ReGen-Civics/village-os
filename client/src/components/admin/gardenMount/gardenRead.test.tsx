// @vitest-environment jsdom
/** ONE GARDEN READ: four phases, a timeout, and a line that never says "none" for a read that failed (QA P9-10). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ReadLine, gardenRead } from "./gardenRead";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("gardenRead", () => {
  it("P9-10: a read that never answers ends as failed after its timeout, and the fetch is aborted", async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn((_u: string, init?: RequestInit) => { signal = init?.signal ?? undefined; return new Promise<Response>(() => {}); }));
    expect(await gardenRead("/api/x", {}, undefined, 20)).toEqual({ phase: "failed" });
    expect(signal?.aborted).toBe(true);
  });

  it("names 401 and 403 refused, any other non-OK failed, a wrong shape failed, and a right one ready", async () => {
    const answer = { r: json({}, 401) as Response };
    vi.stubGlobal("fetch", vi.fn(async () => answer.r));
    expect((await gardenRead("/a", {})).phase).toBe("refused");
    answer.r = json({}, 403);
    expect((await gardenRead("/a", {})).phase).toBe("refused");
    answer.r = json({}, 500);
    expect((await gardenRead("/a", {})).phase).toBe("failed");
    answer.r = json({});
    expect((await gardenRead("/a", {}, (b) => ((b as { list?: unknown[] }).list ?? null))).phase).toBe("failed");
    answer.r = json({ list: [1] });
    expect(await gardenRead("/a", {}, (b) => ((b as { list?: unknown[] }).list ?? null))).toEqual({ phase: "ready", data: [1] });
  });
});

describe("ReadLine", () => {
  it("says a failed read didn't load with Try again, a refused one is closed, and draws nothing for ready or loading", () => {
    const retry = vi.fn();
    const failed = render(<ReadLine read={{ phase: "failed" }} thing="The ballots" onRetry={retry} />);
    expect(failed.container.textContent).toBe("The ballots didn't load.Try again");
    failed.getByRole("button").click();
    expect(retry).toHaveBeenCalled();
    failed.unmount();
    expect(render(<ReadLine read={{ phase: "refused" }} thing="x" />).container.textContent).toBe("Closed to you.");
    cleanup();
    expect(render(<ReadLine read={{ phase: "ready", data: 1 }} thing="x" />).container.textContent).toBe("");
    expect(render(<ReadLine read={{ phase: "loading" }} thing="x" />).container.textContent).toBe("");
  });
});
