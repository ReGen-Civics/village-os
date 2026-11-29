// @vitest-environment jsdom
/**
 * THE CONSEQUENCE PANEL IS A PROPERTY OF THE ACT (PASS-2, 28 Nov 2026): an act that sends, lets someone in or cannot be
 * undone shows "What this does" and "Who is told" in full above its button, and cannot be given the one-line form; an
 * act that moves value is drawn with its slip or not at all; an everyday act shows one line and "more".
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ACT_KINDS, KitAct, KitTells, needsSlip, showsInFull, type KitActProps } from "./KitAct";
import type { KitSlipProps } from "./KitSlip";

afterEach(cleanup);

const slip: KitSlipProps = {
  title: "Paying Tomas for the garden Quest",
  moves: { lines: [{ from: { kind: "account", name: "The village treasury" }, to: { kind: "person", name: "Tomas Reyes" }, amount: 4000, unit: { kind: "token", name: "Seeds", decimals: 2 } }] },
  told: { nobody: true },
  undo: { kind: "new-line" },
  actLabel: "Pay Tomas 40 Seeds",
  onAct: async () => ({ ok: true }),
  readBack: async () => ({ rows: [] }),
};

describe("which kinds stand in full", () => {
  it("is every kind but the everyday one, and only moving value needs a slip", () => {
    expect(ACT_KINDS.filter(showsInFull)).toEqual(["sends", "moves-value", "lets-in", "cannot-undo"]);
    expect(ACT_KINDS.filter(needsSlip)).toEqual(["moves-value"]);
  });
});

describe("KitAct", () => {
  it("puts the full panel above an act that sends", () => {
    const { container } = render(
      <KitAct kind="sends" does="Sends the moon's letter to every member now." told={["42 members, by email", "The Hall's log"]}>
        <button type="button">Send to 42 people now</button>
      </KitAct>,
    );
    expect(screen.getByText("What this does")).toBeTruthy();
    expect(screen.getByText("Who is told")).toBeTruthy();
    expect(screen.getByText("42 members, by email")).toBeTruthy();
    const tells = container.querySelector("[data-kit-tells]")!;
    const button = screen.getByRole("button", { name: "Send to 42 people now" });
    expect(tells.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "more" })).toBeNull();
  });

  it("refuses the one-line form for every act that sends, lets someone in or cannot be undone", () => {
    for (const kind of ["sends", "lets-in", "cannot-undo"] as const) {
      // A caller that hands a weighty act a one-line summary is refused by the type, and the panel still stands in full.
      // @ts-expect-error `line` belongs to the everyday act only
      const props: KitActProps = { kind, does: "It happens now.", told: "Everyone", line: "Quick summary", children: <button type="button">Do it</button> };
      render(<KitAct {...props} />);
      expect(screen.getByText("What this does"), kind).toBeTruthy();
      expect(screen.queryByText("Quick summary"), kind).toBeNull();
      expect(screen.queryByRole("button", { name: "more" }), kind).toBeNull();
      cleanup();
    }
  });

  it("draws an act that moves value with what it does and its slip, whose press is the act", () => {
    render(<KitAct kind="moves-value" does="Moves 40 Seeds from the treasury to Tomas." slip={slip} />);
    expect(screen.getByText("What this does")).toBeTruthy();
    expect(screen.getByText("Paying Tomas for the garden Quest")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pay Tomas 40 Seeds" })).toBeTruthy();
  });

  it("does not draw an act that moves value without a slip", () => {
    // @ts-expect-error an act that moves value must carry its slip
    const props: KitActProps = { kind: "moves-value", does: "Moves 40 Seeds." };
    const { container } = render(<KitAct {...props} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText("What this does")).toBeNull();
    expect(container.querySelector("[data-kit-act-held]")).not.toBeNull();
  });

  it("cannot give an act that moves value a plain button in place of its slip", () => {
    // @ts-expect-error an act that moves value takes no children: its press is the slip's
    const props: KitActProps = { kind: "moves-value", does: "Moves 40 Seeds.", children: <button type="button">Pay now</button> };
    render(<KitAct {...props} />);
    expect(screen.queryByRole("button", { name: "Pay now" })).toBeNull();
  });

  it("gives an everyday act one line under its button, and more opens the full panel", () => {
    render(
      <KitAct kind="everyday" does="Saves the Store's opening hours. You can change them again any time." told="Nobody is told." line="Saves the hours. Nobody is told.">
        <button type="button">Save the hours</button>
      </KitAct>,
    );
    expect(screen.getByText(/Saves the hours\. Nobody is told\./)).toBeTruthy();
    expect(screen.queryByText("What this does")).toBeNull();
    const more = screen.getByRole("button", { name: "more" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(screen.getByText("What this does")).toBeTruthy();
    expect(screen.getByRole("button", { name: "less" }).getAttribute("aria-expanded")).toBe("true");
  });
});

describe("KitTells alone", () => {
  it("says what this does and who is told", () => {
    render(<KitTells does="Lets Pia in as a member now." told="Pia, by email" />);
    expect(screen.getByText("Lets Pia in as a member now.")).toBeTruthy();
    expect(screen.getByText("Pia, by email")).toBeTruthy();
  });
});
