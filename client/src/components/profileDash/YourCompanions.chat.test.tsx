// @vitest-environment jsdom
/**
 * Scarlet's chat (the lead, 7 Dec 2026): opened from the corner, the message box comes first. (Why a message did
 * not send is the Technical Operations role's, by the lead's word, 8 Dec 2026.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const gameFetch = vi.fn();
vi.mock("@/lib/gameApi", () => ({ gameFetch: (...a: unknown[]) => gameFetch(...a) }));

import YourCompanions from "./YourCompanions";

const SCARLET = {
  id: "c1", scope: "personal", scopeId: "", provider: "village", engine: "the village guide", engineConnected: true, chatEngine: "the village guide",
  outsideEngine: "", name: "Scarlet", scopeLine: "Your companion", look: { source: "nature", art: "scarlet-macaw" }, lookUrl: null, persona: null,
  dailyCap: 3, status: "active", sortOrder: 0, questions: [], drafts: [], heldCount: 0, doneThisWeek: [],
};
const PAYLOAD = { companions: [SCARLET], ceiling: 3, today: "2026-12-08", consent: { disclosure: { provider: "village", operator: "x", source: "village", sentence: "Your words go to the village's model." }, given: true } };
const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

let chatPost: () => Promise<Response>;
beforeEach(() => {
  gameFetch.mockReset();
  chatPost = () => json(200, { messages: [] });
  gameFetch.mockImplementation((url: string, init?: RequestInit) => {
    if (url === "/api/me/companions") return json(200, PAYLOAD);
    if (url.endsWith("/chat") && init?.method === "POST") return chatPost();
    if (url.endsWith("/chat")) return json(200, { messages: [] });
    return json(404, {});
  });
});
afterEach(() => cleanup());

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
});
