// @vitest-environment jsdom
/**
 * DICTATION IN EVERY BOX, NOT ONLY THE FIRST (Rye, 30 Nov 2026: "Transcription is failing in most places It only
 * worked in the first box of this page", /propose-a-role, Opera and Chrome on a desktop).
 *
 * Measured in Playwright's Chromium, a build with no Google speech service like Opera: the speech engine ends the
 * moment it starts, with no `start`, no `audiostart` and no `error`. MicButton reset without a word. The first box on
 * that page is the voice note, which records and has the server write it down, so it worked; every other box carries
 * MicButton. Then the voice card itself came back with only "you": its takes reached the server silent, and the
 * server's Whisper writes "you" for silence (server/routes/voiceDictate.test.ts).
 *
 * These cases hold the button, across several boxes on one page, to the server first:
 *
 * - inside the application every box records for the application's door at once, with no browser engine on the
 *   microphone, and each box gets its own words; a signed-in member anywhere records for the dictation door with
 *   their token; a silent take and a refusal are said in plain words;
 * - where the server does not write words down (or the applicant turned the switch off), the browser's engine is
 *   asked, and a silent one is said in every box and not asked again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TOKEN_KEY } from "@/lib/gameApi";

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

/** What the server was asked: each POST (its address, form and token), each GET, and the words it answers with. */
let posts: Array<{ url: string; form: FormData; auth?: string }> = [];
let gets: Array<[string, string | undefined]> = [];
let answers: string[] = [];
let replies: { get: () => Response; post: () => Response };

