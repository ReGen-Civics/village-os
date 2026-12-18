// @vitest-environment jsdom
/**
 * The entrance's background video starts by itself (a visitor saw Safari's play button instead, 26 Nov 2026).
 * Safari reads the `muted` ATTRIBUTE, which React never writes; and a browser that refuses is asked again on the
 * visitor's first touch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import EntranceBackdrop, { startBackgroundVideo } from "./EntranceBackdrop";
import { NO_IDLE_WAIT_MS, PAGE_DRAW_LIMIT_MS, forgetFirstPage } from "@/lib/afterFirstView";

const backdrop = { video: "https://village.example/v.mp4", mobile: "https://village.example/m.mp4", poster: "https://village.example/p.jpg" };

/** The still images the page asked for, so a test can say one has arrived: jsdom never loads a picture. */
let stills: Array<{ onload: null | (() => void); onerror: null | (() => void); src: string }> = [];
class FakeImage {
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  src = "";
  constructor() {
    stills.push(this);
  }
}
/** Two frames after the picture arrives it is on the screen, and the first view is done a short wait later. */
const FRAMES_MS = 50;
function stillArrives() {
  act(() => {
    stills.at(-1)!.onload?.();
    vi.advanceTimersByTime(FRAMES_MS + NO_IDLE_WAIT_MS);
  });
}

beforeEach(() => {
  stills = [];
  vi.stubGlobal("Image", FakeImage);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  forgetFirstPage();
});

describe("the entrance's background video", () => {
  it("carries the muted attribute Safari reads, and is started from code", () => {
    vi.useFakeTimers();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
    stillArrives();
    const v = container.querySelector("video")!;
    expect(v.hasAttribute("muted")).toBe(true);
    expect(v.muted).toBe(true);
    expect(v.hasAttribute("playsinline")).toBe(true);
    expect(play).toHaveBeenCalled();
  });

  it("draws the still image alone first, and adds the video once the first view is done", () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
    const v = container.querySelector("video")!;
    expect(v.getAttribute("poster")).toBe(backdrop.poster);
    // The still is an image of its own under the video, so it is drawn from the page's first answer for it.
    const still = container.querySelector("img[data-entrance-still]")!;
    expect(still.getAttribute("src")).toBe(backdrop.poster);
    expect(still.compareDocumentPosition(v) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(v.querySelectorAll("source")).toHaveLength(0);
    expect(v.getAttribute("preload")).toBe("none");
    expect(load).not.toHaveBeenCalled();
    // Loaded is not drawn: while the still image is on its way, the video does not start in front of it.
    expect(stills.at(-1)!.src).toBe(backdrop.poster);
    act(() => void vi.advanceTimersByTime(NO_IDLE_WAIT_MS * 3));
    expect(v.querySelectorAll("source")).toHaveLength(0);
    stillArrives();
    expect(Array.from(v.querySelectorAll("source"), (x) => x.getAttribute("src"))).toEqual([backdrop.mobile, backdrop.video]);
    expect(v.getAttribute("preload")).toBe("auto");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("starts the video anyway when the still image never arrives", () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
    act(() => void vi.advanceTimersByTime(PAGE_DRAW_LIMIT_MS + NO_IDLE_WAIT_MS));
    expect(container.querySelectorAll("video source")).toHaveLength(2);
  });

  it("starts the video as soon as the still image fails", () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
    act(() => {
      stills.at(-1)!.onerror?.();
      vi.advanceTimersByTime(NO_IDLE_WAIT_MS);
    });
    expect(container.querySelectorAll("video source")).toHaveLength(2);
  });

  it("starts the video at once for a village with no still image, so the first screen is never left dark", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const { container } = render(<EntranceBackdrop backdrop={{ ...backdrop, poster: "" }} />);
    expect(container.querySelectorAll("video source")).toHaveLength(2);
    expect(container.querySelector("img")).toBeNull();
    expect(play).toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it("asks again on the first touch when the browser refused, then stops asking once it plays", async () => {
    let allow = false;
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => (allow ? Promise.resolve() : Promise.reject(new Error("NotAllowedError"))));
    const v = document.createElement("video");
    const stop = startBackgroundVideo(v);
    await Promise.resolve();
    expect(play).toHaveBeenCalledTimes(1);
    allow = true;
    window.dispatchEvent(new Event("pointerdown"));
    await new Promise((r) => setTimeout(r, 0));
    expect(play).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("pointerdown"));
    expect(play).toHaveBeenCalledTimes(2);
    stop();
  });

  it("does nothing more once the page has left", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.reject(new Error("NotAllowedError")));
    const stop = startBackgroundVideo(document.createElement("video"));
    stop();
    window.dispatchEvent(new Event("pointerdown"));
    expect(play).toHaveBeenCalledTimes(1);
  });
});
