// @vitest-environment jsdom
/**
 * FIXES & FEATURES, THE FORM (the fix desk, spec 2.2). The steps (the picture, one spoken question, the guide's
 * questions, the read-back) and THE FALLBACK, which is today's form whole: the kind tiles, the words, the honeypot,
 * the real disclosure, the read-back with a suggested title, the screenshot as multipart, and the receipt that takes
 * focus. A visitor reaches it straight after the picture; a signed-in person reaches it whenever the guide is absent.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MutableRefObject } from "react";

const session = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("@/components/voice/VoiceArea", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/gameApi", () => ({
  authToken: () => session.token,
  gameFetch: (url: string, init: RequestInit = {}) => fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}) } }),
}));
// The editor's canvas has no pixels in jsdom, so a stand-in plays it, FAITHFULLY in the two ways that matter to Send:
// it hands the form its export handle while it is mounted and takes it back when it unmounts (the real editor's
// cleanup sets `exportRef.current = null`), and its export is the source with the marks drawn on it, named so a test can
// read both back ("export(shot.png)+1.webp": shot.png with one mark). A stand-in that kept its handle after unmounting
// is what let the guided path send no picture through every test (the fix desk's browser run, 4 Dec 2026).
// An undecodable file (named "not-a-picture.png" here) is one the real editor cannot open: the stand-in says so the way
// the real one does, through onBroken (ShotEditor.test.tsx proves the real one calls it).
vi.mock("./ShotEditor", async () => {
  const { useEffect, useState } = await import("react");
  return {
    captureScreen: vi.fn(async () => null),
    default: ({ source, exportRef, onMarks, onRemove, onBroken }: { source: Blob; exportRef: MutableRefObject<(() => Promise<File | null>) | null>; onMarks: (n: number) => void; onRemove: () => void; onBroken?: () => void }) => {
      const name = (source as File).name;
      const broken = name === "not-a-picture.png";
      const [marks, setMarks] = useState(0);
      useEffect(() => {
        if (broken) onBroken?.();
      }, [broken, onBroken]);
      useEffect(() => {
        if (!broken) onMarks(marks);
      }, [broken, marks, onMarks]);
      useEffect(() => {
        exportRef.current = broken ? async () => null : async () => new File([new Uint8Array([1, 2, 3])], `export(${name})+${marks}.webp`, { type: "image/webp" });
        return () => {
          exportRef.current = null;
        };
      }, [broken, exportRef, marks, name]);
      if (broken) return <p>That picture could not be opened. Try another one.</p>;
      return (
        <div>
          <p>the drawing board</p>
          <button type="button" onClick={() => setMarks((n) => n + 1)}>
            draw a mark
          </button>
          <button type="button" onClick={onRemove}>
            remove the picture
          </button>
        </div>
      );
    },
  };
});

import GuideFeedback, { reportFields } from "./GuideFeedback";
import type { ReportContext } from "@shared/fixDeskContext";

const face = { look: { source: "nature", art: "scarlet-macaw" }, url: null } as never;
const context: ReportContext = {
  v: 1,
  path: "/quests",
  viewport: { w: 1280, h: 720, dpr: 1 },
  touch: false,
  theme: "dark",
  locale: "en",
  browser: "Chrome 131 Windows",
  bundle: "index-abc",
  scrollY: 340,
  errors: [{ message: "x is undefined", at: 1 }],
  failed: [],
  trail: ["/", "/quests"],
  capturedAt: "2026-12-04T10:00:00.000Z",
};

type Config = { relayOn: boolean; villageName: string; hubName?: string; buildersSeePicture?: boolean };
type Understand = { status: number; body?: unknown } | "silent";

function stubFetch(config: Config = { relayOn: false, villageName: "Hollow Oak" }, understand: Understand[] = []) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url === "/api/feedback/understand") {
        const next = understand.shift() ?? { status: 200, body: { fallback: true } };
        if (next === "silent") return new Promise(() => {});
        return Promise.resolve({ ok: next.status === 200, status: next.status, json: async () => next.body });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => (url === "/api/feedback/config" ? config : { success: true, shared: config.relayOn }) });
    }),
  );
  return calls;
}

const show = (props: Partial<Parameters<typeof GuideFeedback>[0]> = {}) =>
  render(<GuideFeedback guide="Ceiba" face={face} onAside={() => {}} onClose={() => {}} context={context} {...props} />);

/** A visitor goes from the picture straight to today's form. */
async function toTodaysForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Go on with no picture" }));
}

