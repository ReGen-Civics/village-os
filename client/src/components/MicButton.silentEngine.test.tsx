// @vitest-environment jsdom
/**
 * DICTATION IN EVERY BOX, NOT ONLY THE FIRST (Rye, 30 Nov 2026: "Transcription is failing in most places It only
 * worked in the first box of this page", /propose-a-role, Opera and Chrome on a desktop).
 *
 * Measured in Playwright's Chromium, a build with no Google speech service like Opera: the speech engine ends the
 * moment it starts, with no `start`, no `audiostart` and no `error`. MicButton reset without a word. The first box on
 * that page is the voice note, which records and has the server write it down, so it worked; every other box carries
 * MicButton. These cases hold the button to what it now does with a silent engine, across several boxes on one page:
 *
 * - outside the application it says why in plain words, in every box, and stops asking the engine;
 * - inside the application (a DictationDoorContext) the first box switches to recording for the server, and the
 *   second and third boxes record straight away, each take sent to the voice-transcribe door as a clip, and each
 *   box gets its own words.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

/** Every engine the page made, so a case can see the button stop asking a silent one. */
let engines: SilentEngine[] = [];
/** The engine Opera and a keyless Chromium ship: it starts, then ends at once with nothing else. */
class SilentEngine {
  lang = "";
  continuous = false;
  interimResults = false;
  onstart: (() => void) | null = null;
  onaudiostart: (() => void) | null = null;
  onresult: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  constructor() {
    engines.push(this);
  }
  start() {}
  stop() {
    this.onend?.();
  }
  abort() {}
}

const WEBM = () => new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4])], { type: "audio/webm" });
let recorders: FakeRecorder[] = [];
class FakeRecorder {
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    recorders.push(this);
  }
  start() {
    this.state = "recording";
  }
  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.ondataavailable?.({ data: WEBM() });
    this.onstop?.();
  }
  static isTypeSupported(t: string) {
    return t.startsWith("audio/webm");
  }
}

/** What the server was asked: each POST's form, and the words it answers with, one per take. */
let posts: FormData[] = [];
let answers: string[] = [];

beforeEach(() => {
  engines = [];
  recorders = [];
  posts = [];
  answers = ["first words", "second words", "third words"];
  vi.stubGlobal("webkitSpeechRecognition", SilentEngine);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  const track = Object.assign(new EventTarget(), { stop() {} });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [track], getAudioTracks: () => [track] }) },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push(init.body as FormData);
        return new Response(JSON.stringify({ text: answers.shift() ?? "" }), { status: 200 });
      }
      return new Response(JSON.stringify({ on: true }), { status: 200 });
    }),
  );
  try {
    window.sessionStorage.clear();
    window.localStorage.clear();
  } catch {
    /* none here */
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The button and the dictation door from one fresh module graph, so the page's memory of a silent engine starts empty. */
async function load() {
  vi.resetModules();
  const MicButton = (await import("./MicButton")).default;
  const { DictationDoorContext } = await import("./form/dictation");
  const Recorder = (await import("./voice/ServerDictation")).default;
  return { MicButton, DictationDoorContext, Recorder };
}

/** Three boxes on one page, each with its own mic and its own words. */
function threeBoxes(MicButton: any, heard: Record<string, string[]>, wrap: (n: ReactNode) => ReactNode = (n) => n) {
  const box = (name: string) => (
    <div data-testid={name}>
      <MicButton fieldName={name} onText={(t: string) => (heard[name] = [...(heard[name] ?? []), t])} />
    </div>
  );
  return render(<>{wrap(<>{box("name")}{box("why")}{box("aim")}</>)}</>);
}

const mic = (box: string) => within(screen.getByTestId(box)).getByRole("button");

describe("a silent speech engine, outside the application", () => {
  it("says in plain words why no words came, in the first box and in every later one, and stops asking the engine", async () => {
    const { MicButton } = await load();
    const heard: Record<string, string[]> = {};
    threeBoxes(MicButton, heard);

    fireEvent.click(mic("name"));
    expect(engines).toHaveLength(1);
    // The engine ends at once, unasked, without starting or a word: before the fix the button reset in silence.
    act(() => engines[0].onend?.());
    expect(within(screen.getByTestId("name")).getByRole("status").textContent).toContain("speech service didn't answer");

    // The second and third boxes say the same at once, and the engine is not asked again.
    fireEvent.click(mic("why"));
    fireEvent.click(mic("aim"));
    expect(engines).toHaveLength(1);
    expect(within(screen.getByTestId("why")).getByRole("status").textContent).toContain("speech service didn't answer");
    expect(within(screen.getByTestId("aim")).getByRole("status").textContent).toContain("speech service didn't answer");
  });

  it("names the missing service, never the connection, when the engine says network while the device is online", async () => {
    const { MicButton } = await load();
    render(<MicButton onText={() => {}} />);
    fireEvent.click(screen.getByRole("button"));
    act(() => engines[0].onerror?.({ error: "network" }));
    const said = screen.getByRole("status").textContent ?? "";
    expect(said).toContain("speech service didn't answer");
    expect(said).not.toContain("needs a connection");
  });

  it("still listens where the engine answers: a session that started and was stopped by the person is no failure", async () => {
    const { MicButton } = await load();
    const heard: string[] = [];
    render(<MicButton onText={(t) => heard.push(t)} />);
    fireEvent.click(screen.getByRole("button"));
    act(() => {
      engines[0].onstart?.();
      engines[0].onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "hello" }], { isFinal: true })] });
    });
    fireEvent.click(screen.getByRole("button", { name: "Stop voice input" }));
    expect(heard).toEqual(["hello"]);
    expect(screen.queryByRole("status")).toBeNull();
    // And the next press asks the engine again.
    fireEvent.click(screen.getByRole("button"));
    expect(engines).toHaveLength(2);
  });
});

