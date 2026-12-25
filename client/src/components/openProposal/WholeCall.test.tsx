// @vitest-environment jsdom
/**
 * NOBODY LOSES THE END OF A CONVERSATION AGAIN WITHOUT BEING TOLD (the lead, 23 Dec 2026). Both boxes a team writes in,
 * through the hosts that draw them: a conversation's notes and a card's comments. Every call here is invented
 * (shared/wholeCall.fixture.ts).
 *
 * `user.paste` is used on purpose: like a browser, it cuts a paste at `maxLength` and says nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import type { ConversationNotesView, ServedNote } from "@shared/conversationNotes";
import type { GateComment } from "@shared/gateCards";
import { WHOLE_CALL_MAX, servedText } from "@shared/wholeCall";
import { inventedCall, LAST_LINE } from "@shared/wholeCall.fixture";

i18n.load("en", {});
i18n.activate("en");

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const net = { calls: [] as Array<{ path: string; method: string; body: any }>, answer: (_path: string, _method: string): Response | Promise<Response> => json({ success: true }) };
vi.mock("@/lib/gameApi", () => ({
  authToken: () => "t",
  gameFetch: async (path: string, init: RequestInit = {}) => {
    net.calls.push({ path, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
    return net.answer(path, init.method ?? "GET");
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: { id: "u-me" } }) }));

import { GuideClosed } from "./ConversationGuide";
import ConversationNotes from "./ConversationNotes";
import TeamNotes, { type TeamNotesClasses } from "./TeamNotes";

const APP = "/api/governance/applications/op-1";
const CARD = "/api/admin/gate-cards/op-1/comments";
/** Where words wait in this tab while they are not saved (form/useKept.ts), for the conversation and for the card. */
const NOTE_SLOT = "chat-draft:u-me:kept:conversation-note:7";
const COMMENT_SLOT = "chat-draft:u-me:kept:gate-comment:op-1";
const waits = (slot: string): string | null => JSON.parse(window.sessionStorage.getItem(slot) ?? "null");
const leave = (slot: string, words: string) => window.sessionStorage.setItem(slot, JSON.stringify(words));
/** 45 minutes of talk, more than twice what a note held and twenty times what a comment did. */
const CALL = inventedCall(47_000);

const conversation = (notes: ServedNote[] = [], state = "open"): ConversationNotesView => ({ interviewId: 7, label: "Conversation with Operations Role", roleId: "r-ops", final: false, state, notes });
const drawNotes = (c: ConversationNotesView = conversation(), onSaved = () => {}) =>
  render(
    <I18nProvider i18n={i18n}>
      <ConversationNotes base={APP} conversations={[c]} onSaved={onSaved} />
    </I18nProvider>,
  );
const CLS: TeamNotesClasses = { details: "d", summary: "s", body: "b", list: "l", item: "i", line: "n", text: "t", field: "f", button: "u", alert: "a", live: "v" };
const drawCard = (count = 0) =>
  render(
    <I18nProvider i18n={i18n}>
      <TeamNotes cardRef="op-1" first="Rowan" count={count} cls={CLS} />
    </I18nProvider>,
  );

/** A file's words, as a browser reads them back. */
const wordsOf = (file: File) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(file);
  });

const user = userEvent.setup();
const noteBox = () => screen.getByLabelText("Write a note") as HTMLTextAreaElement;
const commentBox = () => document.querySelector("textarea[data-gate-comment-box]") as HTMLTextAreaElement;
const paste = async (box: HTMLTextAreaElement, words: string) => {
  await user.click(box);
  await user.paste(words);
};
const openForm = () => fireEvent.click(screen.getByRole("button", { name: "Add a note or file" }));
const turnCard = async (open: boolean) => {
  const details = document.querySelector("details[data-gate-comments]") as HTMLDetailsElement;
  await act(async () => {
    details.open = open;
    fireEvent(details, new Event("toggle"));
  });
};
const openCard = () => turnCard(true);
const foldCard = () => turnCard(false);

