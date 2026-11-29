// @vitest-environment jsdom
/**
 * HER SEAT IN THE GARDEN (AdminHelperHost.tsx, dock/GardenGuide.tsx, dock/guideSeat.ts).
 *
 * The garden's frame keeps a slot for the guide beside what you see. When Admin is drawn as the garden and the
 * village's dock is on, the host draws her into that slot and draws no fixed column, so she never covers the
 * grounds. Where she stands is the garden's own word for this person. With the dock dial off, `garden` changes
 * nothing.
 *
 * The page here is the wiring dock/GardenGuide.tsx documents, with the real frame, the real band switches, the
 * real host and the real dock. Only `fetch` is scripted.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { resetUnsavedForTests } from "@/lib/unsavedChanges";
import { Garden, GardenFrame } from "@/components/admin/garden";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";
import AdminHelperHost from "./AdminHelperHost";
import type { NavGroup } from "./adminNavGroups";
import { GardenSwitches, GuideSlot, useGuideInGarden } from "./dock/GardenGuide";
// The host fetches her dock lazily. Loaded here first, so a test waits on the page and never on the module.
import "./dock/GuideDock";
import { resetGuideSeatForTests } from "./dock/guideSeat";
import type { HelperAnswer } from "@shared/adminHelper";

const GROUPS = [{ title: "Today", items: [{ key: "home", label: "Home", icon: (() => null) as any }] }] as NavGroup[];
const STATUS = { on: true, guide: "Sol", off: null, provider: "anthropic", available: ["anthropic"], names: { anthropic: "Sol" } };
const ANSWER: HelperAnswer = {
  reply: "I can switch that for you.",
  open: null,
  proposal: { key: "feed.show_birthdays", label: "Show birthdays", category: "Feed", from: "false", to: "true", why: "", applyPath: "/api/admin/variables/feed.show_birthdays" },
  refused: null,
  consulted: [],
};

let calls: Array<{ url: string; method: string }>;
let dockDial: boolean;
beforeEach(() => {
  calls = [];
  dockDial = true;
  localStorage.clear();
  sessionStorage.clear();
  // Where she stood in the last test is the garden's page copy: dropped, so each test starts from a person who never chose.
  forgetPageCopy();
  resetGuideSeatForTests();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: any = {}) => {
    const method = init.method ?? "GET";
    calls.push({ url, method });
    const ok = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as any;
    if (method === "GET" && url === "/api/admin/helper") return ok(200, dockDial ? { ...STATUS, dock: true } : STATUS);
    if (method === "POST" && url === "/api/admin/helper/ask") return ok(200, ANSWER);
    if (method === "PUT" && url === "/api/admin/variables/feed.show_birthdays") return ok(200, { success: true });
    throw new Error(`unexpected ${method} ${url}`);
  }));
});
afterEach(() => {
  cleanup();
  resetUnsavedForTests();
  resetGuideSeatForTests();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

/** The garden's page as the wiring says to write it: the frame, her slot, the band's switches, Admin's host in the header. */
function Mounted({ garden }: { garden: boolean }) {
  const guideAt = useGuideInGarden();
  const [open, setOpen] = useState(false);
  return (
    <>
      <header>
        <button type="button" onClick={() => setOpen(true)}>ask the guide</button>
        <output data-testid="asked">{String(open)}</output>
        <GardenSwitches />
        <AdminHelperHost open={open} setOpen={setOpen} password="pw" groups={GROUPS} tab="home" onOpenTab={vi.fn()} garden={garden} />
      </header>
      <GardenFrame dock={<GuideSlot />} dockState={guideAt}>
        <p>the grounds</p>
      </GardenFrame>
    </>
  );
}
const Page = ({ garden = true }: { garden?: boolean }) => (
  <Garden personKey="p1">
    <Mounted garden={garden} />
  </Garden>
);

const frame = () => document.querySelector(".gd-frame") as HTMLElement;
const slot = () => document.querySelector("[data-guide-slot]") as HTMLElement | null;
const statusReads = () => calls.filter((c) => c.method === "GET" && c.url === "/api/admin/helper").length;
const shortcut = () =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ctrlKey: true }));
  });

