// @vitest-environment jsdom
/**
 * A SMALL MENU CLOSES WHEN THE READER LEAVES IT, AND ONLY THEN (23 Dec 2026). The first draft closed on blur: on a phone a tap
 * gives nothing the focus, so going from the choice inside it to the button under it closed the menu under the finger.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import SmallMenu, { closeMenu } from "./SmallMenu";

afterEach(cleanup);
const draw = () => {
  render(
    <>
      <button type="button">Outside</button>
      <SmallMenu name="move" label="Move Ana to another step">
        <select aria-label="a choice" />
        <button type="button" onClick={(e) => closeMenu(e.currentTarget)}>Invite</button>
      </SmallMenu>
    </>,
  );
  const menu = document.querySelector("details") as HTMLDetailsElement;
  menu.open = true;
  return menu;
};

describe("a small menu", () => {
  it("is named for whoever hears it, with a mark for whoever sees it", () => {
    draw();
    const mark = document.querySelector("summary") as HTMLElement;
    expect(mark.getAttribute("aria-label")).toBe("Move Ana to another step");
    expect(mark.querySelector("[aria-hidden=true]")?.textContent).toBe("⋮");
  });

  it("stays while the reader is in it: a press inside, and a blur that goes nowhere", () => {
    const menu = draw();
    fireEvent.pointerDown(screen.getByLabelText("a choice"));
    fireEvent.blur(screen.getByLabelText("a choice"), { relatedTarget: null });
    expect(menu.open).toBe(true);
  });

  it("closes on a press or a focus anywhere else, and on what is picked", () => {
    const menu = draw();
    fireEvent.pointerDown(screen.getByText("Outside"));
    expect(menu.open).toBe(false);
    menu.open = true;
    fireEvent.focusIn(screen.getByText("Outside"));
    expect(menu.open).toBe(false);
    menu.open = true;
    fireEvent.click(screen.getByText("Invite"));
    expect(menu.open).toBe(false);
  });

  it("Escape closes it and gives the focus back to its mark; closed, Escape is left to whatever is around it", () => {
    const menu = draw();
    const heard: string[] = [];
    const listen = (e: KeyboardEvent) => heard.push(e.key);
    document.addEventListener("keydown", listen);
    fireEvent.keyDown(screen.getByText("Invite"), { key: "Escape" });
    expect(menu.open).toBe(false);
    expect(document.activeElement).toBe(menu.querySelector("summary"));
    expect(heard).toEqual([]);
    fireEvent.keyDown(menu.querySelector("summary")!, { key: "Escape" });
    expect(heard).toEqual(["Escape"]);
    document.removeEventListener("keydown", listen);
  });
});