beforeEach(() => {
  net.calls.length = 0;
  net.answer = () => json({ success: true });
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a conversation's note holds a whole call", () => {
  it("a paste of 45 minutes stays whole in the box and is saved whole, the end included", async () => {
    const onSaved = vi.fn();
    drawNotes(conversation(), onSaved);
    openForm();
    await paste(noteBox(), CALL);
    expect(noteBox().value === CALL, "every character is in the box").toBe(true);
    // Its length, said quietly, in words and minutes.
    expect(screen.getByText(/^About [\d,]+ words, some 45 minutes of talk\.$/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save the note" }));
    expect(await screen.findByText("Saved. The other interviewers have a notice.")).toBeTruthy();
    const sent = net.calls.find((c) => c.method === "POST")!;
    expect(sent.path).toBe(`${APP}/interviews/7/notes`);
    expect(sent.body.body === CALL, "every character is sent").toBe(true);
    expect(sent.body.body.endsWith(LAST_LINE.en)).toBe(true);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(noteBox().value).toBe("");
    // The answer has the focus the button lost, so a keyboard goes on from what was said.
    expect(document.activeElement?.textContent).toBe("Saved. The other interviewers have a notice.");
  });

  it("a short note shows no count, and no box carries a limit a browser would cut at", async () => {
    drawNotes();
    openForm();
    await paste(noteBox(), "Warm and clear about the books.");
    expect(screen.queryByText(/of talk|Too long/)).toBeNull();
    expect(noteBox().hasAttribute("maxlength")).toBe(false);
  });

  it("past the limit keeps every word, says how far over it is, holds the save, and keeps the whole as a file in one press", async () => {
    const files: FormData[] = [];
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
      if (path === `${APP}/interviews/7/notes`) files.push(init.body as FormData);
      return json({ success: true });
    });
    drawNotes();
    openForm();
    const three = inventedCall(WHOLE_CALL_MAX + 12_400);
    await paste(noteBox(), three);
    expect(noteBox().value === three, "nothing is cut").toBe(true);
    const why = screen.getByText(/^Too long to save, by/);
    expect(why.textContent).toBe("Too long to save, by 12,400 characters. Every word is still here. Keep it whole as a transcript file, or put the rest in a second note.");
    const save = screen.getByRole("button", { name: "Save the note" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    // The reason belongs to the button and to the box, for somebody who cannot see that they stand together.
    expect([save.getAttribute("aria-describedby"), noteBox().getAttribute("aria-describedby")]).toEqual([why.id, why.id]);
    fireEvent.click(screen.getByRole("button", { name: "Keep it as a transcript file" }));
    expect(await screen.findByText("Kept whole, as a transcript file. The other interviewers have a notice.")).toBeTruthy();
    expect(files[0]!.get("kind")).toBe("transcript");
    const file = files[0]!.get("file") as File;
    expect(file.name).toMatch(/^transcript-\d{4}-\d{2}-\d{2}\.txt$/);
    expect((await wordsOf(file)) === three, "the file is every word").toBe(true);
    expect(noteBox().value).toBe("");
  });

  it("a save that fails keeps every word, a reload opens on them, and only a yes takes them away", async () => {
    net.answer = () => Promise.reject(new TypeError("Failed to fetch"));
    drawNotes();
    openForm();
    await paste(noteBox(), CALL);
    fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This did not save. Every word is still in the box. Try again.");
    expect(noteBox().value === CALL).toBe(true);
    // The page is loaded again: the form opens by itself on what was written, and says it is not saved.
    cleanup();
    drawNotes();
    expect(noteBox().value === CALL, "every word is back").toBe(true);
    expect(screen.getByText("These are your words from before. They are not saved yet.")).toBeTruthy();
    // A refusal is no yes either.
    net.answer = () => json({ error: "server" }, 500);
    fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
    await screen.findByRole("alert");
    expect(waits(NOTE_SLOT) === CALL).toBe(true);
    net.answer = () => json({ success: true });
    fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
    await waitFor(() => expect(noteBox().value).toBe(""));
    expect(waits(NOTE_SLOT)).toBeNull();
    cleanup();
    drawNotes();
    expect(screen.getByRole("button", { name: "Add a note or file" })).toBeTruthy();
  });

  it("opens on kept words even in a conversation that is folded away", () => {
    leave(NOTE_SLOT, "Half a thought.");
    drawNotes(conversation([], "scored"));
    expect((document.querySelector("[data-conversation-fold]") as HTMLDetailsElement).open).toBe(true);
    expect(noteBox().value).toBe("Half a thought.");
  });

  it("says when the sign-in ran out, because a new sign-in clears what the tab kept", async () => {
    net.answer = () => json({ error: "auth_required" }, 401);
    drawNotes();
    openForm();
    await paste(noteBox(), CALL);
    fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
    expect((await screen.findByRole("alert")).textContent).toBe("You are signed out, so this did not save. Copy your words first, then sign in again and paste them.");
    expect(noteBox().value === CALL).toBe(true);
  });

  it("says when the browser has no room for a copy, keeps the words in the box, and leaves no half of them behind", async () => {
    drawNotes();
    openForm();
    await paste(noteBox(), "The first lines.");
    expect(waits(NOTE_SLOT)).toBe("The first lines.");
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await user.paste(CALL);
    const whole = `The first lines.${CALL}`;
    expect(noteBox().value === whole).toBe(true);
    expect(screen.getByText("This browser cannot keep a copy while you write. Save before you close or reload this page.")).toBeTruthy();
    // The shorter copy that did fit is gone: after a reload it would pass for the whole.
    expect(waits(NOTE_SLOT)).toBeNull();
    // Closing the form does not drop the words either, and says that they wait.
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("Your note here is not saved yet.")).toBeTruthy();
    openForm();
    expect(noteBox().value === whole).toBe(true);
    full.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
    await waitFor(() => expect(noteBox().value).toBe(""));
    expect(net.calls.at(-1)!.body.body === whole).toBe(true);
  });

  it("the browser asks before the tab closes on a long unsaved text, and only then", async () => {
    const asks = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    drawNotes();
    openForm();
    await paste(noteBox(), "A short thought.");
    expect(asks()).toBe(false);
    await user.paste(CALL);
    expect(asks()).toBe(true);
    // The form closed, the words still wait in this tab.
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(asks()).toBe(true);
    // Read again after a reload, before anybody opens a box: on a card, they are only said to wait.
    cleanup();
    leave(COMMENT_SLOT, CALL);
    drawCard();
    expect(commentBox()).toBeNull();
    expect(asks()).toBe(true);
    cleanup();
    window.sessionStorage.removeItem(COMMENT_SLOT);
    drawNotes();
    expect(noteBox().value.endsWith(LAST_LINE.en)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    openForm();
    fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
    await waitFor(() => expect(noteBox().value).toBe(""));
    // It lets go of the tab in the moment after the box empties.
    await waitFor(() => expect(asks()).toBe(false));
  });

  it("keeps what is written while it saves: only what was sent leaves the box", async () => {
    let yes: (r: Response) => void = () => {};
    net.answer = () => new Promise<Response>((resolve) => (yes = resolve));
    drawNotes();
    openForm();
    await paste(noteBox(), CALL);
    fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
    expect(screen.getByRole("button", { name: "Saving…" })).toHaveProperty("disabled", true);
    fireEvent.change(noteBox(), { target: { value: `${CALL}\n\nOne more thing.` } });
    await act(async () => yes(json({ success: true })));
    await waitFor(() => expect(noteBox().value).toBe("One more thing."));
    expect(waits(NOTE_SLOT)).toBe("One more thing.");
  });
});

describe("once the application is decided", () => {
  const panel = (closed: boolean, c: ConversationNotesView) => (
    <I18nProvider i18n={i18n}>
      <GuideClosed.Provider value={closed}>
        <ConversationNotes base={APP} conversations={[c, { ...c, interviewId: 8, label: "Conversation with Community Role", notes: [] }]} guide={{ items: [{ key: "q1", question: "How was the week?" }], notes: [] } as any} onSaved={() => {}} />
      </GuideClosed.Provider>
    </I18nProvider>
  );
  const mine: ServedNote = { id: 41, kind: "text", author: "Mara", on: "2026-12-20", mine: true, body: "Warm and clear about the books." } as ServedNote;
  const STAYS = "This proposal is decided. Its notes stay for the people who decided it.";

  it("offers no box, no file and no call date, says once that the notes stay, and still takes your own note off", () => {
    const page = render(panel(false, { ...conversation([mine]), mayBook: true }));
    // CONTROL: undecided, the same panel offers all of it.
    expect(screen.getAllByRole("button", { name: "Add a note or file" })).toHaveLength(2);
    expect(document.querySelectorAll("[data-booked-open]")).toHaveLength(2);
    expect(document.querySelector("[data-conversation-guide]")).toBeTruthy();
    expect(screen.queryByText(STAYS)).toBeNull();
    page.rerender(panel(true, { ...conversation([mine]), mayBook: true }));
    expect(screen.queryByRole("button", { name: "Add a note or file" })).toBeNull();
    expect(document.querySelector("[data-booked-open]")).toBeNull();
    // The guide's questions fold open to nothing when nobody answered one, so they are not drawn.
    expect(document.querySelector("[data-conversation-guide]")).toBeNull();
    expect(screen.getAllByText(STAYS)).toHaveLength(1);
    expect(screen.getByText("Warm and clear about the books.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take it off" })).toBeTruthy();
    expect(screen.getByText("No notes were written.")).toBeTruthy();
  });

  it("words that wait unsaved keep their box to copy, with the reason and no save, and the box goes when they do", async () => {
    const page = render(panel(false, conversation()));
    fireEvent.click(screen.getAllByRole("button", { name: "Add a note or file" })[0]!);
    await paste(noteBox(), CALL);
    const box = noteBox();
    page.rerender(panel(true, conversation()));
    // The same box, so somebody writing as the decision arrives loses neither a word nor their place.
    const still = screen.getByLabelText("Your note, not saved") as HTMLTextAreaElement;
    expect(still).toBe(box);
    expect(still.value === CALL, "every word is there to copy").toBe(true);
    expect(document.activeElement).toBe(still);
    expect(screen.getByText("This proposal has been decided, so it takes no new notes. Your words are still in the box, to copy.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save the note" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add the file" })).toBeNull();
    // Emptied, there is nothing left to keep: the box goes with the next draw.
    fireEvent.change(still, { target: { value: "" } });
    page.rerender(panel(true, conversation()));
    expect(screen.queryByLabelText("Your note, not saved")).toBeNull();
    expect(net.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("after a reload the words are still there to copy", () => {
    leave(NOTE_SLOT, CALL);
    render(panel(true, conversation([], "waiting")));
    expect((screen.getByLabelText("Your note, not saved") as HTMLTextAreaElement).value === CALL).toBe(true);
    expect((document.querySelector("details[data-conversation-fold]") as HTMLDetailsElement).open).toBe(true);
  });
});

describe("a long note is read back in place", () => {
  const LINE = "Note, Iva, November 27, 2026";
  const long = (text: string): ServedNote => ({ id: 3, kind: "text", ...servedText(text, text.length, `${APP}/conversation-notes/3/text`), fileName: null, fileHref: null, author: "Iva", on: "2026-11-27", mine: true });

  it("shows its first lines, who, the day and how long; one press opens every word, and it folds from its foot", async () => {
    net.answer = () => json({ body: CALL });
    drawNotes(conversation([long(CALL)]));
    const row = document.querySelector("[data-conversation-note]") as HTMLElement;
    const words = row.querySelector('p[tabindex="-1"]') as HTMLElement;
    expect(row.textContent).toContain("Note · Iva · November 27, 2026 · about 45 minutes of talk");
    expect(row.textContent).toContain("Speaker 1: Thanks for making the time today.");
    expect(row.textContent).not.toContain(LAST_LINE.en);
    // Nothing is fetched until somebody asks.
    expect(net.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: `Read the rest: ${LINE}` }));
    // Every word is in the page itself, so a search in the page finds it and a copy takes it: not one character differs.
    await waitFor(() => expect(words.textContent === CALL).toBe(true));
    expect(net.calls.map((c) => [c.method, c.path])).toEqual([["GET", `${APP}/conversation-notes/3/text`]]);
    expect(Array.from(new Set(Array.from(words.querySelectorAll("b"), (b) => b.textContent)))).toEqual(["Speaker 1:", "Speaker 2:"]);
    await waitFor(() => expect(document.activeElement).toBe(words));
    // It folds from its foot, and the eye and the focus come back to its first lines.
    (document.activeElement as HTMLElement).blur();
    const [head, foot] = screen.getAllByRole("button", { name: "Show less" }) as [HTMLElement, HTMLElement];
    expect(words.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(words.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(foot);
    expect(row.textContent).not.toContain(LAST_LINE.en);
    await waitFor(() => expect(document.activeElement).toBe(words));
    // Opened again, it is there at once, and it folds from its head as well.
    fireEvent.click(screen.getByRole("button", { name: `Read the rest: ${LINE}` }));
    await waitFor(() => expect(words.textContent === CALL).toBe(true));
    expect(net.calls).toHaveLength(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Show less" })[0]!);
    expect(row.textContent).not.toContain(LAST_LINE.en);
  });

  it("draws a name stronger only when it speaks twice, so a heading said once stays plain", async () => {
    const text = `Budget: 500 a season\nAna: Shall we begin?\nBo: Yes.\nAna: Good.\nBo: ${"Then we begin with the water. ".repeat(120)}`;
    net.answer = () => json({ body: text });
    drawNotes(conversation([long(text)]));
    fireEvent.click(screen.getByRole("button", { name: `Read the rest: ${LINE}` }));
    await waitFor(() => expect(Array.from(document.querySelectorAll("b"), (b) => b.textContent)).toEqual(["Ana:", "Bo:", "Ana:", "Bo:"]));
  });

  it("says when the rest did not come, and opens on the next try", async () => {
    net.answer = () => json({ error: "not_found" }, 404);
    drawNotes(conversation([long(CALL)]));
    const opener = screen.getByRole("button", { name: `Read the rest: ${LINE}` });
    fireEvent.click(opener);
    expect((await screen.findByRole("alert")).textContent).toBe("The rest did not open. Try again.");
    expect(document.body.textContent).not.toContain(LAST_LINE.en);
    net.answer = () => json({ body: CALL });
    fireEvent.click(opener);
    await waitFor(() => expect(document.body.textContent).toContain(LAST_LINE.en));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("copies every word in one press, and says so only when the browser did", async () => {
    net.answer = () => json({ body: CALL });
    drawNotes(conversation([long(CALL)]));
    fireEvent.click(screen.getByRole("button", { name: `Read the rest: ${LINE}` }));
    const copy = await screen.findByRole("button", { name: "Copy it all" });
    const write = vi.fn(async (_words: string) => {});
    vi.stubGlobal("navigator", { ...window.navigator, clipboard: { writeText: write } });
    fireEvent.click(copy);
    expect(await screen.findByText("Copied.")).toBeTruthy();
    expect(write.mock.calls[0]![0] === CALL).toBe(true);
    write.mockRejectedValueOnce(new Error("denied"));
    fireEvent.click(copy);
    expect(await screen.findByText("Your browser did not copy it. Select the words and copy them by hand.")).toBeTruthy();
    expect(screen.queryByText("Copied.")).toBeNull();
  });

  it("draws a short note whole, with nothing to press", () => {
    drawNotes(conversation([{ ...long("Warm and clear."), mine: false }]));
    expect(screen.getByText("Warm and clear.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Read the rest/ })).toBeNull();
  });
});

describe("a comment on a card holds a whole call", () => {
  const comment = (over: Partial<GateComment>): GateComment => ({ id: 5, by: "Bea", body: "Short.", at: "2026-12-20T18:00:00.000Z", mine: true, stage: "review", ...over });
  const served = (comments: GateComment[]) => (path: string, method: string) => (method === "GET" && path === CARD ? json({ comments }) : json({ success: true, id: 9 }));

  it("a paste of 45 minutes is kept whole and saved whole; past the limit it says so and offers a second comment", async () => {
    net.answer = served([]);
    drawCard();
    await openCard();
    await paste(commentBox(), CALL);
    expect(commentBox().value === CALL).toBe(true);
    fireEvent.click(document.querySelector("[data-gate-comment-add]") as HTMLElement);
    expect(await screen.findByText("Saved.")).toBeTruthy();
    const sent = net.calls.find((c) => c.method === "POST")!;
    expect([sent.path, sent.body.body === CALL]).toEqual([CARD, true]);
    expect(commentBox().value).toBe("");
    fireEvent.change(commentBox(), { target: { value: inventedCall(WHOLE_CALL_MAX + 1) } });
    expect(screen.getByText(/^Too long to save, by/).textContent).toBe("Too long to save, by 1 character. Every word is still here. Put the rest in a second comment.");
    expect((document.querySelector("[data-gate-comment-add]") as HTMLButtonElement).disabled).toBe(true);
    // A card takes no files, so it offers none.
    expect(screen.queryByRole("button", { name: "Keep it as a transcript file" })).toBeNull();
  });

  it("folds a long one to its opening with who, the step, the day and its length, and opens it in place", async () => {
    const door = `${CARD}/5`;
    net.answer = (path) => (path === door ? json({ body: CALL }) : json({ comments: [comment(servedText(CALL, CALL.length, door)), comment({ id: 6 })] }));
    drawCard(2);
    await openCard();
    const [long, short] = await waitFor(() => {
      const rows = Array.from(document.querySelectorAll("[data-gate-comment]")) as HTMLElement[];
      expect(rows).toHaveLength(2);
      return rows as [HTMLElement, HTMLElement];
    });
    expect(long.textContent).toMatch(/^Bea, at Our review · December \d+, 2026 · about 45 minutes of talkSpeaker 1: Thanks/);
    expect(short.textContent).toMatch(/^Bea, at Our reviewShort\./);
    fireEvent.click(within(long).getByRole("button", { name: /^Read the rest: Bea, at Our review/ }));
    await waitFor(() => expect(long.querySelector('p[tabindex="-1"]')?.textContent === CALL).toBe(true));
  });

  it("a folded card says that your words wait there, and opens on them", async () => {
    leave(COMMENT_SLOT, CALL);
    net.answer = served([]);
    drawCard(2);
    const summary = document.querySelector("[data-gate-comments-open]") as HTMLElement;
    expect(summary.textContent).toBe("Comments (2) · your draft");
    await openCard();
    expect(summary.textContent).toBe("Comments (2)");
    expect(commentBox().value === CALL).toBe(true);
    fireEvent.click(document.querySelector("[data-gate-comment-add]") as HTMLElement);
    await waitFor(() => expect(waits(COMMENT_SLOT)).toBeNull());
  });

  it("a fold keeps the words even where the browser has no room for a copy, and says that they wait", async () => {
    net.answer = served([]);
    drawCard(2);
    await openCard();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await paste(commentBox(), CALL);
    expect(waits(COMMENT_SLOT)).toBeNull();
    await foldCard();
    expect(document.querySelector("[data-gate-comments-open]")?.textContent).toBe("Comments (2) · your draft");
    expect(commentBox().value === CALL).toBe(true);
  });

  it("a card that stands twice on a board never says that words wait once they were saved from the other", async () => {
    net.answer = served([]);
    const twice = () => (
      <I18nProvider i18n={i18n}>
        <TeamNotes cardRef="op-1" first="Rowan" count={0} cls={CLS} />
        <TeamNotes cardRef="op-1" first="Rowan" count={0} cls={CLS} />
      </I18nProvider>
    );
    const board = render(twice());
    const other = () => document.querySelectorAll("[data-gate-comments-open]")[1]!.textContent;
    await openCard();
    await paste(commentBox(), CALL);
    board.rerender(twice());
    expect(other()).toBe("Comment · your draft");
    fireEvent.click(document.querySelector("[data-gate-comment-add]") as HTMLElement);
    expect(await screen.findByText("Saved.")).toBeTruthy();
    board.rerender(twice());
    expect(other()).toBe("Comment");
  });

  it("asks once before a comment goes, and says when it did not", async () => {
    net.answer = (path, method) => (method === "DELETE" ? json({ error: "server" }, 500) : json({ comments: [comment({})] }));
    drawCard(1);
    await openCard();
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(net.calls.filter((c) => c.method === "DELETE")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, take it off" }));
    expect(await screen.findByText("The comment was not removed. Try again.")).toBeTruthy();
    expect(net.calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual([`${CARD}/5`]);
  });
});