beforeEach(() => {
  session.token = null;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the picture step", () => {
  it("opens on the picture, never sends a person with no picture away, and names the guide", async () => {
    stubFetch();
    show();
    expect(screen.getByRole("heading", { name: "Tell Ceiba what you found" })).toBeInTheDocument();
    expect(screen.getByText("Fixes & features")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose a picture" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go on with no picture" })).toBeEnabled();
    // No kind tiles on the first screen.
    expect(screen.queryByRole("button", { name: /Something broke/ })).toBeNull();
  });

  it("shows a pasted picture already attached, with the drawing board", async () => {
    stubFetch();
    show({ shot: new File(["x"], "pasted.png", { type: "image/png" }) });
    expect(screen.getByText("the drawing board")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
  });

  it("takes a picture pasted inside the form, outside its boxes", async () => {
    stubFetch();
    show();
    const file = new File(["x"], "p.png", { type: "image/png" });
    const ev = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "clipboardData", { value: { items: [{ kind: "file", type: "image/png", getAsFile: () => file }], files: [] } });
    screen.getByRole("button", { name: "Choose a picture" }).dispatchEvent(ev);
    expect(await screen.findByText("the drawing board")).toBeInTheDocument();
    expect(ev.defaultPrevented).toBe(true);
  });

  it("steps the panel aside on a phone so the member can take a screenshot", async () => {
    stubFetch();
    const onAside = vi.fn();
    show({ onAside });
    // jsdom has no getDisplayMedia: the phone's way.
    fireEvent.click(screen.getByRole("button", { name: "Step aside to take one" }));
    expect(onAside).toHaveBeenCalledWith("pill");
  });

  it("draws the way back while stepped aside, focused, in a FIXED bar, never on the button `.jw-btn` makes relative", async () => {
    stubFetch();
    const onAside = vi.fn();
    show({ aside: "pill", onAside });
    const way = screen.getByRole("button", { name: "Back to my feedback" });
    expect(document.activeElement).toBe(way);
    // `.jw-btn { position: relative }` beat a `fixed` on the button and drew it over the page heading at 375 (fold QA round 1).
    const bar = way.closest("[data-feedback-back-bar]") as HTMLElement;
    expect(bar.className.split(/\s+/)).toContain("fixed");
    expect(way.className.split(/\s+/)).not.toContain("fixed");
    fireEvent.click(way);
    expect(onAside).toHaveBeenCalledWith(false);
  });

  it("offers Your reports on the first screen only when asked to and signed in", async () => {
    stubFetch();
    const onReports = vi.fn();
    show({ onReports });
    expect(screen.queryByRole("button", { name: /Your reports/ })).toBeNull();
    cleanup();
    session.token = "tok";
    show({ onReports });
    fireEvent.click(screen.getByRole("button", { name: /Your reports/ }));
    expect(onReports).toHaveBeenCalled();
  });
});

