// @vitest-environment jsdom
/**
 * One group of the approvals desk (option A, slice 2). Pinned: it names the group and its count, folds what is under
 * it without unmounting it, starts folded when nothing waits and follows the count until a person touches it, and
 * takes its bar away when the section under it draws nothing.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import DeskGroup from "./DeskGroup";

afterEach(cleanup);

describe("a group of the approvals desk", () => {
  it("names the group and its count, opens on a press, and folds the section under it without unmounting it", () => {
    render(<DeskGroup id="g" title="Approvals" count={3}><p>The cards</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").textContent).toContain("Approvals");
    expect(screen.getByTestId("desk-count-g").textContent).toBe("3");
    fireEvent.click(screen.getByTestId("desk-toggle-g"));
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByTestId("desk-toggle-g"));
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("false");
    // Folded, the section is hidden and still there, so its own read keeps running.
    expect(screen.getByText("The cards").closest("[hidden]")).not.toBeNull();
  });

  it("starts folded whatever waits in it (the lead, 8 Dec 2026), and says when nothing does", () => {
    const { rerender } = render(<DeskGroup id="g" title="Witness" count={0}><p>Rows</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("desk-none-g").textContent).toBe("Nothing here now");
    rerender(<DeskGroup id="g" title="Witness" count={47}><p>Rows</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("Rows").closest("[hidden]")).not.toBeNull();
  });

  it("opens when a link names it, already open in the same paint, and again each time the link is followed after a fold", () => {
    const { rerender } = render(<DeskGroup id="g" title="Approvals" count={3} opensOn={1}><p id="approvals">Cards</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Cards").closest("[hidden]")).toBeNull();
    fireEvent.click(screen.getByTestId("desk-toggle-g"));
    rerender(<DeskGroup id="g" title="Approvals" count={3} opensOn={1}><p id="approvals">Cards</p></DeskGroup>);
    // The same link, not followed again: a person's fold is kept.
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("false");
    rerender(<DeskGroup id="g" title="Approvals" count={3} opensOn={2}><p id="approvals">Cards</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps the reading measure, unless the section is wide", () => {
    const { rerender } = render(<DeskGroup id="g" title="Approvals" count={1}><p>Cards</p></DeskGroup>);
    expect(document.getElementById("desk-g")?.className).toContain("max-w-4xl");
    rerender(<DeskGroup id="g" title="Approvals" count={1} wide><p>Cards</p></DeskGroup>);
    expect(document.getElementById("desk-g")?.className).not.toContain("max-w-4xl");
  });

  it("takes its bar away when the section under it draws nothing, and brings it back when it does", async () => {
    const Section = ({ show }: { show: boolean }) => (show ? <p>Now something</p> : null);
    const { rerender } = render(<DeskGroup id="g" title="Members who left" count={null}><Section show={false} /></DeskGroup>);
    expect(screen.getByTestId("desk-group-g").hidden).toBe(true);
    await act(async () => {
      rerender(<DeskGroup id="g" title="Members who left" count={null}><Section show /></DeskGroup>);
    });
    expect(screen.getByTestId("desk-group-g").hidden).toBe(false);
  });

  it("hides by what was drawn, never by how many elements are there: an empty wrapper and a hidden section draw nothing (Night QA 2)", async () => {
    // The witness anchor's wrapper, with a section inside that answered nothing.
    const { rerender } = render(<DeskGroup id="w" title="Finished work to witness" count={null}><div id="witness">{null}</div></DeskGroup>);
    expect(screen.getByTestId("desk-group-w").hidden).toBe(true);
    // A section the server refused its reader, hidden with its words still inside it.
    await act(async () => {
      rerender(<DeskGroup id="w" title="Finished work to witness" count={null}><section hidden><h2>Approvals</h2><p>Nothing here is live yet.</p></section></DeskGroup>);
    });
    expect(screen.getByTestId("desk-group-w").hidden).toBe(true);
    // Control: the same section shown draws something.
    await act(async () => {
      rerender(<DeskGroup id="w" title="Finished work to witness" count={null}><section><h2>Approvals</h2></section></DeskGroup>);
    });
    expect(screen.getByTestId("desk-group-w").hidden).toBe(false);
  });
});