describe("a silent speech engine, inside the application (the server's door)", () => {
  it("records for the server in the first box, and the second and third boxes record straight away, each getting its own words", async () => {
    const { MicButton, DictationDoorContext, Recorder } = await load();
    const heard: Record<string, string[]> = {};
    threeBoxes(MicButton, heard, (n) => <DictationDoorContext.Provider value={{ link: "join-link", Recorder }}>{n}</DictationDoorContext.Provider>);
    // The page asks once whether the server writes words down.
    await act(async () => {});

    // FIRST BOX: the engine is silent, so the box records instead, with no second press.
    fireEvent.click(mic("name"));
    await act(async () => engines[0].onend?.());
    // The server take is fetched only now, then records.
    await waitFor(() => expect(recorders).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("name").querySelector("[data-mic-recording='server']")).toBeTruthy());
    // It says where the sound goes now, once.
    expect(within(screen.getByTestId("name")).getByRole("status").textContent).toContain("village's server has an AI service write your words down");
    await act(async () => fireEvent.click(mic("name")));
    await waitFor(() => expect(heard.name).toEqual(["first words"]));

    // SECOND AND THIRD BOXES: the engine is not asked again; each records and gets its own words.
    await act(async () => fireEvent.click(mic("why")));
    await waitFor(() => expect(recorders).toHaveLength(2));
    expect(engines).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId("why").querySelector("[data-mic-recording='server']")).toBeTruthy());
    await act(async () => fireEvent.click(mic("why")));
    await waitFor(() => expect(heard.why).toEqual(["second words"]));
    await act(async () => fireEvent.click(mic("aim")));
    await waitFor(() => expect(screen.getByTestId("aim").querySelector("[data-mic-recording='server']")).toBeTruthy());
    await act(async () => fireEvent.click(mic("aim")));
    await waitFor(() => expect(heard.aim).toEqual(["third words"]));
    expect(heard).toEqual({ name: ["first words"], why: ["second words"], aim: ["third words"] });

    // Each take went to the voice-transcribe door as a clip, through the application's own link.
    expect(posts).toHaveLength(3);
    for (const fd of posts) {
      expect(fd.get("kind")).toBe("clip");
      expect(fd.get("link")).toBe("join-link");
      expect(fd.get("voice")).toBeInstanceOf(Blob);
    }
  });

  it("says the server's refusal in plain words, never silence", async () => {
    const { MicButton, DictationDoorContext, Recorder } = await load();
    (fetch as any).mockImplementation(async (_u: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Response(JSON.stringify({ error: "We couldn't write this recording down just now. Your recording is still kept. Try again in a moment, or type what you said." }), { status: 503 })
        : new Response(JSON.stringify({ on: true }), { status: 200 }),
    );
    render(
      <DictationDoorContext.Provider value={{ Recorder }}>
        <MicButton onText={() => {}} />
      </DictationDoorContext.Provider>,
    );
    await act(async () => {});
    fireEvent.click(screen.getByRole("button"));
    await act(async () => engines[0].onend?.());
    const stop = await screen.findByRole("button", { name: "Stop voice input" });
    await act(async () => fireEvent.click(stop));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("couldn't write this recording down"));
  });

  it("honours the applicant's switch: with writing down turned off, a silent engine is said, and nothing is recorded or sent", async () => {
    const { MicButton, DictationDoorContext, Recorder } = await load();
    const store = await import("./voice/voiceWriteDownStore");
    store.setAutoWriteDown(false);
    render(
      <DictationDoorContext.Provider value={{ Recorder }}>
        <MicButton onText={() => {}} />
      </DictationDoorContext.Provider>,
    );
    await act(async () => {});
    fireEvent.click(screen.getByRole("button"));
    await act(async () => engines[0].onend?.());
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("speech service didn't answer"));
    expect(recorders).toHaveLength(0);
    expect(posts).toHaveLength(0);
  });
});
