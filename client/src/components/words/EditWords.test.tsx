// @vitest-environment jsdom
/**
 * EDIT WORDS, THE SCREENS (docs/EDIT_WORDS_SPEC.md section 2), against a stand-in for the server's routes and a stand-in for
 * the page's word index (jsdom has no layout and the real index needs the app's own renderer; the browser rehearsal,
 * scripts/qa/edit-words-e2e.mjs, runs the real one). The shared rules are the real ones. Taps, the editor, the bar and the
 * keyboard path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

const net = vi.hoisted(() => ({
  fetch: vi.fn(),
  previews: [] as Array<[string, unknown]>,
  /** What the page's words are, as the index would answer. */
  index: [] as Array<{ id: string; values: Record<string, unknown>; text: string; find: string }>,
}));
vi.mock("@/lib/gameApi", () => ({
  gameFetch: (...a: unknown[]) => net.fetch(...a),
  authToken: () => "t1",
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, token: "t1" }),
  useOptionalAuth: () => ({ user: { id: "u1" }, token: "t1" }),
}));
vi.mock("./wordsApi", async orig => {
  const real = await orig<typeof import("./wordsApi")>();
  return {
    ...real,
    previewWords: (id: string, c: unknown) => net.previews.push([id, c]),
    startWordsIndex: () => {},
    stopWordsIndex: () => {},
    findWords: (el: Element) => {
      const fold = (x: string) => x.replace(/\s+/g, " ").trim();
      let node: Element | null = el;
      for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
        const text = fold(node.textContent ?? "");
        if (!text) continue;
        const matches = net.index
          .filter(e => fold(e.find) === text)
          .map(({ id, values, text: t }) => ({ id, values, text: t }));
        if (matches.length > 0) return { matches, text };
      }
      return null;
    },
  };
});

import EditWords from "./EditWords";
import { forgetHolder, loadMyWords } from "@/i18n/holderWords";
import { forgetCapabilities } from "@/lib/myCapabilities";
import { forgetWordsSwitch } from "./wordsSwitch";
import { OPEN_FEEDBACK_EVENT, takePrefill } from "@/lib/guideFeedback";
import type { Compiled, WordsDesk, WordsMessage, WordsRow } from "./wordsApi";

const answer = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const row = (o: Partial<WordsRow>): WordsRow => ({
  id: "uw-1-aaaaaaaa",
  msgId: "aaa111",
  locale: "en",
  state: "waiting",
  wordsText: "Tell us your idea",
  sourceText: "Send your idea",
  pagePath: "/quests",
  drafted: false,
  madeBy: { name: "Ana Ruiz" },
  madeAt: "2026-12-05T10:00:00.000Z",
  liveAt: null,
  ...o,
});
const message = (
  id: string,
  source: Compiled,
  sourceText: string,
  o: Partial<WordsMessage> = {}
): WordsMessage => ({
  id,
  source,
  sourceText,
  context: "",
  screens: 1,
  protected: false,
  live: {},
  waiting: {},
  liveRows: {},
  waitingRows: {},
  ...o,
});

const MESSAGES: Record<string, WordsMessage> = {
  aaa111: message("aaa111", ["Send your idea"], "Send your idea"),
  bbb222: message(
    "bbb222",
    [["count", "plural", { one: ["#", " report"], other: ["#", " reports"] }]],
    "# reports"
  ),
  ccc333: message("ccc333", ["Sign in"], "Sign in", {
    protected: true,
    why: "binding",
  }),
  ddd444: message("ddd444", ["Back to your page"], "Back to your page"),
  eee555: message("eee555", ["Back to your page"], "Back to your page", {
    context: "profile page: the link back home",
  }),
  fff666: message(
    "fff666",
    ["Hello ", ["name"], ", welcome"],
    "Hello {name}, welcome"
  ),
  ggg777: message("ggg777", ["<0/>Pick up where you left off"], "<0/>Pick up where you left off"),
  iii999: message("iii999", ["Take a <0>Quest</0>, do the work"], "Take a Quest, do the work"),
  hhh888: message("hhh888", ["Quests pay in <0>", ["credits"], "</0> today"], "Quests pay in {credits} today"),
};

