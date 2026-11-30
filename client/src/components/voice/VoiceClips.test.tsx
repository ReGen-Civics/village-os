// @vitest-environment jsdom
/**
 * The record button beside an answer (Rye, 14 Nov 2026): drawn only on the
 * application (inside its provider), within the village's limit, and with the
 * tick under the first clip. Several clips beside one answer (the lead, 28 Nov
 * 2026), each with its length and its own remove, up to six on one answer.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { VOICE_CLIPS_PER_ANSWER, VOICE_WORDS } from "@shared/voiceNotes";
import GrowingField from "@/components/form/GrowingField";
import { forField } from "@/components/form/fieldName";
import { VoiceClipsProvider } from "./VoiceClips";
import { EMPTY_VOICE, type VoiceState } from "./VoiceInvite";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const recorder = () => {
  vi.stubGlobal("MediaRecorder", class {});
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({}) } });
};
const clip = { field: "why", blob: new Blob([new Uint8Array([1])]), seconds: 20, url: "blob:c", words: "" };
/** A clip beside `field`, its own recording and address. */
const clipOn = (field: string, n: number, seconds = 20) => ({ field, blob: new Blob([new Uint8Array([n])]), seconds, url: `blob:${field}-${n}`, words: "" });

function Form({ start = EMPTY_VOICE, max = 12 }: { start?: VoiceState; max?: number }) {
  const [voice, setVoice] = useState(start);
  const [why, setWhy] = useState("");
  return (
    <VoiceClipsProvider voice={voice} setVoice={setVoice} limits={{ max, seconds: 60 }}>
      <GrowingField aria-label="Why" clip="why" value={why} onChange={setWhy} />
      <span data-testid="consent">{String(voice.consent)}</span>
    </VoiceClipsProvider>
  );
}

