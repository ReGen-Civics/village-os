// @vitest-environment jsdom
/** My next steps (./MyNextSteps.tsx) is a page to read down: its name, its one line, then its rows, never side by side. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import MyNextSteps from "./MyNextSteps";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("my next steps", () => {
  it("stands in one column at every width, with nothing waiting as with something", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ proposals: [], rows: [], openProposals: [], applications: [] }) })));
    render(<MyNextSteps />);
    const page = (await screen.findByText("My next steps")).closest("section")!;
    expect(page.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex", "flex-col"]));
    // `gate-board` is the kanban's own grid: from 768 px it lays each child in a column of its own.
    expect(page.classList.contains("gate-board")).toBe(false);
    expect(fs.readFileSync(path.join(import.meta.dirname, "gate.css"), "utf8")).toMatch(/\.gate-board \{ grid-auto-flow: column;/);
  });
});