const srv = {
  desk: null as unknown as WordsDesk,
  saved: [] as unknown[],
  refuse: null as null | { error: string; code: string },
  posts: [] as Array<{ path: string; body: unknown }>,
  published: 0,
};

function freshDesk(o: Partial<WordsDesk> = {}): WordsDesk {
  return {
    on: true,
    canPublishNow: false,
    publishHour: 4,
    timezone: "America/Costa_Rica",
    nextPublishAt: "2026-12-06T10:00:00.000Z",
    waiting: [row({})],
    live: [],
    lost: [],
    history: [],
    mine: { en: {}, es: {} },
    ...o,
  };
}

function route() {
  net.fetch.mockImplementation(
    async (path: string, init?: { method?: string; body?: string }) => {
      if (init?.method === "POST") {
        const body = JSON.parse(init.body ?? "{}");
        srv.posts.push({ path, body });
        if (srv.refuse) return answer(422, srv.refuse);
        if (path.endsWith("/save")) {
          srv.saved.push(body);
          srv.desk = {
            ...srv.desk,
            waiting: [
              ...srv.desk.waiting,
              row({ id: `uw-${srv.saved.length}-bbbbbbbb`, msgId: body.id }),
            ],
          };
          return answer(200, { row: row({ msgId: body.id }) });
        }
        if (path.endsWith("/undo"))
          srv.desk = {
            ...srv.desk,
            waiting: srv.desk.waiting.filter(r => r.id !== body.changeId),
          };
        if (path.endsWith("/yes"))
          srv.desk = {
            ...srv.desk,
            waiting: srv.desk.waiting.map(r =>
              r.id === body.changeId ? { ...r, drafted: false } : r
            ),
          };
        if (path.endsWith("/dismiss"))
          srv.desk = {
            ...srv.desk,
            lost: srv.desk.lost.filter(r => r.id !== body.changeId),
          };
        if (path.endsWith("/publish"))
          return answer(200, { published: srv.published });
        return answer(200, {});
      }
      if (path === "/api/me/capabilities")
        return answer(200, { capabilities: ["story.tell"] });
      if (path === "/api/words-desk") return answer(200, srv.desk);
      if (path.startsWith("/api/words-desk/message/")) {
        const m = MESSAGES[decodeURIComponent(path.split("/").pop()!)];
        return m
          ? answer(200, m)
          : answer(404, {
              error: "These words are not in the build.",
              code: "unknown_message",
            });
      }
      return answer(404, {});
    }
  );
}

const entry = (
  id: string,
  text: string,
  values: Record<string, unknown> = {}
) => ({ id, values, text, find: text });

function Page({
  onLink = vi.fn(),
  onButton = vi.fn(),
}: {
  onLink?: () => void;
  onButton?: () => void;
}) {
  return (
    <main>
      <a href="/somewhere" onClick={onLink} data-testid="link">
        Send your idea
      </a>
      <button type="button" onClick={onButton}>
        Back to your page
      </button>
      <p data-testid="count">5 reports</p>
      <p data-testid="sign">Sign in</p>
      <p data-testid="village">Welcome to the Garden Village</p>
      <input aria-label="A field" defaultValue="typing here" />
      <p data-testid="hello">Hello Ana, welcome</p>
      <p data-testid="pickup">Pick up where you left off</p>
      <p data-testid="credits">Quests pay in Village Credits today</p>
      <p data-testid="quest">Take a Quest, do the work</p>
    </main>
  );
}

const rect = {
  x: 10,
  y: 10,
  width: 120,
  height: 24,
  top: 10,
  left: 10,
  right: 130,
  bottom: 34,
  toJSON: () => ({}),
};

beforeEach(async () => {
  forgetHolder();
  forgetCapabilities();
  forgetWordsSwitch();
  window.sessionStorage.removeItem("village:edit-words-undo");
  srv.desk = freshDesk();
  srv.saved = [];
  srv.posts = [];
  srv.refuse = null;
  net.previews.length = 0;
  route();
  await loadMyWords();
  net.index = [
    entry("aaa111", "Send your idea"),
    entry("ddd444", "Back to your page"),
    entry("eee555", "Back to your page"),
    entry("bbb222", "5 reports", { count: 5 }),
    entry("ccc333", "Sign in"),
    entry("fff666", "Hello Ana, welcome", { name: "Ana" }),
    entry("ggg777", "Pick up where you left off"),
    entry("hhh888", "Quests pay in Village Credits today", { credits: "Village Credits" }),
    entry("iii999", "Take a Quest, do the work"),
  ];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
    rect as DOMRect
  );
  window.history.replaceState(null, "", "/quests");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.style.paddingTop = "";
  net.index = [];
});

