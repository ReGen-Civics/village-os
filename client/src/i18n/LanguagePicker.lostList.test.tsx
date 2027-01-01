// @vitest-environment jsdom
/** The list of languages is a file of its own, and a file can be lost: the button closes again, and asks anew. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const line = { down: true };
vi.mock("./LanguageList", async (real) => {
  if (line.down) throw new TypeError("Failed to fetch dynamically imported module");
  return real();
});

import { LanguagePicker } from "./LanguagePicker";
import { LocaleProvider } from "./LocaleProvider";

it("a list that does not arrive leaves the page as it is, and the next press asks for it again", async () => {
  render(
    <main>
      <p>the page</p>
      <LocaleProvider sources={{ browser: ["en"], villageDefault: null }} fetchCatalog={async () => ({ messages: {} })}>
        <LanguagePicker />
      </LocaleProvider>
    </main>,
  );
  const button = await screen.findByRole("button", { name: /Language/ });
  fireEvent.click(button);
  await waitFor(() => expect(button.getAttribute("aria-expanded")).toBe("false"));
  expect(screen.getByText("the page")).toBeTruthy();
  expect(screen.queryByRole("option")).toBeNull();

  line.down = false;
  fireEvent.click(button);
  expect((await screen.findAllByRole("option")).length).toBeGreaterThan(1);
  expect(button.getAttribute("aria-expanded")).toBe("true");
});
