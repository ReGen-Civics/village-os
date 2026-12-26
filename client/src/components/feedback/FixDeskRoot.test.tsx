// @vitest-environment jsdom
/**
 * THE FIX DESK'S ROOT (spec 2.1 and 2.3): paste a picture anywhere outside a text field and the form opens with it;
 * a paste in a field, a text paste, or a paste while a dialog that takes pictures is open is left alone and never
 * prevented. `#report-<id>` opens that report, and closing clears the hash so a reload does not reopen it. The open
 * event and `#feedback` open the form here, the one host; on Admin, which draws no corner, the root stands the
 * phone's corner itself.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";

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

// Admin's corner reads who is signed in and the guide's name (mobile/MobileFab.tsx).
const session = vi.hoisted(() => ({ user: null as null | { id: string; name: string; role: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: session.user, loading: false }) }));
vi.mock("@/hooks/useGuideName", () => ({ useGuideName: () => ({ name: "Scarlet", named: true, loaded: true, audience: "admin" }) }));

import { footReach } from "@/lib/footReach";
import { ABOVE_ADMIN_BAR, FixDeskRoot } from "./FixDeskRoot";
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

describe("the one host", () => {
  it("opens the form on the open event, with the page read at the press", async () => {
    window.history.replaceState(null, "", "/quests");
    render(<FixDeskRoot />);
    act(() => openGuideFeedback());
    const desk = await screen.findByTestId("desk");
    expect(desk.dataset.start).toBe("form");
    expect(desk.dataset.path).toBe("/quests");
  });

  it("opens the form on #feedback and takes the hash off, so a reload does not open it again", async () => {
    window.history.replaceState(null, "", "/quests#feedback");
    render(<FixDeskRoot />);
    expect((await screen.findByTestId("desk")).dataset.start).toBe("form");
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/quests");
  });

  it("a second press while it is open opens nothing more", async () => {
    window.history.replaceState(null, "", "/quests");
    render(<FixDeskRoot />);
    act(() => openGuideFeedback());
    act(() => {
      window.dispatchEvent(new CustomEvent(OPEN_FEEDBACK_EVENT));
    });
    expect(await screen.findAllByTestId("desk")).toHaveLength(1);
  });
});

/** Admin's corner, once it has loaded. */
const cornerButton = () => screen.findByRole("button", { name: "Open help" });

describe("the phone's corner where no shell is drawn", () => {
  it("stands on Admin as the guide's own button, lifted clear of Admin's phone bar; a tap opens the list, and Fixes & features in it opens the form", async () => {
    window.history.replaceState(null, "", "/admin");
    render(<FixDeskRoot />);
    const button = await cornerButton();
    const corner = button.closest("[data-admin-corner]") as HTMLElement;
    // The guide's macaw on the button, never the form's wrench (the ops request of 23 Dec 2026).
    expect(button.querySelector("[data-fixes-mark]")).toBeNull();
    expect(button.querySelector("svg")).not.toBeNull();
    expect(corner.className.split(" ")).toContain("right-4");
    // Every corner rule in index.css (hidden under a dialog or sheet, while a field has focus) is keyed on this.
    expect(corner.hasAttribute("data-mobile-fab")).toBe(true);
    expect(corner.className.split(" ")).toContain("md:hidden");
    // No bar on this bare test page: it stands just above the window's foot once it has looked.
    await waitFor(() => expect(corner.style.getPropertyValue("--fab-bottom")).not.toBe(ABOVE_ADMIN_BAR));
    expect(corner.style.getPropertyValue("--fab-bottom")).toContain("1rem");
    expect(screen.queryByRole("menuitem", { name: /Fixes & features/ })).toBeNull();
    act(() => button.click());
    act(() => screen.getByRole("menuitem", { name: /Fixes & features/ }).click());
    expect((await screen.findByTestId("desk")).dataset.start).toBe("form");
  });

  it("opens the guide's panel with no door back into Admin: Admin's own guide is on the bar below (elsewhere it has one: MobileFab.test.tsx)", async () => {
    session.user = { id: "u1", name: "Ana", role: "admin" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 403 })));
    window.history.replaceState(null, "", "/admin");
    render(<FixDeskRoot />);
    const button = await cornerButton();
    act(() => button.click());
    act(() => screen.getByRole("menuitem", { name: /Scarlet/ }).click());
    const panel = await screen.findByRole("dialog", { name: "Scarlet" });
    await waitFor(() => expect(Array.from(panel.querySelectorAll("[data-guide-door]"), (d) => d.getAttribute("data-guide-door"))).toEqual(["ask", "feedback"]));
    session.user = null;
    vi.unstubAllGlobals();
  });

  it("stands 0.75rem clear of Admin's own foot, measured: the garden's bar, or the old admin's", async () => {
    window.history.replaceState(null, "", "/admin");
    const foot = document.createElement("div");
    foot.setAttribute("data-kit-foot", "");
    foot.getBoundingClientRect = () => ({ top: window.innerHeight - 120, height: 120, bottom: window.innerHeight, left: 0, right: 390, width: 390, x: 0, y: window.innerHeight - 120, toJSON: () => ({}) });
    document.body.appendChild(foot);
    expect(footReach()).toBe(120);
    render(<FixDeskRoot />);
    const corner = (await cornerButton()).closest("[data-admin-corner]") as HTMLElement;
    await waitFor(() => expect(corner.style.getPropertyValue("--fab-bottom")).toBe("calc(120px + 0.75rem)"));
  });

  it("stands clear of the member's tab bar, which is the foot for a steward who is not an admin (23 Dec 2026)", () => {
    document.body.innerHTML = '<nav data-mobile-tabbar=""></nav>';
    const bar = document.querySelector("[data-mobile-tabbar]") as HTMLElement;
    bar.getBoundingClientRect = () => ({ height: 64, top: window.innerHeight - 64, bottom: window.innerHeight }) as DOMRect;
    expect(footReach()).toBe(64);
  });

  it("reads no reach from a bar that is not drawn", () => {
    const bar = document.createElement("div");
    bar.setAttribute("data-admin-bottom-bar", "");
    document.body.appendChild(bar);
    expect(footReach()).toBe(0);
  });

  it("stands on a page under /admin/ too, which the corner leaves alone", async () => {
    window.history.replaceState(null, "", "/admin/review");
    render(<FixDeskRoot />);
    expect(await cornerButton()).toBeInTheDocument();
  });

  it("is absent where the corner draws it (the home page) and on the other shell-less pages", async () => {
    for (const path of ["/", "/quests", "/reset", "/oauth/authorize"]) {
      window.history.replaceState(null, "", path);
      render(<FixDeskRoot />);
      await act(async () => {
        await new Promise((done) => setTimeout(done, 0));
      });
      expect(document.querySelector("[data-admin-corner]")).toBeNull();
      cleanup();
    }
  });
});
