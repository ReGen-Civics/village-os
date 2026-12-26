// @vitest-environment jsdom
/**
 * A KEY HELD DOWN IN A TEXT BOX (a crash report from production, December 2026: React's "Maximum update depth
 * exceeded" on a page nobody could make loop). Nothing looped. An effect that set the same state after every draw left
 * one more draw waiting behind each keystroke; on a slow page the next keystroke came first, and at fifty in a row
 * React stops the page. Here the keystrokes arrive with no pause at all, which is that page at its slowest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import MicInput from "./MicInput";
import GrowingTextField from "./GrowingTextField";
import DialsView from "@/components/admin/greenhouse/DialsView";
import { useGreenhouseWords } from "@/components/admin/greenhouse/greenhouseWords";

const KEYS = 120;
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let root: Root;
let host: HTMLDivElement;
let wasAct: boolean | undefined;
let stopped: string[];
const heard = (e: ErrorEvent) => {
  stopped.push(String(e.error?.message ?? e.message));
  e.preventDefault();
};

beforeEach(() => {
  // `act` would let every waiting draw run between two keys, which is exactly what a slow page does not do.
  wasAct = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = false;
  stopped = [];
  window.addEventListener("error", heard);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host, { onUncaughtError: (e) => void stopped.push(String((e as Error)?.message ?? e)) });
});
afterEach(async () => {
  root.unmount();
  await pause(0);
  host.remove();
  window.removeEventListener("error", heard);
  env.IS_REACT_ACT_ENVIRONMENT = wasAct;
  vi.unstubAllGlobals();
});

/** The keys land one after another in one task, so no draw left for later ever gets a turn. */
function hold(el: HTMLInputElement | HTMLTextAreaElement, keys = KEYS) {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!;
  for (let i = 0; i < keys; i++) {
    set.call(el, `${el.value}a`);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function OneLine() {
  const [v, setV] = useState("");
  return <label>Name <MicInput value={v} onChange={(e) => setV(e.target.value)} /></label>;
}
function Long() {
  const [v, setV] = useState("");
  return <label>Note <GrowingTextField value={v} onChange={(e) => setV(e.target.value)} /></label>;
}
function Finder() {
  return <DialsView password="test" words={useGreenhouseWords()} launched={false} onOpenView={() => {}} />;
}

describe("a key held down", () => {
  it.each([["one-line field", OneLine], ["long box", Long]])("keeps the page up in the standard %s", async (_name, Box) => {
    root.render(<Box />);
    await pause();
    const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")!;
    hold(el);
    await pause();
    expect(stopped).toEqual([]);
    expect(el.isConnected).toBe(true);
    expect(el.value).toHaveLength(KEYS);
  });

  it("keeps the Greenhouse's finder up, where each key also opens the first answer", async () => {
    const variables = [{ key: "test.dial", label: "a".repeat(KEYS), category: "People", type: "text", value: "1", default: "1", isDefault: true, ring: "open", applyTiming: "immediate" }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ categories: [{ name: "People", variables }], moduleSettings: [] }), { status: 200 })));
    root.render(<Finder />);
    await pause(60);
    const el = host.querySelector<HTMLTextAreaElement>("#gh-find")!;
    hold(el);
    await pause();
    expect(stopped).toEqual([]);
    expect(el.isConnected).toBe(true);
    expect(el.value).toHaveLength(KEYS);
  });
});
