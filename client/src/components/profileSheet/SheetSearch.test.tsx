// @vitest-environment jsdom
/**
 * FIND ANYTHING ON YOUR SHEET OR IN SETTINGS (B+, 8 Dec 2026). The index finds places on the profile and settings
 * groups by their names and the words a person types for them; "/" and Ctrl K put the focus in the box on the
 * profile, and a key taken here is never taken twice by the site's own search.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import SheetSearch from "./SheetSearch";
import { SETTINGS_ENTRIES, SHEET_ENTRIES, SHEET_SEARCH_HINTS, findOnSheet } from "./sheetIndex";

i18n.load("en", {});
i18n.activate("en");

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

const ids = (q: string) => findOnSheet(q, i18n).map((h) => h.entry.id);

describe("the sheet's index", () => {
  it("finds a place by its name first, then by the words people type for it", () => {
    expect(ids("cash")[0]).toBe("cash");
    expect(ids("tokens")).toContain("treasury");
    expect(ids("my roles")[0]).toBe("roles");
    expect(ids("Gene Keys")).toContain("settings-inner");
    expect(ids("notifications")[0]).toBe("settings-notifications");
  });

  it("needs every word of the query, ignores case and accents, and finds nothing for nothing", () => {
    expect(ids("")).toEqual([]);
    expect(ids("   ")).toEqual([]);
    expect(ids("INVITE")).toEqual(ids("invite"));
    expect(ids("invité")).toEqual(ids("invite"));
    expect(ids("invite zzzz")).toEqual([]);
  });

  it("goes to an anchor on the profile, or to a settings group's own address", () => {
    expect(SHEET_ENTRIES.every((e) => e.kind === "sheet" && e.href.startsWith("/profile#"))).toBe(true);
    expect(SETTINGS_ENTRIES.map((e) => e.href)).toContain("/profile/settings#privacy");
  });

  it("finds the treasury by the village's own name for its recognition token", () => {
    expect(findOnSheet("gratitude", i18n).map((h) => h.entry.id)).not.toContain("treasury");
    expect(findOnSheet("gratitude", i18n, 8, { treasury: "gratitude" }).map((h) => h.entry.id)).toContain("treasury");
  });

  it("offers hints that each find something", () => {
    for (const h of SHEET_SEARCH_HINTS) expect(findOnSheet(i18n._(h), i18n).length).toBeGreaterThan(0);
  });
});

const view = () => {
  const mem = memoryLocation({ path: "/profile", record: true });
  render(
    <I18nProvider i18n={i18n}>
      <Router hook={mem.hook}>
        <SheetSearch />
        <input aria-label="elsewhere" />
      </Router>
    </I18nProvider>,
  );
  return mem;
};

describe("the box", () => {
  it("takes the focus on '/' from the page, but '/' typed into a field stays a letter", () => {
    view();
    const box = screen.getByRole("combobox");
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(box);
    const other = screen.getByRole("textbox", { name: "elsewhere" });
    other.focus();
    const typed = new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true });
    other.dispatchEvent(typed);
    expect(typed.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(other);
  });

  it("keeps Ctrl K on the profile, and marks the key taken so the site's search leaves it", () => {
    view();
    const heard = vi.fn();
    const later = (e: KeyboardEvent) => heard(e.defaultPrevented);
    document.addEventListener("keydown", later);
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    document.removeEventListener("keydown", later);
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
    expect(heard).toHaveBeenCalledWith(true);
  });

  it("lists what it found, moves with the arrows, and Enter on a settings group opens it", () => {
    const mem = view();
    const box = screen.getByRole("combobox");
    fireEvent.change(box, { target: { value: "privacy" } });
    expect(box.getAttribute("aria-expanded")).toBe("true");
    const options = screen.getAllByRole("option");
    expect(options[0].textContent).toContain("Privacy");
    expect(options[0].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(mem.history?.at(-1)).toBe("/profile/settings#privacy");
  });

  it("goes to a place on the sheet by its anchor, which the tabs then open", () => {
    view();
    const box = screen.getByRole("combobox");
    fireEvent.change(box, { target: { value: "cash" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(window.location.hash).toBe("#cash-owed");
  });

  /** On a phone the last hint read "my": its line stood in the box's narrow column and ran off the end (CO-15, 23 Dec 2026). */
  it("says its hints whole, under the box and the doors beside it", () => {
    render(
      <I18nProvider i18n={i18n}>
        <SheetSearch>
          <a href="/profile/settings">Settings</a>
        </SheetSearch>
      </I18nProvider>,
    );
    const hint = screen.getByRole("button", { name: "my roles" });
    const line = hint.closest("p")!;
    expect(line.className).toMatch(/\bflex-wrap\b/);
    expect(line.className).not.toMatch(/nowrap|overflow-x/);
    const door = screen.getByRole("link", { name: "Settings" });
    expect(line.parentElement!.contains(door)).toBe(true);
    expect(line.previousElementSibling!.contains(door)).toBe(true);
    // The Tab key goes where the eye goes: box, doors, hints.
    expect(door.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("types a hint into the box when it is pressed", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "invite" }));
    expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe("invite");
    expect(screen.getAllByRole("option").length).toBeGreaterThan(0);
  });
});
