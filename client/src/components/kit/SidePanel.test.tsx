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

  it("draws no guide section when the guide is null, and Find takes the whole height", () => {
    const { container } = render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={<input type="search" aria-label="Find anything" />} guide={null} />);
    expect(container.querySelector("[data-kit-side-guide]")).toBeNull();
    expect(screen.queryByRole("region", { name: "Scarlet" })).toBeNull();
    expect(container.querySelector("[data-kit-side-find]")!.classList.contains("kit-side-find-alone")).toBe(true);
  });

  it("draws no box and no line for her when the guide is null and nothing says she is off", () => {
    const { container } = render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={null} guide={null} />);
    expect(container.querySelector("[data-kit-side-guide-off]")).toBeNull();
    expect(container.textContent).toBe("");
  });

  it("keeps Find at its own height while the guide is there", () => {
    const { container } = render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={null} guide={<p>Hi</p>} />);
    expect(container.querySelector("[data-kit-side-find]")!.classList.contains("kit-side-find-alone")).toBe(false);
    expect(container.querySelector("[data-kit-side-guide-off]")).toBeNull();
  });

  it("says the guide is off, with a link to turn her on for a person who may", () => {
    render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={null} guide={null} guideOff={{ mayTurnOn: true, href: "/admin/settings" }} />);
    const line = document.querySelector("[data-kit-side-guide-off]")!;
    expect(line.textContent).toBe("The guide is off for this village. Turn her on");
    const link = screen.getByRole("link", { name: "Turn her on" });
    expect(link.getAttribute("href")).toBe("/admin/settings");
  });

  it("says it as plain text, naming who can, for a person who may not", () => {
    render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={null} guide={null} guideOff={{ mayTurnOn: false, href: "/admin/settings" }} />);
    expect(document.querySelector("[data-kit-side-guide-off]")!.textContent).toBe("The guide is off for this village. A founder can turn her on in Settings.");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("falls back to the plain line when a person may turn her on but no address was given", () => {
    render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={null} guide={null} guideOff={{ mayTurnOn: true }} />);
    expect(document.querySelector("[data-kit-side-guide-off]")!.textContent).toBe("The guide is off for this village. A founder can turn her on in Settings.");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says why she is off when the village has not added its own AI key, and opens the door where the key goes", () => {
    render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={null} guide={null} guideOff={{ mayTurnOn: true, href: "/admin?tab=integrations", reason: "key" }} />);
    expect(document.querySelector("[data-kit-side-guide-off]")!.textContent).toBe("The guide is off until the village adds its own AI key. Add the key");
    expect(screen.getByRole("link", { name: "Add the key" }).getAttribute("href")).toBe("/admin?tab=integrations");
  });

  it("says the same in plain words, naming where, for a person who cannot add the key", () => {
    render(<SidePanel findLabel="Find anything" guideLabel="Scarlet" find={null} guide={null} guideOff={{ mayTurnOn: false, href: "/admin?tab=integrations", reason: "key" }} />);
    expect(document.querySelector("[data-kit-side-guide-off]")!.textContent).toBe("The guide is off until the village adds its own AI key. A founder can add it under Integrations.");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
