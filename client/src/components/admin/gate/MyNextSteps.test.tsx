// @vitest-environment jsdom
/**
 * MY NEXT STEPS SAYS WHAT IS DUE NOW, AND WHO MOVES FIRST ON THE REST (23 Dec 2026). It listed every act a person might take
 * as one list under "something waiting on you", so a call the applicant had not booked read as the reader's to write up.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import MyNextSteps from "./MyNextSteps";

const row = (ref: string, firstName: string, more: Record<string, unknown>) => ({ ref, firstName, roles: ["Chef"], stage: "review", acts: [], waiting: [], waits: "team", turn: null, scoreRole: null, ...more });
const answer = (rows: unknown[], status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ rows }), { status, headers: { "Content-Type": "application/json" } })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const list = (which: "due" | "later") => Array.from(document.querySelectorAll(`[data-gate-my-steps-list="${which}"] [data-gate-my-steps-row]`)).map((e) => e.getAttribute("data-gate-my-steps-row"));
const rowOf = (ref: string) => document.querySelector(`[data-gate-my-steps-row="${ref}"]`) as HTMLElement;

describe("My next steps", () => {
  it("lists what is due now first, then the ones where somebody else moves first, saying who", async () => {
    answer([
      row("op-a", "Ana", { acts: ["score"], waits: "applicant", turn: "books", scoreRole: "Chef Lead" }),
      row("op-b", "Ben", { waiting: ["write_times"], turn: "writes" }),
      row("op-c", "Cy", { stage: "agreement", acts: ["decide"], waits: "circle" }),
      row("op-d", "Dee", { stage: "review", acts: ["score"], waits: "day", turn: "ahead" }),
      row("op-f", "Fay", { stage: "review", acts: ["score"], waits: "day", turn: "opens" }),
      row("op-e", "Eli", { stage: "final_interview", acts: ["send_to_circle"], waits: "applicant" }),
      row("op-g", "Gus", { stage: "review", acts: ["review"], waits: "day" }),
    ]);
    render(<MyNextSteps />);
    await screen.findByText("Ben");
    expect(list("due")).toEqual(["op-b"]);
    expect(list("later")).toEqual(["op-a", "op-c", "op-d", "op-f", "op-e", "op-g"]);
    // What is due opens the application at the act that does it.
    const due = rowOf("op-b").querySelector("a") as HTMLAnchorElement;
    expect(due.textContent).toBe("Send them times to talk. There is no link for them to book");
    expect(due.getAttribute("href")).toMatch(/id=op-b#walk-act$/);
    // Reading somebody opens on the person.
    expect(rowOf("op-g").querySelector("a")?.getAttribute("href")).toMatch(/id=op-g$/);
    expect(rowOf("op-a").textContent).toContain("Ana books a time to talk first. Then:");
    expect(rowOf("op-a").textContent).toContain("Write up your conversation (Chef Lead)");
    expect(rowOf("op-c").textContent).toContain("The circle is reading it. Then:");
    expect(rowOf("op-d").textContent).toContain("The call is booked and still to come. Then:");
    expect(rowOf("op-f").textContent).toContain("This role's review has not opened yet. Then:");
    // Before the review opens no conversation is in play: it is still the review, never a call.
    expect(rowOf("op-g").textContent).toContain("This role's review has not opened yet. Then:");
    expect(rowOf("op-e").textContent).toContain("Eli sends it on when they are ready, or you can for them:");
  });

  it("with nothing due it says so, and still shows what comes after somebody else", async () => {
    answer([row("op-a", "Ana", { acts: ["score"], waits: "applicant", turn: "books" })]);
    render(<MyNextSteps />);
    await screen.findByText("Nothing waits on you now.");
    expect(list("later")).toEqual(["op-a"]);
    cleanup();
    // CONTROL: with nothing at all, there is no second heading over nothing.
    answer([]);
    render(<MyNextSteps />);
    await screen.findByText("Nothing waits on you now.");
    expect(screen.queryByText("Somebody else moves first")).toBeNull();
  });

  it("a list that did not load is never read as nothing waiting, and can be tried again", async () => {
    answer([], 500);
    render(<MyNextSteps />);
    await screen.findByText("Your next steps did not load.");
    expect(screen.queryByText("Nothing waits on you now.")).toBeNull();
    answer([row("op-b", "Ben", { waiting: ["review"] })]);
    fireEvent.click(screen.getByText("Try again"));
    expect(await screen.findByText("Ben")).toBeTruthy();
  });

  it("stands in one column at every width, with nothing waiting as with something", async () => {
    answer([]);
    render(<MyNextSteps />);
    const page = (await screen.findByText("My next steps")).closest("section")!;
    expect(page.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex", "flex-col"]));
    // `gate-board` is the kanban's own grid: from 768 px it lays each child in a column of its own.
    expect(page.classList.contains("gate-board")).toBe(false);
    expect(fs.readFileSync(path.join(import.meta.dirname, "gate.css"), "utf8")).toMatch(/\.gate-board \{ grid-auto-flow: column;/);
  });
});
