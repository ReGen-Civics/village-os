// @vitest-environment jsdom
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The village's words, wired at the root (spec 8.1): the public words follow the config's `wordsVersion`
 * and are never asked for without one; the holder's waiting words are read once after sign-in, and only
 * for a person the server says holds the power.
 */

const auth = { user: null as null | { id: string; prefs?: { locale?: string } } };
const config = { value: null as null | { wordsVersion?: Record<string, string | null> } };
const held = { value: null as ReadonlySet<string> | null };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/lib/gameApi", () => ({
  useGameConfig: () => config.value,
  authToken: () => (auth.user ? "tok" : null),
  gameFetch: (path: string) => fetch(path),
}));
vi.mock("@/lib/myCapabilities", () => ({ heldCapabilities: async () => held.value }));

import { Trans } from "./runtime";
import { LocaleRoot } from "./LocaleRoot";
import { activateLocale, registerEnglish } from "./i18n";
import { clearMyWords, loadVillageWords, setMyWords, setVillageWords } from "./villageWords";

const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
let requested: string[];

function Probe() {
  return <p data-testid="words"><Trans id="rt1" message="Platform words" /></p>;
}

beforeEach(() => {
  localStorage.clear();
  auth.user = null;
  config.value = null;
  held.value = null;
  requested = [];
  registerEnglish({ rt1: ["Platform words"] });
  vi.stubGlobal("navigator", { ...navigator, languages: ["en-US"], language: "en-US" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url.startsWith("/api/words/en")) return answer({ messages: { rt1: ["Village words"] } });
      if (url === "/api/words-desk") return answer({ on: true, mine: { en: { rt1: ["My waiting words"] } } });
      return answer({ messages: {} });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  loadVillageWords(null);
  clearMyWords();
  setVillageWords("en", {});
  setMyWords("en", {});
  activateLocale("en", {});
});

const wordsRequests = () => requested.filter((u) => u.includes("/api/words"));

describe("LocaleRoot and the village's words", () => {
  it("asks for nothing when the config names no version", async () => {
    config.value = { wordsVersion: { en: null, es: null } };
    render(<LocaleRoot><Probe /></LocaleRoot>);
    expect(await screen.findByText("Platform words")).toBeTruthy();
    await act(async () => {});
    expect(wordsRequests()).toEqual([]);
  });

  it("asks for nothing while the config has not arrived, or when an older server sends no field", async () => {
    render(<LocaleRoot><Probe /></LocaleRoot>);
    await screen.findByText("Platform words");
    config.value = {};
    await act(async () => {});
    expect(wordsRequests()).toEqual([]);
  });

  it("fetches the version the config names and shows the village's words in place", async () => {
    config.value = { wordsVersion: { en: "abc123", es: null } };
    render(<LocaleRoot><Probe /></LocaleRoot>);
    await waitFor(() => expect(screen.getByTestId("words").textContent).toBe("Village words"));
    expect(wordsRequests()).toEqual(["/api/words/en?v=abc123"]);
  });

  it("reads a holder's waiting words once and shows them over the village's", async () => {
    config.value = { wordsVersion: { en: "abc123" } };
    auth.user = { id: "u1" };
    held.value = new Set(["story.tell"]);
    render(<LocaleRoot><Probe /></LocaleRoot>);
    await waitFor(() => expect(screen.getByTestId("words").textContent).toBe("My waiting words"));
    expect(requested.filter((u) => u === "/api/words-desk")).toHaveLength(1);
  });

  it("does not ask the desk of a signed-in member who lacks the power", async () => {
    auth.user = { id: "u2" };
    held.value = new Set(["quests.review"]);
    render(<LocaleRoot><Probe /></LocaleRoot>);
    await screen.findByText("Platform words");
    await act(async () => {});
    expect(requested).not.toContain("/api/words-desk");
  });

  it("does not ask the desk of a visitor", async () => {
    render(<LocaleRoot><Probe /></LocaleRoot>);
    await screen.findByText("Platform words");
    await act(async () => {});
    expect(requested).not.toContain("/api/words-desk");
  });
});
