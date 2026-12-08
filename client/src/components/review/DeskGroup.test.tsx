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
  it("names the group and its count, and folds the section under it without unmounting it", () => {
    render(<DeskGroup id="g" title="Approvals" count={3}><p>The cards</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").textContent).toContain("Approvals");
    expect(screen.getByTestId("desk-count-g").textContent).toBe("3");
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByTestId("desk-toggle-g"));
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("false");
    // Folded, the section is hidden and still there, so its own read keeps running.
    expect(screen.getByText("The cards").closest("[hidden]")).not.toBeNull();
  });

  it("starts folded when nothing waits, opens when its count arrives, and keeps a person's choice after that", () => {
    const { rerender } = render(<DeskGroup id="g" title="Witness" count={0}><p>Rows</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("desk-none-g").textContent).toBe("Nothing here now");
    rerender(<DeskGroup id="g" title="Witness" count={2}><p>Rows</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByTestId("desk-toggle-g"));
    rerender(<DeskGroup id="g" title="Witness" count={5}><p>Rows</p></DeskGroup>);
    expect(screen.getByTestId("desk-toggle-g").getAttribute("aria-expanded")).toBe("false");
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
});