const tap = (el: Element) => fireEvent.click(el);
const open = async (testid: string) => {
  tap(screen.getByTestId(testid));
  return screen.findByRole("dialog", { name: /change these words/i });
};

describe("the bar", () => {
  it("says it is on, counts what waits, and makes room for itself", async () => {
    render(<EditWords />);
    expect(
      screen.getByText("Edit words is on. Tap any words to change them.")
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: /words waiting: 1/i })
    ).toHaveTextContent("1 waiting");
  });

  it("pauses taps until resumed, and Done turns the switch off", async () => {
    const onLink = vi.fn();
    render(
      <>
        <EditWords />
        <Page onLink={onLink} />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(
      screen.getByText("Edit words is paused. Taps work as usual.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("link"));
    expect(onLink).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    fireEvent.click(screen.getByTestId("link"));
    expect(onLink).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole("dialog", { name: /change these words/i })
    ).toBeInTheDocument();
  });
});

describe("a tap on words that can be changed", () => {
  it("opens the editor and neither presses the button nor follows the link under the words", async () => {
    const onLink = vi.fn();
    const onButton = vi.fn();
    render(
      <>
        <EditWords />
        <Page onLink={onLink} onButton={onButton} />
      </>
    );
    const dialog = await open("link");
    expect(dialog).toBeInTheDocument();
    expect(onLink).not.toHaveBeenCalled();
    tap(screen.getByRole("button", { name: "Back to your page" }));
    expect(onButton).not.toHaveBeenCalled();
  });

  it("lets the how-to guide's download icon beside a button do what it does: no editor opens, the click is not taken", async () => {
    const onDownload = vi.fn((e: React.MouseEvent) => e.preventDefault());
    render(
      <>
        <EditWords />
        <footer>
          <div>
            <button type="button">Send your idea</button>
            <a href="/api/uploads/brand-1733600000000-ab12c.pdf" download aria-label="Download the Fixes & features guide (PDF)" onClick={onDownload}>
              <svg aria-hidden="true" data-testid="mark" />
            </a>
          </div>
        </footer>
      </>
    );
    tap(screen.getByTestId("mark"));
    tap(screen.getByRole("link", { name: /Download the Fixes & features guide/ }));
    expect(onDownload).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Go there does what the tap would have done", async () => {
    const onLink = vi.fn((e: React.MouseEvent) => e.preventDefault());
    render(
      <>
        <EditWords />
        <Page onLink={onLink as unknown as () => void} />
      </>
    );
    await open("link");
    expect(onLink).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Go there" }));
    await waitFor(() => expect(onLink).toHaveBeenCalledTimes(1));
    expect(
      screen.queryByRole("dialog", { name: /change these words/i })
    ).toBeNull();
  });

  it("leaves a tap on a form field alone, and lets a dialog's button whose words are not a message work", async () => {
    render(
      <>
        <EditWords />
        <Page />
        <div role="dialog" aria-label="Some other dialog">
          <button type="button">Inside</button>
        </div>
      </>
    );
    const stop = vi.fn();
    document.addEventListener("click", stop);
    fireEvent.click(screen.getByLabelText("A field"));
    fireEvent.click(screen.getByRole("button", { name: "Inside" }));
    expect(stop).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByRole("dialog", { name: /change these words/i })
    ).toBeNull();
    document.removeEventListener("click", stop);
  });

  it("changes words inside a dialog, and the dialog never hears the editor (found on the live village, 7 Dec 2026)", async () => {
    const pressed = vi.fn();
    render(
      <>
        <EditWords />
        <div role="dialog" aria-modal="true" aria-label="Fixes and features">
          <p data-testid="in-dialog">Pick up where you left off</p>
          <button type="button" onClick={pressed}>
            Send your idea
          </button>
        </div>
      </>
    );
    await screen.findByText("1 waiting");
    // What a dialog library listens for on `document`: a press outside it closes it, focus outside is pulled back,
    // and Esc closes it (heard in the capture phase).
    const outside = vi.fn();
    const esc = vi.fn();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", esc, true);
    try {
      const editor = await open("in-dialog");
      const box = await within(editor).findByRole("textbox", { name: "Your words" });
      fireEvent.pointerDown(box);
      fireEvent.focusIn(box);
      expect(outside).not.toHaveBeenCalled();
      fireEvent.keyDown(box, { key: "Escape" });
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: /change these words/i })).toBeNull()
      );
      expect(esc).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog", { name: "Fixes and features" })).toBeInTheDocument();

      // A button in the dialog whose words can be changed offers the small choice, and Go there presses it.
      tap(screen.getByRole("button", { name: "Send your idea" }));
      expect(pressed).not.toHaveBeenCalled();
      fireEvent.click(await screen.findByRole("button", { name: "Go there" }));
      await waitFor(() => expect(pressed).toHaveBeenCalledTimes(1));

      // A press on the dialog away from any words still reaches the page's own listeners.
      fireEvent.pointerDown(screen.getByRole("dialog", { name: "Fixes and features" }));
      expect(outside).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", esc, true);
    }
  });

  it("leaves a tap in the bar alone", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a tap on words that cannot be changed", () => {
  it("says a binding screen's words are changed elsewhere", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("sign");
    expect(
      await within(dialog).findByText(
        "These words are part of a binding screen and are changed elsewhere."
      )
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    // Never a dead end (30 Dec 2026): the reason, and a way to ask.
    expect(within(dialog).getByText(/sign in, pay, agree or vote/)).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Ask for a change" })
    ).toBeInTheDocument();
  });

  it("says when no record holds the words, and Ask for a change opens Fixes and features with them filled in", async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_FEEDBACK_EVENT, opened);
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("village");
    expect(
      await within(dialog).findByText(/can't find where these words are kept/)
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Ask for a change" })
    );
    expect(opened).toHaveBeenCalledTimes(1);
    const prefill = takePrefill();
    expect(prefill).toContain("Welcome to the Garden Village");
    expect(prefill).toContain("/quests");
    window.removeEventListener(OPEN_FEEDBACK_EVENT, opened);
  });

  it("gives the same note for words the build does not list", async () => {
    net.index = [entry("zzz999", "Welcome to the Garden Village")];
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("village");
    expect(
      await within(dialog).findByText(/can't find where these words are kept/)
    ).toBeInTheDocument();
  });
});

