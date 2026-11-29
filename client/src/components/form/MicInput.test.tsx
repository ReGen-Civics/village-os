// @vitest-environment jsdom
/**
 * The standard one-line field (docs/TEXT_BOXES.md): a drop-in `<input>` with the voice button as a small trailing
 * button (Rye, 14 Nov 2026: "in each spot there's a simple and obvious way to click voice to text"; the lead, 28 Nov
 * 2026: "all text boxes should also have the voice to text option across the whole site").
 * The speech engine is faked; MicButton reads it when its module loads, so it is put on the window before anything
 * is imported. The mic's chunk is fetched after the field draws, so each test waits for it.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

let lastEngine: { onresult?: (e: unknown) => void; start: () => void; stop: () => void; abort: () => void } | null = null;
class FakeSpeech {
  lang = "";
  continuous = false;
  interimResults = false;
  onresult?: (e: unknown) => void;
  onend?: () => void;
  onerror?: (e: unknown) => void;
  constructor() {
    lastEngine = this as never;
  }
  start() {}
  stop() {}
  abort() {}
}
const say = (text: string) =>
  act(() => {
    lastEngine?.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });
  });

let MicInput: typeof import("./MicInput").default;
let spokenInto: typeof import("./MicInput").spokenInto;
let AboutYouFacts: typeof import("@/components/openProposal/AboutYou").AboutYouFacts;
let EMPTY_ABOUT_YOU: typeof import("@/components/openProposal/AboutYou").EMPTY_ABOUT_YOU;

beforeAll(async () => {
  (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeSpeech;
  vi.resetModules();
  ({ default: MicInput, spokenInto } = await import("./MicInput"));
  ({ AboutYouFacts, EMPTY_ABOUT_YOU } = await import("@/components/openProposal/AboutYou"));
});
afterEach(() => {
  cleanup();
  lastEngine = null;
});

function Line({ max, start = "I bring" }: { max?: number; start?: string }) {
  const [v, setV] = useState(start);
  return <MicInput aria-label="Aim" maxLength={max} value={v} onChange={(e) => setV(e.target.value)} className="w-full rounded-lg border" />;
}

const field = () => screen.getByLabelText("Aim") as HTMLInputElement;
const speak = async () => fireEvent.click(await screen.findByRole("button", { name: "Speak instead of typing: Aim" }));

describe("a one-line field you can speak into", () => {
  it("adds each finished phrase at the end of a field nobody has put a caret in, through the page's own onChange", async () => {
    render(<Line />);
    await speak();
    say("seed to every household");
    expect(field().value).toBe("I bring seed to every household");
  });

  it("puts the words at the caret, and never replaces a selection", async () => {
    render(<Line start="I bring" />);
    const box = field();
    act(() => box.focus());
    box.setSelectionRange(1, 1);
    await speak();
    say("really");
    expect(field().value).toBe("I really bring");
    // "bring" selected: the words go in after it, the selection is kept.
    field().setSelectionRange(9, 14);
    say("seeds");
    expect(field().value).toBe("I really bring seeds");
  });

  it("never cuts what was said, whatever the field's limit (the ops request of 19 Nov 2026)", async () => {
    render(<Line max={12} />);
    await speak();
    say("seed to every household");
    expect(field().value).toBe("I bring seed to every household");
    expect(spokenInto("", "hello there", 5)).toBe("hello there");
    expect(spokenInto("a", "b")).toBe("a b");
  });

  it("draws no mic where voice does not belong: a password, an email, a number, a code", async () => {
    render(
      <div>
        <MicInput aria-label="Secret" type="password" value="" onChange={() => {}} />
        <MicInput aria-label="Email" type="email" value="" onChange={() => {}} />
        <MicInput aria-label="Amount" inputMode="decimal" value="" onChange={() => {}} />
        <MicInput aria-label="Invite" name="inviteCode" value="" onChange={() => {}} />
        <MicInput aria-label="Name" value="" onChange={() => {}} />
      </div>,
    );
    expect(await screen.findByRole("button", { name: "Speak instead of typing: Name" })).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("draws one field: the frame wears the look and the place in the page, and the bare field fills it", () => {
    render(<MicInput aria-label="Wide" className="flex-1 rounded border px-2 focus:ring-2 placeholder:text-muted-foreground" value="" onChange={() => {}} />);
    const box = screen.getByLabelText("Wide");
    const frame = box.closest("[data-text-frame]") as HTMLElement;
    expect(frame.className).toContain("flex-1");
    expect(frame.className).toContain("rounded");
    expect(frame.className).toContain("border");
    expect(frame.className).toContain("focus-within:ring-2");
    expect(box.className).toContain("flex-auto");
    expect(box.className).toContain("placeholder:text-muted-foreground");
    expect(box.className).not.toContain("rounded");
    expect(box.className).not.toContain("focus:ring-2");
  });

  it("puts the mic beside the field, never over the field's own box (browser-smoke, train 151)", async () => {
    render(<Line />);
    const mic = await screen.findByRole("button", { name: "Speak instead of typing: Aim" });
    const field = screen.getByLabelText("Aim");
    // The mic and the field are siblings in the frame's row, and nothing about the mic's place is absolute.
    for (let p: HTMLElement | null = mic; p && p !== field.parentElement; p = p.parentElement) {
      expect(p.className).not.toMatch(/(^|\s)absolute(\s|$)/);
    }
    expect(field.contains(mic)).toBe(false);
    expect(field.parentElement?.contains(mic)).toBe(true);
  });

  it("puts a mic on where you are based, your languages and your story line", async () => {
    render(<AboutYouFacts value={EMPTY_ABOUT_YOU} onChange={() => {}} />);
    const mics = await screen.findAllByRole("button", { name: /^Speak instead of typing/ });
    expect(mics).toHaveLength(3);
    // Each named for its own answer (a11y sweep P2-9), never three of the same.
    expect(new Set(mics.map((m) => m.getAttribute("aria-label"))).size).toBe(3);
    for (const m of mics) expect(m.getAttribute("aria-label")).toMatch(/^Speak instead of typing: \S/);
  });
});
