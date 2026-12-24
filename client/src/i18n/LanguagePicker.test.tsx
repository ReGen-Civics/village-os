// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguagePicker } from "./LanguagePicker";
import { LocaleProvider, LOCALE_STORAGE_KEY } from "./LocaleProvider";

function setup(onChoose = vi.fn()) {
  const fetchCatalog = vi.fn(async () => ({ messages: {} }));
  render(
    <LocaleProvider sources={{ browser: ["en"], villageDefault: null }} fetchCatalog={fetchCatalog} onChoose={onChoose}>
      <LanguagePicker />
    </LocaleProvider>,
  );
  return { onChoose, fetchCatalog };
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = "en";
});

describe("LanguagePicker (spec i18n US2, §8 R37, R38)", () => {
  it("names the current language and its code in its accessible name (WCAG 2.5.3)", async () => {
    setup();
    const trigger = await screen.findByRole("button", { name: /Language: English \(EN\)/ });
    expect(trigger.textContent).toContain("EN");
  });

  it("lists each language in its own words, with its own lang attribute, and the browser option first", async () => {
    setup();
    fireEvent.click(await screen.findByRole("button", { name: /Language/ }));
    const options = await screen.findAllByRole("option");
    expect(options[0].textContent).toMatch(/browser/i);
    const es = options.find((o) => o.textContent?.includes("Español"))!;
    expect(es.getAttribute("lang")).toBe("es");
    expect(es.getAttribute("dir")).toBe("ltr");
    expect(options.some((o) => o.textContent?.includes("English"))).toBe(true);
  });

  it("filters by the language's own name, its English name, or its code, ignoring accents", async () => {
    setup();
    fireEvent.click(await screen.findByRole("button", { name: /Language/ }));
    const box = await screen.findByRole("combobox");
    for (const q of ["espanol", "spanish", "es"]) {
      fireEvent.change(box, { target: { value: q } });
      const names = screen.getAllByRole("option").map((o) => o.textContent);
      expect(names.some((n) => n?.includes("Español")), q).toBe(true);
      expect(names.some((n) => n?.includes("English")), q).toBe(false);
    }
  });

  it("keyboard: arrows move, Enter chooses, focus returns to the trigger, the choice is saved and announced", async () => {
    const { onChoose } = setup();
    const trigger = await screen.findByRole("button", { name: /Language/ });
    fireEvent.click(trigger);
    const box = await screen.findByRole("combobox");
    fireEvent.change(box, { target: { value: "esp" } });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(box.getAttribute("aria-activedescendant")).toBeTruthy();
    await act(async () => { fireEvent.keyDown(box, { key: "Enter" }); });
    expect(onChoose).toHaveBeenCalledWith("es");
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("es");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /\(ES\)/ }));
    expect(screen.getByRole("status").textContent).toMatch(/Español/);
  });

  it("carries the button alone until it is pressed: the list is fetched on opening, and the search box takes the focus", async () => {
    setup();
    const trigger = await screen.findByRole("button", { name: /Language/ });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const box = await screen.findByRole("combobox");
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it("Escape closes without choosing and returns focus", async () => {
    const { onChoose } = setup();
    const trigger = await screen.findByRole("button", { name: /Language/ });
    fireEvent.click(trigger);
    fireEvent.keyDown(await screen.findByRole("combobox"), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("'use my browser's language' forgets the saved choice", async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "es");
    const { onChoose } = setup();
    fireEvent.click(await screen.findByRole("button", { name: /\(ES\)/ }));
    const first = (await screen.findAllByRole("option"))[0];
    await act(async () => { fireEvent.click(first); });
    expect(onChoose).toHaveBeenCalledWith(null);
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
  });

  it("the sheet has a close button for touch, which closes without choosing and returns focus", async () => {
    const { onChoose } = setup();
    const trigger = await screen.findByRole("button", { name: /Language/ });
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(onChoose).not.toHaveBeenCalled();
  });
});
