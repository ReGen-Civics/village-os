// @vitest-environment jsdom
/**
 * A choice whose label hides its input gets its ring from the keyboard and from nothing else. What the browser counts as
 * "by the keyboard" is the browser's own (`:focus-visible`); this holds what the page makes of its answer.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { installKeyboardRing } from "./keyboardRing";

let byKeys = true;
const matches = Element.prototype.matches;

beforeAll(() => installKeyboardRing());
afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

const reach = (el: HTMLElement) => {
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, s: string) { return s === ":focus-visible" ? byKeys : matches.call(this, s); });
  el.focus();
};
const marked = () => Array.from(document.querySelectorAll("label")).filter((l) => l.hasAttribute("data-by-keys")).map((l) => l.id);

describe("the mark a label's ring asks for", () => {
  it("is on the label whose input the keyboard reached, and goes when a finger reaches it", () => {
    document.body.innerHTML = '<label id="a"><input type="radio" name="n" id="one" />One</label><label id="b"><input type="radio" name="n" id="two" />Two</label>';
    byKeys = true;
    reach(document.getElementById("one")!);
    expect(marked()).toEqual(["a"]);
    document.getElementById("one")!.blur();
    byKeys = false;
    reach(document.getElementById("one")!);
    expect(marked()).toEqual([]);
  });

  it("asks nothing of the page itself, which a window may name when it gets the focus back", () => {
    // A listener's error never reaches whoever dispatched the event: the window hears it, as the village's crash report does.
    const heard: string[] = [];
    const hear = (e: ErrorEvent) => { heard.push(e.message); e.preventDefault(); };
    window.addEventListener("error", hear);
    document.dispatchEvent(new FocusEvent("focusin"));
    window.removeEventListener("error", hear);
    expect(heard).toEqual([]);
  });

  it("asks nothing of a field that has no label around it", () => {
    document.body.innerHTML = '<label id="a" for="name">Name</label><input id="name" />';
    byKeys = true;
    expect(() => reach(document.getElementById("name")!)).not.toThrow();
    expect(marked()).toEqual([]);
  });

  it("draws a ring only together with the focus itself, and the page installs it", () => {
    const src = path.resolve(import.meta.dirname, "..");
    expect(fs.readFileSync(path.join(src, "index.css"), "utf8")).toContain("@custom-variant by-keys (&[data-by-keys]:focus-within);");
    expect(fs.readFileSync(path.join(src, "main.tsx"), "utf8")).toContain("\ninstallKeyboardRing();");
  });
});
