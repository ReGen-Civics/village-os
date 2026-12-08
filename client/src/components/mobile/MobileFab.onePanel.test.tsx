// @vitest-environment jsdom
/**
 * ONE PANEL (the hosting move, 4 Dec 2026). The app's root (FixDeskRoot) is the form's one host. With the root and
 * the corner both mounted, as every page with a shell has them, a press on the footer's button, the corner's round
 * button or the guide's door opens exactly one dialog: the root's Fixes & features panel. The corner used to host
 * the form itself, and a listener left behind in it would open a second.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", name: "Ana" }, loading: false }),
  useOptionalAuth: () => ({ user: { id: "u1", name: "Ana" }, loading: false }),
}));
vi.mock("@/hooks/useGuideName", () => ({ useGuideName: () => ({ name: "Ceiba", named: true, loaded: true, audience: "member" }) }));
vi.mock("@/lib/haptics", () => ({ haptic: () => false }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null, gameFetch: vi.fn(async () => new Response("{}", { status: 403 })) }));
vi.mock("@/lib/entranceStatus", () => ({ useEntranceStands: () => false }));
vi.mock("@/components/profileDash/YourCompanions", () => ({ default: () => <p>the companions panel</p> }));

import MobileFab from "./MobileFab";
import { FixDeskRoot } from "@/components/feedback/FixDeskRoot";
import { openGuideFeedback } from "@/lib/guideFeedback";

async function page(path = "/quests") {
  window.history.replaceState(null, "", path);
  const { hook } = memoryLocation({ path });
  render(
    <>
      <FixDeskRoot />
      <Router hook={hook}>
        <MobileFab />
      </Router>
    </>,
  );
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("the root and the corner together draw one panel", () => {
  it("for the open event (the footer's button)", async () => {
    await page();
    act(() => openGuideFeedback());
    expect(await screen.findByRole("dialog", { name: "Fixes & features" })).toBeInTheDocument();
    const dialogs = screen.getAllByRole("dialog");
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toHaveAccessibleName("Fixes & features");
  });

  it("for the corner's Fixes & features row", async () => {
    await page();
    fireEvent.click(screen.getByRole("button", { name: "Open help" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Fixes & features/ }));
    expect(await screen.findByRole("dialog", { name: "Fixes & features" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("for the guide's door: the guide's panel steps away and the root's opens", async () => {
    await page();
    fireEvent.click(screen.getByRole("button", { name: "Open help" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Ceiba/ }));
    expect(screen.getByRole("dialog", { name: "Ceiba" })).toBeInTheDocument();
    fireEvent.click(document.querySelector('[data-guide-door="feedback"]')!);
    expect(await screen.findByRole("dialog", { name: "Fixes & features" })).toBeInTheDocument();
    const dialogs = screen.getAllByRole("dialog");
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toHaveAccessibleName("Fixes & features");
  });

  it("for #feedback on arrival", async () => {
    await page("/quests#feedback");
    expect(await screen.findByRole("dialog", { name: "Fixes & features" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(window.location.hash).toBe("");
  });
});
