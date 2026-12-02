// @vitest-environment jsdom
/**
 * Beyond the role on the page (the lead, 1 Dec 2026): the form keeps every word, the village's own wording shows
 * where it wrote some, and a section left empty draws NOTHING for anyone.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const prompts = vi.hoisted(() => ({ value: { grow: null, team: null, land: null, gift: null } as Record<string, string | null> }));
vi.mock("@/lib/gameApi", () => ({
  gameFetch: vi.fn(async () => ({ ok: true, json: async () => ({ prompts: prompts.value }) })),
}));

import { BEYOND_PROMPTS, type BeyondAnswers } from "@shared/beyondTheRole";
import BeyondTheRoleFields from "./BeyondTheRoleFields";
import BeyondTheRoleRead from "./BeyondTheRoleRead";

afterEach(() => {
  cleanup();
  prompts.value = { grow: null, team: null, land: null, gift: null };
});

const EMPTY: BeyondAnswers = { grow: "", team: "", land: "", gift: "" };

describe("the form (look A)", () => {
  it("asks all four, each with its mic, says it is optional, and keeps an answer exactly as typed", () => {
    const changes: BeyondAnswers[] = [];
    render(<BeyondTheRoleFields value={EMPTY} onChange={(b) => changes.push(b)} idPrefix="t" />);
    expect(screen.getByRole("heading", { name: "Beyond the role" })).toBeTruthy();
    expect(screen.getByText("All of this is optional. Your proposal sends the same with or without it.")).toBeTruthy();
    for (const p of Object.values(BEYOND_PROMPTS)) expect(screen.getByLabelText(p)).toBeTruthy();
    expect(document.querySelectorAll("[data-beyond-prompt]")).toHaveLength(4);
    fireEvent.change(screen.getByLabelText(BEYOND_PROMPTS.grow), { target: { value: "  Patience.\nI rush. " } });
    expect(changes.at(-1)).toEqual({ ...EMPTY, grow: "  Patience.\nI rush. " });
  });
  it("draws the village's own wording where it wrote some, and the platform's elsewhere", async () => {
    prompts.value = { grow: null, team: null, land: "What do you hope your work makes possible for Riverbend and its people?", gift: null };
    render(<BeyondTheRoleFields value={EMPTY} onChange={() => {}} idPrefix="t" />);
    expect(await screen.findByLabelText("What do you hope your work makes possible for Riverbend and its people?")).toBeTruthy();
    expect(screen.getByLabelText(BEYOND_PROMPTS.grow)).toBeTruthy();
  });
  it("with the host titling the step, draws no second heading and takes the host's name", () => {
    render(
      <>
        <h2 id="host">Beyond the role</h2>
        <BeyondTheRoleFields value={EMPTY} onChange={() => {}} idPrefix="t" headingId="host" hideTitle />
      </>,
    );
    expect(screen.getAllByRole("heading", { name: "Beyond the role" })).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Beyond the role" })).toBeTruthy();
  });
});

describe("the read", () => {
  const WRITTEN: BeyondAnswers = { grow: "Patience,  honestly.\nI rush.", team: "", land: "Soil that holds water.", gift: "" };

  it("an empty section, or none at all, draws NOTHING for a reviewer or for the person", () => {
    for (const answers of [null, undefined, EMPTY, { ...EMPTY, grow: "   " }]) {
      for (const mode of ["reviewer", "own"] as const) {
        const { container } = render(<BeyondTheRoleRead answers={answers} mode={mode} />);
        expect(container.innerHTML, `${mode} ${JSON.stringify(answers)}`).toBe("");
        cleanup();
      }
    }
  });
  it("a reviewer reads it folded, the answered prompts only, each answer as written, with no count and nothing to answer", () => {
    const { container } = render(<BeyondTheRoleRead answers={WRITTEN} mode="reviewer" />);
    const fold = container.querySelector("details[data-beyond-read='reviewer']") as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")?.textContent).toBe("In their own words, beyond the role");
    expect(Array.from(fold.querySelectorAll("[data-beyond-answer]")).map((e) => e.getAttribute("data-beyond-answer"))).toEqual(["grow", "land"]);
    expect(fold.querySelector("[data-beyond-answer='grow'] p:last-child")?.textContent).toBe("Patience,  honestly.\nI rush.");
    expect(fold.querySelectorAll("button, input, textarea, select")).toHaveLength(0);
    expect(fold.textContent).not.toMatch(/\d+ of 4|answered|missing/i);
  });
  it("the person reads their own back, read-only, and is told who else reads it", async () => {
    render(<BeyondTheRoleRead answers={WRITTEN} mode="own" />);
    expect(screen.getByRole("heading", { name: "Your words, beyond the role" })).toBeTruthy();
    expect(screen.getByText("Only the people who decide your proposal, and the people asked about it, read these.")).toBeTruthy();
    expect(screen.getByText("Soil that holds water.")).toBeTruthy();
    expect(document.querySelectorAll("textarea, input")).toHaveLength(0);
    await waitFor(() => expect(screen.getByText(BEYOND_PROMPTS.land)).toBeTruthy());
  });
});
