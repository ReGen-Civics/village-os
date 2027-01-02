// @vitest-environment jsdom
/** The Gate's landings and the kanban's names stand right under the Admin's header, however tall it is (underHeader.ts). */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEADER_ID, underHeader } from "./underHeader";

const room = (el: HTMLElement) => el.style.getPropertyValue("--kit-sticky-top");

/** The header at a height, and a page of the Gate under it. */
function drawn(height: number) {
  document.body.innerHTML = `<header id="${HEADER_ID}"></header><section></section>`;
  const header = document.getElementById(HEADER_ID)!;
  const at = { height };
  header.getBoundingClientRect = () => ({ height: at.height }) as DOMRect;
  return { header, page: document.querySelector("section") as HTMLElement, at };
}

afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("the room under the Admin's header", () => {
  it("knows the header by the id it carries", () => {
    const host = readFileSync(path.resolve(__dirname, "../AdminHelperHost.tsx"), "utf8");
    expect(host).toContain(`export const ADMIN_HEADER_ID = "${HEADER_ID}";`);
  });

  it("is the header's own height, and follows it as it grows and shrinks", () => {
    let told = () => {};
    const watched: Element[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class { constructor(say: () => void) { told = say; } observe(el: Element) { watched.push(el); } disconnect = disconnect; });
    const { header, page, at } = drawn(90.4);
    const gone = underHeader(page);
    expect(room(page)).toBe("90px");
    expect(watched).toEqual([header]);
    // The same page at 1280 while a launch runs: the header takes three rows.
    at.height = 235;
    told();
    expect(room(page)).toBe("235px");
    gone!();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("CONTROL: with no header to measure it says nothing, so the garden's own height stands", () => {
    const { page, header } = drawn(90);
    header.remove();
    expect(underHeader(page)).toBeUndefined();
    expect(room(page)).toBe("");
    expect(underHeader(null)).toBeUndefined();
  });
});