describe("a clip beside an answer", () => {
  it("names every control for its own answer, from the answer's label (a11y sweep P2-9)", () => {
    recorder();
    vi.stubGlobal("URL", Object.assign(URL, { revokeObjectURL: () => {} }));
    function Two() {
      const [voice, setVoice] = useState<VoiceState>({ ...EMPTY_VOICE, clips: [{ ...clip, field: "aim" }] });
      return (
        <VoiceClipsProvider voice={voice} setVoice={setVoice} limits={{ max: 12, seconds: 60 }}>
          <label htmlFor="f-why">Why you, and why now</label>
          <GrowingField id="f-why" clip="why" value="" onChange={() => {}} />
          <label htmlFor="f-aim">Your aim in this role</label>
          <GrowingField id="f-aim" clip="aim" value="" onChange={() => {}} />
        </VoiceClipsProvider>
      );
    }
    render(<Two />);
    expect(screen.getByRole("button", { name: "Record this answer: Why you, and why now" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Record another clip: Your aim in this role" })).toBeTruthy();
    expect(screen.getByLabelText("Your voice for this answer: Your aim in this role").tagName).toBe("AUDIO");
    expect(screen.getByRole("button", { name: "Remove clip: Your aim in this role" })).toBeTruthy();
  });

  it("is drawn only on the application, where the browser can record", () => {
    recorder();
    render(<GrowingField aria-label="Elsewhere" clip="why" value="" onChange={() => {}} />);
    expect(screen.queryByRole("button", { name: forField(VOICE_WORDS.clipRecord, "Elsewhere") })).toBeNull();
    render(<Form />);
    expect(screen.getByRole("button", { name: forField(VOICE_WORDS.clipRecord, "Why") })).toBeTruthy();
  });

  it("is not drawn where the village allows no clips, and says so when the limit is reached", () => {
    recorder();
    const { unmount } = render(<Form max={0} />);
    expect(screen.queryByRole("button", { name: forField(VOICE_WORDS.clipRecord, "Why") })).toBeNull();
    unmount();
    render(<Form max={1} start={{ ...EMPTY_VOICE, clips: [{ ...clip, field: "aim" }] }} />);
    expect((screen.getByRole("button", { name: forField(VOICE_WORDS.clipRecord, "Why") }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(VOICE_WORDS.clipsFull(1))).toBeTruthy();
  });

  it("shows the clip with the tick under it until it is given, and removes it with one press", () => {
    recorder();
    vi.stubGlobal("URL", Object.assign(URL, { revokeObjectURL: () => {} }));
    // The applicant took the keep tick off on the voice card: the first clip offers it again.
    render(<Form start={{ ...EMPTY_VOICE, consent: false, clips: [clip] }} />);
    expect(screen.getByRole("button", { name: forField(VOICE_WORDS.clipAnother, "Why") })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(VOICE_WORDS.consent.slice(0, 30)) }));
    expect(screen.getByTestId("consent").textContent).toBe("true");
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: forField(VOICE_WORDS.clipRemove, "Why") }));
    expect(screen.getByRole("button", { name: forField(VOICE_WORDS.clipRecord, "Why") })).toBeTruthy();
  });

  it("shows every clip beside one answer with its length, removes the one pressed, and leaves the other answers' clips alone", () => {
    recorder();
    vi.stubGlobal("URL", Object.assign(URL, { revokeObjectURL: () => {} }));
    let latest: VoiceState = EMPTY_VOICE;
    function Seen() {
      const [voice, setVoice] = useState<VoiceState>({ ...EMPTY_VOICE, consent: true, clips: [clipOn("why", 1, 300), clipOn("aim", 2), clipOn("why", 3, 65)] });
      latest = voice;
      return (
        <VoiceClipsProvider voice={voice} setVoice={setVoice} limits={{ max: 24, seconds: 300 }}>
          <GrowingField aria-label="Why" clip="why" value="" onChange={() => {}} />
        </VoiceClipsProvider>
      );
    }
    const { container } = render(<Seen />);
    const why = container.querySelector('[data-voice-clip="why"]')!;
    // Two clips beside Why, numbered, each with its length: a 5-minute clip and a shorter one.
    expect(why.querySelectorAll("[data-voice-clip-take]")).toHaveLength(2);
    expect(why.textContent).toContain("Clip 1");
    expect(why.textContent).toContain("5:00");
    expect(why.textContent).toContain("1:05");
    expect(screen.getByLabelText("Your voice for this answer, clip 2: Why").tagName).toBe("AUDIO");
    fireEvent.click(screen.getByRole("button", { name: "Remove clip 1: Why" }));
    // The other clip beside Why stays, and so does the clip beside Aim.
    expect(latest.clips.map((c) => c.url)).toEqual(["blob:aim-2", "blob:why-3"]);
    expect(why.querySelectorAll("[data-voice-clip-take]")).toHaveLength(1);
    expect(screen.getByRole("button", { name: forField(VOICE_WORDS.clipRemove, "Why") })).toBeTruthy();
    expect(screen.getByRole("button", { name: forField(VOICE_WORDS.clipAnother, "Why") })).toBeTruthy();
  });

  it("holds one answer to six clips, and says so, while the other answers can still record", () => {
    recorder();
    const six = Array.from({ length: VOICE_CLIPS_PER_ANSWER }, (_, i) => clipOn("why", i + 1));
    render(
      <VoiceClipsProvider voice={{ ...EMPTY_VOICE, clips: six }} setVoice={() => {}} limits={{ max: 24, seconds: 300 }}>
        <GrowingField aria-label="Why" clip="why" value="" onChange={() => {}} />
        <GrowingField aria-label="Aim" clip="aim" value="" onChange={() => {}} />
      </VoiceClipsProvider>,
    );
    expect((screen.getByRole("button", { name: forField(VOICE_WORDS.clipAnother, "Why") }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(VOICE_WORDS.clipsFullHere)).toBeTruthy();
    expect((screen.getByRole("button", { name: forField(VOICE_WORDS.clipRecord, "Aim") }) as HTMLButtonElement).disabled).toBe(false);
  });
});
