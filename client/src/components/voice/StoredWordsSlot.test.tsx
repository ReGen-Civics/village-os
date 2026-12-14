// @vitest-environment jsdom
/** A recording with no written words says so, plainly, under its player (the Gate's voice line, 29 Nov 2026). */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StoredWordsSlot } from "./VoiceHeard";

const LINE = "The words of this recording are not written down. You can listen to it here.";
const poster = async () => new Response("{}", { status: 200 });
const written = { text: "We would like to hold this role.", by: "an AI transcript", model: "x", at: "2026-11-28T00:00:00Z" } as never;

afterEach(() => cleanup());

describe("a recording with no written words", () => {
  it("says so under the player when writing down is off", () => {
    const { container } = render(<StoredWordsSlot href="/api/voice/n1" on={false} written={null} poster={poster} />);
    expect(container.querySelector("[data-voice-no-words]")?.textContent).toBe(LINE);
    // Nothing else is drawn: no press that cannot work.
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says so, and keeps the press to write the words down, when writing down is on", async () => {
    const { container } = render(<StoredWordsSlot href="/api/voice/n1" on written={undefined} poster={poster} />);
    expect(container.querySelector("[data-voice-no-words]")?.textContent).toBe(LINE);
    expect(await screen.findByRole("button", { name: /write down the words/i })).toBeTruthy();
  });

  it("does not read as an error: no alert role, and no failure word", () => {
    const { container } = render(<StoredWordsSlot href="/api/voice/n1" on={false} poster={poster} />);
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(container.textContent ?? "").not.toMatch(/fail|error|could not|couldn't|sorry/i);
  });
});

describe("a recording whose words are written", () => {
  it("says nothing about missing words", async () => {
    const { container } = render(<StoredWordsSlot href="/api/voice/n1" on written={written} poster={poster} />);
    expect(container.querySelector("[data-voice-no-words]")).toBeNull();
    expect(container.textContent ?? "").not.toContain("not written down");
  });
});

describe("a recording written down by a press on this page (Rye's screenshot, 11 Dec 2026)", () => {
  it("stops saying its words are not written down once the transcript is there", async () => {
    const writes = async () => new Response(JSON.stringify({ written: { text: "Abro el portón.", by: "selfhosted", at: "2026-12-11T10:00:00.000Z" } }), { status: 200 });
    const { container } = render(<StoredWordsSlot href="/api/voice/n1" on written={null} poster={writes} />);
    // CONTROL: before the press the line is true, and drawn.
    expect(container.querySelector("[data-voice-no-words]")).not.toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /write down the words/i }));
    await waitFor(() => expect(container.querySelector("[data-ai-transcript]")?.textContent).toContain("Abro el portón."));
    expect(container.querySelector("[data-voice-no-words]")).toBeNull();
    expect(container.textContent ?? "").not.toContain("not written down");
  });
});
