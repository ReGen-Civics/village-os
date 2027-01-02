// @vitest-environment jsdom
/**
 * Scarlet's chat (the lead, 7 Dec 2026): opened from the corner, the message box comes first; and a message that
 * did not send says why and keeps the words, never a bare "That did not send.".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const gameFetch = vi.fn();
vi.mock("@/lib/gameApi", () => ({ gameFetch: (...a: unknown[]) => gameFetch(...a) }));

import YourCompanions, { chatFailure } from "./YourCompanions";

const SCARLET = {
  id: "c1", scope: "personal", scopeId: "", provider: "village", engine: "the village guide", engineConnected: true, chatEngine: "the village guide",
  outsideEngine: "", name: "Scarlet", scopeLine: "Your companion", look: { source: "nature", art: "scarlet-macaw" }, lookUrl: null, persona: null,
  dailyCap: 3, status: "active", sortOrder: 0, questions: [], drafts: [], heldCount: 0, doneThisWeek: [],
};
const PAYLOAD = { companions: [SCARLET], ceiling: 3, today: "2026-12-08", consent: { disclosure: { provider: "village", operator: "x", source: "village", sentence: "Your words go to the village's model." }, given: true } };
const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

let chatPost: () => Promise<Response>;
let companions: object[];
beforeEach(() => {
  gameFetch.mockReset();
  companions = [SCARLET];
  chatPost = () => json(200, { messages: [] });
  gameFetch.mockImplementation((url: string, init?: RequestInit) => {
    if (url === "/api/me/companions") return json(200, { ...PAYLOAD, companions });
    if (url.endsWith("/chat") && init?.method === "POST") return chatPost();
    if (url.endsWith("/chat")) return json(200, { messages: [] });
    return json(404, {});
  });
});
afterEach(() => cleanup());

async function sendWords(words: string) {
  const box = await screen.findByRole("textbox");
  fireEvent.change(box, { target: { value: words } });
  fireEvent.click(screen.getByRole("button", { name: /^Send/ }));
  return box as HTMLTextAreaElement;
}

/** The line was written for Scarlet and drawn for every companion, so a role's companion called itself the Village Guide (27 Nov 2026). */
describe("what a companion says it is", () => {
  it.each([
    ["personal", "Scarlet", "Scarlet is your Village Guide"],
    ["role", "Heron", "Heron helps you with this role."],
    ["quest", "Tern", "Tern helps you with this work."],
    ["project", "Wren", "Wren helps you with this work."],
  ])("%s: %s", async (scope, name, line) => {
    companions = [{ ...SCARLET, id: `c-${scope}`, scope, name }];
    render(<YourCompanions chatFirst />);
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.queryAllByText(/is your Village Guide/)).toHaveLength(scope === "personal" ? 1 : 0);
  });
});

describe("Scarlet's chat", () => {
  it("comes first when opened from the corner, above the companions and their cards", async () => {
    render(<YourCompanions chatFirst />);
    const talk = await screen.findByRole("heading", { name: "Talk to Scarlet" });
    const kicker = screen.getByText(/Your companions · 1/);
    expect(talk.compareDocumentPosition(kicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "Talk to Scarlet" })).toHaveLength(1);
  });

  it("stays below the cards on the profile itself", async () => {
    render(<YourCompanions />);
    const talk = await screen.findByRole("heading", { name: "Talk to Scarlet" });
    const kicker = screen.getByText(/Your companions · 1/);
    expect(kicker.compareDocumentPosition(talk) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says the village took too long when no answer came back, and keeps the words", async () => {
    chatPost = () => Promise.resolve(new Response("<html>Gateway Timeout</html>", { status: 504 }));
    render(<YourCompanions chatFirst />);
    const box = await sendWords("where do I find the key for my agents?");
    expect(await screen.findByText("Scarlet took too long to answer. Your words are still here: send again, or ask something shorter.")).toBeTruthy();
    expect(box.value).toBe("where do I find the key for my agents?");
  });

  it("says the connection dropped when the request never arrived", async () => {
    chatPost = () => Promise.reject(new TypeError("Failed to fetch"));
    render(<YourCompanions chatFirst />);
    await sendWords("hello");
    expect(await screen.findByText(/The village could not be reached/)).toBeTruthy();
  });

  it("shows the server's own sentence when it sent one", async () => {
    chatPost = () => json(409, { error: "the village guide has no key in this village yet, so companions cannot talk in their own words." });
    render(<YourCompanions chatFirst />);
    await sendWords("hello");
    await waitFor(() => expect(screen.getAllByText(/has no key in this village yet/).length).toBeGreaterThan(0));
  });
});

describe("chatFailure", () => {
  it("names each way a message can fail", () => {
    expect(chatFailure({ status: 503, json: { error: "assistant-unavailable" } })).toEqual({ kind: "budget" });
    expect(chatFailure({ status: 502, json: { error: "assistant-error" } })).toEqual({ kind: "model" });
    expect(chatFailure({ status: 429, json: { error: "That is a lot of chat for one hour." } })).toEqual({ kind: "said", said: "That is a lot of chat for one hour." });
    expect(chatFailure({ status: 0, json: null })).toEqual({ kind: "offline" });
    expect(chatFailure({ status: 504, json: null })).toEqual({ kind: "slow" });
    expect(chatFailure({ status: 401, json: null })).toEqual({ kind: "signedOut" });
    expect(chatFailure({ status: 500, json: null })).toEqual({ kind: "other", status: 500 });
  });
});
