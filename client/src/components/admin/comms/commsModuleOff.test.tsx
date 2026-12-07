// @vitest-environment jsdom
/**
 * THE MAIL ROOMS WITH THE COMMS MODULE OFF (design/TOWER.md 2.10, "Comms module off": a door to a working place).
 * Journeys, Words and Letters each read a route behind `requireModule("comms")`, which answers 404
 * `{ error: "module_disabled", module: "comms" }`. The page says "This opens when Village Comms is on." with the door
 * to the module's leaf, keeps its heading, and never shows the code. Any other failure still says the server's words.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import CommsJourneys from "./CommsJourneys";
import CommsWords from "./CommsWords";
import CommsLetters from "./CommsLetters";

function answer(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: status >= 200 && status < 300, status, json: async () => body })),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each([
  ["Journeys", CommsJourneys],
  ["Words", CommsWords],
  ["Letters", CommsLetters],
] as const)("%s", (heading, Page) => {
  it("with comms off: its heading, the design's sentence and the door to turn it on, never the code", async () => {
    answer(404, { error: "module_disabled", module: "comms" });
    const { container } = render(<Page password="pw" />);
    expect(await screen.findByText("This opens when Village Comms is on.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Turn on Village Comms" }).getAttribute("href")).toBe("/admin?tab=modules&module=comms");
    expect(container.textContent).not.toContain("module_disabled");
  });
  it("any other failure still says the server's own words, with no door to the module", async () => {
    answer(500, { error: "The post office could not be read." });
    render(<Page password="pw" />);
    expect(await screen.findByText("The post office could not be read.")).toBeTruthy();
    expect(screen.queryByText("This opens when Village Comms is on.")).toBeNull();
  });
});
