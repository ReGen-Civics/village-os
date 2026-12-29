// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { turnFace } from "./cardTurn";

/** jsdom has no element.animate, so the keyframes handed to it are what is read. */
const card = () => {
  const el = document.createElement("article");
  const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => ({ finished: Promise.resolve() }));
  Object.assign(el, { animate });
  const frames = () => animate.mock.calls.map(([f]) => f.map((k) => String(k.transform)));
  return { el, frames };
};

describe("the role card's turn", () => {
  it("is seen from the same distance the first time as every time after", async () => {
    const { el, frames } = card();
    for (const half of ["away", "back", "away", "back"] as const) await turnFace(el, half);
    const [firstAway, firstBack, secondAway, secondBack] = frames();
    expect(firstAway).toEqual(["perspective(1200px) rotateY(0deg)", "perspective(1200px) rotateY(90deg)"]);
    expect(firstAway).toEqual(secondAway);
    expect(firstBack).toEqual(secondBack);
  });

  it("lands facing the reader", async () => {
    const { el } = card();
    await turnFace(el, "away");
    await turnFace(el, "back");
    expect(el.style.transform).toBe("perspective(1200px)");
  });
});
