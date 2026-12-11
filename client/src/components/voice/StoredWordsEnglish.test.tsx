// @vitest-environment jsdom
/**
 * "IN ENGLISH" UNDER AN AI TRANSCRIPT (the lead, 11 Dec 2026: "need to be able to translate the spanish voice notes
 * for me to be able to read them"; StoredWords.tsx). Offered under words not heard as English, only where the reader
 * may ask for it, made at a press, and drawn under the transcript labelled as a machine translation.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StoredWordsSlot } from "./VoiceHeard";
import { STORED_ENGLISH_WORDS } from "@shared/voiceTranscribe";

const poster = async () => new Response("{}", { status: 200 });
const AT = "2026-12-11T10:00:00.000Z";
const spanish = { text: "Abro el portón al amanecer.", by: "local", at: AT, lang: "es" };
const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
const LABEL = "Machine translation from Spanish (by the village's own transcriber)";

afterEach(() => cleanup());

describe("In English", () => {
  it("is offered under Spanish words, and a press draws the English under them, labelled", async () => {
    const english = answer({ english: { text: "I open the gate at dawn.", by: "local", at: AT } });
    const { container } = render(<StoredWordsSlot href="/n" on written={spanish} poster={poster} englishPoster={english} />);
    fireEvent.click(await screen.findByRole("button", { name: "In English" }));
    await waitFor(() => expect(container.querySelector("[data-ai-english]")).not.toBeNull());
    expect(english).toHaveBeenCalledTimes(1);
    const box = container.querySelector("[data-ai-english]")!;
    expect(box.textContent).toContain(LABEL);
    expect(box.textContent).toContain("I open the gate at dawn.");
    // The Spanish stays, above it, and the button goes once there is English.
    expect(container.querySelector("[data-ai-transcript]")!.textContent).toContain("Abro el portón al amanecer.");
    expect(screen.queryByRole("button", { name: "In English" })).toBeNull();
  });

  it("is offered under words whose language the service did not name", async () => {
    render(<StoredWordsSlot href="/n" on written={{ text: "Hola.", by: "groq", at: AT }} poster={poster} englishPoster={answer({})} />);
    expect(await screen.findByRole("button", { name: "In English" })).toBeTruthy();
  });

  it("is not offered under words heard as English, nor to a reader who may not ask (CONTROL: the same words in Spanish are)", async () => {
    render(<StoredWordsSlot href="/n" on written={{ ...spanish, lang: "en" }} poster={poster} englishPoster={answer({})} />);
    await screen.findByRole("button", { name: /write it down again/i });
    expect(screen.queryByRole("button", { name: "In English" })).toBeNull();
    cleanup();
    render(<StoredWordsSlot href="/n" on written={spanish} poster={poster} />);
    await screen.findByRole("button", { name: /write it down again/i });
    expect(screen.queryByRole("button", { name: "In English" })).toBeNull();
    cleanup();
    render(<StoredWordsSlot href="/n" on written={spanish} poster={poster} englishPoster={answer({})} />);
    expect(await screen.findByRole("button", { name: "In English" })).toBeTruthy();
  });

  it("shows an English version already kept, without a press", async () => {
    const { container } = render(<StoredWordsSlot href="/n" on={false} written={{ ...spanish, english: { text: "I open the gate.", by: "local", at: AT } }} poster={poster} />);
    await waitFor(() => expect(container.querySelector("[data-ai-english]")?.textContent).toContain("I open the gate."));
  });

  it("says plainly why it failed, and keeps the Spanish words", async () => {
    const { container } = render(<StoredWordsSlot href="/n" on written={spanish} poster={poster} englishPoster={answer({ error: STORED_ENGLISH_WORDS.tooLong, why: "tooLong" }, 503)} />);
    fireEvent.click(await screen.findByRole("button", { name: "In English" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(STORED_ENGLISH_WORDS.tooLong));
    expect(container.querySelector("[data-ai-transcript]")!.textContent).toContain("Abro el portón al amanecer.");
    expect(container.querySelector("[data-ai-english]")).toBeNull();
  });
});
