// @vitest-environment jsdom
/**
 * A sentence field wraps and grows. "This role exists while" used to be one
 * line and cut the words off at the edge of the screen.
 */
import { describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { EDIT_FIELDS } from "@/components/roleProposal/roleWords";
import StepWords from "@/components/roleProposal/StepWords";
import { CARD_WORDS } from "@shared/playerCardWords";
import GrowingField, { growHeight } from "./GrowingField";

const LONG = "This role exists while the garden needs a keeper through the guest season and the quiet months after.";

describe("a sentence field grows", () => {
  it("grows to its content plus its own borders, so the last line is never clipped (applicant QA, 20 Nov 2026)", () => {
    // A 1px border each side: 264px of content in a box whose borders take 2px.
    expect(growHeight(264, 46, 44)).toBe(266);
    // No border (control).
    expect(growHeight(264, 44, 44)).toBe(264);
  });

  it("is a wrapping textarea, at least 44px tall", () => {
    render(<GrowingField aria-label="While" value={LONG} onChange={() => {}} />);
    const box = screen.getByLabelText("While");
    expect(box.tagName).toBe("TEXTAREA");
    // The frame around the box wears its look and its height; the box inside wraps (docs/TEXT_BOXES.md).
    expect(box.closest("[data-text-frame]")?.className).toContain("min-h-[44px]");
    expect(box.className).toContain("whitespace-pre-wrap");
    expect(box.className).toContain("break-words");
    expect(box.className).toContain("max-w-full");
    expect((box as HTMLTextAreaElement).value).toBe(LONG);
  });

  it("with a counter, shows how much of its limit is used, is described by it, and says so once at the limit", () => {
    const { rerender } = render(<GrowingField id="w" aria-label="Why" counter maxLength={10} value="Seeds" onChange={() => {}} />);
    expect(screen.getByText("5 / 10 characters").id).toBe("w-count");
    expect(screen.getByLabelText("Why").getAttribute("aria-describedby")).toBe("w-count");
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(<GrowingField id="w" aria-label="Why" counter maxLength={10} value="Seeds kept" onChange={() => {}} />);
    expect(screen.getByRole("status").textContent).toBe("You have reached the 10 character limit.");
    // CONTROL: no counter unless asked, so every other box is as it was.
    cleanup();
    render(<GrowingField id="w" aria-label="Why" maxLength={10} value="Seeds" onChange={() => {}} />);
    expect(screen.queryByText(/characters/)).toBeNull();
  });

  it("keeps its rows while it cannot be measured, as inside a hidden step", () => {
    // jsdom measures every box at 0, as a browser measures one inside a hidden pane. It used to be pinned at 0px and drawn one line tall once shown.
    render(<GrowingField aria-label="Why" minRows={7} value="" onChange={() => {}} />);
    const box = screen.getByLabelText("Why") as HTMLTextAreaElement;
    expect(box.style.height).not.toBe("0px");
    expect(box.rows).toBe(7);
  });

  it("draws This role exists while, and Time, as growing fields", () => {
    expect(EDIT_FIELDS.find((f) => f.field === "existsWhile")?.multiline).toBe(true);
    expect(EDIT_FIELDS.find((f) => f.field === "timeCommitment")?.multiline).toBe(true);
    render(
      <StepWords
        roles={[{ id: "r1", name: "Garden", isNew: false, fields: [], reviewOn: "", circle: null, holderCount: 0 }]}
        typed={{ r1: { existsWhile: LONG } }}
        frameworkTerms={false}
        onType={() => {}}
        onReview={() => {}}
      />,
    );
    const box = screen.getByLabelText(CARD_WORDS.existsWhile);
    expect(box.tagName).toBe("TEXTAREA");
    expect((box as HTMLTextAreaElement).value).toBe(LONG);
    expect(screen.getByLabelText(CARD_WORDS.timeCommitment).tagName).toBe("TEXTAREA");
  });
});
