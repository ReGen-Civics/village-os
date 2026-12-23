// @vitest-environment jsdom
/**
 * THE STANDARD LONG BOX (docs/TEXT_BOXES.md; the lead, 28 Nov 2026). jsdom draws nothing, so the box's measures are
 * stood in on the element: its words' height (scrollHeight), the screen (innerHeight, no visual viewport) and a
 * dialog's max-height. The rules under test are the ones the lead named: it grows to two thirds of what is visible,
 * half inside a dialog, then scrolls inside itself; voice lands at the caret and never sends.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";

let lastEngine: { onresult?: (e: unknown) => void } | null = null;
class FakeSpeech {
  lang = "";
  continuous = false;
  interimResults = false;
  onresult?: (e: unknown) => void;
  onend?: () => void;
  onerror?: (e: unknown) => void;
  constructor() {
    lastEngine = this as never;
  }
  start() {}
  stop() {
    this.onend?.();
  }
  abort() {}
}
const say = (text: string) =>
  act(() => {
    lastEngine?.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });
  });

let GrowingTextField: typeof import("./GrowingTextField").default;
let insertSpoken: typeof import("./spoken").insertSpoken;
let splitLayout: typeof import("./growRoom").splitLayout;
let voiceBelongs: typeof import("./voiceRule").voiceBelongs;

/** The words in the box need this many pixels. */
let wordsHeight = 60;
beforeAll(async () => {
  (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeSpeech;
  vi.resetModules();
  ({ default: GrowingTextField } = await import("./GrowingTextField"));
  ({ insertSpoken } = await import("./spoken"));
  ({ splitLayout } = await import("./growRoom"));
  ({ voiceBelongs } = await import("./voiceRule"));
  Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", { configurable: true, get: () => wordsHeight });
});
beforeEach(() => {
  wordsHeight = 60;
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
});
afterEach(() => {
  cleanup();
  lastEngine = null;
});

function Note({ start = "", onSend }: { start?: string; onSend?: () => void }) {
  const [v, setV] = useState(start);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSend?.(); }}>
      <label htmlFor="note">Your note</label>
      <GrowingTextField id="note" value={v} onChange={(e) => setV(e.target.value)} className="w-full rounded-lg border" />
    </form>
  );
}
const box = () => screen.getByLabelText("Your note") as HTMLTextAreaElement;

