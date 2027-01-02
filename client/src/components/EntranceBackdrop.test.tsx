// @vitest-environment jsdom
/**
 * The entrance's background video starts by itself (a visitor saw Safari's play button instead, 26 Nov 2026).
 * Safari reads the `muted` ATTRIBUTE, which React never writes; and a browser that refuses is asked again on the
 * visitor's first touch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import EntranceBackdrop, { dataIsShort, startBackgroundVideo } from "./EntranceBackdrop";
import { NO_IDLE_WAIT_MS, PAGE_DRAW_LIMIT_MS, forgetFirstPage } from "@/lib/afterFirstView";

const backdrop = { video: "https://village.example/v.mp4", mobile: "https://village.example/m.mp4", poster: "https://village.example/p.jpg" };

/** What the browser says of its connection (the Network Information API); `undefined` is Safari and Firefox, which have none. */
function connection(value: { saveData?: boolean; effectiveType?: string } | undefined): void {
  Object.defineProperty(navigator, "connection", { configurable: true, value });
}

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

/** A film that plays, with the clock in the test's hands, drawn behind the entrance with its still image already here. */
function filmUp(play: () => Promise<void> = () => Promise.resolve()) {
  vi.useFakeTimers();
  const spies = {
    play: vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play),
    pause: vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {}),
    load: vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined),
  };
  const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
  stillArrives();
  return { ...spies, container };
}

beforeEach(() => {
  stills = [];
  vi.stubGlobal("Image", FakeImage);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  forgetFirstPage();
  delete (navigator as { connection?: unknown }).connection;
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
    expect(v.getAttribute("preload")).toBe("metadata");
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

  it("asks for the video's first facts only, and stays hidden from a screen reader", () => {
    const { container } = filmUp();
    const v = container.querySelector("video")!;
    expect(v.getAttribute("preload")).toBe("metadata");
    expect(v.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe("the entrance's video on a thin connection", () => {
  it("knows a thin connection: Data Saver, or one the browser rates 3G or slower", () => {
    for (const thin of [{ saveData: true, effectiveType: "4g" }, { effectiveType: "slow-2g" }, { effectiveType: "2g" }, { saveData: false, effectiveType: "3g" }]) {
      connection(thin);
      expect(dataIsShort(), JSON.stringify(thin)).toBe(true);
    }
    for (const fine of [{ saveData: false, effectiveType: "4g" }, {}, undefined]) {
      connection(fine);
      expect(dataIsShort(), JSON.stringify(fine)).toBe(false);
    }
  });

  it("shows the still picture and no video, so nothing of the video is fetched, and offers no control", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    for (const thin of [{ saveData: true }, { effectiveType: "3g" }]) {
      connection(thin);
      const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
      expect(container.querySelector("video"), JSON.stringify(thin)).toBeNull();
      expect(container.querySelector("source")).toBeNull();
      expect(container.querySelector("img")?.getAttribute("src")).toBe(backdrop.poster);
      expect(screen.queryByRole("button")).toBeNull();
      cleanup();
    }
    expect(play).not.toHaveBeenCalled();
  });

  it("plays the video as before on a good connection, and where the browser says nothing of its connection (Safari)", () => {
    for (const fine of [{ saveData: false, effectiveType: "4g" }, undefined]) {
      connection(fine);
      const { container, play } = filmUp();
      expect(container.querySelectorAll("video source"), JSON.stringify(fine)).toHaveLength(2);
      expect(play).toHaveBeenCalledTimes(1);
      cleanup();
      vi.restoreAllMocks();
      forgetFirstPage();
    }
  });
});

describe("the entrance's pause and play control", () => {
  it("is a named button outside the hidden backdrop, pauses the video, and plays it again", () => {
    const { play, pause, load } = filmUp();
    const control = screen.getByRole("button", { name: "Pause the background video" });
    expect(control.closest("[aria-hidden]")).toBeNull();
    expect(control.getAttribute("type")).toBe("button");
    expect(control.tabIndex).toBe(0);
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.click(control);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Play the background video" })).toBe(control);
    fireEvent.click(control);
    expect(play).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Pause the background video" })).toBe(control);
    // It goes on from where it stood: asked to load again, it would start over.
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("stays paused: a later touch or scroll does not start a video the visitor stopped, even one the browser first refused", async () => {
    const { play } = filmUp(() => Promise.reject(new Error("NotAllowedError")));
    await Promise.resolve();
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Pause the background video" }));
    window.dispatchEvent(new Event("pointerdown"));
    window.dispatchEvent(new Event("scroll"));
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("pressed before the video has come, keeps it from coming until the visitor presses play", () => {
    vi.useFakeTimers();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
    fireEvent.click(screen.getByRole("button", { name: "Pause the background video" }));
    stillArrives();
    expect(container.querySelectorAll("video source")).toHaveLength(0);
    expect(play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play the background video" }));
    act(() => void vi.advanceTimersByTime(FRAMES_MS + NO_IDLE_WAIT_MS));
    expect(container.querySelectorAll("video source")).toHaveLength(2);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("is not offered where nothing moves: a device that asks for less motion gets the still picture alone", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("prefers-reduced-motion"), media: q, addEventListener() {}, removeEventListener() {} }));
    const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(backdrop.poster);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
