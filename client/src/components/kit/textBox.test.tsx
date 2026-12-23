// @vitest-environment jsdom
/** The kit's one text box import hands out the text box standard's own pieces, and the side panel takes its half rule. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contrastRatio } from "@shared/brandTokens";
import { KitComposer, KitTextBox } from "./textBox";
import ChatComposer from "@/components/chat/ChatComposer";
import GrowingTextField from "@/components/form/GrowingTextField";
import { findPanel } from "@/components/form/growRoom";
import { KitPage } from "./KitPage";

afterEach(cleanup);

describe("kit/textBox", () => {
  it("hands out the standard's growing text box and the app's one chat composer", () => {
    expect(KitTextBox).toBe(GrowingTextField);
    expect(KitComposer).toBe(ChatComposer);
  });

  it("marks the side panel's slot, so a box inside it grows to half the panel", () => {
    const { container } = render(
      <KitPage panel={<KitTextBox aria-label="Ask" value="" onChange={() => {}} />} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything">
        <p>Work</p>
      </KitPage>,
    );
    const box = container.querySelector("[data-text-field]") as HTMLElement;
    expect(findPanel(box)).toBe(container.querySelector("[data-kit-panel-body]"));
  });
});

describe("kit/textBox: a field looks like a field at rest", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const css = fs.readFileSync(path.join(here, "kit.css"), "utf8");
  const indexCss = fs.readFileSync(path.join(here, "..", "..", "index.css"), "utf8");
  const night = (name: string) => new RegExp(`--pal-night-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(indexCss)![1];

  it("draws an edge from the kit's line token inside the page, the side panel and the slip", () => {
    const rule = /:where\(\.kit-page, \.kit-side, \.kit-slip\) \[data-text-field\] \{([^}]*)\}/.exec(css)![1];
    expect(rule).toMatch(/border:\s*1px solid var\(--kit-line\)/);
    // the right padding is the standard's, so the mic keeps its room
    expect(rule).not.toMatch(/padding:/);
  });

  it("keeps the night edge at 3:1 or better against the ground, a panel and a raised panel", () => {
    // --kit-line is the garden's line, which is the night edge
    for (const against of ["ground", "panel", "panel-raised"]) expect(contrastRatio(night("edge"), night(against))).toBeGreaterThanOrEqual(3);
  });

  it("inside the admin's own pages, reads the pane's tokens and never the garden's night", () => {
    // Admin > Pages sits in the garden's kit-page, light in Golden Hour. The kit's names are resolved where they are
    // declared, so without a set of its own on the pane a field there kept the garden's night ground on a light panel.
    const block = (selector: string) => {
      const at = css.indexOf(`${selector} {`);
      expect(at, `kit.css declares ${selector}`).toBeGreaterThanOrEqual(0);
      return css.slice(at, css.indexOf("}", at));
    };
    const names = (body: string) => Array.from(body.matchAll(/(--kit-[a-z-]+):/g), (m) => m[1]);
    const kitNames = names(block(`:where([class*="kit-"])`));
    expect(kitNames).toContain("--kit-ground");
    const pane = block(`.admin-root, .admin-root :where([class*="kit-"])`);
    expect(names(pane).sort()).toEqual([...kitNames].sort());
    expect(pane).not.toMatch(/--garden-/);
    expect(pane).toMatch(/--kit-ground:\s*var\(--background\)/);
  });

  it("keeps a long placeholder to one line, cut at the box's edge with no dots", () => {
    const rule = /\[data-text-field\]::placeholder \{([^}]*)\}/.exec(css)![1];
    expect(rule).toMatch(/white-space:\s*nowrap/);
    expect(rule).toMatch(/text-overflow:\s*clip/);
    expect(rule).not.toMatch(/ellipsis/);
  });

  it("leaves the box bare inside a frame that wears its own edge", () => {
    const rule = /\[data-text-frame\]\.kit-one-edge > \[data-text-field\] \{([^}]*)\}/.exec(css)![1];
    expect(rule).toMatch(/border:\s*0;/);
    expect(rule).toMatch(/outline:\s*none/);
  });
});
