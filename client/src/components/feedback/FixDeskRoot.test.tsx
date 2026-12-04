// @vitest-environment jsdom
/**
 * THE FIX DESK'S ROOT (spec 2.1 and 2.3): paste a picture anywhere outside a text field and the form opens with it;
 * a paste in a field, a text paste, or a paste while a dialog that takes pictures is open is left alone and never
 * prevented. `#report-<id>` opens that report, and closing clears the hash so a reload does not reopen it. The open
 * event and `#feedback` stay with the corner while FIX_DESK_HOSTS_FORM is off.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

// The panel is the lazy chunk: a stand-in shows what it was opened with.
vi.mock("./FixDeskPanel", () => ({
  default: ({ open, onClose }: { open: { start: string; shot?: File | null; report?: string | null; capture?: { pathname: string } }; onClose: () => void }) => (
    <div data-testid="desk" data-start={open.start} data-shot={open.shot?.name ?? ""} data-report={open.report ?? ""} data-path={open.capture?.pathname ?? ""}>
      <button type="button" onClick={onClose}>
        close
      </button>
    </div>
  ),
}));

import { FIX_DESK_HOSTS_FORM, FixDeskRoot } from "./FixDeskRoot";
import { pastedPicture } from "./fixDeskPaste";
import { OPEN_FEEDBACK_EVENT, openGuideFeedback } from "@/lib/guideFeedback";

function paste(target: EventTarget, items: Array<{ kind: string; type: string; file?: File }>): Event {
  const ev = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "clipboardData", {
    value: { items: items.map((i) => ({ kind: i.kind, type: i.type, getAsFile: () => i.file ?? null })), files: [] },
  });
  act(() => {
    target.dispatchEvent(ev);
  });
  return ev;
}

const picture = () => new File(["png"], "shot.png", { type: "image/png" });

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

describe("paste anywhere", () => {
  it("opens the form with the picture when an image is pasted on the page, capturing the page first", async () => {
    window.history.replaceState(null, "", "/quests?secret=1#frag");
    render(<FixDeskRoot />);
    const ev = paste(document.body, [{ kind: "file", type: "image/png", file: picture() }]);
    const desk = await screen.findByTestId("desk");
    expect(desk.dataset.start).toBe("form");
    expect(desk.dataset.shot).toBe("shot.png");
    // The reading is taken in the paste handler, on this page (the built context's scrub is fixDeskContext.test.ts).
    expect(desk.dataset.path).toBe("/quests");
    expect(ev.defaultPrevented).toBe(true);
  });

  for (const [where, make] of [
    ["an input", () => document.createElement("input")],
    ["a textarea", () => document.createElement("textarea")],
    [
      "a contenteditable",
      () => {
        const d = document.createElement("div");
        d.setAttribute("contenteditable", "true");
        const inner = document.createElement("span");
        d.appendChild(inner);
        return d;
      },
    ],
  ] as const) {
    it(`does nothing for a picture pasted inside ${where}, and never prevents it`, () => {
      render(<FixDeskRoot />);
      const el = make();
      document.body.appendChild(el);
      const target = el.firstElementChild ?? el;
      const ev = paste(target, [{ kind: "file", type: "image/png", file: picture() }]);
      expect(screen.queryByTestId("desk")).toBeNull();
      expect(ev.defaultPrevented).toBe(false);
    });
  }

  it("does nothing for a text-only paste, and never prevents it", () => {
    render(<FixDeskRoot />);
    const ev = paste(document.body, [{ kind: "string", type: "text/plain" }]);
    expect(screen.queryByTestId("desk")).toBeNull();
    expect(ev.defaultPrevented).toBe(false);
  });

  it("does nothing while a dialog that takes pictures is open", () => {
    render(<FixDeskRoot />);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const file = document.createElement("input");
    file.type = "file";
    dialog.appendChild(file);
    document.body.appendChild(dialog);
    const ev = paste(document.body, [{ kind: "file", type: "image/png", file: picture() }]);
    expect(screen.queryByTestId("desk")).toBeNull();
    expect(ev.defaultPrevented).toBe(false);
  });

  it("pastedPicture reads only the paste event it is handed", () => {
    const read = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { read, readText: read }, configurable: true });
    const ev = new Event("paste") as ClipboardEvent;
    Object.defineProperty(ev, "clipboardData", { value: { items: [], files: [] } });
    expect(pastedPicture(ev)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});

describe("a report's address", () => {
  it("opens the report's card at #report-<id>, and closing clears the hash", async () => {
    window.history.replaceState(null, "", "/quests#report-abc_123");
    render(<FixDeskRoot />);
    const desk = await screen.findByTestId("desk");
    expect(desk.dataset.start).toBe("reports");
    expect(desk.dataset.report).toBe("abc_123");
    act(() => screen.getByRole("button", { name: "close" }).click());
    expect(screen.queryByTestId("desk")).toBeNull();
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/quests");
  });

  it("opens when the hash arrives later", async () => {
    render(<FixDeskRoot />);
    expect(screen.queryByTestId("desk")).toBeNull();
    act(() => {
      window.history.replaceState(null, "", "/profile#report-r9");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect((await screen.findByTestId("desk")).dataset.report).toBe("r9");
  });
});

describe("while the corner still hosts the form", () => {
  it("leaves the open event and #feedback to the corner, so two panels never open", () => {
    expect(FIX_DESK_HOSTS_FORM).toBe(false);
    window.history.replaceState(null, "", "/quests#feedback");
    render(<FixDeskRoot />);
    act(() => {
      openGuideFeedback();
      window.dispatchEvent(new CustomEvent(OPEN_FEEDBACK_EVENT));
    });
    expect(screen.queryByTestId("desk")).toBeNull();
    // The hash is the corner's to clear.
    expect(window.location.hash).toBe("#feedback");
  });
});
