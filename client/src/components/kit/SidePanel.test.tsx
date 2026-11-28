// @vitest-environment jsdom
/** The side panel's contents: Find anything above Scarlet, and a text box inside takes the half rule. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { findPanel } from "@/components/form/growRoom";
import { SidePanel } from "./SidePanel";
import { KitTextBox } from "./textBox";

afterEach(cleanup);

describe("SidePanel", () => {
  it("puts Find anything above Scarlet", () => {
    render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={<input type="search" aria-label="Find anything" />} guide={<p>Evening, Rosa.</p>} />);
    const find = screen.getByRole("region", { name: "Find anything" });
    const guide = screen.getByRole("region", { name: "Scarlet" });
    expect(find.compareDocumentPosition(guide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(guide.textContent).toBe("Evening, Rosa.");
  });

  it("carries data-text-panel, so a box inside grows to half the panel", () => {
    const { container } = render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={null} guide={<KitTextBox aria-label="Ask Scarlet" value="" onChange={() => {}} />} />);
    const root = container.querySelector("[data-kit-side-panel]")!;
    expect(root.hasAttribute("data-text-panel")).toBe(true);
    expect(findPanel(container.querySelector("[data-text-field]") as HTMLElement)).toBe(root);
  });
});