describe("the standard long box", () => {
  it("grows with its words", () => {
    wordsHeight = 120;
    render(<Note start="a few lines" />);
    expect(box().style.height).toBe("120px");
    expect(box().style.overflowY).toBe("hidden");
  });

  it("stops at two thirds of the visible screen and scrolls inside from there", () => {
    wordsHeight = 2000;
    render(<Note start="a long answer" />);
    expect(box().style.height).toBe(`${Math.floor((900 * 2) / 3)}px`);
    expect(box().style.overflowY).toBe("auto");
  });

  it("a whole call goes straight to the cap, and a key in it never opens the box to its full height again", () => {
    wordsHeight = 24_000;
    // 60,000 characters: a 45 minute call with room to spare.
    render(<Note start={"word ".repeat(12_000)} />);
    expect([box().style.height, box().style.overflowY]).toEqual(["600px", "auto"]);
    const heights = vi.spyOn(box().style, "height", "set");
    // The hidden copy that finds the caret's line in the middle of a text lays the whole of it out as well.
    const made = vi.spyOn(document, "createElement");
    const typed = `${"word ".repeat(12_000)}x`;
    fireEvent.change(box(), { target: { value: typed, selectionStart: 100, selectionEnd: 100 } });
    expect(heights.mock.calls.flat()).not.toContain("auto");
    expect(made.mock.calls.flat()).not.toContain("textarea");
    expect([box().style.height, box().style.overflowY]).toEqual(["600px", "auto"]);
    // CONTROL: a short text is still measured, so taking the call out again shrinks the box to its words.
    wordsHeight = 60;
    fireEvent.change(box(), { target: { value: "short" } });
    expect(heights.mock.calls.flat()).toContain("auto");
    expect([box().style.height, box().style.overflowY]).toEqual(["60px", "hidden"]);
    heights.mockRestore();
    made.mockRestore();
  });

  it("reads the phone's tab bar from one probe that stays in the page, so a key puts nothing into it", () => {
    render(<Note start="one" />);
    const probes = () => document.querySelectorAll("[data-tabbar-probe]").length;
    expect(probes()).toBe(1);
    const put = vi.spyOn(document.body, "appendChild");
    for (const words of ["one t", "one tw", "one two"]) fireEvent.change(box(), { target: { value: words } });
    expect(put).not.toHaveBeenCalled();
    expect(probes()).toBe(1);
    // CONTROL: a page that was cleared gets a new one, so the height is never read from a probe that is gone.
    document.querySelector("[data-tabbar-probe]")!.remove();
    fireEvent.change(box(), { target: { value: "one two three" } });
    expect(put).toHaveBeenCalledTimes(1);
    expect(probes()).toBe(1);
    put.mockRestore();
  });

  it("keeps a Save drawn in a row of its own above the keyboard, when the page marks what holds both", async () => {
    const { keepSendInView } = await import("./growRoom");
    const at = (top: number, bottom: number, inside: HTMLElement = document.body) => {
      const el = document.createElement("div");
      el.getBoundingClientRect = () => ({ top, bottom, height: bottom - top }) as DOMRect;
      inside.append(el);
      return el;
    };
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
    const moved = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const whole = at(300, 690);
    const frame = at(320, 580, whole);
    // The box itself is in sight above the 592 the keyboard leaves, and nothing moves for it alone.
    keepSendInView(frame);
    expect(moved).not.toHaveBeenCalled();
    // Marked, the foot of the Save under it counts: it is 98 px down, and the page moves by exactly that.
    whole.setAttribute("data-text-whole", "");
    keepSendInView(frame);
    expect(moved).toHaveBeenLastCalledWith(0, 98);
    moved.mockRestore();
    whole.remove();
  });

  it("takes at most half of the dialog it sits in", () => {
    wordsHeight = 2000;
    render(
      <div role="dialog" style={{ maxHeight: "700px" }}>
        <Note start="a long answer" />
      </div>,
    );
    expect(box().style.height).toBe("350px");
    expect(box().style.overflowY).toBe("auto");
  });

  it("carries the mic, named for its field, and puts what is said at the caret", async () => {
    render(<Note start="We need on Thursdays" />);
    const el = box();
    act(() => el.focus());
    el.setSelectionRange(7, 7);
    fireEvent.click(await screen.findByRole("button", { name: "Speak instead of typing: Your note" }));
    say("help in the kitchen");
    expect(box().value).toBe("We need help in the kitchen on Thursdays");
  });

  it("never sends, saves or submits by speaking: the words wait in the box", async () => {
    const sent = vi.fn();
    render(<Note onSend={sent} />);
    fireEvent.click(await screen.findByRole("button", { name: "Speak instead of typing: Your note" }));
    say("send this now");
    expect(box().value).toBe("send this now");
    expect(sent).not.toHaveBeenCalled();
  });

  it("shows a recording dot and a clock while it listens, and stops on Escape", async () => {
    render(<Note />);
    const mic = await screen.findByRole("button", { name: "Speak instead of typing: Your note" });
    fireEvent.click(mic);
    const stop = screen.getByRole("button", { name: "Stop voice input: Your note" });
    expect(stop.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector("[data-mic-recording]")?.textContent).toContain("0:00");
    fireEvent.keyDown(stop, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Speak instead of typing: Your note" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("says once, on the first recording, that the browser's speech service hears the sound", async () => {
    window.localStorage.removeItem("voice-first-use-told");
    render(<Note />);
    fireEvent.click(await screen.findByRole("button", { name: "Speak instead of typing: Your note" }));
    expect(screen.getByRole("status").textContent).toContain("This village's server never receives the sound");
    fireEvent.click(screen.getByRole("button", { name: "Stop voice input: Your note" }));
    fireEvent.click(screen.getByRole("button", { name: "Speak instead of typing: Your note" }));
    expect(screen.getByRole("status").textContent).not.toContain("never receives the sound");
  });

  it("marks a prepared value for the review mark, and says when the person has edited it", () => {
    const prepared = { value: "Two mornings a week", source: "Finance lead" };
    const { rerender } = render(<GrowingTextField aria-label="Time" value="Two mornings a week" onChange={() => {}} prepared={prepared} />);
    const frame = () => screen.getByLabelText("Time").closest("[data-prepared]") as HTMLElement;
    expect(frame().dataset.prepared).toBe("as-prepared");
    expect(frame().dataset.preparedSource).toBe("Finance lead");
    rerender(<GrowingTextField aria-label="Time" value="Three mornings a week" onChange={() => {}} prepared={prepared} />);
    expect(frame().dataset.prepared).toBe("edited");
  });

  it("offers full screen on a phone once the box is long, writes through to the page's box, and Done comes back", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    function Story() {
      const [v, setV] = useState("Once");
      return <GrowingTextField aria-label="Story" rows={4} value={v} onChange={(e) => setV(e.target.value)} />;
    }
    render(<Story />);
    fireEvent.click(screen.getByRole("button", { name: /Write full screen/ }));
    const dialog = await screen.findByRole("dialog");
    const big = within(dialog).getByRole("textbox", { name: "Story" }) as HTMLTextAreaElement;
    expect(big.value).toBe("Once");
    fireEvent.input(big, { target: { value: "Once upon a time" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Done writing full screen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByRole("textbox", { name: "Story" }) as HTMLTextAreaElement).value).toBe("Once upon a time");
  });
});

describe("the parts", () => {
  it("adds spoken words at the caret with a space either side, and after a selection", () => {
    expect(insertSpoken("", "hello", 0, 0)).toEqual({ text: "hello", caret: 5 });
    expect(insertSpoken("ab", "x", 1, 1)).toEqual({ text: "a x b", caret: 3 });
    expect(insertSpoken("one two", "and", 3, 3)).toEqual({ text: "one and two", caret: 7 });
    expect(insertSpoken("keep this", "  more ", 0, 4)).toEqual({ text: "keep more this", caret: 9 });
  });

  it("moves a box's place in the page to its frame and drops the resize handle", () => {
    expect(splitLayout("w-full mt-2 rounded border resize-y sm:col-span-2")).toEqual({ outer: "w-full mt-2 sm:col-span-2", inner: "rounded border", sized: true });
    expect(splitLayout("rounded border").sized).toBe(false);
  });

  it("puts the recording dot below the mic when the room above is off-screen or under a pinned header", async () => {
    const { noRoomAbove } = await import("@/components/MicButton");
    const at = (top: number) => {
      const el = document.createElement("span");
      el.getBoundingClientRect = () => ({ top, left: 10, width: 44, height: 44, bottom: top + 44, right: 54, x: 10, y: top, toJSON: () => ({}) }) as DOMRect;
      document.body.appendChild(el);
      return el;
    };
    expect(noRoomAbove(at(20), 40)).toBe(true);
    expect(noRoomAbove(at(500), 40)).toBe(false);
    // A pinned header over the spot above the mic.
    const header = document.createElement("header");
    header.style.position = "fixed";
    document.body.appendChild(header);
    const was = document.elementFromPoint;
    document.elementFromPoint = () => header;
    try {
      expect(noRoomAbove(at(120), 40)).toBe(true);
    } finally {
      document.elementFromPoint = was;
    }
  });

  it("keeps voice off passwords, codes, keys, cards, bank numbers and numbers", () => {
    for (const f of [{ type: "password" }, { type: "number" }, { inputMode: "numeric" as const }, { autoComplete: "one-time-code" }, { name: "apiKey" }, { id: "card-number" }, { name: "bankAccount" }, { name: "pin" }]) {
      expect(voiceBelongs(f)).toBe(false);
    }
    for (const f of [{}, { type: "text", name: "title" }, { name: "keywordsSummary" }, { type: "search" }]) expect(voiceBelongs(f)).toBe(true);
  });
});
