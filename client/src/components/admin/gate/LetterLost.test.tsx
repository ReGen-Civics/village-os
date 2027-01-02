// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LetterLostLine, UnseenLines } from "./LetterLost";

afterEach(cleanup);

describe("a lost confirmation email, on the Gate", () => {
  it("says on a card whether it did not arrive or was marked as spam, and nothing when neither", () => {
    const { container, rerender } = render(<LetterLostLine lost="bounced" />);
    expect(screen.getByRole("note").textContent).toBe("The confirmation did not arrive. Their address is not confirmed.");
    rerender(<LetterLostLine lost="spam" />);
    expect(screen.getByRole("note").textContent).toContain("was marked as spam");
    rerender(<LetterLostLine lost={undefined} />);
    expect(container.textContent).toBe("");
  });

  it("names an application nobody may open by its roles and when it is cleared, with no door", () => {
    const { container } = render(<UnseenLines unseen={[{ roles: ["Lead Steward", "Garden Keeper"], lost: "bounced", clearsAt: "2026-12-29T15:00:00.000Z" }]} />);
    const line = screen.getByRole("listitem").textContent ?? "";
    expect(line).toContain("Somebody applied for Lead Steward and Garden Keeper. The confirmation did not arrive");
    expect(line).toMatch(/cleared on (Monday|Tuesday|Wednesday)/);
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
  });

  it("draws nothing with none", () => {
    expect(render(<UnseenLines unseen={undefined} />).container.textContent).toBe("");
    expect(render(<UnseenLines unseen={[]} />).container.textContent).toBe("");
  });
});
