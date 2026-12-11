// @vitest-environment jsdom
/**
 * A TYPED SPANISH ANSWER IN ENGLISH, ON THIS DEVICE (the lead, 11 Dec 2026: "On-device browser"; TypedEnglish.tsx).
 *
 *   - With the browser's on-device Translator: a press translates the answer here and draws it, labelled; nothing is
 *     sent anywhere (no fetch, no XHR, no beacon carries the words).
 *   - Without one (phones, Firefox, Safari): no button at all, and one line says where it works.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TypedEnglish, TypedEnglishWhere } from "./TypedEnglish";

const ANSWER = "Vivo cerca del portón y quiero cuidarlo cada mañana.";
const LABEL = "Translated into English by your browser, on this device. Not saved.";

/** Everything that could carry the words off this device, watched. */
const sent: string[] = [];
beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: { body?: unknown }) => {
    sent.push(`fetch ${String(url)} ${String(init?.body ?? "")}`);
    return new Response("{}");
  }));
  vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(function (body?: unknown) {
    sent.push(`xhr ${String(body ?? "")}`);
  });
  Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: vi.fn((url: string, body?: unknown) => (sent.push(`beacon ${url} ${String(body ?? "")}`), true)) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A stand-in for Chrome's on-device Translator. */
const withTranslator = (opts: { availability?: string; translate?: (t: string) => Promise<string> } = {}) => {
  const translate = vi.fn(opts.translate ?? (async () => "I live near the gate and want to look after it every morning."));
  const create = vi.fn(async () => ({ translate, destroy: vi.fn() }));
  vi.stubGlobal("Translator", { availability: vi.fn(async () => opts.availability ?? "available"), create });
  return { create, translate };
};

describe("with the browser's on-device Translator", () => {
  it("a press translates the answer on this device and draws it, labelled; nothing carries the words anywhere", async () => {
    const { create, translate } = withTranslator();
    const { container } = render(<TypedEnglish text={ANSWER} />);
    expect(container.querySelector("[data-typed-english]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "In English" }));
    await waitFor(() => expect(container.querySelector("[data-typed-english]")).not.toBeNull());
    expect(create).toHaveBeenCalledWith({ sourceLanguage: "es", targetLanguage: "en" });
    expect(translate).toHaveBeenCalledWith(ANSWER);
    const box = container.querySelector("[data-typed-english]")!;
    expect(box.textContent).toContain(LABEL);
    expect(box.textContent).toContain("I live near the gate");
    // Nothing left this device: no request at all, so none with the answer in it.
    expect(sent).toEqual([]);
    expect(sent.join("\n")).not.toContain("portón");
  });

  it("says plainly when the browser has no Spanish to English on this device, or fails", async () => {
    withTranslator({ availability: "unavailable" });
    render(<TypedEnglish text={ANSWER} />);
    fireEvent.click(screen.getByRole("button", { name: "In English" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("This browser can't translate Spanish on this device."));
    cleanup();
    withTranslator({ translate: async () => Promise.reject(new Error("model")) });
    render(<TypedEnglish text={ANSWER} />);
    fireEvent.click(screen.getByRole("button", { name: "In English" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("couldn't translate this just now"));
    expect(sent).toEqual([]);
  });

  it("says nothing about where it works, since it works here", () => {
    withTranslator();
    const { container } = render(<TypedEnglishWhere />);
    expect(container.textContent).toBe("");
  });
});

describe("without one (phones, Firefox, Safari)", () => {
  it("draws no button that cannot work, and says once where it does (CONTROL: the same answer with the Translator has one)", () => {
    vi.stubGlobal("Translator", undefined);
    const { container } = render(
      <>
        <TypedEnglishWhere />
        <TypedEnglish text={ANSWER} />
      </>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("[data-typed-english-where]")?.textContent).toBe("English for typed answers works in desktop Chrome or Edge, translated on your own device.");
    cleanup();
    withTranslator();
    render(<TypedEnglish text={ANSWER} />);
    expect(screen.getByRole("button", { name: "In English" })).toBeTruthy();
  });

  it("an empty answer has nothing to translate", () => {
    withTranslator();
    const { container } = render(<TypedEnglish text="  " />);
    expect(container.textContent).toBe("");
  });
});
