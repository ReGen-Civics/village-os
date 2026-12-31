import { describe, expect, it } from "vitest";
import { besideTheWords, liesOver, type Box } from "./wordsPlace";

const SCREEN = { width: 1280, height: 900 };
const SIZE = { width: 448, height: 400 };
const covers = (p: { left: number; top: number }, w: Box) =>
  p.left < w.right && p.left + SIZE.width > w.left && p.top < w.bottom && p.top + SIZE.height > w.top;
const inside = (p: { left: number; top: number }, inset = 52) =>
  p.left >= 0 && p.top >= inset && p.left + SIZE.width <= SCREEN.width && p.top + SIZE.height <= SCREEN.height;

describe("where the editor stands on a computer", () => {
  it("stands to the right of a long paragraph, not over it (the camp's page, 30 Dec 2026)", () => {
    const words = { left: 65, top: 230, right: 750, bottom: 510 };
    const p = besideTheWords(words, SIZE, SCREEN, 52);
    expect(covers(p, words)).toBe(false);
    expect(inside(p)).toBe(true);
    expect(p.left).toBeGreaterThan(words.right);
  });
  it("stands to the left of words at the right edge", () => {
    const words = { left: 900, top: 100, right: 1240, bottom: 300 };
    const p = besideTheWords(words, SIZE, SCREEN, 52);
    expect(covers(p, words)).toBe(false);
    expect(inside(p)).toBe(true);
  });
  it("stands below words as wide as the page, and above them near the foot", () => {
    const top = { left: 20, top: 100, right: 1260, bottom: 160 };
    const foot = { left: 20, top: 800, right: 1260, bottom: 860 };
    for (const words of [top, foot]) {
      const p = besideTheWords(words, SIZE, SCREEN, 52);
      expect(covers(p, words)).toBe(false);
      expect(inside(p)).toBe(true);
    }
  });
  it("stays on the screen and under the bar when the words fill the page or are scrolled past its top", () => {
    for (const words of [
      { left: 0, top: -400, right: 1280, bottom: 1400 },
      { left: 65, top: -200, right: 750, bottom: 60 },
    ])
      expect(inside(besideTheWords(words, SIZE, SCREEN, 52))).toBe(true);
  });
  it("knows when words that grew run under it, and finds a place clear of them (a longer heading, 31 Dec 2026)", () => {
    const short = { left: 480, top: 380, right: 760, bottom: 440 };
    const at = besideTheWords(short, SIZE, SCREEN, 52);
    expect(liesOver(at, SIZE, short)).toBe(false);
    const longer = { left: 380, top: 380, right: 900, bottom: 440 };
    expect(liesOver(at, SIZE, longer)).toBe(true);
    const next = besideTheWords(longer, SIZE, SCREEN, 52);
    expect(liesOver(next, SIZE, longer)).toBe(false);
    expect(inside(next)).toBe(true);
  });
  it("keeps to the top left of a screen smaller than the editor", () => {
    expect(besideTheWords({ left: 0, top: 0, right: 100, bottom: 20 }, SIZE, { width: 300, height: 200 }, 52)).toEqual({ left: 8, top: 60 });
  });
});
