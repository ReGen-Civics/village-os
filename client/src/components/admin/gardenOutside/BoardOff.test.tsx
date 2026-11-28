// @vitest-environment jsdom
/**
 * The Stage while the Village board is not served: one plain line and the story-page switches, never a door to a
 * not-found page; the way in appears once the board is served.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import BoardOff from "./BoardOff";

i18n.loadAndActivate({ locale: "en", messages: {} });

function serve(body: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => body })));
}
const draw = () => render(<I18nProvider i18n={i18n}><BoardOff token="t" /></I18nProvider>);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("BoardOff", () => {
  it("says the board is a hidden story page, offers the switch, and no way in yet", async () => {
    serve({ enabled: false, hidden: [], open: [] });
    draw();
    expect(screen.getByText(/The Village board is a story page, and your story pages are hidden/)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Show them" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open the Village board" })).toBeNull();
  });

  it("offers the way in once the board is served", async () => {
    serve({ enabled: true, hidden: [], open: [] });
    draw();
    const link = await screen.findByRole("link", { name: "Open the Village board" });
    expect(link.getAttribute("href")).toBe("/project-history");
  });
});
