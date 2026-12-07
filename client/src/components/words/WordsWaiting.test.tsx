// @vitest-environment jsdom
/**
 * WORDS WAITING (docs/EDIT_WORDS_SPEC.md 2.4): the list as the Greenhouse's view and as the bar's sheet. Undo, Yes on a
 * drafted row, Publish now for a founder only, Put back, Dismiss, and the page of each change.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const net = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/gameApi", () => ({ gameFetch: (...a: unknown[]) => net.fetch(...a), authToken: () => "t1" }));

import WordsWaiting, { WithParts } from "./WordsWaiting";
import { forgetHolder, loadMyWords } from "@/i18n/holderWords";
import { forgetCapabilities } from "@/lib/myCapabilities";
import type { WordsDesk, WordsRow } from "./wordsApi";

const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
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

let desk: WordsDesk;
const posts: Array<{ path: string; body: unknown }> = [];

beforeEach(async () => {
  forgetHolder();
  forgetCapabilities();
  posts.length = 0;
  desk = { on: true, canPublishNow: false, publishHour: 4, timezone: "America/Costa_Rica", nextPublishAt: new Date().toISOString(), waiting: [], live: [], lost: [], history: [], mine: { en: {}, es: {} } };
  net.fetch.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    if (init?.method === "POST") {
      const body = JSON.parse(init.body ?? "{}");
      posts.push({ path, body });
      if (path.endsWith("/undo")) desk = { ...desk, waiting: desk.waiting.filter((r) => r.id !== body.changeId) };
      if (path.endsWith("/yes")) desk = { ...desk, waiting: desk.waiting.map((r) => (r.id === body.changeId ? { ...r, drafted: false } : r)) };
      if (path.endsWith("/dismiss")) desk = { ...desk, lost: desk.lost.filter((r) => r.id !== body.changeId) };
      if (path.endsWith("/publish")) return answer(200, { published: 2 });
      return answer(200, {});
    }
    if (path === "/api/me/capabilities") return answer(200, { capabilities: ["story.tell"] });
    if (path === "/api/words-desk") return answer(200, desk);
    return answer(404, {});
  });
});
afterEach(() => cleanup());

/** The list, drawn after the holder's desk was read as the test has set it up. */
const view = async () => {
  await loadMyWords();
  return render(<WordsWaiting variant="view" />);
};
const tab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));

