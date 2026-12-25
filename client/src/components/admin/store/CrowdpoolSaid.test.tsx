// @vitest-environment jsdom
/** K49 point 14: a press that waits on a member notice is information, never in the alarm colour; any other refusal is. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { refusedSaid, SaidLine } from "./CrowdpoolSaid";

afterEach(() => cleanup());

describe("what a refused press says in the room", () => {
  it("a wait on a member notice is a status line; any other refusal is an alert", () => {
    for (const code of ["NOTICE_NEEDED", "NOTICE_RUNNING", "NOTICE_STOPPED", "NOTICE_NOT_COVERED"]) expect(refusedSaid("x", code)!.alert, code).toBe(false);
    expect(refusedSaid("x", "LOT_TAKEN")!.alert).toBe(true);
    expect(refusedSaid("x", null)!.alert).toBe(true);
    render(<SaidLine said={refusedSaid("It waits on its member notice.", "NOTICE_RUNNING")} />);
    const line = screen.getByRole("status");
    expect([line.textContent, line.className.includes("destructive")]).toEqual(["It waits on its member notice.", false]);
  });
});
