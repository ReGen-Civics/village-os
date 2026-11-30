// @vitest-environment jsdom
/**
 * THE VILLAGE'S OWN SPEECH SERVER ON THE INTEGRATIONS CARD (the lead, 30 Nov 2026: self-hosted, free and faster).
 *
 *   - The card shows the address and model, and saves them with their own button, apart from the choice.
 *   - It says what the look at the server found, and who writes recordings down while it does not answer: the next
 *     service in the order, by name, or that nothing does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { TranscriptionSettings } from "@shared/voiceTranscribe";
import VoiceTranscriptionPicker from "./VoiceTranscriptionPicker";

vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));

const settings = (over: Partial<TranscriptionSettings> = {}): TranscriptionSettings => ({
  choice: "selfhosted",
  order: ["selfhosted", "local"],
  providers: [
    { id: "selfhosted", ready: true },
    { id: "groq", ready: false },
    { id: "openai", ready: false },
    { id: "local", ready: true },
  ],
  selfHosted: { url: "https://speech.example.org", model: "Systran/faster-whisper-small", keySet: true, reach: "unreachable" },
  ...over,
});

let answer: TranscriptionSettings;
let puts: unknown[] = [];
beforeEach(() => {
  puts = [];
  answer = settings();
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method === "PUT") puts.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(answer), { status: 200 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const draw = async () => {
  render(<VoiceTranscriptionPicker password="pw" />);
  await act(async () => {});
};
const reach = () => document.querySelector("[data-speech-server-reach]");

describe("the speech server on the card", () => {
  it("says it cannot be reached, and that this server's Whisper writes recordings down meanwhile", async () => {
    await draw();
    expect(reach()?.getAttribute("data-speech-server-reach")).toBe("unreachable");
    expect(reach()?.textContent).toContain("cannot be reached at this address");
    expect(reach()?.textContent).toContain("Until it does, this server's Whisper writes recordings down.");
  });

  it("names whoever is next in the order, and says when nothing is", async () => {
    answer = settings({ choice: "auto", order: ["selfhosted", "groq", "local"], selfHosted: { ...settings().selfHosted, reach: "refused" } });
    await draw();
    expect(reach()?.textContent).toContain("refused the key");
    expect(reach()?.textContent).toContain("Until it does, Groq writes recordings down.");
    cleanup();
    answer = settings({ order: ["selfhosted"] });
    await draw();
    expect(reach()?.textContent).toContain("Nothing else is set to write recordings down meanwhile.");
  });

  it("says it answers; with no address, says nothing about it", async () => {
    answer = settings({ selfHosted: { ...settings().selfHosted, reach: "ok" } });
    await draw();
    expect(reach()?.textContent).toBe("The speech server answers.");
    cleanup();
    answer = settings({ choice: "auto", order: ["local"], selfHosted: { url: "", model: "Systran/faster-whisper-small", keySet: false, reach: null } });
    await draw();
    expect(reach()).toBeNull();
  });

  it("saves the address and model with its own button, apart from the choice", async () => {
    await draw();
    const save = screen.getByRole("button", { name: "Save the speech server" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Address"), { target: { value: "https://speech2.example.org" } });
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "Systran/faster-whisper-base" } });
    await act(async () => fireEvent.click(save));
    expect(puts).toEqual([{ selfHosted: { url: "https://speech2.example.org", model: "Systran/faster-whisper-base" } }]);
    // CONTROL: choosing a service sends the choice alone.
    await act(async () => fireEvent.click(screen.getByLabelText(/Automatic/)));
    expect(puts[1]).toEqual({ choice: "auto" });
  });
});
