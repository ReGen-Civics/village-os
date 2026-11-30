// @vitest-environment jsdom
/**
 * "We love hearing your voice" on the public application (Rye, 14 Nov 2026):
 * an encouraged path that is never required, and a tick that decides whether
 * anything of the voice leaves the device.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { VOICE_WORDS } from "@shared/voiceNotes";
import { EMPTY_VOICE, VoiceInvite, applicationRequest, clipFileNames, voiceSent, type VoiceState } from "./VoiceInvite";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const take = (type = "audio/webm") => ({ blob: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type }), seconds: 42, url: "blob:take-1" });

describe("what is sent", () => {
  const proposal = { name: "Rowan", why: "Gates." };

  it("sends no recording and no words without the tick", () => {
    // The applicant took the tick off (a new application starts with it on: see "the keep tick", below).
    const v: VoiceState = { ...EMPTY_VOICE, takes: [take()], transcript: "I keep gates.", consent: false };
    expect(voiceSent(v)).toBe(false);
    const r = applicationRequest(proposal, [], v);
    expect(r.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(String(r.body))).toEqual(proposal);
  });

  it("with the tick, sends the recordings in `voice` and their lengths and words with the proposal", () => {
    const v: VoiceState = { ...EMPTY_VOICE, takes: [take(), take("audio/mp4")], transcript: " I keep gates. ", consent: true };
    const r = applicationRequest(proposal, [], v);
    const fd = r.body as FormData;
    expect(JSON.parse(String(fd.get("proposal")))).toEqual({ ...proposal, voice: { consent: true, seconds: [42, 42], transcript: "I keep gates." } });
    expect((fd.getAll("voice") as File[]).map((f) => f.name)).toEqual(["voice-1.webm", "voice-2.m4a"]);
  });

  it("with the tick and words only, stays a plain JSON post", () => {
    const r = applicationRequest(proposal, [], { ...EMPTY_VOICE, transcript: "Words.", consent: true });
    expect(JSON.parse(String(r.body)).voice).toEqual({ consent: true, seconds: [], transcript: "Words." });
  });
});

function Card({ start = EMPTY_VOICE }: { start?: VoiceState }) {
  const [v, setV] = useState(start);
  return <VoiceInvite value={v} onChange={setV} />;
}

describe("the invitation", () => {
  it("is not drawn where the browser can neither record nor listen, so the form is the typed form", () => {
    render(<Card />);
    expect(screen.queryByText(VOICE_WORDS.inviteTitle)).toBeNull();
  });

  it("invites, records, and can be skipped; once there is a recording, the tick says who hears it", () => {
    vi.stubGlobal("MediaRecorder", class {});
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({}) } });
    const { unmount } = render(<Card />);
    expect(screen.getByText(VOICE_WORDS.inviteTitle)).toBeTruthy();
    // A person who won't record is told typing counts the same, before they choose (steelman QA, 15 Nov 2026).
    expect(screen.getByText(/Typed answers count just the same/)).toBeTruthy();
    expect(screen.getByRole("button", { name: VOICE_WORDS.record })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: VOICE_WORDS.skip }));
    expect(screen.queryByText(VOICE_WORDS.inviteTitle)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: VOICE_WORDS.reopen }));
    expect(screen.getByText(VOICE_WORDS.inviteTitle)).toBeTruthy();
    unmount();

    // An applicant who took the tick off can put it back at once, with no question.
    render(<Card start={{ ...EMPTY_VOICE, takes: [take()], transcript: "I keep gates.", consent: false }} />);
    const tick = screen.getByRole("checkbox", { name: new RegExp(VOICE_WORDS.consent.slice(0, 30)) }) as HTMLInputElement;
    expect(tick.checked).toBe(false);
    expect(screen.getByText(VOICE_WORDS.notKept)).toBeTruthy();
    fireEvent.click(tick);
    expect(screen.getByText(VOICE_WORDS.kept)).toBeTruthy();
    expect(document.querySelector("[data-voice-keep-warn]")).toBeNull();
    // The line under the tick names everyone the tick names: the deciders and the admins.
    expect(VOICE_WORDS.kept).toMatch(/admins/);
    expect(screen.getByRole("button", { name: VOICE_WORDS.recordAnother })).toBeTruthy();
    // Having spoken, they are not offered to skip what they made; Remove takes a recording away.
    expect(screen.queryByRole("button", { name: VOICE_WORDS.skip })).toBeNull();
    vi.stubGlobal("URL", Object.assign(URL, { revokeObjectURL: () => {} }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText(/Recording 1/)).toBeNull();
  });
});

describe("clips beside answers (Rye, 14 Nov 2026)", () => {
  it("sends each clip in `clips`, described in the same order, only with the tick", () => {
    const clip = { ...take("audio/mp4"), field: "why", seconds: 20, words: "I keep gates." };
    const v: VoiceState = { ...EMPTY_VOICE, consent: false, clips: [clip, { ...take(), field: "value-1-title", seconds: 9, words: "" }] };
    expect(applicationRequest({ name: "R" }, [], v).headers).toEqual({ "Content-Type": "application/json" });
    const fd = applicationRequest({ name: "R" }, [], { ...v, consent: true }).body as FormData;
    expect(JSON.parse(String(fd.get("proposal"))).voice.clips).toEqual([
      { field: "why", seconds: 20, words: "I keep gates." },
      { field: "value-1-title", seconds: 9, words: "" },
    ]);
    expect((fd.getAll("clips") as File[]).map((f) => f.name)).toEqual(["why.m4a", "value-1-title.webm"]);
  });

  it("sends several clips beside one answer, each described in the order recorded, and numbers their files (the lead, 28 Nov 2026)", () => {
    const clips = [
      { ...take(), field: "why", seconds: 300, words: "First." },
      { ...take("audio/mp4"), field: "aim", seconds: 12, words: "" },
      { ...take(), field: "why", seconds: 41, words: "Second." },
    ];
    const fd = applicationRequest({ name: "R" }, [], { ...EMPTY_VOICE, consent: true, clips }).body as FormData;
    expect(JSON.parse(String(fd.get("proposal"))).voice.clips).toEqual([
      { field: "why", seconds: 300, words: "First." },
      { field: "aim", seconds: 12, words: "" },
      { field: "why", seconds: 41, words: "Second." },
    ]);
    expect((fd.getAll("clips") as File[]).map((f) => f.name)).toEqual(["why.webm", "aim.m4a", "why-2.webm"]);
    expect(clipFileNames(clips)).toEqual(["why.webm", "aim.m4a", "why-2.webm"]);
  });
});

describe("what a screen reader hears while recording (a11y sweep P2-10)", () => {
  it("says the start and the stop once, from a region always on the page, and never the running time", async () => {
    vi.stubGlobal(
      "MediaRecorder",
      class {
        state = "inactive";
        mimeType = "audio/webm";
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        start() {
          this.state = "recording";
        }
        stop() {
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: "audio/webm" }) });
          this.onstop?.();
        }
        static isTypeSupported(t: string) {
          return t.startsWith("audio/webm");
        }
      },
    );
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:take", revokeObjectURL: () => {} }));
    const { container } = render(<Card />);
    const said = () => container.querySelector("[data-voice-said]");
    expect(said()?.getAttribute("role")).toBe("status");
    expect(said()?.textContent).toBe("");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: VOICE_WORDS.record }));
    });
    expect(said()?.textContent).toBe("Recording 1 of 6 started.");
    // The timer is on screen, outside every live region.
    const timer = container.querySelector("[data-voice-timer]");
    expect(timer?.textContent).toMatch(/0:00/);
    expect(timer?.closest("[role=status], [aria-live]")).toBeNull();
    expect(said()?.textContent).not.toMatch(/[0-9]:[0-9]/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: VOICE_WORDS.stop }));
    });
    expect(said()?.textContent).toBe("Recording stopped. You can play it back below.");
  });
});

describe("the keep tick (Rye, 30 Nov 2026: \"This should be checked automatically and give a warning if they try to uncheck it\")", () => {
  const tick = () => screen.getByRole("checkbox", { name: new RegExp(VOICE_WORDS.consent.slice(0, 30)) }) as HTMLInputElement;
  // A browser that can record, so the card is drawn.
  beforeEach(() => {
    vi.stubGlobal("MediaRecorder", class {});
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({}) } });
  });

  it("starts ticked for a new application, so the recordings and the words are sent", () => {
    expect(EMPTY_VOICE.consent).toBe(true);
    render(<Card start={{ ...EMPTY_VOICE, takes: [take()], transcript: "I keep gates." }} />);
    expect(tick().checked).toBe(true);
    expect(screen.getByText(VOICE_WORDS.kept)).toBeTruthy();
    expect(voiceSent({ ...EMPTY_VOICE, takes: [take()], transcript: "I keep gates." })).toBe(true);
  });

  it("unticking warns first, beside the box, and Keep them leaves it ticked", () => {
    render(<Card start={{ ...EMPTY_VOICE, takes: [take()], transcript: "I keep gates." }} />);
    fireEvent.click(tick());
    // Not off yet: the warning says what is lost.
    expect(tick().checked).toBe(true);
    const warn = screen.getByRole("alert");
    expect(warn.textContent).toContain(VOICE_WORDS.keepWarn);
    // The box is described by the warning's sentence while it stands.
    expect(document.getElementById(tick().getAttribute("aria-describedby") ?? "")?.textContent).toBe(VOICE_WORDS.keepWarn);
    fireEvent.click(screen.getByRole("button", { name: VOICE_WORDS.keepThem }));
    expect(tick().checked).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Uncheck anyway takes it off, a real choice, and the applicant's no is kept as they go on", () => {
    render(<Card start={{ ...EMPTY_VOICE, takes: [take()], transcript: "I keep gates." }} />);
    fireEvent.click(tick());
    fireEvent.click(screen.getByRole("button", { name: VOICE_WORDS.uncheckAnyway }));
    expect(tick().checked).toBe(false);
    expect(screen.getByText(VOICE_WORDS.notKept)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    // Going on with the card (editing the words) never turns their no back on.
    fireEvent.change(screen.getByLabelText(VOICE_WORDS.heardLabel), { target: { value: "I keep gates at dawn." } });
    expect(tick().checked).toBe(false);
  });

  it("the retention line is unchanged", () => {
    expect(VOICE_WORDS.kept).toBe("Only the people who decide your application and the village's admins hear them. We delete them with your application, and at the latest 90 days after we decide.");
  });
});

describe("the line under What we heard is true for the path (#2044)", () => {
  beforeEach(async () => {
    (await import("./voiceWriteDownStore")).forgetTranscriptionOn();
    vi.stubGlobal("MediaRecorder", class {});
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({}) } });
  });
  afterEach(async () => (await import("./voiceWriteDownStore")).forgetTranscriptionOn());

  it("names the village's server where it writes the take down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ on: true }), { status: 200 })));
    render(<Card start={{ ...EMPTY_VOICE, takes: [take()], transcript: "I keep gates." }} />);
    expect(await screen.findByText(VOICE_WORDS.heardHintServer)).toBeTruthy();
    expect(screen.queryByText(VOICE_WORDS.heardHint)).toBeNull();
  });

  it("names the browser's speech service where the server does not write it down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ on: false }), { status: 200 })));
    render(<Card start={{ ...EMPTY_VOICE, takes: [take()], transcript: "I keep gates." }} />);
    await act(async () => {});
    expect(screen.getByText(VOICE_WORDS.heardHint)).toBeTruthy();
    expect(screen.queryByText(VOICE_WORDS.heardHintServer)).toBeNull();
  });
});
