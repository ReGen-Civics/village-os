// @vitest-environment jsdom
/** The power families fold on a phone (admin phone pass, 7 Dec 2026): a row of titles until a search or a tap opens one. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, renderHook } from "@testing-library/react";
import PowerPicker from "./PowerPicker";
import { powerChoices } from "./powerChoices";
import { usePowerGroupsWords } from "./powerGroupsWords";

function screenWidth(px: number) {
  window.matchMedia = ((q: string) => {
    const max = /max-width:\s*(\d+)px/.exec(q);
    return { matches: max ? px <= Number(max[1]) : false, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

afterEach(() => {
  cleanup();
  // @ts-expect-error jsdom has no matchMedia; each test sets its own.
  delete window.matchMedia;
});

function draw() {
  const words = renderHook(() => usePowerGroupsWords()).result.current;
  return render(<PowerPicker choices={powerChoices(() => true)} carried={new Set()} chosen={new Set()} onToggle={() => {}} words={words} />);
}

describe("the power picker's families", () => {
  it("start folded on a phone, and a search opens them to show what it found", () => {
    screenWidth(390);
    const { container } = draw();
    const families = Array.from(container.querySelectorAll("details[data-pg-family]"));
    expect(families.length).toBeGreaterThan(1);
    expect(families.every((d) => !d.hasAttribute("open"))).toBe(true);
    fireEvent.change(container.querySelector('input[type="search"]') as HTMLInputElement, { target: { value: "email" } });
    const found = Array.from(container.querySelectorAll("details[data-pg-family]"));
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((d) => d.hasAttribute("open"))).toBe(true);
  });

  it("control: on a wide screen every family is open", () => {
    screenWidth(1280);
    const { container } = draw();
    const families = Array.from(container.querySelectorAll("details[data-pg-family]"));
    expect(families.length).toBeGreaterThan(1);
    expect(families.every((d) => d.hasAttribute("open"))).toBe(true);
  });
});