describe("today's form, the fallback (a visitor)", () => {
  it("offers three kinds and moves the choice with aria-pressed", async () => {
    stubFetch();
    const user = userEvent.setup();
    show();
    await toTodaysForm(user);
    const broke = screen.getByRole("button", { name: /Something broke/ });
    const felt = screen.getByRole("button", { name: /How it felt/ });
    expect(broke).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(felt);
    expect(felt).toHaveAttribute("aria-pressed", "true");
    expect(broke).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("What did you notice, and how did it feel?")).toBeInTheDocument();
  });

  it("repeats back what it heard and suggests a title from the first line, which the member can change", async () => {
    stubFetch();
    const user = userEvent.setup();
    show();
    await toTodaysForm(user);
    expect(document.querySelector("[data-guide-heard]")).toBeNull();
    await user.type(screen.getByLabelText(/What happened/), "The map is blank. I tapped a circle.");
    const heard = document.querySelector("[data-guide-heard]") as HTMLElement;
    expect(heard.textContent).toContain("What Ceiba heard");
    expect(heard.textContent).toContain("Something broke on the home page.");
    expect(screen.getByLabelText("Title")).toHaveValue("The map is blank");
    expect(heard.textContent).toContain("Suggested from your first line");
    // The guide repeats and suggests; it never ranks the report or the person.
    expect(heard.textContent).not.toMatch(/priority|urgent|severity|score/i);
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Blank map on a phone");
    expect(screen.getByLabelText("Title")).toHaveValue("Blank map on a phone");
  });

  it("holds Send until there is enough to act on, and says why", async () => {
    stubFetch();
    const user = userEvent.setup();
    show();
    await toTodaysForm(user);
    expect(screen.getByRole("button", { name: /Send to/ })).toBeDisabled();
    expect(screen.getByText(/at least ten characters/)).toBeInTheDocument();
  });

  it("sends the words as JSON with the page and its state, keeps the honeypot, focuses the receipt, and promises a visitor nothing", async () => {
    const calls = stubFetch();
    const user = userEvent.setup();
    show();
    await toTodaysForm(user);
    await user.click(screen.getByRole("button", { name: /An idea/ }));
    await user.type(screen.getByLabelText(/What would help/), "A way to save a quest for later.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Send to Hollow Oak's team" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Send to Hollow Oak's team" }));
    const post = calls.find((c) => c.url === "/api/feedback")!;
    const body = JSON.parse(String(post.init!.body));
    expect(body).toMatchObject({ kind: "idea", title: "A way to save a quest for later", detail: "A way to save a quest for later.", hp: "" });
    expect(body.pageUrl).toBe(`${window.location.origin}${window.location.pathname}`);
    expect(body.context).toEqual(context);
    expect(body.understood).toBeUndefined();
    expect(body.answers).toBeUndefined();
    // A visitor is never asked about by the guide.
    expect(calls.some((c) => c.url === "/api/feedback/understand")).toBe(false);
    const receipt = await screen.findByText("Received, thank you.");
    expect(document.activeElement).toBe(receipt.closest("[data-feedback-received]"));
    expect(screen.queryByText(/notifications/)).toBeNull();
  });

  it("sends a screenshot as multipart beside the words, the context as a JSON field, and says the screenshot stays home", async () => {
    const calls = stubFetch({ relayOn: true, villageName: "Hollow Oak" });
    const user = userEvent.setup();
    show();
    const picker = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(picker, { target: { files: [new File(["x"], "shot.png", { type: "image/png" })] } });
    expect(await screen.findByText("the drawing board")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "draw a mark" }));
    await user.click(screen.getByRole("button", { name: "draw a mark" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(screen.getByLabelText(/What happened/), "The button sits under the tab bar.");
    expect((document.querySelector("[data-guide-heard]") as HTMLElement).textContent).toContain("With your screenshot, and 2 marks on it.");
    expect(screen.getByText(/Your name and your screenshot stay here/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Send to Hollow Oak's team" }));
    const post = calls.find((c) => c.url === "/api/feedback")!;
    const form = post.init!.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("kind")).toBe("bug");
    expect(form.get("title")).toBe("The button sits under the tab bar");
    expect(JSON.parse(String(form.get("context")))).toEqual(context);
    expect((form.get("screenshot") as File).name).toBe("export(export(shot.png)+2.webp)+0.webp");
    // The browser sets the multipart boundary itself; a hand-set content type would break it.
    expect((post.init!.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
    // No picture-consent field: the server records its own promise.
    expect(Array.from(form.keys()).filter((k) => /consent|builder|picture/i.test(k))).toEqual([]);
  });

  it("names the hub that receives the copy, from the server, never from this code", async () => {
    stubFetch({ relayOn: true, villageName: "Hollow Oak", hubName: "hub.example.org" });
    const user = userEvent.setup();
    show();
    await toTodaysForm(user);
    expect(await screen.findByText(/a copy of the words to the platform team at hub\.example\.org/)).toBeInTheDocument();
  });

  it("lists exactly what goes with the report, in plain words", async () => {
    stubFetch();
    const user = userEvent.setup();
    show();
    await toTodaysForm(user);
    const list = document.querySelector("[data-fix-desk-context]") as HTMLElement;
    expect(list.textContent).toContain("What goes with this");
    expect(list.textContent).toContain("The page: /quests");
    expect(list.textContent).toContain("1280 by 720");
    // In words a person knows: "pixel ratio" is a developer's word (the live test of 1.4.48).
    expect(list.textContent).toContain("Your window: 1280 by 720 pixels, screen sharpness 1");
    expect(list.textContent).not.toContain("pixel ratio");
    expect(list.textContent).toContain("x is undefined");
    expect(list.textContent).toContain("index-abc");
    const keys = Array.from(list.querySelectorAll("[data-context-line]")).map((l) => l.getAttribute("data-context-line"));
    expect(keys).toEqual(["path", "viewport", "touch", "theme", "locale", "browser", "bundle", "scrollY", "errors", "failed", "trail", "capturedAt"]);
  });
});

describe("the guide's way (signed in)", () => {
  beforeEach(() => {
    session.token = "tok";
  });

  async function sayIt(user: ReturnType<typeof userEvent.setup>, words = "The quest list will not scroll on my phone.") {
    await user.click(screen.getByRole("button", { name: "Go on with no picture" }));
    await user.type(screen.getByLabelText("What happened, or what do you wish it did?"), words);
    await user.click(screen.getByRole("button", { name: "Next" }));
  }

  // The live test of 1.4.47: the words step showed "at least ten characters" before the person had typed anything.
  it("says the words are too short only once something short is typed, announced, and Next stays disabled until then", async () => {
    stubFetch();
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Go on with no picture" }));
    const tooShort = /Add a little more detail, at least ten characters/;
    expect(screen.queryByText(tooShort)).toBeNull();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.type(screen.getByLabelText("What happened, or what do you wish it did?"), "Broken");
    const line = screen.getByText(tooShort);
    expect(line.closest("[role='status']")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    // Emptied again, it stays said: they have tried.
    await user.clear(screen.getByLabelText("What happened, or what do you wish it did?"));
    expect(screen.getByText(tooShort)).toBeInTheDocument();
    await user.type(screen.getByLabelText("What happened, or what do you wish it did?"), "The map is blank today.");
    expect(screen.queryByText(tooShort)).toBeNull();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("asks one question, then the guide's two, reads back with a changeable kind, and sends what was confirmed", async () => {
    const calls = stubFetch(undefined, [
      { status: 200, body: { kind: "bug", title: "Quest list will not scroll", understood: "The quest list is stuck on a phone.", questions: ["Which phone?", "Since when?", "A third one never shows"] } },
      { status: 200, body: { kind: "bug", title: "Quest list stuck on iPhone", understood: "On an iPhone the quest list is stuck.", questions: ["ignored"] } },
    ]);
    const user = userEvent.setup();
    show();
    await sayIt(user);
    expect(await screen.findByLabelText("Which phone?")).toBeInTheDocument();
    expect(screen.getByLabelText("Since when?")).toBeInTheDocument();
    expect(screen.queryByLabelText("A third one never shows")).toBeNull();
    const first = calls.find((c) => c.url === "/api/feedback/understand")!;
    expect(JSON.parse(String(first.init!.body))).toEqual({ words: "The quest list will not scroll on my phone.", pagePath: "/quests" });
    expect((first.init!.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    await user.type(screen.getByLabelText("Which phone?"), "An iPhone");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Here is what I understood")).toBeInTheDocument();
    expect(screen.getByText("On an iPhone the quest list is stuck.")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveValue("Quest list stuck on iPhone");
    // The kind is a chip the person can change.
    await user.click(screen.getByRole("button", { name: "An idea" }));
    expect(screen.getByRole("button", { name: "An idea" })).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector("[data-fix-desk-context]")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Send to Hollow Oak's team" }));
    const body = JSON.parse(String(calls.find((c) => c.url === "/api/feedback")!.init!.body));
    expect(body).toMatchObject({ kind: "idea", title: "Quest list stuck on iPhone", understood: "On an iPhone the quest list is stuck.", answers: [{ q: "Which phone?", a: "An iPhone" }] });
    expect(body.context).toEqual(context);
    // A signed-in person is told where the answer comes.
    expect(await screen.findByText("When the team moves it on, you will hear in your notifications.")).toBeInTheDocument();
  });

  it("goes straight to the read-back when the guide has no questions", async () => {
    stubFetch(undefined, [{ status: 200, body: { kind: "idea", title: "Save a quest", understood: "You want to save a quest for later.", questions: [] } }]);
    const user = userEvent.setup();
    show();
    await sayIt(user, "I wish I could save a quest for later.");
    expect(await screen.findByText("Here is what I understood")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "An idea" })).toHaveAttribute("aria-pressed", "true");
  });

  for (const [why, answer] of [
    ["a refusal", { status: 200, body: { fallback: true } }],
    ["a server error", { status: 500, body: { error: "x" } }],
    ["a body of the wrong shape", { status: 200, body: { kind: "nonsense", title: "t" } }],
  ] as const) {
    it(`falls back to today's form on ${why}, with the words kept and no error shown`, async () => {
      stubFetch(undefined, [answer]);
      const user = userEvent.setup();
      show();
      await sayIt(user);
      expect(await screen.findByRole("button", { name: /Something broke/ })).toBeInTheDocument();
      expect(screen.getByLabelText(/What happened, and what did you expect/)).toHaveValue("The quest list will not scroll on my phone.");
      expect(screen.getByLabelText("Title")).toHaveValue("The quest list will not scroll on my phone");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("button", { name: "Send to Hollow Oak's team" })).toBeEnabled();
    });
  }

  it("falls back to today's form after eight seconds of silence", async () => {
    stubFetch(undefined, ["silent"]);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Go on with no picture" }));
    fireEvent.change(screen.getByLabelText("What happened, or what do you wish it did?"), { target: { value: "The quest list will not scroll." } });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(document.querySelector("[data-guide-thinking]")).not.toBeNull();
    await vi.advanceTimersByTimeAsync(8001);
    vi.useRealTimers();
    expect(await screen.findByRole("button", { name: /Something broke/ })).toBeInTheDocument();
  });
});

describe("where the picture goes, when the village's builders may see it (spec 2.2, 5.3)", () => {
  const STAYS = /your screenshot stay here/;
  const SEEN = /may see your screenshot, and it is never made public/;

  async function sendWithPicture(config: Config) {
    const calls = stubFetch(config);
    const user = userEvent.setup();
    show({ shot: new File(["x"], "p.png", { type: "image/png" }) });
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(screen.getByLabelText(/What happened/), "The button sits under the tab bar.");
    await waitFor(() => expect(screen.getByRole("button", { name: /Send to/ })).toBeEnabled());
    const before = (document.querySelector("[data-where-it-goes]") as HTMLElement).textContent ?? "";
    await user.click(screen.getByRole("button", { name: /Send to/ }));
    const after = (await screen.findByText("Received, thank you.")).closest("[data-feedback-received]")!.textContent ?? "";
    return { before, after, calls };
  }

  it("relay on, builders see, a picture: neither line says the screenshot stays, both say who may see it", async () => {
    const { before, after, calls } = await sendWithPicture({ relayOn: true, villageName: "Hollow Oak", hubName: "hub.example.org", buildersSeePicture: true });
    expect(before).not.toMatch(STAYS);
    expect(after).not.toMatch(STAYS);
    expect(before).toMatch(SEEN);
    expect(after).toMatch(SEEN);
    expect(before).toContain("Your name stays here.");
    expect(after).toContain("Your name stays here.");
    expect(before).toContain("hub.example.org");
    const form = calls.find((c) => c.url === "/api/feedback")!.init!.body as FormData;
    expect(Array.from(form.keys()).filter((k) => /consent|builder|picture/i.test(k))).toEqual([]);
  });

  it("relay off, builders see, a picture: says who may see it, and the name stays", async () => {
    const { before, after } = await sendWithPicture({ relayOn: false, villageName: "Hollow Oak", buildersSeePicture: true });
    expect(before).toMatch(SEEN);
    expect(after).toMatch(SEEN);
    expect(before).not.toMatch(/nowhere else/);
    expect(before + after).not.toMatch(STAYS);
  });

  it("relay on, builders do not see: today's sentence word for word, before and after", async () => {
    const { before, after } = await sendWithPicture({ relayOn: true, villageName: "Hollow Oak", hubName: "hub.example.org", buildersSeePicture: false });
    expect(before).toBe("Where this goes: Hollow Oak's team, and a copy of the words to the platform team at hub.example.org, so a bug fixed once is fixed for every village. Your name and your screenshot stay here.");
    expect(after).toContain("Your village's team has it. A copy of your words reaches the platform team so a fix can land for every village. Your name and your screenshot stay here.");
    expect(before + after).not.toMatch(SEEN);
  });

  it("relay off, the field missing: today's sentence word for word", async () => {
    const { before, after } = await sendWithPicture({ relayOn: false, villageName: "Hollow Oak" });
    expect(before).toBe("Where this goes: Hollow Oak's team, and nowhere else.");
    expect(after).toContain("Your village's team has it and will take it from here.");
    expect(before + after).not.toMatch(SEEN);
  });

  it("builders see, but no picture attached: nothing about a picture is said", async () => {
    stubFetch({ relayOn: true, villageName: "Hollow Oak", hubName: "hub.example.org", buildersSeePicture: true });
    const user = userEvent.setup();
    show();
    await toTodaysForm(user);
    await waitFor(() => expect((document.querySelector("[data-where-it-goes]") as HTMLElement).textContent).toContain("hub.example.org"));
    expect((document.querySelector("[data-where-it-goes]") as HTMLElement).textContent).not.toMatch(SEEN);
  });
});

describe("a picture that could not be opened is no picture (ShotEditor's onBroken)", () => {
  const notAPicture = () => new File(["this is not a picture"], "not-a-picture.png", { type: "image/png" });

  it("drops it everywhere: no read-back line, no builders' sentence, and nothing sent as a picture", async () => {
    const calls = stubFetch({ relayOn: true, villageName: "Hollow Oak", hubName: "hub.example.org", buildersSeePicture: true });
    const user = userEvent.setup();
    show({ shot: notAPicture() });
    expect(await screen.findByText("That picture could not be opened, so it will not be sent.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go on with no picture" }));
    await user.type(screen.getByLabelText(/What happened/), "The button sits under the tab bar.");
    const heard = document.querySelector("[data-guide-heard]") as HTMLElement;
    expect(heard.textContent).not.toMatch(/screenshot/i);
    await waitFor(() => expect((document.querySelector("[data-where-it-goes]") as HTMLElement).textContent).toContain("hub.example.org"));
    const where = (document.querySelector("[data-where-it-goes]") as HTMLElement).textContent ?? "";
    expect(where).not.toMatch(/may see your screenshot/);
    expect((document.querySelector("[data-fix-desk-context]") as HTMLElement).textContent).not.toMatch(/screenshot|picture/i);
    await user.click(screen.getByRole("button", { name: "Send to Hollow Oak's team" }));
    const post = calls.find((c) => c.url === "/api/feedback")!;
    // JSON, not multipart: there is no picture to carry.
    expect(typeof post.init!.body).toBe("string");
    const after = (await screen.findByText("Received, thank you.")).closest("[data-feedback-received]")!.textContent ?? "";
    expect(after).not.toMatch(/may see your screenshot/);
  });

  it("offers another picture or none, in plain words, and going on leaves the picture step", async () => {
    stubFetch();
    const user = userEvent.setup();
    show({ shot: notAPicture() });
    const note = (await screen.findByText("That picture could not be opened, so it will not be sent.")).closest("[data-shot-broken]") as HTMLElement;
    const input = note.querySelector('input[type="file"]') as HTMLInputElement;
    const picked = vi.spyOn(input, "click");
    await user.click(screen.getByRole("button", { name: "Choose another picture" }));
    expect(picked).toHaveBeenCalled();
    // Only one way on: the note's own.
    expect(screen.getAllByRole("button", { name: "Go on with no picture" })).toHaveLength(1);
    // Another picture replaces it, and opens.
    fireEvent.change(input, { target: { files: [new File(["x"], "shot.png", { type: "image/png" })] } });
    expect(await screen.findByText("the drawing board")).toBeInTheDocument();
    expect(document.querySelector("[data-shot-broken]")).toBeNull();
  });
});

/*
 * WHAT IS ATTACHED IS WHAT IS SENT, ON EVERY PATH (the fix desk's browser run, 4 Dec 2026: on the guided path the
 * read-back said "With your screenshot, and one mark on it" and the report arrived with no picture, because the editor
 * had unmounted with the handle Send used). The picture is taken out of the editor, marks and all, as the person leaves
 * the picture step, and Send carries that.
 */
describe("what is attached is what Send carries", () => {
  const picture = (name = "shot.png") => new File(["png"], name, { type: "image/png" });
  const guideWithQuestions = { status: 200, body: { kind: "bug", title: "Quest list stuck", understood: "The quest list is stuck on a phone.", questions: ["Which phone?"] } };
  const guideNoQuestions = { status: 200, body: { kind: "bug", title: "Quest list stuck", understood: "The quest list is stuck on a phone.", questions: [] } };

  async function attachAndMark(user: ReturnType<typeof userEvent.setup>, name = "shot.png", marks = 1) {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [picture(name)] } });
    await screen.findByText("the drawing board");
    for (let i = 0; i < marks; i++) await user.click(screen.getByRole("button", { name: "draw a mark" }));
  }
  async function sayIt(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText("What happened, or what do you wish it did?"), "The quest list will not scroll on my phone.");
    await user.click(screen.getByRole("button", { name: "Next" }));
  }
  async function sendAndRead(user: ReturnType<typeof userEvent.setup>, calls: Array<{ url: string; init?: RequestInit }>) {
    await user.click(screen.getByRole("button", { name: /^Send to/ }));
    await screen.findByText("Received, thank you.");
    return calls.find((c) => c.url === "/api/feedback")!.init!.body;
  }
  const screenshotOf = (body: unknown) => (body instanceof FormData ? (body.get("screenshot") as File | null) : null);

  beforeEach(() => {
    session.token = "tok";
  });

  it("the guided path: one mark, the guide's question, the read-back, and Send carries the marked picture", async () => {
    const calls = stubFetch({ relayOn: false, villageName: "Hollow Oak", buildersSeePicture: true }, [guideWithQuestions, guideWithQuestions]);
    const user = userEvent.setup();
    show();
    await attachAndMark(user);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await sayIt(user);
    await user.type(await screen.findByLabelText("Which phone?"), "An iPhone");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("With your screenshot, and one mark on it.")).toBeInTheDocument();
    expect((document.querySelector("[data-where-it-goes]") as HTMLElement).textContent).toMatch(/may see your screenshot/);
    const body = await sendAndRead(user, calls);
    expect(body).toBeInstanceOf(FormData);
    expect(screenshotOf(body)!.name).toBe("export(shot.png)+1.webp");
    expect((body as FormData).get("understood")).toBe("The quest list is stuck on a phone.");
    // The received screen says the same as what was sent.
    expect(screen.getByText(/may see your screenshot/)).toBeInTheDocument();
  });

  it("the guided path with no questions, straight to the read-back", async () => {
    const calls = stubFetch(undefined, [guideNoQuestions]);
    const user = userEvent.setup();
    show();
    await attachAndMark(user, "shot.png", 0);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await sayIt(user);
    expect(await screen.findByText("With your screenshot.")).toBeInTheDocument();
    expect(screenshotOf(await sendAndRead(user, calls))!.name).toBe("export(shot.png)+0.webp");
  });

  it("guided, then the guide goes quiet: today's form, the picture still there with its mark, and sent", async () => {
    const calls = stubFetch(undefined, [{ status: 500, body: { error: "x" } }]);
    const user = userEvent.setup();
    show();
    await attachAndMark(user);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await sayIt(user);
    await screen.findByRole("button", { name: /Something broke/ });
    expect((document.querySelector("[data-guide-heard]") as HTMLElement).textContent).toContain("With your screenshot, and one mark on it.");
    const shot = screenshotOf(await sendAndRead(user, calls));
    // The editor reopened on the marked picture it was handed, so the mark is in the picture that goes.
    expect(shot!.name).toBe("export(export(shot.png)+1.webp)+0.webp");
  });

  it("today's form from the start (a visitor): the picture and its marks are sent", async () => {
    session.token = null;
    const calls = stubFetch();
    const user = userEvent.setup();
    show();
    await attachAndMark(user, "shot.png", 2);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(screen.getByLabelText(/What happened/), "The button sits under the tab bar.");
    expect((document.querySelector("[data-guide-heard]") as HTMLElement).textContent).toContain("With your screenshot, and 2 marks on it.");
    expect(screenshotOf(await sendAndRead(user, calls))!.name).toBe("export(export(shot.png)+2.webp)+0.webp");
  });

  it("Back to the picture: it reopens with what they had, another mark is kept, and Send carries both", async () => {
    const calls = stubFetch(undefined, [guideNoQuestions]);
    const user = userEvent.setup();
    show();
    await attachAndMark(user);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("button", { name: "Back" }));
    expect(await screen.findByText("the drawing board")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "draw a mark" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await sayIt(user);
    expect(await screen.findByText("With your screenshot, and 2 marks on it.")).toBeInTheDocument();
    expect(screenshotOf(await sendAndRead(user, calls))!.name).toBe("export(export(shot.png)+1.webp)+1.webp");
  });

  it("Back to the picture and change it: the new picture is the one sent", async () => {
    const calls = stubFetch(undefined, [guideNoQuestions]);
    const user = userEvent.setup();
    show();
    await attachAndMark(user);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: "remove the picture" }));
    await attachAndMark(user, "other.png", 0);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await sayIt(user);
    expect(await screen.findByText("With your screenshot.")).toBeInTheDocument();
    expect(screenshotOf(await sendAndRead(user, calls))!.name).toBe("export(other.png)+0.webp");
  });

  it("a removed picture: nothing about one is said, and Send goes as JSON", async () => {
    const calls = stubFetch({ relayOn: false, villageName: "Hollow Oak", buildersSeePicture: true }, [guideNoQuestions]);
    const user = userEvent.setup();
    show();
    await attachAndMark(user);
    await user.click(screen.getByRole("button", { name: "remove the picture" }));
    await user.click(screen.getByRole("button", { name: "Go on with no picture" }));
    await sayIt(user);
    await screen.findByText("Here is what I understood");
    expect(screen.queryByText(/With your screenshot/)).toBeNull();
    expect((document.querySelector("[data-where-it-goes]") as HTMLElement).textContent).not.toMatch(/screenshot/);
    const body = await sendAndRead(user, calls);
    expect(typeof body).toBe("string");
    expect(screen.queryByText(/may see your screenshot/)).toBeNull();
  });

  it("a picture that could not be opened, on the guided path: nothing about one is said, and Send goes as JSON", async () => {
    const calls = stubFetch({ relayOn: false, villageName: "Hollow Oak", buildersSeePicture: true }, [guideNoQuestions]);
    const user = userEvent.setup();
    show({ shot: new File(["not a picture"], "not-a-picture.png", { type: "image/png" }) });
    await user.click(await screen.findByRole("button", { name: "Go on with no picture" }));
    await sayIt(user);
    await screen.findByText("Here is what I understood");
    expect(screen.queryByText(/With your screenshot/)).toBeNull();
    expect(typeof (await sendAndRead(user, calls))).toBe("string");
  });

  it("a pasted picture on the guided path is sent", async () => {
    const calls = stubFetch(undefined, [guideNoQuestions]);
    const user = userEvent.setup();
    show({ shot: picture("pasted.png") });
    await screen.findByText("the drawing board");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await sayIt(user);
    expect(await screen.findByText("With your screenshot.")).toBeInTheDocument();
    expect(screenshotOf(await sendAndRead(user, calls))!.name).toBe("export(pasted.png)+0.webp");
  });
});

