// @vitest-environment jsdom
/**
 * A DOOR TO WHERE THE ACT IS DONE (23 Dec 2026). Opened in place it hands the page the address it lands on
 * (openProposal/Walkthrough.tsx brings the part an address names into view, and again as the page grows), and puts the focus
 * there with the eye. A reader who has moved on keeps their focus.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MouseEvent } from "react";
import { MY_ACTS, WAITING_ACTS } from "@shared/myNextStep";
import { doorTo, landsAt, viewDoor } from "./cardDoor";

const press = (over: Partial<MouseEvent<HTMLAnchorElement>> = {}) => {
  const e = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, preventDefault: vi.fn(), ...over };
  return e as unknown as MouseEvent<HTMLAnchorElement> & { preventDefault: ReturnType<typeof vi.fn> };
};
const draw = (html: string) => { document.body.innerHTML = html; };

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, "", "/admin?place=gate&view=board");
});
afterEach(() => {
  vi.useRealTimers();
  draw("");
  window.history.replaceState(null, "", "/");
});

describe("a door to one of the Gate's views", () => {
  it("is a real address, with the part it goes to", () => {
    expect(viewDoor("next-steps", {}).href).toBe("/admin?place=gate&view=next-steps");
    expect(doorTo("op-1", null).href).toBe("/admin?place=gate&view=application&id=op-1");
    expect(doorTo("op-1", "walk-act").href).toBe("/admin?place=gate&view=application&id=op-1#walk-act");
  });

  it("lands every act where it is done, and somebody to read on the person, at the top of their page", () => {
    const acts = Array.from(new Set([...MY_ACTS, ...WAITING_ACTS]));
    expect(acts.filter((a) => landsAt(a) === null)).toEqual(["review"]);
    for (const a of acts.filter((x) => x !== "review")) expect(landsAt(a), a).toMatch(/^(walk-act|scorecards|walk-references|op-round|op-decide-panel)$/);
  });

  it("opens a member's proposal on its own page, which the Gate does not draw yet", () => {
    const open = vi.fn();
    const e = press();
    const door = doorTo("sa-m1", null, open);
    expect(door.href).toBe("/role-applications/sa-m1");
    door.onClick(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("opens in place on a plain press, and leaves a held key, another button or a page with no opener to the browser", () => {
    const open = vi.fn();
    const plain = press();
    doorTo("op-1", null, open).onClick(plain);
    expect(open).toHaveBeenCalledWith("application", { id: "op-1" });
    expect(plain.preventDefault).toHaveBeenCalled();
    for (const held of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) {
      const e = press(held);
      doorTo("op-1", null, open).onClick(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    const alone = press();
    doorTo("op-1", "walk-act").onClick(alone);
    expect(alone.preventDefault).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("names the part in the address, and puts the focus on it once the page has drawn it", () => {
    doorTo("op-1", "walk-act", (view, params) => window.history.pushState(null, "", `/admin?place=gate&view=${view}&id=${params?.id}`)).onClick(press());
    expect(window.location.search + window.location.hash).toBe("?place=gate&view=application&id=op-1#walk-act");
    vi.advanceTimersByTime(600);
    draw('<section id="walk-act">the act</section>');
    vi.advanceTimersByTime(200);
    expect(document.activeElement?.id).toBe("walk-act");
  });

  it("never takes the focus from a reader who has put it somewhere, and gives up on a part the page never draws", () => {
    doorTo("op-1", "walk-act", vi.fn()).onClick(press());
    draw('<input id="theirs" /><section id="walk-act">the act</section>');
    document.getElementById("theirs")!.focus();
    vi.advanceTimersByTime(400);
    expect(document.activeElement?.id).toBe("theirs");
    draw("");
    doorTo("op-1", "nowhere", vi.fn()).onClick(press());
    vi.advanceTimersByTime(20_000);
    expect(vi.getTimerCount()).toBe(0);
  });
});
