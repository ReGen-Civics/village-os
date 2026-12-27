// @vitest-environment jsdom
/**
 * The entrance's background video starts by itself (a visitor saw Safari's play button instead, 26 Nov 2026).
 * Safari reads the `muted` ATTRIBUTE, which React never writes; and a browser that refuses is asked again on the
 * visitor's first touch.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import EntranceBackdrop, { dataIsShort, startBackgroundVideo } from "./EntranceBackdrop";

const backdrop = { video: "https://village.example/v.mp4", mobile: "https://village.example/m.mp4", poster: "https://village.example/p.jpg" };

/** What the browser says of its connection (the Network Information API); `undefined` is Safari and Firefox, which have none. */
function connection(value: { saveData?: boolean; effectiveType?: string } | undefined): void {
  Object.defineProperty(navigator, "connection", { configurable: true, value });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (navigator as { connection?: unknown }).connection;
});

describe("the entrance's background video", () => {
  it("carries the muted attribute Safari reads, and is started from code", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
    const v = container.querySelector("video")!;
    expect(v.hasAttribute("muted")).toBe(true);
    expect(v.muted).toBe(true);
    expect(v.hasAttribute("playsinline")).toBe(true);
    expect(play).toHaveBeenCalled();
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
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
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
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    for (const fine of [{ saveData: false, effectiveType: "4g" }, undefined]) {
      connection(fine);
      const { container } = render(<EntranceBackdrop backdrop={backdrop} />);
      expect(container.querySelector("video"), JSON.stringify(fine)).not.toBeNull();
      cleanup();
    }
    expect(play).toHaveBeenCalledTimes(2);
  });
});

describe("the entrance's pause and play control", () => {
  it("is a named button outside the hidden backdrop, pauses the video, and plays it again", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    render(<EntranceBackdrop backdrop={backdrop} />);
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
  });

  it("stays paused: a later touch or scroll does not start a video the visitor stopped, even one the browser first refused", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.reject(new Error("NotAllowedError")));
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    render(<EntranceBackdrop backdrop={backdrop} />);
    await Promise.resolve();
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Pause the background video" }));
    window.dispatchEvent(new Event("pointerdown"));
    window.dispatchEvent(new Event("scroll"));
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
