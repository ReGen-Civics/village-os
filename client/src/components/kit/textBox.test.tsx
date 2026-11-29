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

  it("keeps a long placeholder to one line, cut at the box's edge with no dots", () => {
    const rule = /\[data-text-field\]::placeholder \{([^}]*)\}/.exec(css)![1];
    expect(rule).toMatch(/white-space:\s*nowrap/);
    expect(rule).toMatch(/text-overflow:\s*clip/);
    expect(rule).not.toMatch(/ellipsis/);
  });
});
