// @vitest-environment jsdom
/**
 * THE UNDO BAR IS NOT COVERED BY A DIALOG (polish after train 148, P8: "a modal can cover the Undo bar").
 *
 * An act held for ten seconds can be stopped only from the Undo bar. A dialog opened in that time is drawn after the
 * bar, and at the same layer it covered it, so the one control that could still stop the act was under a veil. The
 * bar now sits one step above the dialog layers and below the layers that must win.
 *
 * A browser would settle this by looking, and jsdom cannot stack layers. So the layers are read where they are
 * written: every overlay that draws a full-screen veil in the shared dialog, alert dialog, sheet and admin search
 * components, and the bar's own class, compared as numbers. If a new dialog layer goes in at or above the bar's, this
 * fails by name.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import UndoBar from "./UndoBar";
import { cancelUndo, holdUndo } from "./adminUndo";

const SRC = path.resolve(__dirname, "../..");

/** The z-index a class string names: `z-50`, or `z-[55]`. Null when it names none. */
function layerOf(classes: string): number | null {
  const m = /(?:^|\s)z-(?:\[(\d+)\]|(\d+))(?=\s|$)/.exec(classes);
  return m ? Number(m[1] ?? m[2]) : null;
}

afterEach(() => {
  cancelUndo();
  cleanup();
});

describe("the Undo bar's layer", () => {
  it("is drawn while an act is held, and sits above every dialog layer the shared components draw", () => {
    holdUndo("Saved the change.", () => {});
    const { container } = render(<UndoBar />);
    const bar = container.querySelector<HTMLElement>("[data-undo-bar]");
    expect(bar, "the bar is not drawn while an act is held").not.toBeNull();
    const own = layerOf(bar!.className);
    expect(own, "the bar names no layer").not.toBeNull();

    // Every full-screen layer the shared dialogs draw: the veil (`fixed inset-0`) of each, read from its source.
    const files = ["components/ui/dialog.tsx", "components/ui/alert-dialog.tsx", "components/ui/sheet.tsx", "components/admin/search/AdminSearch.tsx"];
    const seen: Array<[string, number]> = [];
    for (const f of files) {
      const text = fs.readFileSync(path.join(SRC, f), "utf8");
      for (const m of Array.from(text.matchAll(/["'`]([^"'`]*\bfixed inset-0\b[^"'`]*)["'`]/g))) {
        const z = layerOf(m[1]);
        if (z !== null) seen.push([f, z]);
      }
    }
    // The floor: each of the four files draws a veil, so an empty read cannot pass.
    expect(new Set(seen.map(([f]) => f)).size).toBe(files.length);
    for (const [f, z] of seen) expect(own!, `${f} draws a layer at z-${z}`).toBeGreaterThan(z);
  });

  it("stays below the layers that must win over it: the toasts, break-glass and the reward moment", () => {
    holdUndo("Saved the change.", () => {});
    const { container } = render(<UndoBar />);
    const own = layerOf(container.querySelector<HTMLElement>("[data-undo-bar]")!.className)!;
    const winners: Array<[string, RegExp]> = [
      ["components/BreakGlass.tsx", /fixed inset-0 z-\[(\d+)\]/],
      ["components/RewardMoment.tsx", /fixed inset-0 z-\[(\d+)\]/],
    ];
    for (const [f, re] of winners) {
      const m = re.exec(fs.readFileSync(path.join(SRC, f), "utf8"));
      expect(m, `${f} no longer draws a numbered full-screen layer`).not.toBeNull();
      expect(own, f).toBeLessThan(Number(m![1]));
    }
  });
});
