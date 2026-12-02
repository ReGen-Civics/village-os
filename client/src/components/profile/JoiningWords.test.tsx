// @vitest-environment jsdom
/**
 * A person's words from joining, on their profile (the lead, 1 Dec 2026; shared/joiningWords.ts): they read them,
 * every part starts private, a switch shows one part and saves at once, an edit saves the words and keeps the
 * choices, and a member with nothing kept, or a public reader of a member who shows nothing, sees NOTHING.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  kept: null as unknown,
  shown: {} as unknown,
  puts: [] as unknown[],
}));
vi.mock("@/lib/gameApi", () => ({
  gameFetch: vi.fn(async (path: string, init?: RequestInit) => {
    if (path.includes("beyond-the-role/prompts")) return { ok: true, json: async () => ({ prompts: {} }) };
    if (path.startsWith("/api/profiles/")) return { ok: true, json: async () => ({ shown: api.shown }) };
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body));
      api.puts.push(body);
      return { ok: true, json: async () => ({ kept: body }) };
    }
    return { ok: true, json: async () => ({ kept: api.kept }) };
  }),
}));
vi.mock("@/hooks/useVillageName", () => ({ useVillageName: () => "Riverbend" }));

import { BEYOND_PROMPTS } from "@shared/beyondTheRole";
import { ALL_PRIVATE, emptyJoiningWords, type JoiningWords } from "@shared/joiningWords";
import JoiningWordsSection from "./JoiningWordsSection";
import JoiningWordsPublic from "./JoiningWordsPublic";

afterEach(() => {
  cleanup();
  api.kept = null;
  api.shown = {};
  api.puts = [];
});

const WORDS: JoiningWords = {
  ...emptyJoiningWords(),
  about: { based: "Lisbon, Portugal", languages: "", story: "I kept the seed shelf." },
  place: { location: "moving", experienceYears: 7, wouldLive: null },
  beyond: { grow: "Patience.\nI rush.", team: "", land: "", gift: "" },
};

describe("on the person's own profile", () => {
  it("draws nothing when nothing was kept, or the kept words are all empty", async () => {
    for (const kept of [null, { words: emptyJoiningWords(), shown: ALL_PRIVATE }]) {
      api.kept = kept;
      const { container } = render(<JoiningWordsSection />);
      await new Promise((r) => setTimeout(r, 0));
      expect(container.innerHTML).toBe("");
      cleanup();
    }
  });

  it("reads each part back in the form's own words, every part private to start", async () => {
    api.kept = { words: WORDS, shown: null };
    render(<JoiningWordsSection />);
    expect(await screen.findByRole("heading", { name: "Your words from joining" })).toBeTruthy();
    expect(screen.getByText("Lisbon, Portugal")).toBeTruthy();
    expect(screen.getByText("I'm planning to move nearby")).toBeTruthy();
    expect(screen.getByText("7 years")).toBeTruthy();
    expect(screen.getByText(BEYOND_PROMPTS.grow)).toBeTruthy();
    // Kept as written: the line break survives.
    expect(document.querySelector('[data-joining-read="beyond"] dd')?.textContent).toBe("Patience.\nI rush.");
    const switches = Array.from(document.querySelectorAll<HTMLInputElement>("[data-joining-show]"));
    expect(switches.map((s) => s.dataset.joiningShow)).toEqual(["about", "place", "beyond"]);
    expect(switches.every((s) => !s.checked)).toBe(true);
  });

  it("a switch shows that one part and saves at once, words unchanged", async () => {
    api.kept = { words: WORDS, shown: ALL_PRIVATE };
    render(<JoiningWordsSection />);
    // Each part is a group named by its title, so its switch is told apart from the other two.
    const about = await screen.findByRole("group", { name: "About you" });
    fireEvent.click(within(about).getByRole("checkbox", { name: "Show this on my public profile" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    expect(api.puts[0]).toEqual({ words: WORDS, shown: { about: true, place: false, beyond: false } });
  });

  it("an edit opens every part, saves the words as typed, and keeps the choices of what shows", async () => {
    api.kept = { words: WORDS, shown: { about: false, place: false, beyond: true } };
    render(<JoiningWordsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(document.querySelectorAll("[data-joining-part]")).toHaveLength(3);
    fireEvent.change(document.querySelector('[data-joining-field="about.languages"]') as HTMLInputElement, { target: { value: "Portuguese, English" } });
    fireEvent.change(screen.getByLabelText(BEYOND_PROMPTS.gift), { target: { value: "  A seed library. " } });
    fireEvent.click(screen.getByRole("button", { name: "Save my words" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    const put = api.puts[0] as { words: JoiningWords; shown: unknown };
    expect(put.shown).toEqual({ about: false, place: false, beyond: true });
    expect(put.words.about).toEqual({ ...WORDS.about, languages: "Portuguese, English" });
    expect(put.words.beyond.gift).toBe("  A seed library. ");
    expect(put.words.place).toEqual(WORDS.place);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save my words" })).toBeNull());
  });
});

describe("on the public profile", () => {
  it("draws only the parts sent, and nothing at all when none are", async () => {
    api.shown = {};
    const { container } = render(<JoiningWordsPublic handle="ana" />);
    await new Promise((r) => setTimeout(r, 0));
    expect(container.innerHTML).toBe("");
    cleanup();

    api.shown = { beyond: WORDS.beyond };
    render(<JoiningWordsPublic handle="ana" />);
    expect(await screen.findByRole("heading", { name: "In their own words" })).toBeTruthy();
    expect(screen.getByText(BEYOND_PROMPTS.grow)).toBeTruthy();
    expect(screen.queryByText("Lisbon, Portugal")).toBeNull();
    expect(document.querySelectorAll("[data-joining-read]")).toHaveLength(1);
  });
});
