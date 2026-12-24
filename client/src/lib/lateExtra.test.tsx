// @vitest-environment jsdom
/** A late extra whose file is lost is a missing extra, and the page it was for stands (lib/lateExtra.ts). */
import { Suspense } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let firstView: { done: Promise<void>; draw: () => void };
vi.mock("@/lib/afterFirstView", () => ({ firstViewDone: () => firstView.done }));

import { lateExtra } from "./lateExtra";

const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 10))));
const page = (Extra: ReturnType<typeof lateExtra>) => (
  <main>
    <p>the page</p>
    <Suspense fallback={null}>
      <Extra />
    </Suspense>
  </main>
);

beforeEach(() => {
  let draw = () => {};
  const done = new Promise<void>((r) => (draw = r));
  firstView = { done, draw };
});
afterEach(() => cleanup());

describe("a late extra", () => {
  it("is asked for once the first view is drawn, and drawn when it is here", async () => {
    const load = vi.fn(async () => ({ default: () => <p>the corner</p> }));
    render(page(lateExtra(load)));
    await settled();
    expect(load).not.toHaveBeenCalled();
    firstView.draw();
    expect(await screen.findByText("the corner")).toBeTruthy();
  });

  it("is asked for at once where the page says so", async () => {
    render(page(lateExtra(async () => ({ default: () => <p>the bar</p> }), () => true)));
    expect(await screen.findByText("the bar")).toBeTruthy();
  });

  it("draws nothing when its file is lost, and the page stands", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    render(page(lateExtra(() => Promise.reject(new TypeError("Failed to fetch dynamically imported module")), () => true)));
    await settled();
    expect(document.querySelector("main")!.textContent).toBe("the page");
    expect(quiet).not.toHaveBeenCalled();
    quiet.mockRestore();
  });
});