beforeEach(() => {
  engines = [];
  recorders = [];
  posts = [];
  gets = [];
  answers = ["first words", "second words", "third words"];
  vi.stubGlobal("webkitSpeechRecognition", SilentEngine);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  const track = Object.assign(new EventTarget(), { stop() {} });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [track], getAudioTracks: () => [track] }) },
  });
  replies = {
    get: () => new Response(JSON.stringify({ on: true }), { status: 200 }),
    post: () => new Response(JSON.stringify({ text: answers.shift() ?? "" }), { status: 200 }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (init?.method === "POST") {
        posts.push({ url, form: init.body as FormData, auth });
        return replies.post();
      }
      gets.push([url, auth]);
      return replies.get();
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
  return { MicButton, DictationDoorContext };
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

  it("an engine that never starts listening (no event at all) is said after a few seconds, not left listening", async () => {
    const { MicButton } = await load();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    try {
      render(<MicButton onText={() => {}} />);
      await act(async () => fireEvent.click(screen.getByRole("button")));
      expect(screen.getByRole("button", { name: "Stop voice input" })).toBeTruthy();
      await act(async () => void vi.advanceTimersByTime(4100));
      expect(screen.getByRole("status").textContent).toContain("speech service didn't answer");
      expect(screen.getByRole("button", { name: /speech service didn't answer/ })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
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

describe("the server first, wherever the village writes words down", () => {
  const appDoor = (DictationDoorContext: any, allowed?: () => boolean) => (n: ReactNode) => <DictationDoorContext.Provider value={{ link: "join-link", allowed }}>{n}</DictationDoorContext.Provider>;

  it("inside the application, every box records for the server at once, and each gets its own words", async () => {
    const { MicButton, DictationDoorContext } = await load();
    const heard: Record<string, string[]> = {};
    threeBoxes(MicButton, heard, appDoor(DictationDoorContext));
    // The page asks once whether the server writes words down.
    await act(async () => {});

    for (const [box, words] of [["name", "first words"], ["why", "second words"], ["aim", "third words"]] as const) {
      await act(async () => fireEvent.click(mic(box)));
      await waitFor(() => expect(screen.getByTestId(box).querySelector("[data-mic-recording='server']")).toBeTruthy());
      await act(async () => fireEvent.click(mic(box)));
      await waitFor(() => expect(heard[box]).toEqual([words]));
    }
    // The browser's engine ran beside each take for live words only (the lead, 30 Nov 2026); every take went to the server.
    expect(engines).toHaveLength(3);
    // Each take records twice: the whole take, kept for a fallback, and its pieces, sent as it records
    // (components/form/dictationPieces.ts). A short take is one piece, sent at the stop.
    expect(recorders).toHaveLength(6);
    expect(heard).toEqual({ name: ["first words"], why: ["second words"], aim: ["third words"] });
    // Each take went to the application's door as a clip, with its link and no token.
    expect(posts.map((p) => p.url)).toEqual(Array(3).fill("/api/open-proposals/voice-transcribe"));
    for (const p of posts) {
      expect(p.form.get("piece")).toBe("0");
      expect(p.form.get("kind")).toBe("clip");
      expect(p.form.get("link")).toBe("join-link");
      expect(p.form.get("voice")).toBeInstanceOf(Blob);
      expect(p.auth).toBeUndefined();
    }
  });

  it("drawing the boxes asks nothing: a page's own requests stay its own until the mic is reached for", async () => {
    window.localStorage.setItem(TOKEN_KEY, "member-token");
    const { MicButton, DictationDoorContext } = await load();
    threeBoxes(MicButton, {});
    await act(async () => {});
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={() => {}} />)}</>);
    await act(async () => {});
    expect(gets).toEqual([]);
    // Reaching for one asks its door, once.
    await act(async () => fireEvent.pointerEnter(mic("name")));
    expect(gets).toEqual([["/api/voice/dictate", "Bearer member-token"]]);
  });

  it("the first such recording on a page says where the sound goes", async () => {
    const { MicButton, DictationDoorContext } = await load();
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={() => {}} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("village's server has an AI service write your words down"));
  });

  it("a signed-in member anywhere records for the dictation door, with their token, and gets the words", async () => {
    window.localStorage.setItem(TOKEN_KEY, "member-token");
    const { MicButton } = await load();
    const heard: Record<string, string[]> = {};
    threeBoxes(MicButton, heard);
    await act(async () => {});
    await act(async () => fireEvent.click(mic("why")));
    await waitFor(() => expect(screen.getByTestId("why").querySelector("[data-mic-recording='server']")).toBeTruthy());
    await act(async () => fireEvent.click(mic("why")));
    await waitFor(() => expect(heard.why).toEqual(["first words"]));
    expect(engines).toHaveLength(1);
    expect(posts.map((p) => [p.url, p.auth])).toEqual([["/api/voice/dictate", "Bearer member-token"]]);
    expect(gets).toContainEqual(["/api/voice/dictate", "Bearer member-token"]);
  });

  it("Firefox (no speech engine at all): the mic appears where the server writes words down, and records for it", async () => {
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    window.localStorage.setItem(TOKEN_KEY, "member-token");
    const { MicButton } = await load();
    const heard: string[] = [];
    render(<MicButton onText={(t) => heard.push(t)} />);
    // Drawn once the server has said it writes words down.
    const btn = await screen.findByRole("button", { name: "Speak instead of typing" });
    await act(async () => fireEvent.click(btn));
    const stop = await screen.findByRole("button", { name: "Stop voice input" });
    await act(async () => fireEvent.click(stop));
    await waitFor(() => expect(heard).toEqual(["first words"]));
    expect(posts.map((p) => p.url)).toEqual(["/api/voice/dictate"]);
  });

  it("Firefox where the server does not write words down: no mic is drawn", async () => {
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    window.localStorage.setItem(TOKEN_KEY, "member-token");
    replies.get = () => new Response(JSON.stringify({ on: false }), { status: 200 });
    const { MicButton } = await load();
    const { container } = render(<MicButton onText={() => {}} />);
    await act(async () => {});
    expect(container.innerHTML).toBe("");
  });

  it("the one recorder (1 Dec 2026): the words land in the box, and the button says so in the voice card's own words", async () => {
    const { MicButton, DictationDoorContext } = await load();
    const heard: string[] = [];
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={(t) => heard.push(t)} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    const stop = await screen.findByRole("button", { name: "Stop voice input" });
    await act(async () => fireEvent.click(stop));
    await waitFor(() => expect(heard).toEqual(["first words"]));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Your words are in the box. Read them and fix anything we got wrong."));
    expect(document.querySelector("[data-mic-said]")?.getAttribute("data-mic-said")).toBe("done");
  });

  it("says no sound was heard, in plain words, where the server found the take silent", async () => {
    const { MicButton, DictationDoorContext } = await load();
    replies.post = () => new Response(JSON.stringify({ text: "", note: "We heard no sound in this recording. Check that your microphone is on and is the one your browser uses, then record again." }), { status: 200 });
    const heard: string[] = [];
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={(t) => heard.push(t)} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    const stop = await screen.findByRole("button", { name: "Stop voice input" });
    await act(async () => fireEvent.click(stop));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("We heard no sound in this recording"));
    expect(heard).toEqual([]);
  });

  it("says the server's refusal in plain words, never silence", async () => {
    const { MicButton, DictationDoorContext } = await load();
    replies.post = () => new Response(JSON.stringify({ error: "We couldn't write this recording down just now. Your recording is still kept. Try again in a moment, or type what you said." }), { status: 503 });
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={() => {}} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    const stop = await screen.findByRole("button", { name: "Stop voice input" });
    await act(async () => fireEvent.click(stop));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("couldn't write this recording down"));
  });

  it("pieces the service could not write down: the whole take goes once, and its words come back", async () => {
    const { MicButton, DictationDoorContext } = await load();
    // Each piece fails (and is sent once more); the whole take, with no piece field, is written down.
    replies.post = () => {
      const last = posts[posts.length - 1];
      return last.form.get("piece") !== null
        ? new Response(JSON.stringify({ error: "We couldn't write this recording down just now. Your recording is still kept. Try again in a moment, or type what you said.", take: "t1" }), { status: 503 })
        : new Response(JSON.stringify({ text: "the whole take" }), { status: 200 });
    };
    const heard: string[] = [];
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={(t) => heard.push(t)} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    const stop = await screen.findByRole("button", { name: "Stop voice input" });
    await act(async () => fireEvent.click(stop));
    await waitFor(() => expect(heard).toEqual(["the whole take"]));
    expect(posts.map((p) => [p.form.get("piece"), p.form.get("take")])).toEqual([["0", null], ["0", "t1"], [null, null]]);
  });

  it("a refusal of the pieces stands: the whole take is not sent again, and the refusal is said", async () => {
    const { MicButton, DictationDoorContext } = await load();
    replies.post = () => new Response(JSON.stringify({ error: "That's a lot of recordings written down for one connection. Type what you said, or try again in an hour." }), { status: 429 });
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={() => {}} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    const stop = await screen.findByRole("button", { name: "Stop voice input" });
    await act(async () => fireEvent.click(stop));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("a lot of recordings"));
    expect(posts).toHaveLength(1);
  });

  it("where the server does not write words down, the browser's engine is asked, and a silent one is said", async () => {
    replies.get = () => new Response(JSON.stringify({ on: false }), { status: 200 });
    const { MicButton, DictationDoorContext } = await load();
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={() => {}} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(engines).toHaveLength(1);
    await act(async () => engines[0].onend?.());
    expect(screen.getByRole("status").textContent).toContain("speech service didn't answer");
    expect(recorders).toHaveLength(0);
    expect(posts).toHaveLength(0);
  });

  it("honours the applicant's switch: turned off, nothing is recorded or sent, and the engine is asked instead", async () => {
    const { MicButton, DictationDoorContext } = await load();
    render(<>{appDoor(DictationDoorContext, () => false)(<MicButton onText={() => {}} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(engines).toHaveLength(1);
    await act(async () => engines[0].onend?.());
    expect(recorders).toHaveLength(0);
    expect(posts).toHaveLength(0);
  });
});

describe("live words beside a server take (the lead, 30 Nov 2026: \"show live words as you talk where the browser manages it, then replace them with the server's text when you stop\")", () => {
  const appDoor = (DictationDoorContext: any) => (n: ReactNode) => <DictationDoorContext.Provider value={{ link: "join-link" }}>{n}</DictationDoorContext.Provider>;
  const say = (e: SilentEngine, words: string, isFinal: boolean) =>
    e.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: words }], { isFinal })] });

  it("shows the browser's words as they talk, and the server's text replaces them in the box at the stop", async () => {
    const { MicButton, DictationDoorContext } = await load();
    const heard: string[] = [];
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={(t) => heard.push(t)} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    await waitFor(() => expect(engines).toHaveLength(1));
    await act(async () => {
      engines[0].onstart?.();
      say(engines[0], "we plant the beans", true);
      say(engines[0], "at the new", false);
    });
    expect(document.querySelector("[data-mic-live='words']")?.textContent).toBe("we plant the beans at the new");
    // Nothing is in the box yet: the live words are a preview.
    expect(heard).toEqual([]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Stop voice input" })));
    await waitFor(() => expect(heard).toEqual(["first words"]));
    expect(document.querySelector("[data-mic-live]")).toBeNull();
  });

  it("where the server cannot write it down, the live words are kept in the box, and that is said", async () => {
    const { MicButton, DictationDoorContext } = await load();
    replies.post = () => new Response(JSON.stringify({ error: "We couldn't write this recording down just now. Your recording is still kept. Try again in a moment, or type what you said." }), { status: 503 });
    const heard: string[] = [];
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={(t) => heard.push(t)} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    await waitFor(() => expect(engines).toHaveLength(1));
    await act(async () => {
      engines[0].onstart?.();
      say(engines[0], "we plant the beans", true);
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Stop voice input" })));
    await waitFor(() => expect(heard).toEqual(["we plant the beans"]));
    expect(screen.getByRole("status").textContent).toContain("we kept the words your browser heard");
  });

  it("where live words fail (a silent engine), says so plainly and keeps recording for the server", async () => {
    const { MicButton, DictationDoorContext } = await load();
    const heard: string[] = [];
    render(<>{appDoor(DictationDoorContext)(<MicButton onText={(t) => heard.push(t)} />)}</>);
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button")));
    await waitFor(() => expect(engines).toHaveLength(1));
    // The engine ends unasked, twice, without a start: no live words.
    await act(async () => engines[0].onend?.());
    await act(async () => new Promise((r) => setTimeout(r, 200)));
    await act(async () => engines[engines.length - 1].onend?.());
    await waitFor(() => expect(document.querySelector("[data-mic-live='note']")?.textContent).toContain("Live words aren't available here"));
    // The take never stopped.
    expect(screen.getByRole("button", { name: "Stop voice input" })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Stop voice input" })));
    await waitFor(() => expect(heard).toEqual(["first words"]));
  });
});
