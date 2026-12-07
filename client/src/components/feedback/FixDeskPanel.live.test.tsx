// @vitest-environment jsdom
/**
 * THE FIX DESK'S PANEL WITH THE REAL FORM IN IT (the live test of 1.4.47, 4 Dec 2026), two faults found there:
 *
 *   - "Your reports" was a dead end: the list had no way back to the form, and a person had to close the panel and open
 *     it again. Now the list has a Back control at its top that returns to the form as they left it (the picture, its
 *     marks, the words), with focus moved sensibly both ways.
 *   - A button with no accessible name sat just before "Close Fixes & features": the scrim behind the panel. Every
 *     button inside and directly around the open panel now has a name.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MutableRefObject } from "react";

vi.mock("@/hooks/useGuideName", () => ({ useGuideName: () => ({ name: "Ceiba" }) }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: { id: "m-ana" } }) }));
vi.mock("@/components/voice/VoiceArea", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/gameApi", () => ({
  authToken: () => "tok", // module-review-ok: a stand-in session marker for a mocked client, no real credential
  gameFetch: async (url: string) => ({
    ok: true,
    status: 200,
    json: async () => (url === "/api/feedback/mine" ? { items: [{ id: "fb-1", kind: "bug", title: "The map is blank", status: "seen", notes: [] }] } : {}),
  }),
}));
// The drawing board's canvas has no pixels in jsdom: a stand-in that keeps its marks only while it stays mounted, which
// is exactly what going to "Your reports" and back must not lose.
vi.mock("./ShotEditor", async () => {
  const { useEffect, useState } = await import("react");
  return {
    captureScreen: vi.fn(async () => null),
    default: ({ source, exportRef, onMarks }: { source: Blob; exportRef: MutableRefObject<(() => Promise<File | null>) | null>; onMarks: (n: number) => void }) => {
      const [marks, setMarks] = useState(0);
      useEffect(() => onMarks(marks), [marks, onMarks]);
      useEffect(() => {
        exportRef.current = async () => new File([new Uint8Array([1])], `export(${(source as File).name})+${marks}.webp`, { type: "image/webp" });
        return () => {
          exportRef.current = null;
        };
      }, [exportRef, marks, source]);
      return (
        <div>
          <p>
            the drawing board on {(source as File).name}, {marks} marks
          </p>
          <button type="button" onClick={() => setMarks((n) => n + 1)}>
            draw a mark
          </button>
        </div>
      );
    },
  };
});

import FixDeskPanel from "./FixDeskPanel";
import { captureNow } from "./fixDeskCapture";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => (url === "/api/feedback/config" ? { relayOn: false, villageName: "Hollow Oak" } : {}) })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const openForm = () => render(<FixDeskPanel open={{ start: "form", shot: null, capture: captureNow() }} onClose={() => {}} />);

/** Every button in the panel's layer, the scrim included, hidden ones too: the ones whose accessible name is empty. */
const unnamedButtons = () => screen.queryAllByRole("button", { hidden: true, name: (n) => n.trim() === "" });

describe("Your reports has a way back to the form", () => {
  it("Back returns to the form's first step with the picture, its marks and the words still there, and focus moves both ways", async () => {
    const user = userEvent.setup();
    openForm();
    // A picture, one mark on it, then words on the next step, then back to the first step.
    const picker = document.querySelector<HTMLInputElement>("input[type=file]")!;
    fireEvent.change(picker, { target: { files: [new File(["png"], "shot.png", { type: "image/png" })] } });
    await user.click(await screen.findByRole("button", { name: "draw a mark" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(await screen.findByLabelText("What happened, or what do you wish it did?"), "The map is blank on my phone.");
    await user.click(screen.getByRole("button", { name: "Back" }));

    await user.click(screen.getByRole("button", { name: /Your reports/ }));
    expect(await screen.findByRole("heading", { name: "Your reports (1)" })).toBeInTheDocument();
    const back = screen.getByRole("button", { name: "Back to the form" });
    // The Back control is the first thing in the list, and it holds focus.
    expect(document.querySelector("[data-your-reports]")!.querySelector("button")).toBe(back);
    await waitFor(() => expect(back).toHaveFocus());

    await user.click(back);
    expect(screen.queryByRole("heading", { name: "Your reports (1)" })).toBeNull();
    // The picture is the one taken out of the editor as they left the first step, with its one mark drawn in.
    expect(screen.getByText(/the drawing board on export\(shot\.png\)\+1\.webp/)).toBeInTheDocument();
    // Focus goes back to the door it came from.
    await waitFor(() => expect(screen.getByRole("button", { name: /Your reports/ })).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByLabelText("What happened, or what do you wish it did?")).toHaveValue("The map is blank on my phone.");
  });

  it("a panel opened on a report (a notification's link) can still go to the form from the list", async () => {
    const user = userEvent.setup();
    render(<FixDeskPanel open={{ start: "reports", report: null }} onClose={() => {}} />);
    await user.click(await screen.findByRole("button", { name: "Back to the form" }));
    expect(await screen.findByRole("button", { name: "Go on with no picture" })).toBeInTheDocument();
  });
});

describe("every button around the open panel has a name", () => {
  it("on the form, in Your reports and on a report's card, the scrim included", async () => {
    const user = userEvent.setup();
    openForm();
    await screen.findByRole("button", { name: "Go on with no picture" });
    expect(screen.getByRole("button", { name: "Close Fixes & features" })).toBeInTheDocument();
    expect(unnamedButtons()).toEqual([]);
    await user.click(screen.getByRole("button", { name: /Your reports/ }));
    await screen.findByRole("heading", { name: "Your reports (1)" });
    expect(unnamedButtons()).toEqual([]);
    await user.click(screen.getByRole("button", { name: /The map is blank/ }));
    await screen.findByRole("heading", { name: "The map is blank" });
    expect(unnamedButtons()).toEqual([]);
  });

  it("the scrim still closes the panel on a click, and is out of the tab order and the accessibility tree", () => {
    const onClose = vi.fn();
    render(<FixDeskPanel open={{ start: "form", shot: null, capture: captureNow() }} onClose={onClose} />);
    const scrim = document.querySelector<HTMLElement>("[data-fix-desk-scrim]")!;
    expect(scrim.getAttribute("aria-hidden")).toBe("true");
    expect(scrim.tabIndex).toBe(-1);
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalled();
  });
});