describe("reportFields", () => {
  it("puts the context, understood and the answered questions in both shapes, and leaves skipped questions out", () => {
    const { plain, json } = reportFields({ kind: "bug", title: "T", detail: "D", hp: "", pageUrl: "u", context, understood: "U", answers: [{ q: "a?", a: " yes " }, { q: "b?", a: "" }] });
    expect(JSON.parse(plain.context)).toEqual(context);
    expect(json.context).toEqual(context);
    expect(plain.understood).toBe("U");
    expect(JSON.parse(plain.answers)).toEqual([{ q: "a?", a: "yes" }]);
    expect(json.answers).toEqual([{ q: "a?", a: "yes" }]);
  });
  it("blanks a door code in the page's address before it leaves the browser, and keeps any other address whole", () => {
    const door = reportFields({ kind: "bug", title: "T", detail: "D", hp: "", pageUrl: "https://village.example/door/K7Q2ZP", context: null });
    expect(door.plain.pageUrl).toBe("https://village.example/door/…");
    expect(door.json.pageUrl).toBe("https://village.example/door/…");
    expect(JSON.stringify(door)).not.toContain("K7Q2ZP");
    const quest = reportFields({ kind: "bug", title: "T", detail: "D", hp: "", pageUrl: "https://village.example/quests/12345", context: null });
    expect(quest.plain.pageUrl).toBe("https://village.example/quests/12345");
  });
  it("sends no answers field when none were given", () => {
    const { plain, json } = reportFields({ kind: "idea", title: "T", detail: "D", hp: "", pageUrl: "u", context: null });
    expect(plain.answers).toBeUndefined();
    expect(json.context).toBeUndefined();
  });
});
