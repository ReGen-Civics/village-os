// @vitest-environment jsdom
/**
 * THE PHONE'S FIXES & FEATURES BUTTON READS AS THE PAGE'S ONE CLEAR CALL (the live test of 1.4.47, 4 Dec 2026: a dark
 * circle with a thin outline on a dark page was hard to see). It is filled with the fill and ink of the form's own
 * primary buttons ("Next", "Go on with no picture": BTN_PRIMARY in components/journey/look.ts), reused exactly, so no
 * new class reaches a member's first view; and the fill is measured against the mark on it and against the page under
 * it, in the light page and in the night mode (`:root[data-mode="dark"]`, which paints the night's sand and ground).
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FixesButton } from "./FixesButton";
import { BTN_PRIMARY } from "@/components/journey/look";
import { edgeContrast, schemeVars } from "@/test/tokenContrast";

afterEach(cleanup);

const CSS = fs.readFileSync(path.resolve(import.meta.dirname, "../../index.css"), "utf8");
const pal = (name: string) => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(CSS);
  if (!m) throw new Error(`no --${name} in index.css`);
  return m[1];
};

/** The light page, on both grounds it can have, and the night mode's own sand and ground. */
const SCHEMES: Array<[string, Record<string, string>]> = [
  ["light, the platform's gray", schemeVars("light")],
  ["light, the day's ground", schemeVars("light", { "--background": pal("pal-day-ground") })],
  ["night mode", schemeVars("light", { "--sheet-notice": pal("pal-night-accent"), "--background": pal("pal-night-ground") })],
];

const own = (cls: string) => cls.split(/\s+/).filter((c) => /^(bg|text)-(notice|background)$/.test(c) || c === "hover:bg-notice/90");

describe("the phone's Fixes & features button", () => {
  it("is filled with exactly the fill, ink and hover of the form's own primary buttons", () => {
    render(<FixesButton hidden={false} style={{}} onFocus={() => {}} />);
    const button = screen.getByRole("button", { name: "Fixes & features" });
    expect(own(button.className).sort()).toEqual(own(BTN_PRIMARY).sort());
    expect(own(BTN_PRIMARY).length).toBe(3);
    // Nothing of the old dark circle is left to fight the fill.
    expect(button.className).not.toMatch(/(^|\s)bg-card(\s|$)/);
    // The round shape the corner's geometry test pins is kept.
    expect(button.className).toMatch(/(^|\s)size-12(\s|$)/);
  });

  for (const [scheme, vars] of SCHEMES) {
    it(`in ${scheme}: the mark clears 4.5:1 on the fill, and the fill clears 3:1 on the page`, () => {
      expect(edgeContrast("border-background", "bg-notice", vars)).toBeGreaterThanOrEqual(4.5);
      expect(edgeContrast("border-notice", "bg-background", vars)).toBeGreaterThanOrEqual(3);
    });
  }
});
