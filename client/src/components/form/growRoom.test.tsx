// @vitest-environment jsdom
/**
 * WRITING IN A BOX CHANGES NOTHING ELSE ON THE PAGE (23 Dec 2026). An element put into the page, or taken out, makes the
 * browser work out the style of the whole page again. The standard box did both on every key, to read the height of the
 * phone's tab bar, and on a slow phone one letter took seconds. So the page's own changes are counted here, key by key.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { useState } from "react";
import GrowingTextField from "./GrowingTextField";
import { preloadMic } from "./LazyMic";
import { tabBarHeight } from "./growRoom";

const LINE = 24;
/** The tab bar as the page's style sheet makes it: the probe is as tall as `--tabbar-h` says at this moment. */
let bar = 0;
const real = {
  scrollHeight: Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "scrollHeight"),
  offsetHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!,
};

beforeAll(async () => {
  await preloadMic();
});
beforeEach(() => {
  bar = 65;
  screenOf(390, 900);
  // jsdom lays nothing out: a box needs a line's height for each of its lines, and a drawn height reads back as itself.
  Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", { configurable: true, get(this: HTMLTextAreaElement) { return this.value.split("\n").length * LINE; } });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get(this: HTMLElement) { return this.hasAttribute("data-tabbar-probe") ? bar : parseFloat(this.style.height) || 0; } });
});
afterEach(() => {
  cleanup();
  if (real.scrollHeight) Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", real.scrollHeight);
  else delete (HTMLTextAreaElement.prototype as { scrollHeight?: number }).scrollHeight;
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", real.offsetHeight);
});

function screenOf(width: number, height: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}
function Note({ start }: { start: string }) {
  const [words, setWords] = useState(start);
  return <GrowingTextField aria-label="Note" value={words} onChange={(e) => setWords(e.target.value)} />;
}
const box = () => screen.getByLabelText("Note") as HTMLTextAreaElement;
const probes = () => document.querySelectorAll("[data-tabbar-probe]");
const write = (words: string) => fireEvent.change(box(), { target: { value: words } });

/** Every element put into the page or taken out of it while `work` runs, wherever it stands. */
function changes(work: () => void): string[] {
  const seen: string[] = [];
  const watch = new MutationObserver(() => {});
  watch.observe(document.documentElement, { childList: true, subtree: true });
  work();
  for (const r of watch.takeRecords()) {
    r.addedNodes.forEach((n) => n instanceof Element && seen.push(`in: ${n.tagName}`));
    r.removedNodes.forEach((n) => n instanceof Element && seen.push(`out: ${n.tagName}`));
  }
  watch.disconnect();
  return seen;
}

describe("writing in the standard box", () => {
  it("CONTROL: the count sees an element that comes and goes at once, as the probe did", () => {
    expect(changes(() => document.body.appendChild(document.createElement("i")).remove())).toEqual(["in: I", "out: I"]);
  });

  it.each([
    ["a short text", "Warm and clear", 0],
    ["a text taller than its box", Array.from({ length: 60 }, (_, i) => `line ${i}`).join("\n"), 1],
  ])("ten keys in %s put nothing into the page and take nothing out", (_name, start, fullScreen) => {
    render(<Note start={start} />);
    expect(probes()).toHaveLength(1);
    // The first key is not counted: on a phone it brings a long box its "Write full screen" button, once, as it should.
    let words = `${start}.`;
    write(words);
    expect(screen.queryAllByRole("button", { name: /^Write full screen/ })).toHaveLength(fullScreen);
    const seen = changes(() => {
      for (const key of "abcdefghij") write((words += key));
    });
    expect(box().value).toBe(`${start}.abcdefghij`);
    expect(seen).toEqual([]);
  });

  it("still reads the bar of this moment, after a turned phone and at another width", () => {
    render(<Note start={"line\n".repeat(80)} />);
    const share = (screenHeight: number, tabBar: number) => `${Math.floor(((screenHeight - tabBar) * 2) / 3)}px`;
    expect(box().style.height).toBe(share(900, 65));
    // Turned on its side: a lower screen, and a bar with the phone's safe area in it.
    screenOf(900, 390);
    bar = 86;
    fireEvent(window, new Event("resize"));
    expect(box().style.height).toBe(share(390, 86));
    // Wide enough for the desk, where the bar is not drawn.
    screenOf(1440, 900);
    bar = 0;
    fireEvent(window, new Event("resize"));
    expect(box().style.height).toBe(share(900, 0));
    expect(probes()).toHaveLength(1);
  });
});

describe("the one probe that stays", () => {
  it("is made again when it is gone: taken out, the page emptied, or its body swapped for another", () => {
    const again = (gone: () => void) => {
      gone();
      expect(probes()).toHaveLength(0);
      expect(tabBarHeight()).toBe(65);
      expect(probes()).toHaveLength(1);
      expect(probes()[0]!.parentElement).toBe(document.body);
    };
    tabBarHeight();
    again(() => probes()[0]!.remove());
    again(() => document.body.replaceChildren());
    again(() => (document.body = document.createElement("body")));
  });

  it("takes no room, no press and no name in the page", () => {
    tabBarHeight();
    const probe = probes()[0] as HTMLElement;
    expect([probe.style.position, probe.style.visibility, probe.style.pointerEvents]).toEqual(["fixed", "hidden", "none"]);
    expect(parseFloat(probe.style.width)).toBe(0);
    expect(probe.getAttribute("aria-hidden")).toBe("true");
  });
});
