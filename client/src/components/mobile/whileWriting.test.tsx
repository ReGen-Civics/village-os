// @vitest-environment jsdom
/**
 * THE MARK WHILE SOMEBODY WRITES (whileWriting.ts): on when a field takes the focus, and gone when the field goes, also
 * when it is taken out of the page with the focus still in it. A mark that stayed would keep the corner's button away
 * from every page after it.
 */
import { act, cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStepsOutWhileWriting } from "./whileWriting";

function Corner() {
  useStepsOutWhileWriting();
  return null;
}
const marked = () => document.documentElement.hasAttribute("data-writing");
const focus = (el: Element | null) => act(() => (el as HTMLElement).focus());
const soon = () => act(() => { vi.advanceTimersByTime(300); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.innerHTML = ""; });

describe("the mark while somebody writes", () => {
  it("stands while a field has the focus, whichever field, and goes with it", () => {
    const { container } = render(<><Corner /><input aria-label="a" /><textarea aria-label="b" /><select aria-label="c" /><div contentEditable="true" tabIndex={0} suppressContentEditableWarning /></>);
    expect(marked()).toBe(false);
    for (const el of Array.from(container.children)) {
      focus(el);
      expect(marked(), el.tagName).toBe(true);
      soon();
      expect(marked(), `${el.tagName}, a while later`).toBe(true);
    }
    act(() => (document.activeElement as HTMLElement).blur());
    expect(marked()).toBe(false);
  });

  it("does not stand for a tick, a choice or a button", () => {
    const { container } = render(<><Corner /><input type="checkbox" /><input type="radio" /><input type="button" /><button type="button">Go</button></>);
    for (const el of Array.from(container.children)) {
      focus(el);
      expect(marked(), el.outerHTML).toBe(false);
    }
  });

  it("goes when the sheet that holds the field closes while somebody is writing in it", () => {
    let close: () => void = () => undefined;
    function Sheet() {
      const [open, setOpen] = useState(true);
      close = () => setOpen(false);
      return open ? <form><textarea /></form> : <p>Sent</p>;
    }
    const { container } = render(<><Corner /><Sheet /></>);
    focus(container.querySelector("textarea"));
    expect(marked()).toBe(true);
    act(() => close());
    soon();
    expect(marked()).toBe(false);
  });

  it("goes when the page itself throws the field away", () => {
    render(<Corner />);
    const field = document.body.appendChild(document.createElement("textarea"));
    focus(field);
    expect(marked()).toBe(true);
    field.remove();
    soon();
    expect(marked()).toBe(false);
    const looks = vi.spyOn(document.documentElement, "toggleAttribute");
    soon();
    soon();
    expect(looks, "and nothing goes on looking").not.toHaveBeenCalled();
    looks.mockRestore();
  });

  it("stands for a field that had the focus before the corner came, and goes when the corner goes", () => {
    const field = document.body.appendChild(document.createElement("textarea"));
    focus(field);
    const corner = render(<Corner />);
    expect(marked()).toBe(true);
    corner.unmount();
    expect(marked()).toBe(false);
    soon();
    act(() => field.blur());
    focus(field);
    soon();
    expect(marked(), "with no corner on the page nothing is marked any more").toBe(false);
  });
});