describe("the dock dial on, in the garden", () => {
  it("seats her in the frame's slot on a browser that never met a dock, and draws no fixed column", async () => {
    render(<Page />);
    // Nothing was open to hear the dial, so the host asked once. Until it hears, her slot is shut.
    expect(frame().getAttribute("data-dock")).toBe("closed");
    const dock = await screen.findByTestId("guide-dock");
    expect(frame().getAttribute("data-dock")).toBe("docked");
    expect(slot()!.contains(dock)).toBe(true);
    expect(dock.getAttribute("data-placement")).toBe("slot");
    // The fixed column says its shape on the root so the page yields her room. In a slot nothing is said there.
    expect(document.documentElement.hasAttribute("data-guide-dock")).toBe(false);
    expect(screen.queryByTestId("admin-helper")).toBeNull();
    // She is handed the status the host read, so her name is there at once and nothing is asked twice.
    expect(within(dock).getByRole("heading", { name: "Sol" })).toBeTruthy();
    expect(statusReads()).toBe(1);
    expect(localStorage.getItem("guide-dock:on")).toBe("1");
    // Nothing asked for her, so nothing was spent.
    expect(screen.getByTestId("asked").textContent).toBe("false");
  });

  it("closes and opens her in her seat by the shortcut", async () => {
    localStorage.setItem("guide-dock:on", "1");
    render(<Page />);
    await screen.findByTestId("guide-dock");
    shortcut();
    await waitFor(() => expect(screen.queryByTestId("guide-dock")).toBeNull());
    expect(frame().getAttribute("data-dock")).toBe("closed");
    expect(slot()).toBeNull();
    shortcut();
    const again = await screen.findByTestId("guide-dock");
    expect(frame().getAttribute("data-dock")).toBe("docked");
    expect(slot()!.contains(again)).toBe(true);
  });

  it("opens her in her seat when something asks for her, and the request is spent", async () => {
    localStorage.setItem("guide-dock:on", "1");
    render(<Page />);
    await screen.findByTestId("guide-dock");
    await userEvent.click(within(screen.getByTestId("guide-dock")).getByRole("button", { name: "Close the guide" }));
    await waitFor(() => expect(frame().getAttribute("data-dock")).toBe("closed"));
    await userEvent.click(screen.getByRole("button", { name: "ask the guide" }));
    const dock = await screen.findByTestId("guide-dock");
    expect(slot()!.contains(dock)).toBe(true);
    expect(frame().getAttribute("data-dock")).toBe("docked");
    await waitFor(() => expect(screen.getByTestId("asked").textContent).toBe("false"));
    // Asking again while she is open moves nothing and is spent too.
    await userEvent.click(screen.getByRole("button", { name: "ask the guide" }));
    await waitFor(() => expect(screen.getByTestId("asked").textContent).toBe("false"));
    expect(frame().getAttribute("data-dock")).toBe("docked");
  });

  it("draws no \"Guide first\" or \"Dashboard\" in the band, keeps the Grounds and the Desk, and her own arrows move her between docked and expanded", async () => {
    // The founder, of the band's view switch: "currently seems like nothing much and we should get rid of it".
    localStorage.setItem("guide-dock:on", "1");
    render(<Page />);
    const dock = await screen.findByTestId("guide-dock");
    expect(frame().getAttribute("data-dock")).toBe("docked");
    expect(screen.queryByRole("group", { name: "What leads this page" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Guide first" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dashboard" })).toBeNull();
    // The lens toggle stays, and it is the band's only switch.
    const lens = screen.getByRole("group", { name: "How you see the garden" });
    expect(within(lens).getAllByRole("button").map((b) => b.textContent)).toEqual(["The Grounds", "The Desk"]);
    // Her own corner arrows open her wide and bring her back to the side: both open states stay reachable.
    const arrows = within(dock).getByTestId("guide-dock-shape");
    expect(arrows.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(arrows);
    await waitFor(() => expect(frame().getAttribute("data-dock")).toBe("expanded"));
    expect(screen.getByTestId("guide-dock").getAttribute("data-shape")).toBe("expanded");
    expect(screen.getByTestId("guide-dock-shape").getAttribute("aria-expanded")).toBe("true");
    await userEvent.click(screen.getByTestId("guide-dock-shape"));
    await waitFor(() => expect(frame().getAttribute("data-dock")).toBe("docked"));
    expect(screen.getByTestId("guide-dock").getAttribute("data-shape")).toBe("docked");
    // Closed by her own button, and open again at the side by the shortcut, where the arrows reach expanded once more.
    await userEvent.click(within(screen.getByTestId("guide-dock")).getByRole("button", { name: "Close the guide" }));
    await waitFor(() => expect(frame().getAttribute("data-dock")).toBe("closed"));
    shortcut();
    await screen.findByTestId("guide-dock");
    expect(frame().getAttribute("data-dock")).toBe("docked");
    await userEvent.click(screen.getByTestId("guide-dock-shape"));
    await waitFor(() => expect(frame().getAttribute("data-dock")).toBe("expanded"));
  });

  it("keeps the one save bar from her seat: Review and save waits there, and only a person's Save writes it", async () => {
    localStorage.setItem("guide-dock:on", "1");
    render(<Page />);
    const dock = await screen.findByTestId("guide-dock");
    await userEvent.type(within(dock).getByRole("textbox", { name: "Your question" }), "show birthdays{Enter}");
    await userEvent.click(await within(dock).findByRole("button", { name: "Review and save" }));
    expect(await screen.findByText("1 change not saved yet")).toBeTruthy();
    expect(calls.filter((c) => c.method === "PUT")).toEqual([]);
    // Closing her keeps the waiting change on the bar.
    shortcut();
    await waitFor(() => expect(screen.queryByTestId("guide-dock")).toBeNull());
    expect(screen.getByText("1 change not saved yet")).toBeTruthy();
    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT")!.url).toBe("/api/admin/variables/feed.show_birthdays");
  });
});

describe("the dock dial off, in the garden", () => {
  beforeEach(() => {
    dockDial = false;
  });

  it("keeps her slot shut, and the helper panel opens as it always did", async () => {
    render(<Page />);
    await waitFor(() => expect(statusReads()).toBe(1));
    expect(frame().getAttribute("data-dock")).toBe("closed");
    expect(slot()).toBeNull();
    expect(screen.queryByRole("group", { name: "What leads this page" })).toBeNull();
    expect(screen.getByRole("group", { name: "How you see the garden" })).toBeTruthy();
    expect(screen.queryByTestId("guide-dock")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "ask the guide" }));
    expect(await screen.findByTestId("admin-helper")).toBeTruthy();
    expect(screen.queryByTestId("guide-dock")).toBeNull();
    expect(frame().getAttribute("data-dock")).toBe("closed");
    // The request stays open: the panel is a surface of its own and closes by its own button.
    expect(screen.getByTestId("asked").textContent).toBe("true");
  });

  it("gives her seat back when the village turns the dock off again: she reads the status too, and the hint is forgotten", async () => {
    localStorage.setItem("guide-dock:on", "1");
    render(<Page />);
    await waitFor(() => expect(localStorage.getItem("guide-dock:on")).toBe("0"));
    await waitFor(() => expect(frame().getAttribute("data-dock")).toBe("closed"));
    expect(screen.queryByTestId("guide-dock")).toBeNull();
    expect(screen.queryByRole("group", { name: "What leads this page" })).toBeNull();
  });
});

describe("outside the garden", () => {
  it("the host without the word draws her as the fixed column, exactly as before, even with a garden frame on the page", async () => {
    localStorage.setItem("guide-dock:on", "1");
    render(<Page garden={false} />);
    // Nobody said the dock is on, so the frame keeps her slot shut.
    expect(frame().getAttribute("data-dock")).toBe("closed");
    expect(screen.queryByRole("group", { name: "What leads this page" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "ask the guide" }));
    const dock = await screen.findByTestId("guide-dock");
    expect(dock.getAttribute("data-placement")).toBe("fixed");
    expect(screen.getByTestId("asked").textContent).toBe("true");
  });
});