describe("a tap on the village's own words (30 Dec 2026)", () => {
  /** The records the tapped words live in, beside the routes `route()` already answers. */
  const records = (tools: Array<Record<string, unknown>>) => {
    const base = net.fetch.getMockImplementation()!;
    const puts: Array<{ path: string; body: any }> = [];
    const noted: any[] = [];
    let kept = tools;
    net.fetch.mockImplementation(async (path: string, init: { method?: string; body?: string } = {}) => {
      if (path === "/api/words-desk/village-changes") {
        if (init.method !== "POST") return answer(200, { changes: noted.map((n, i) => ({ ...n, id: `vw-${i}`, keptPrivate: false, madeBy: { name: "Ana Ruiz" }, madeAt: "2026-12-31T10:00:00.000Z" })).reverse() });
        noted.push(JSON.parse(init.body!));
        return answer(200, { id: "vw" });
      }
      if (path === "/api/modules") return answer(200, { modules: [{ id: "tools" }] });
      if (path === "/api/admin/tools") return answer(200, { tools: kept });
      if (path.startsWith("/api/admin/tools/") && init.method === "PUT") {
        const body = JSON.parse(init.body!);
        puts.push({ path, body });
        kept = kept.map(t => ({ ...t, ...body }));
        return answer(200, {});
      }
      return base(path, init);
    });
    return { puts, noted, now: () => kept };
  };
  const draw = () =>
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
  const GARDEN = "Welcome to the Garden Village";

  it("opens a box, changes the page as the person types, saves the record for everyone, and Undo takes it back", async () => {
    const { puts, now } = records([{ id: "t1", name: "Notice board", purpose: GARDEN }]);
    draw();
    const dialog = await open("village");
    const box = await within(dialog).findByRole("textbox", { name: "Tool, Notice board: What it is for" });
    expect(box).toHaveValue(GARDEN);
    fireEvent.change(box, { target: { value: "Come in, the garden is open" } });
    expect(screen.getByTestId("village")).toHaveTextContent("Come in, the garden is open");
    expect(puts).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save for everyone" }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(puts).toEqual([{ path: "/api/admin/tools/t1", body: { purpose: "Come in, the garden is open" } }]);
    expect(screen.queryByRole("dialog", { name: /change these words/i })).toBeNull();
    expect(screen.getByTestId("village")).toHaveTextContent("Come in, the garden is open");
    fireEvent.click(undo);
    await waitFor(() => expect(now()[0]!.purpose).toBe(GARDEN));
    await waitFor(() => expect(screen.getByTestId("village")).toHaveTextContent(GARDEN));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("Undo brings back a piece somebody erased whole, at once and after the page was read again (the review of 31 Dec 2026)", async () => {
    const { now } = records([{ id: "t1", name: "Notice board", purpose: "Talk", description: GARDEN }]);
    draw();
    const dialog = await open("village");
    fireEvent.change(await within(dialog).findByRole("textbox", { name: /^Tool, Notice board/ }), { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save for everyone" }));
    await waitFor(() => expect(now()[0]!.description).toBe(""));
    cleanup();
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(now()[0]!.description).toBe(GARDEN));
  });

  it("asks again on a second card with the same words, though the first one's choice is still open", async () => {
    records([{ id: "t1", name: "Notice board", purpose: GARDEN, description: GARDEN }]);
    render(
      <>
        <EditWords />
        <Page />
        <p data-testid="twin">{GARDEN}</p>
      </>
    );
    const dialog = await open("village");
    fireEvent.click(await within(dialog).findByRole("radio", { name: "Tool, Notice board: Description" }));
    expect(within(dialog).getByRole("textbox", { name: /^Tool, Notice board/ })).toBeInTheDocument();
    tap(screen.getByTestId("twin"));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: /Notice board/ })).toBeNull());
    for (const r of screen.getAllByRole("radio")) expect(r).not.toBeChecked();
  });

  it("still offers Undo after the page was read again, and only while the words say what the change left", async () => {
    const { now } = records([{ id: "t1", name: "Notice board", purpose: "Come in" }]);
    const kept = { placeId: "tools:t1:purpose", path: "/quests", locale: "en", before: GARDEN, after: "Come in" };
    window.sessionStorage.setItem("village:edit-words-undo", JSON.stringify(kept));
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(now()[0]!.purpose).toBe(GARDEN));
    cleanup();
    window.sessionStorage.setItem("village:edit-words-undo", JSON.stringify({ ...kept, after: "Something somebody changed since" }));
    draw();
    await waitFor(() => expect(window.sessionStorage.getItem("village:edit-words-undo")).toBeNull());
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("keeps what the words said and why, and the history puts them back later, never over a newer change", async () => {
    const { noted, now } = records([{ id: "t1", name: "Notice board", purpose: GARDEN }]);
    draw();
    const change = async (to: string, why: string) => {
      const dialog = await open("village");
      fireEvent.change(await within(dialog).findByRole("textbox", { name: "Tool, Notice board: What it is for" }), { target: { value: to } });
      fireEvent.change(within(dialog).getByRole("textbox", { name: /^Why/ }), { target: { value: why } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Save for everyone" }));
      await screen.findByRole("button", { name: "Undo" });
      await waitFor(() => expect(screen.queryByRole("dialog", { name: /change these words/i })).toBeNull());
    };
    await change("Come in", "Shorter");
    await waitFor(() => expect(noted).toHaveLength(1));
    expect(noted[0]).toEqual({ placeId: "tools:t1:purpose", where: "Tool, Notice board: What it is for", locale: "en", before: GARDEN, after: "Come in", reason: "Shorter", pagePath: "/quests" });

    fireEvent.click(screen.getByRole("button", { name: /Words waiting/ }));
    fireEvent.click(await screen.findByRole("tab", { name: "Your own words" }));
    fireEvent.click(await screen.findByRole("button", { name: "Put back the earlier words" }));
    await screen.findByText(/Put back\. Everyone reads/);
    expect(now()[0]!.purpose).toBe(GARDEN);
    expect(noted[1]).toMatchObject({ before: "Come in", after: GARDEN });
    // The first change is not what the words say any more: putting it back again is refused and writes nothing.
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Put back the earlier words" })).toHaveLength(2));
    fireEvent.click(screen.getAllByRole("button", { name: "Put back the earlier words" })[1]!);
    await screen.findByText(/changed again since/);
    expect(now()[0]!.purpose).toBe(GARDEN);
  });

  it("Cancel puts the page back and saves nothing", async () => {
    const { puts } = records([{ id: "t1", name: "Notice board", purpose: GARDEN }]);
    draw();
    const dialog = await open("village");
    fireEvent.change((await within(dialog).findAllByRole("textbox"))[0]!, { target: { value: "Something else" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("village")).toHaveTextContent(GARDEN);
    expect(puts).toEqual([]);
  });

  it("asks which one is meant when two records hold the same words", async () => {
    const { puts } = records([{ id: "t1", name: "Notice board", purpose: GARDEN, description: GARDEN }]);
    draw();
    const dialog = await open("village");
    const second = await within(dialog).findByRole("radio", { name: "Tool, Notice board: Description" });
    // Nothing is chosen for the person, and there is no box and no Save until they choose (the review of 31 Dec 2026: the
    // first was chosen already, so a save could land on the wrong record).
    for (const r of within(dialog).getAllByRole("radio")) expect(r).not.toBeChecked();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Save for everyone" })).toBeNull();
    fireEvent.click(second);
    fireEvent.change(within(dialog).getAllByRole("textbox")[0]!, { target: { value: "New" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save for everyone" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.body).toEqual({ description: "New" });
  });

  it("says why, and leads to the record's own editor, for words that are not changed from the page", async () => {
    records([{ id: "ex", name: "Notice board", purpose: GARDEN, isExample: true }]);
    draw();
    const dialog = await open("village");
    expect(await within(dialog).findByRole("link", { name: "Open its editor" })).toHaveAttribute("href", "/admin?tab=tools-admin");
    expect(within(dialog).queryByRole("textbox")).toBeNull();
  });
});

describe("typing and saving", () => {
  it("shows the new words in place as the person types, and takes them away on Cancel", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("link");
    const box = await within(dialog).findByRole("textbox", {
      name: "Your words",
    });
    expect(box).toHaveValue("Send your idea");
    fireEvent.change(box, { target: { value: "Tell us your idea" } });
    await waitFor(() =>
      expect(net.previews.at(-1)).toEqual(["aaa111", ["Tell us your idea"]])
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(net.previews.at(-1)).toEqual(["aaa111", null]);
    expect(
      screen.queryByRole("dialog", { name: /change these words/i })
    ).toBeNull();
  });

  it("shows the platform's words and the sentence about fixed parts", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    tap(screen.getByTestId("hello"));
    const dialog = await screen.findByRole("dialog", {
      name: /change these words/i,
    });
    expect(
      await within(dialog).findByText("Hello {name}, welcome", {
        selector: "[data-words-source]",
      })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Keep these as they are: {name}")
    ).toBeInTheDocument();
  });

  it("keeps an icon's slot out of the box and puts it back on Save (found on the live village)", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    await screen.findByText("1 waiting");
    tap(screen.getByTestId("pickup"));
    const dialog = await screen.findByRole("dialog", { name: /change these words/i });
    const box = await within(dialog).findByRole("textbox", { name: "Your words" });
    expect(box).toHaveValue("Pick up where you left off");
    expect(within(dialog).queryByText(/Keep these as they are/)).toBeNull();
    fireEvent.change(box, { target: { value: "Carry on where you stopped" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(srv.saved).toHaveLength(1));
    expect((srv.saved[0] as { words: unknown }).words).toEqual(["<0/>Carry on where you stopped"]);
  });

  it("shows an explained word as its part alone, and gives it its tags back on Save (found on the live village)", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    await screen.findByText("1 waiting");
    tap(screen.getByTestId("credits"));
    const dialog = await screen.findByRole("dialog", { name: /change these words/i });
    const box = await within(dialog).findByRole("textbox", { name: "Your words" });
    expect(box).toHaveValue("Quests pay in {credits} today");
    expect(within(dialog).queryByText(/<0>/)).toBeNull();
    fireEvent.change(box, { target: { value: "Every quest pays in {credits} today" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(srv.saved).toHaveLength(1));
    expect((srv.saved[0] as { words: unknown }).words).toEqual(["Every quest pays in <0>", ["credits"], "</0> today"]);
  });

  it("shows a mark around words in the middle as square brackets, and gives the mark back on Save (found on the live village, 7 Dec 2026)", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    await screen.findByText("1 waiting");
    tap(screen.getByTestId("quest"));
    const dialog = await screen.findByRole("dialog", { name: /change these words/i });
    const box = await within(dialog).findByRole("textbox", { name: "Your words" });
    expect(box).toHaveValue("Take a [Quest], do the work");
    expect(within(dialog).getByText(/Keep the brackets around them/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/<0>/)).toBeNull();
    // Brackets that no longer pair up: the box keeps what was typed, a plain refusal, and Save waits.
    fireEvent.change(box, { target: { value: "Take a Quest, do the work now" } });
    expect(box).toHaveValue("Take a Quest, do the work now");
    expect(await within(dialog).findByText("Keep each pair of square brackets around words, as many pairs as there were.")).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "Pick up a [Quest], then do the work" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(srv.saved).toHaveLength(1));
    expect((srv.saved[0] as { words: unknown }).words).toEqual(["Pick up a <0>Quest</0>, then do the work"]);
  });

  it("sends exactly the body of the spec on Save, and the count in the bar goes up", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    await screen.findByText("1 waiting");
    const dialog = await open("link");
    const box = await within(dialog).findByRole("textbox", {
      name: "Your words",
    });
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(box, { target: { value: "Tell us your idea" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(srv.saved).toHaveLength(1));
    expect(srv.saved[0]).toEqual({
      id: "aaa111",
      locale: "en",
      words: ["Tell us your idea"],
      pagePath: "/quests",
    });
    expect(srv.posts[0]!.path).toBe("/api/words-desk/save");
    expect(await screen.findByText("2 waiting")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: /change these words/i })
      ).toBeNull()
    );
  });

  it("saves on Enter in the box, as any one-line box does, and not on Shift+Enter", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    await screen.findByText("1 waiting");
    const dialog = await open("link");
    const box = await within(dialog).findByRole("textbox", { name: "Your words" });
    fireEvent.change(box, { target: { value: "Tell us your idea" } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(srv.saved).toHaveLength(0);
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(srv.saved).toHaveLength(1));
    expect(srv.saved[0]).toMatchObject({ id: "aaa111", words: ["Tell us your idea"] });
  });

  it("shows a refusal from the server as its own sentence, and keeps what was typed", async () => {
    srv.refuse = {
      error: "Someone changed these words a moment ago. Open them again.",
      code: "stale",
    };
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("link");
    const box = await within(dialog).findByRole("textbox", {
      name: "Your words",
    });
    fireEvent.change(box, { target: { value: "Tell us your idea" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText(
        "Someone changed these words a moment ago. Open them again."
      )
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Someone changed these words"
    );
    expect(box).toHaveValue("Tell us your idea");
  });

  it("refuses in plain words, before sending, a sentence that loses a fixed part", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    tap(screen.getByTestId("hello"));
    const dialog = await screen.findByRole("dialog", {
      name: /change these words/i,
    });
    const box = await within(dialog).findByRole("textbox", {
      name: "Your words",
    });
    fireEvent.change(box, { target: { value: "Hello friend" } });
    expect(
      await within(dialog).findByText(
        "Keep {name} in your words. It fills itself in."
      )
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    expect(srv.posts).toHaveLength(0);
  });

  it("shows two boxes for a plural, each with an example", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("count");
    expect(
      await within(dialog).findByRole("textbox", { name: "When there is one" })
    ).toHaveValue("# report");
    expect(
      within(dialog).getByRole("textbox", { name: "When there are more" })
    ).toHaveValue("# reports");
    expect(within(dialog).getByText("Example: 1 report")).toBeInTheDocument();
    expect(within(dialog).getByText("Example: 5 reports")).toBeInTheDocument();
  });

  it("offers Change all N when the same words are used in more than one place, and saves each", async () => {
    net.index = [
      entry("ddd444", "Back to your page"),
      entry("eee555", "Back to your page"),
    ];
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("link");
    // the link reads "Send your idea" here, so tap the button that reads "Back to your page"
    cleanup();
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    tap(screen.getByRole("button", { name: "Back to your page" }));
    const two = await screen.findByRole("dialog", {
      name: /change these words/i,
    });
    expect(
      await within(two).findByText("These words appear in 2 places here")
    ).toBeInTheDocument();
    expect(
      within(two).getByRole("radio", { name: "Change all 2" })
    ).toBeChecked();
    fireEvent.change(
      await within(two).findByRole("textbox", { name: "Your words" }),
      { target: { value: "Return to your page" } }
    );
    fireEvent.click(within(two).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(srv.saved).toHaveLength(2));
    expect(srv.saved.map(b => (b as { id: string }).id)).toEqual([
      "ddd444",
      "eee555",
    ]);
    void dialog;
  });

  it("changes only one place when asked", async () => {
    net.index = [
      entry("ddd444", "Back to your page"),
      entry("eee555", "Back to your page"),
    ];
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    tap(screen.getByRole("button", { name: "Back to your page" }));
    const dialog = await screen.findByRole("dialog", {
      name: /change these words/i,
    });
    // Each place is named by its message's note; one with no note keeps its number alone.
    expect(await within(dialog).findByRole("radio", { name: "Only place 1" })).toBeInTheDocument();
    fireEvent.click(
      await within(dialog).findByRole("radio", { name: "Only place 2: profile page: the link back home" })
    );
    fireEvent.change(
      await within(dialog).findByRole("textbox", { name: "Your words" }),
      { target: { value: "Return to your page" } }
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(srv.saved).toHaveLength(1));
    expect((srv.saved[0] as { id: string }).id).toBe("eee555");
  });

  it("puts the platform's words back from the editor when a change is live", async () => {
    MESSAGES.aaa111 = message("aaa111", ["Send your idea"], "Send your idea", {
      live: { en: ["Tell us your idea"] },
    });
    srv.desk = freshDesk({ waiting: [], live: [row({ state: "live" })] });
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("link");
    expect(
      await within(dialog).findByText("Tell us your idea")
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Put back the platform's words",
      })
    );
    await waitFor(() => expect(srv.saved).toHaveLength(1));
    expect(srv.saved[0]).toEqual({
      id: "aaa111",
      locale: "en",
      words: null,
      pagePath: "/quests",
    });
    MESSAGES.aaa111 = message("aaa111", ["Send your idea"], "Send your idea");
  });
});

describe("the keyboard path", () => {
  it("walks a ring through the changeable words with Alt+W and opens the editor on Enter", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    fireEvent.keyDown(window, { key: "w", code: "KeyW", altKey: true });
    expect(
      document.querySelector("[data-words-outline='ring']")
    ).not.toBeNull();
    expect(
      await screen.findByText(/Words 1 of \d+: Send your idea/)
    ).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(
      await screen.findByRole("dialog", { name: /change these words/i })
    ).toBeInTheDocument();
  });

  it("Esc closes the editor and focus goes back where it was", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const link = screen.getByTestId("link");
    link.focus();
    await open("link");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: /change these words/i })
      ).toBeNull()
    );
    await waitFor(() => expect(document.activeElement).toBe(link));
  });
});

describe("on a phone", () => {
  it("stands as a bottom sheet that stays inside the screen's width", async () => {
    render(
      <>
        <EditWords />
        <Page />
      </>
    );
    const dialog = await open("link");
    expect(dialog.className).toMatch(/inset-x-0/);
    expect(dialog.className).toMatch(/bottom-0/);
    expect(dialog.getAttribute("style") ?? "").not.toMatch(/width/);
  });
});