describe("the list as a view", () => {
  it("says when the words go live, in the village's hour, and says today when the next publish is today", async () => {
    desk.timezone = "UTC";
    desk.waiting = [row({})];
    desk.nextPublishAt = new Date().toISOString();
    await view();
    expect(await screen.findByText("These go live for everyone today at 04:00")).toBeInTheDocument();
  });

  it("says tomorrow when today's publish hour has passed, so a change made now waits a day and the sentence says so", async () => {
    desk.timezone = "UTC";
    desk.waiting = [row({})];
    desk.nextPublishAt = new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString();
    await view();
    expect(await screen.findByText("These go live for everyone tomorrow at 04:00")).toBeInTheDocument();
  });

  it("names no day when the server named no time, and never claims one", async () => {
    desk.waiting = [row({})];
    desk.nextPublishAt = "" as unknown as string;
    await view();
    expect(await screen.findByText("These go live for everyone at 04:00")).toBeInTheDocument();
  });

  it("says nothing about going live, and offers no Publish now, while nothing waits", async () => {
    desk = { ...desk, canPublishNow: true, timezone: "UTC", nextPublishAt: new Date().toISOString(), live: [row({ id: "uw-9", state: "live" })] };
    await view();
    await screen.findByRole("tab", { name: /^Live/ });
    expect(screen.queryByText(/These go live for everyone/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Publish now" })).toBeNull();
  });

  it("shows each waiting change with its page, both wordings, who and when, and Undo withdraws it", async () => {
    desk.waiting = [row({})];
    await view();
    const li = await screen.findByText("Tell us your idea");
    const item = li.closest("li")!;
    expect(within(item).getByText("/quests")).toBeInTheDocument();
    expect(within(item).getByText("Send your idea")).toBeInTheDocument();
    expect(within(item).getByText(/Ana Ruiz/)).toBeInTheDocument();
    fireEvent.click(within(item).getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(posts).toEqual([{ path: "/api/words-desk/undo", body: { changeId: "uw-1-aaaaaaaa" } }]));
    expect(await screen.findByText("Nothing is waiting.")).toBeInTheDocument();
  });

  it("names a former member, and says Spanish keeps its old words when no draft came", async () => {
    desk.waiting = [row({ madeBy: null })];
    await view();
    expect(await screen.findByText(/a former member/)).toBeInTheDocument();
    expect(screen.getByText("Spanish keeps its old words.")).toBeInTheDocument();
  });

  it("shows a drafted translation with Yes, and the draft is not counted as live", async () => {
    desk.waiting = [row({ id: "uw-2-bbbbbbbb", locale: "es", drafted: true, wordsText: "Cuentanos tu idea", madeBy: null })];
    await view();
    expect(await screen.findByText("Cuentanos tu idea")).toBeInTheDocument();
    // A draft has no person behind it, and is never put down to "a former member" (found live, 7 Dec 2026).
    expect(screen.getByText(/Drafted from the English change/)).toBeInTheDocument();
    expect(screen.queryByText(/a former member/)).toBeNull();
    expect(screen.getByText("Drafted for you. It does not go live until you say yes.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(posts).toEqual([{ path: "/api/words-desk/yes", body: { changeId: "uw-2-bbbbbbbb" } }]));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Yes" })).toBeNull());
  });

  it("offers Publish now only to a founder", async () => {
    desk.waiting = [row({})];
    const first = await view();
    await screen.findByText("Tell us your idea");
    expect(screen.queryByRole("button", { name: "Publish now" })).toBeNull();
    first.unmount();
    forgetHolder();
    desk = { ...desk, canPublishNow: true };
    await view();
    fireEvent.click(await screen.findByRole("button", { name: "Publish now" }));
    await waitFor(() => expect(posts.at(-1)).toEqual({ path: "/api/words-desk/publish", body: {} }));
    expect(await screen.findByText("Published. 2 now live.")).toBeInTheDocument();
  });

  it("lists what is live with Put back the platform's words, sending the null change", async () => {
    desk.live = [row({ id: "uw-3-cccccccc", state: "live", liveAt: "2026-12-05T10:00:00.000Z" })];
    await view();
    await screen.findByRole("tab", { name: /^Waiting/ });
    tab(/^Live/);
    fireEvent.click(await screen.findByRole("button", { name: "Put back the platform's words" }));
    await waitFor(() => expect(posts[0]).toEqual({ path: "/api/words-desk/save", body: { id: "aaa111", locale: "en", words: null, pagePath: "/quests" } }));
  });

  it("lists what needs a look with the old sentence, the village's words and Dismiss", async () => {
    desk.lost = [row({ id: "uw-4-dddddddd", state: "lost", sourceText: "Old sentence", wordsText: "Village words" })];
    await view();
    await screen.findByRole("tab", { name: /^Waiting/ });
    tab(/^Needs a look/);
    expect(await screen.findByText("Old sentence")).toBeInTheDocument();
    expect(screen.getByText("Village words")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(posts).toEqual([{ path: "/api/words-desk/dismiss", body: { changeId: "uw-4-dddddddd" } }]));
  });

  it("lists the history newest first with what became of each change", async () => {
    desk.history = [row({ id: "h1", state: "live" }), row({ id: "h2", state: "withdrawn", wordsText: "Older words" })];
    await view();
    await screen.findByRole("tab", { name: /^Waiting/ });
    tab(/^History/);
    expect(await screen.findByText("Withdrawn")).toBeInTheDocument();
    expect(screen.getByText("Live", { selector: "p" })).toBeInTheDocument();
  });

  it("says a published put-back brought the platform's words back, and keeps Replaced for one a newer change replaced (found live, 7 Dec 2026)", async () => {
    desk.history = [
      row({ id: "h3", state: "replaced", wordsText: null, liveAt: "2026-12-07T16:06:00.000Z" }),
      row({ id: "h4", state: "replaced", wordsText: null, liveAt: null }),
    ];
    await view();
    await screen.findByRole("tab", { name: /^Waiting/ });
    tab(/^History/);
    expect(await screen.findByText("The platform's words are back")).toBeInTheDocument();
    expect(screen.getByText("Replaced by a newer change")).toBeInTheDocument();
  });

  it("opens the editor on a drafted row, without needing the bar", async () => {
    desk.waiting = [row({ locale: "es", drafted: true, wordsText: "Cuentanos tu idea" })];
    await view();
    await screen.findByText("Cuentanos tu idea");
    net.fetch.mockImplementation(async (path: string) =>
      path.startsWith("/api/words-desk/message/")
        ? answer(200, { id: "aaa111", source: ["Send your idea"], sourceText: "Send your idea", context: "", screens: 1, protected: false, live: {}, waiting: { es: ["Cuentanos tu idea"] } })
        : answer(200, desk),
    );
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    const dialog = await screen.findByRole("dialog", { name: /change these words/i });
    expect(await within(dialog).findByRole("textbox", { name: "Your words" })).toHaveValue("Cuentanos tu idea");
  });
});

describe("words are text", () => {
  it("shows a change that holds markup as the letters it is, never as markup", async () => {
    desk.waiting = [row({ wordsText: "<b>bold</b> <img src=x onerror=alert(1)>" })];
    const { container } = await view();
    expect(await screen.findByText("<b>bold</b> <img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(container.querySelector("b, img")).toBeNull();
  });
});

describe("the list as a sheet", () => {
  it("is a dialog that Esc and the close button leave", async () => {
    const onClose = vi.fn();
    await loadMyWords();
    render(<WordsWaiting variant="sheet" onClose={onClose} />);
    const dialog = await screen.findByRole("dialog", { name: "Words waiting" });
    expect(dialog.className).toMatch(/rounded-t-2xl/);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("a sentence with parts the app fills in, as the list shows it", () => {
  it("reads each part as a small mark with its meaning, and keeps the words around it", () => {
    const { container } = render(<WithParts text="{0} quest{1} shown, {name}" label="a part the app fills in" />);
    expect(container.textContent).toBe("… quest… shown, …");
    expect(screen.getAllByRole("img", { name: "a part the app fills in" })).toHaveLength(3);
  });
  it("leaves a sentence with no parts as it is", () => {
    const { container } = render(<WithParts text="Open the fixes" label="x" />);
    expect(container.textContent).toBe("Open the fixes");
    expect(container.querySelector("[data-words-part]")).toBeNull();
  });
});
