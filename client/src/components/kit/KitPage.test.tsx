// @vitest-environment jsdom
/**
 * THE PAGE SKELETON (PASS-2, 28 Nov 2026): work two thirds and the side panel one third from 1280, one column below
 * with the panel as a sheet rising from a bar at the foot. The panel is a slot, drawn once. The kit costs member pages
 * nothing: its look is kit.css, imported by the kit's own files, and no kit file carries a Tailwind utility.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { KitPage } from "./KitPage";

afterEach(cleanup);

const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, "kit.css"), "utf8");

const page = (extra: Partial<Parameters<typeof KitPage>[0]> = {}) => (
  <KitPage panel={<p>Find anything, then Scarlet</p>} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything" {...extra}>
    <h1>The Store</h1>
  </KitPage>
);

describe("KitPage", () => {
  it("lays the work at two thirds and the panel at one third from 1280, one column below", () => {
    const { container } = render(page());
    expect(container.querySelector("[data-kit-page]")!.classList.contains("kit-page")).toBe(true);
    expect(css).toMatch(/\.kit-page \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/);
    expect(css).toMatch(/@media \(min-width: 80rem\) \{\s*\.kit-page \{ grid-template-columns: minmax\(0, 2fr\) minmax\(0, 1fr\);/);
    expect(screen.getByRole("heading", { name: "The Store" })).toBeTruthy();
  });

  it("draws the side panel's slot once, whatever the width", () => {
    render(page());
    expect(screen.getAllByText("Find anything, then Scarlet")).toHaveLength(1);
    expect(screen.getByRole("complementary", { name: "Scarlet and Find anything" })).toBeTruthy();
  });

  it("raises the panel as a sheet from the bar, and Escape lowers it with focus back on the bar", () => {
    const { container } = render(page({ dock: <button type="button">Save the price</button> }));
    const panel = container.querySelector("[data-kit-panel]")!;
    expect(panel.hasAttribute("data-open")).toBe(false);
    const bar = screen.getByRole("button", { name: "Ask Scarlet or find anything" });
    expect(bar.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("[data-kit-dock]")!.textContent).toBe("Save the price");
    fireEvent.click(bar);
    expect(panel.hasAttribute("data-open")).toBe(true);
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(document.activeElement?.textContent).toContain("Close Scarlet and Find anything");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(panel.hasAttribute("data-open")).toBe(false);
    expect(document.activeElement).toBe(bar);
  });

  it("folds to a thin strip with one press, and the caller keeps it", () => {
    const onFoldChange = vi.fn();
    const { container, rerender } = render(page({ onFoldChange }));
    fireEvent.click(screen.getByRole("button", { name: "Fold Scarlet and Find anything away" }));
    expect(onFoldChange).toHaveBeenCalledWith(true);
    rerender(page({ onFoldChange, folded: true }));
    expect(container.querySelector("[data-kit-page]")!.hasAttribute("data-folded")).toBe(true);
    expect(css).toMatch(/\.kit-page\[data-folded\] \{ grid-template-columns: minmax\(0, 1fr\) 3rem; \}/);
    expect(screen.getByRole("button", { name: "Open Scarlet and Find anything" })).toBeTruthy();
  });

  it("cannot fold where the caller keeps no memory of it", () => {
    render(page());
    expect(screen.queryByRole("button", { name: /Fold/ })).toBeNull();
  });

  it("puts a rail beside the reading column where the place has one", () => {
    const { container } = render(page({ rail: <nav aria-label="Ways in">Ways in</nav> }));
    expect(container.querySelector("[data-kit-rail]")).not.toBeNull();
    expect(container.querySelector("[data-kit-work]")!.hasAttribute("data-rail")).toBe(true);
  });
});

describe("the kit's look", () => {
  it("moves only where motion is welcome", () => {
    const welcome = /@media \(prefers-reduced-motion: no-preference\) \{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g;
    const rest = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(welcome, "");
    for (const decl of rest.match(/(transition|animation)\s*:[^;]*/g) ?? []) expect(decl).toMatch(/:\s*none$/);
    expect(css).toMatch(/prefers-reduced-motion: no-preference/);
  });

  it("uses kit classes only, so no kit file adds a utility to the members' shared stylesheet", () => {
    const files = fs.readdirSync(here).filter((f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f));
    expect(files.length).toBeGreaterThan(4);
    for (const file of files) {
      const source = fs.readFileSync(path.join(here, file), "utf8");
      expect(source, file).toMatch(/import "\.\/kit\.css";/);
      const literals = Array.from(source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)).map((m) => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, " "));
      for (const token of literals.flatMap((l) => l.split(/\s+/)).filter(Boolean)) expect(token, `${file}: ${token}`).toMatch(/^kit-/);
      for (const m of Array.from(source.matchAll(/className=\{([a-z][^`"}]*)\}/g))) expect(m[1], file).toMatch(/^(level === 1 \? "kit-h1" : "kit-h2")$/);
    }
  });
});
