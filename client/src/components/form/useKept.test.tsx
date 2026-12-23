// @vitest-environment jsdom
/**
 * Half-written words wait with the place they were written for (useKept.ts). The one that matters most: when the place under
 * a box changes and the box itself does not, the last place's words are neither shown nor stored under the next one.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let me: { user: { id: string } } | undefined;
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => me }));

import { DRAFT_PREFIX, forgetChatDrafts } from "@/components/chat/draftStore";
import { useKept } from "./useKept";

const stored = () => Object.keys(window.sessionStorage).filter((k) => k.startsWith(DRAFT_PREFIX)).sort();
const open = (place = "note:rowan", saved = "") => renderHook((p: { place: string; saved: string }) => useKept(p.place, p.saved), { initialProps: { place, saved } });

beforeEach(() => {
  me = { user: { id: "u-ben" } };
});
afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("words kept for one place", () => {
  it("are there again when the place is opened again, for the same member only", () => {
    const first = open();
    act(() => first.result.current[1]("Half a thought"));
    first.unmount();
    expect(open().result.current[0]).toBe("Half a thought");
    me = { user: { id: "u-ana" } };
    expect(open().result.current[0]).toBe("");
  });

  it("never follow the box to the next place, on screen or in the store", () => {
    const box = open("note:rowan");
    act(() => box.result.current[1]("For Rowan"));
    box.rerender({ place: "note:sam", saved: "" });
    expect(box.result.current[0]).toBe("");
    expect(stored()).toEqual([`${DRAFT_PREFIX}u-ben:kept:note:rowan`]);
    act(() => box.result.current[1]("For Sam"));
    box.rerender({ place: "note:rowan", saved: "" });
    expect(box.result.current[0]).toBe("For Rowan");
  });

  it("are dropped when they are set back to what is saved, and forgotten on a save without leaving the screen", () => {
    const box = open("guide:1", "Asked about the ovens.");
    expect(box.result.current[0]).toBe("Asked about the ovens.");
    act(() => box.result.current[1]("Asked about the ovens. Likes gas."));
    expect(stored()).toHaveLength(1);
    act(() => box.result.current[1]("Asked about the ovens."));
    expect(stored()).toHaveLength(0);
    act(() => box.result.current[1]("New words"));
    act(() => box.result.current[2]());
    expect([box.result.current[0], stored().length]).toEqual(["New words", 0]);
    // An emptied box is a change too: it stays empty and does not spring back to the saved words.
    act(() => box.result.current[1](""));
    expect(box.result.current[0]).toBe("");
    box.unmount();
    expect(open("guide:1", "Asked about the ovens.").result.current[0]).toBe("");
  });

  it("can be dropped after the page has gone, as an answer that comes back late does", () => {
    const box = open();
    act(() => box.result.current[1]("Sent with the letter"));
    const set = box.result.current[1];
    box.unmount();
    set((was: string) => (was === "Sent with the letter" ? "" : was));
    expect(stored()).toHaveLength(0);
  });

  it("hold a form as well as a line, and two changes before a draw build on each other", () => {
    const form = renderHook(() => useKept<Record<string, string>>("scorecard:rowan", {}));
    act(() => {
      form.result.current[1]((f) => ({ ...f, c1: "strong" }));
      form.result.current[1]((f) => ({ ...f, c2: "solid" }));
    });
    form.unmount();
    expect(renderHook(() => useKept<Record<string, string>>("scorecard:rowan", {})).result.current[0]).toEqual({ c1: "strong", c2: "solid" });
  });

  it("are never stored for a visitor, go at sign-out, and a damaged draft opens as nothing kept", () => {
    me = undefined;
    const visitor = open();
    act(() => visitor.result.current[1]("Mine"));
    expect([visitor.result.current[0], stored().length]).toEqual(["Mine", 0]);
    visitor.rerender({ place: "note:sam", saved: "" });
    expect(visitor.result.current[0]).toBe("");

    me = { user: { id: "u-ben" } };
    const mine = open();
    act(() => mine.result.current[1]("Mine"));
    expect(stored()).toHaveLength(1);
    forgetChatDrafts();
    expect(stored()).toHaveLength(0);
    window.sessionStorage.setItem(`${DRAFT_PREFIX}u-ben:kept:note:torn`, "{not json");
    expect(open("note:torn", "saved").result.current[0]).toBe("saved");
  });
});
