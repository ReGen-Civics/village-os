// @vitest-environment jsdom
/**
 * EDIT WORDS AND THE HOW-TO GUIDES IN SCARLET'S MENU (Rye, 7-8 Dec 2026: "give both page edit and fixes and features
 * buttons within the list when you click on scarlet - do the same for mobile"; "a little download icon next to the
 * buttons"). The Edit words row is drawn for a person who may edit words and nobody else, it is the same switch the
 * account menu carries, and each row has a download link of its own beside it once the village has uploaded that PDF.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { i18n, type MessageDescriptor } from "@lingui/core";

const session = vi.hoisted(() => ({
  user: null as null | { id: string; name: string; role?: string },
  may: false,
  on: false,
  images: {} as Record<string, string>,
}));
const setEditing = vi.hoisted(() => vi.fn());

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: session.user, loading: false }) }));
vi.mock("@/hooks/useGuideName", () => ({ useGuideName: () => ({ name: "Ceiba", named: true, loaded: true, audience: "member" }) }));
vi.mock("@/lib/haptics", () => ({ haptic: () => false }));
vi.mock("@/lib/gameApi", () => ({
  gameFetch: vi.fn(async () => new Response("{}", { status: 403 })),
  useGameConfig: () => ({ images: session.images }),
}));
vi.mock("@/lib/entranceStatus", () => ({ useEntranceStands: () => false }));
vi.mock("@/components/words/wordsSwitch", () => ({
  useCanEditWords: () => session.may,
  useEditing: () => session.on,
  setEditing,
}));
vi.mock("@/components/profileDash/YourCompanions", () => ({ default: () => <p>the companions panel</p> }));

import MobileFab, { cornerRows } from "./MobileFab";
import { OPEN_FEEDBACK_EVENT } from "@/lib/guideFeedback";

const t = (d: MessageDescriptor) => i18n._(d);
const FIXES = "/api/uploads/brand-1733600000000-ab12c.pdf";
const WORDS = "/api/uploads/brand-1733600000001-cd34e.pdf";

async function open() {
  const { hook } = memoryLocation({ path: "/" });
  render(
    <Router hook={hook}>
      <MobileFab />
    </Router>,
  );
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
  fireEvent.click(screen.getByRole("button", { name: "Open help" }));
}

beforeEach(() => {
  session.user = { id: "u1", name: "Ana" };
  session.may = false;
  session.on = false;
  session.images = {};
  setEditing.mockReset();
});
afterEach(() => cleanup());

describe("cornerRows with Edit words", () => {
  it("has no Edit words row unless the person may edit words, and puts it above Fixes & features when they may", () => {
    const base = { signedIn: true, admin: false, army: [], guide: "Ceiba", t };
    expect(cornerRows(base).map((r) => r.key)).toEqual(["guide", "fixes"]);
    expect(cornerRows({ ...base, canEditWords: false }).map((r) => r.key)).toEqual(["guide", "fixes"]);
    // Only an admin sees it in this list (Rye, 8 Dec 2026), even when the server says they may edit words.
    expect(cornerRows({ ...base, canEditWords: true }).map((r) => r.key)).toEqual(["guide", "fixes"]);
    const rows = cornerRows({ ...base, admin: true, canEditWords: true });
    expect(rows.map((r) => r.key)).toEqual(["guide", "editWords", "fixes"]);
    expect(rows[1]).toMatchObject({ label: "Edit words", sub: "Tap any words to change them", editWords: true, download: "editWords" });
    expect(rows[2]).toMatchObject({ download: "fixes" });
  });
});

describe("Scarlet's menu, drawn", () => {
  it("shows no Edit words row for a person who may not edit words", async () => {
    await open();
    expect(screen.queryByRole("switch", { name: /Edit words/ })).toBeNull();
  });

  it("shows no Edit words row for a member who may edit words but is not an admin", async () => {
    session.may = true;
    await open();
    expect(screen.queryByRole("switch", { name: /Edit words/ })).toBeNull();
  });

  it("shows the Edit words switch for a person who may, which turns Edit words on and shuts the menu", async () => {
    session.may = true;
    session.user = { id: "u1", name: "Ana", role: "admin" };
    await open();
    const row = screen.getByRole("switch", { name: /Edit words/ });
    expect(row).toHaveAttribute("aria-checked", "false");
    expect(row.textContent).toContain("Tap any words to change them");
    expect(row.textContent).toContain("Off");
    expect(row.querySelector("svg[data-edit-words-mark]")).not.toBeNull();
    fireEvent.click(row);
    expect(setEditing).toHaveBeenCalledWith(true);
    expect(screen.getByRole("menu", { hidden: true })).toHaveAttribute("aria-hidden", "true");
  });

  it("reads On and turns it off again when the switch is already on", async () => {
    session.may = true;
    session.user = { id: "u1", name: "Ana", role: "admin" };
    session.on = true;
    await open();
    const row = screen.getByRole("switch", { name: /Edit words/ });
    expect(row).toHaveAttribute("aria-checked", "true");
    expect(row.textContent).toContain("On");
    fireEvent.click(row);
    expect(setEditing).toHaveBeenCalledWith(false);
  });

  it("is not left to the tap layer: the row is marked as Edit words' own switch", async () => {
    session.may = true;
    session.user = { id: "u1", name: "Ana", role: "admin" };
    await open();
    expect(screen.getByRole("switch", { name: /Edit words/ })).toHaveAttribute("data-edit-words-row");
  });

  it("draws no download link until the village has uploaded the PDF", async () => {
    session.may = true;
    session.user = { id: "u1", name: "Ana", role: "admin" };
    await open();
    expect(screen.queryByLabelText(/Download the/)).toBeNull();
  });

  it("draws each row's download link beside its button, outside it, once the PDF is set", async () => {
    session.may = true;
    session.user = { id: "u1", name: "Ana", role: "admin" };
    session.images = { fixesGuidePdf: FIXES, editWordsGuidePdf: WORDS };
    await open();
    const fixesLink = screen.getByLabelText("Download the Fixes & features guide (PDF)");
    const editLink = screen.getByLabelText("Download the Edit words guide (PDF)");
    expect(fixesLink).toHaveAttribute("href", FIXES);
    expect(fixesLink).toHaveAttribute("download");
    expect(editLink).toHaveAttribute("href", WORDS);
    expect(editLink).toHaveAttribute("download");
    const fixesButton = screen.getByRole("menuitem", { name: /^Fixes & features/ });
    const editButton = screen.getByRole("switch", { name: /Edit words/ });
    const grid = fixesButton.closest("[data-guide-rows]");
    expect(grid).not.toBeNull();
    for (const [link, button] of [[fixesLink, fixesButton], [editLink, editButton]] as const) {
      expect(button.contains(link)).toBe(false);
      expect(link.closest("button")).toBeNull();
      // Beside its button: both cells of the one guides' grid, on the same grid row.
      expect(button.parentElement).toBe(grid);
      expect(link.parentElement!.parentElement).toBe(grid);
      expect((link.parentElement as HTMLElement).style.gridRow).toBe(button.style.gridRow);
    }
    // Lined up (Rye, 8 Dec 2026: "line them up"): both links stand in the same grid column.
    expect(fixesLink.parentElement!.className).toBe(editLink.parentElement!.className);
    expect(fixesButton.style.gridRow).not.toBe(editButton.style.gridRow);
  });

  it("shows only the Fixes & features link to a person who may not edit words, and pressing it opens nothing else", async () => {
    session.images = { fixesGuidePdf: FIXES, editWordsGuidePdf: WORDS };
    const asked = vi.fn();
    window.addEventListener(OPEN_FEEDBACK_EVENT, asked);
    await open();
    expect(screen.queryByLabelText("Download the Edit words guide (PDF)")).toBeNull();
    fireEvent.click(screen.getByLabelText("Download the Fixes & features guide (PDF)"));
    expect(asked).not.toHaveBeenCalled();
    expect(setEditing).not.toHaveBeenCalled();
    window.removeEventListener(OPEN_FEEDBACK_EVENT, asked);
  });
});
