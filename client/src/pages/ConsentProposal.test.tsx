// @vitest-environment jsdom
/**
 * CONSENT BETWEEN MEETINGS, ON THE PAGE (docs/CIRCLE_CONSENT_DESIGN.md).
 * Pinned: the board puts what waits on the reader first and links each row to
 * its page; the proposal page says trial, keeps the human yes and the silence
 * apart, says who was not reached, posts an answer with its reason, and copies
 * one line with the link for a group chat.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import type { ProposalCard, ProposalView } from "@shared/circleConsent";

vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-token" }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u-a" } }) }));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => true, useModules: () => ({ loaded: true }) }));
vi.mock("@/components/modules/ModuleGate", () => ({ default: () => null, SignInDoors: () => null }));
vi.mock("wouter", async (orig) => ({ ...(await orig<typeof import("wouter")>()), useParams: () => ({ id: "cp1" }) }));

import ConsentSection from "@/components/consent/ConsentSection";
import ConsentProposal from "./ConsentProposal";

const tally = { asked: 3, humanYes: 1, advised: 0, objected: 0, callsOpen: 0, silentReached: 1, silentNotReached: 1 };
const card = (over: Partial<ProposalCard>): ProposalCard => ({
  id: "cp1", title: "Fence the orchard", circleName: "Anchor Circle", status: "open", round: 1, closesAt: "2026-12-03T12:00:00.000Z", paused: false,
  clearYes: [], highPriority: false, decidedWords: null, yesCount: 0, silenceCount: 0, trial: true, waitingOnMe: false, isProposer: false, tally, link: "/governance/consent/cp1", ...over,
});

const VIEW: ProposalView = {
  id: "cp1", circle: { id: "c", name: "Anchor Circle" }, proposerRole: "Operations Steward", proposerName: "Pat", isProposer: false, title: "Fence the orchard",
  what: "A fence around the young trees.", why: "Deer.", changes: null, clearYes: ["money"], highPriority: false, round: 1, status: "open", paused: false,
  closesAt: "2026-12-03T12:00:00.000Z", outcome: null, decidedWords: null, yesCount: 0, silenceCount: 0, trial: true, tally,
  myAsk: { userId: "u-a", name: "Ana", role: "Land Keeper", answer: null, comment: null, answeredAt: null, byAgent: false, reached: true, callHeld: false },
  asks: [
    { userId: "u-a", name: "Ana", role: "Land Keeper", answer: null, comment: null, answeredAt: null, byAgent: false, reached: true, callHeld: false },
    { userId: "u-b", name: "Ben", role: "Finance Keeper", answer: "consent", comment: null, answeredAt: "2026-12-01T13:00:00.000Z", byAgent: true, reached: true, callHeld: false },
    { userId: "u-c", name: "Cy", role: "Care Keeper", answer: null, comment: null, answeredAt: null, byAgent: false, reached: false, callHeld: false },
  ],
  timeline: [],
  link: "/governance/consent/cp1",
};

function serve(routes: Record<string, unknown>) {
  const calls: Array<{ url: string; method: string; body: any }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
      const body = method === "GET" ? routes[String(url)] : { answer: "object" };
      return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body ?? { error: "not_found" } };
    }),
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the consent section of Decisions", () => {
  it("puts what waits on the reader first, and links each row to its page", async () => {
    serve({ "/api/consent": { trial: true, proposals: [card({ id: "cp2", title: "Other" }), card({ id: "cp1", waitingOnMe: true })] } });
    render(<Router><ConsentSection /></Router>);
    const mine = await screen.findByTestId("consent-row-cp1");
    expect(mine.getAttribute("href")).toBe("/governance/consent/cp1");
    expect(mine.textContent).toContain("Waiting on you");
    const rows = screen.getAllByTestId(/consent-row-/);
    expect(rows[0].getAttribute("data-testid")).toBe("consent-row-cp1");
    expect(screen.getByTestId("consent-trial").textContent).toContain("nothing here binds yet");
  });
});

describe("one proposal sent for consent", () => {
  it("says trial, keeps the yes apart, says silence never counts for a tagged one, and who was not reached", async () => {
    serve({ "/api/consent/cp1": { proposal: VIEW } });
    render(<Router><ConsentProposal /></Router>);
    await screen.findByText("Fence the orchard");
    expect(screen.getByTestId("consent-trial")).toBeTruthy();
    const t = screen.getByTestId("consent-tally").textContent ?? "";
    expect(t).toContain("Said yes: 1 of 3");
    expect(t).not.toContain("silence");
    expect(screen.getByText(/Silence never counts for it/)).toBeTruthy();
    expect(screen.getByText(/not reached, so silence does not count/)).toBeTruthy();
    expect(screen.getByText(/through their assistant/)).toBeTruthy();
  });

  it("says a high-priority proposal needs at least one person's yes", async () => {
    serve({ "/api/consent/cp1": { proposal: { ...VIEW, clearYes: [], highPriority: true } } });
    render(<Router><ConsentProposal /></Router>);
    await screen.findByText("Fence the orchard");
    expect(screen.getAllByText("High priority").length).toBeGreaterThan(0);
    expect(screen.getByText(/High priority: it needs at least one person's yes/)).toBeTruthy();
  });

  it("shows the silence count apart once it consented", async () => {
    serve({ "/api/consent/cp1": { proposal: { ...VIEW, status: "consented", clearYes: [], myAsk: null, decidedWords: "Trial: Consented on 3 Dec by Anchor Circle: 2 people said yes, 1 person by silence", silenceCount: 1 } } });
    render(<Router><ConsentProposal /></Router>);
    await screen.findByText(/2 people said yes, 1 person by silence/);
    expect(screen.getByTestId("consent-tally").textContent).toContain("Counted by silence: 1");
  });

  it("posts an objection with its reason", async () => {
    const calls = serve({ "/api/consent/cp1": { proposal: VIEW } });
    render(<Router><ConsentProposal /></Router>);
    await screen.findByTestId("consent-answer");
    fireEvent.click(screen.getByRole("radio", { name: /Object/ }));
    fireEvent.change(screen.getByRole("textbox", { name: /Your reason/ }), { target: { value: "Deer jump this height." } });
    fireEvent.click(screen.getByRole("button", { name: "Send my answer" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe("/api/consent/cp1/answer");
    expect(post.body).toEqual({ answer: "object", comment: "Deer jump this height." });
  });

  it("copies one line with the link for a group chat", async () => {
    serve({ "/api/consent/cp1": { proposal: VIEW } });
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(<Router><ConsentProposal /></Router>);
    fireEvent.click(await screen.findByRole("button", { name: /Copy the link/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const line = String((writeText.mock.calls[0] as unknown[])[0]);
    expect(line).toMatch(/^Fence the orchard: consent asked of Anchor Circle by .*\/governance\/consent\/cp1$/);
  });
});
