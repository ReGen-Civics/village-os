import { describe, expect, it } from "vitest";
import { moveInGrid, type Drawn } from "./gridMove";

// Two places in two columns: the Fire has three pages, the Hall two.
//   Fire   0 1
//          2
//   Hall   3 4
const D: Drawn[] = [
  { left: 0, top: 0, group: "fire" },
  { left: 100, top: 0, group: "fire" },
  { left: 0, top: 44, group: "fire" },
  { left: 0, top: 120, group: "hall" },
  { left: 100, top: 120, group: "hall" },
];

describe("an arrow key in the list of every page", () => {
  it("Down and Up follow the column, across places and short rows", () => {
    expect(moveInGrid("ArrowDown", 0, D)).toBe(2);
    expect(moveInGrid("ArrowDown", 1, D)).toBe(2);
    expect(moveInGrid("ArrowDown", 2, D)).toBe(3);
    expect(moveInGrid("ArrowUp", 4, D)).toBe(2);
    expect(moveInGrid("ArrowUp", 2, D)).toBe(0);
  });
  it("Left and Right go to the page before or after, and round the ends", () => {
    expect(moveInGrid("ArrowRight", 2, D)).toBe(3);
    expect(moveInGrid("ArrowRight", 4, D)).toBe(0);
    expect(moveInGrid("ArrowLeft", 0, D)).toBe(4);
  });
  it("Page Down and Page Up go place by place, Home and End to the ends", () => {
    expect(moveInGrid("PageDown", 1, D)).toBe(3);
    expect(moveInGrid("PageDown", 3, D)).toBe(4);
    expect(moveInGrid("PageUp", 4, D)).toBe(3);
    expect(moveInGrid("PageUp", 3, D)).toBe(0);
    expect(moveInGrid("Home", 3, D)).toBe(0);
    expect(moveInGrid("End", 0, D)).toBe(4);
  });
  it("where nothing is laid out (every option at one spot), Down and Up still move one by one", () => {
    const flat = D.map((d) => ({ ...d, left: 0, top: 0 }));
    expect(moveInGrid("ArrowDown", 0, flat)).toBe(1);
    expect(moveInGrid("ArrowUp", 0, flat)).toBe(4);
  });
  it("answers nothing for a key it does not own, or an empty list", () => {
    expect(moveInGrid("a", 0, D)).toBeNull();
    expect(moveInGrid("ArrowDown", 0, [])).toBeNull();
  });
});
