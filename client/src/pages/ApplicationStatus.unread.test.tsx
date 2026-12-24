// @vitest-environment jsdom
/**
 * THE STATUS PAGE TELLS THE TRUTH (23 Dec 2026):
 *   - only the server's own answer says a link matches nothing, is closed, or needs a sign-in. A dropped line, a silence, a
 *     busy server or a fault of ours says we could not open it just now, that it is safe, and offers to try again;
 *   - the roles at the top and "Read the role again" open the roles they proposed for;
 *   - "open doors to meet us" is said only beside such a door;
 *   - once every change we made is answered, nothing asks for an answer again;
 *   - somebody who comes back from booking in another tab finds the page already knows, and nothing they typed is lost.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { wordsIn } from "@shared/applicantWords";

const seen = vi.hoisted(() => ({ ref: "op-0123456789abcdef0123", eventsOn: true, signedIn: false }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/modules/ModuleProvider", () => ({ useModuleOn: (id: string) => (id === "events" ? seen.eventsOn : true) }));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));
vi.mock("wouter", async (orig) => ({ ...(await orig<typeof import("wouter")>()), useParams: () => ({ ref: seen.ref }) }));
vi.mock("@/components/openProposal/FacesAsk", () => ({ default: () => null }));

/** What the page's reads of the proposal and its posts answer, in order; the last read stands for any after it. */
let reads: string[] = [];
const net = vi.hoisted(() => ({ read: [] as Array<(signal?: AbortSignal | null) => Promise<Response>>, post: null as null | ((url: string) => Promise<Response>) }));
vi.mock("@/lib/gameApi", () => ({
  authToken: () => (seen.signedIn ? "t" : null),
  gameFetch: (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return net.post!(url);
    // The page's other reads (the paths' own words) are not what is counted here.
    if (!/^\/api\/(application-status|governance\/applications)\//.test(url)) return Promise.resolve(new Response("{}", { status: 404 }));
    reads.push(url);
    return net.read[Math.min(reads.length, net.read.length) - 1](init?.signal);
  },
}));

import ApplicationStatus from "./ApplicationStatus";

const W = wordsIn("en").status;
const STATUS = {
  step: "review",
  stepWords: "Our review",
  actsNext: "We read your proposal.",
  by: null,
  roles: ["Finance Steward"],
  roleIds: ["role-finance"],
  path: [{ label: "Received", state: "done" }, { label: "Our review", state: "now" }],
  booking: null,
  mode: "block",
  outcome: null,
  replyMoons: 1,
  referencesGiven: 1,
  reviewFirst: true,
};
const says = (status: number, body: unknown = {}) => async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const opens = (over: Record<string, unknown> = {}) => says(200, { status: { ...STATUS, ...over } });
const dropped = async () => Promise.reject(new TypeError("Failed to fetch"));

beforeEach(() => {
  reads = [];
  seen.ref = "op-0123456789abcdef0123";
  seen.eventsOn = true;
  seen.signedIn = false;
  window.history.pushState({}, "", `/application-status/${seen.ref}?token=abc`);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.pushState({}, "", "/");
});

describe("when the page cannot be read", () => {
  it.each([
    ["the line drops", dropped],
    ["the server answers with a fault", says(500)],
    ["a gateway answers with a page of its own", async () => new Response("<h1>Bad gateway</h1>", { status: 502 })],
    ["the connection asked too often", says(429, { error: "too_many" })],
  ])("when %s, it says so and that the proposal is safe, never that the link is wrong, and the next try opens it", async (_why, first) => {
    net.read = [first, opens()];
    render(<ApplicationStatus />);
    const heading = await screen.findByRole("heading", { name: "We couldn't open your proposal just now" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText("It is safe with us. Try again in a moment.")).toBeTruthy();
    expect(document.querySelector("[data-missing-link]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/does not match|closed/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Where your proposal is" })).toBeTruthy();
    expect(document.querySelector("[data-stage-card]")).toBeTruthy();
    expect(reads).toHaveLength(2);
  });

  it("a read that never answers is given up after a while, and says the same", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    net.read = [(signal) => new Promise((_ok, no) => signal?.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))))];
    render(<ApplicationStatus />);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(await screen.findByRole("heading", { name: W.unread.heading })).toBeTruthy();
  });

  it("tries by itself, once, when the connection is back", async () => {
    net.read = [dropped, opens()];
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { name: W.unread.heading });
    act(() => void window.dispatchEvent(new Event("online")));
    expect(await screen.findByRole("heading", { level: 1, name: "Where your proposal is" })).toBeTruthy();
    act(() => void window.dispatchEvent(new Event("online")));
    expect(reads).toHaveLength(2);
  });
});

describe("when the server says what became of the link", () => {
  it("a link that matches nothing says so (404), and one of a closed proposal says it is closed (410)", async () => {
    net.read = [says(404, { error: "not_found" })];
    render(<ApplicationStatus />);
    await waitFor(() => expect(document.querySelector("[data-missing-link]")?.textContent).toContain(W.missing));
    cleanup();
    reads = [];
    net.read = [says(410, { error: "closed" })];
    render(<ApplicationStatus />);
    await waitFor(() => expect(document.querySelector("[data-closed-link]")?.textContent).toContain(W.closedLink));
  });

  it("with no link and nobody signed in, it says how the page opens, never that the link is wrong", async () => {
    window.history.pushState({}, "", `/application-status/${seen.ref}`);
    net.read = [says(401, { error: "auth_required" })];
    render(<ApplicationStatus />);
    await waitFor(() => expect(document.querySelector("[data-locked]")?.textContent).toContain("This page opens with the link we emailed you, or when you are signed in."));
    expect(document.querySelector("[data-locked-sign-in]")?.getAttribute("href")).toBe(`/login?next=${encodeURIComponent(`/application-status/${seen.ref}`)}`);
    expect(document.querySelector("[data-link-again]")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/does not match/);
  });

  it("asking for the link again reads nothing, and signs in to the profile", async () => {
    seen.ref = "again";
    render(<ApplicationStatus />);
    await waitFor(() => expect(document.querySelector("[data-link-again]")).toBeTruthy());
    expect(document.querySelector("[data-locked-sign-in]")?.getAttribute("href")).toBe("/login?next=%2Fprofile");
    expect(reads).toEqual([]);
    cleanup();
    // Already signed in: nothing asks them to sign in again.
    seen.signedIn = true;
    render(<ApplicationStatus />);
    await waitFor(() => expect(document.querySelector("[data-link-again]")).toBeTruthy());
    expect(document.querySelector("[data-locked-sign-in]")).toBeNull();
  });
});

describe("the roles they proposed for", () => {
  it("the name at the top and \"Read the role again\" both open that role", async () => {
    net.read = [opens()];
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByRole("link", { name: "Finance Steward" }).getAttribute("href")).toBe("/roles/role-finance");
    expect(screen.getByRole("link", { name: "Read the role again" }).getAttribute("href")).toBe("/roles/role-finance");
  });

  it("several roles: one link and one button each, by name", async () => {
    net.read = [opens({ roles: ["Finance Steward", "Garden Steward"], roleIds: ["role-finance", "role-garden"] })];
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    expect(Array.from(document.querySelectorAll("[data-status-role] a")).map((a) => a.getAttribute("href"))).toEqual(["/roles/role-finance", "/roles/role-garden"]);
    expect(Array.from(document.querySelectorAll("[data-read-role]")).map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Read Finance Steward again", "/roles/role-finance"],
      ["Read Garden Steward again", "/roles/role-garden"],
    ]);
  });

  it("\"open doors to meet us\" is said only where such a door is drawn", async () => {
    net.read = [opens()];
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    expect(document.querySelector("[data-while-you-wait]")?.textContent).toMatch(/open doors to meet us/);
    cleanup();
    reads = [];
    seen.eventsOn = false;
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    expect(document.querySelector("[data-while-you-wait]")?.textContent).not.toMatch(/meet us/);
    expect(screen.getByText("There is nothing you need to do now.")).toBeTruthy();
  });
});

describe("coming back to the page", () => {
  const KEYS = ["received", "review", "references", "final_interview", "agreement", "start"] as const;
  const at = (now: (typeof KEYS)[number], over: Record<string, unknown> = {}) =>
    opens({ sixStages: { stages: KEYS.map((key, i) => ({ key, state: i < KEYS.indexOf(now) ? "done" : key === now ? "now" : "later" })), now, refine: { open: true, frozen: false, why: "a", aim: "b", versions: 0 } }, ...over });
  const card = () => document.querySelector("[data-stage-card]")?.textContent ?? "";
  /** Back to this tab after a while: the browser says so twice. */
  const comeBack = async (after: number) => {
    vi.setSystemTime(Date.now() + after);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
  };

  it("reads it again, at most once every few seconds, and a second answer changes the words", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    net.read = [at("review"), at("references"), dropped, at("start", { outcome: "adopted" })];
    render(<ApplicationStatus />);
    await waitFor(() => expect(card()).toContain("Our review"));
    await comeBack(1_000);
    expect(reads).toHaveLength(1);
    await comeBack(5_000);
    await waitFor(() => expect(card()).toContain("References and proposal"));
    expect(reads).toHaveLength(2);
    // Nobody asked for this read, so one that fails says nothing and takes nothing away.
    await comeBack(5_000);
    expect(reads).toHaveLength(3);
    expect(card()).toContain("References and proposal");
    expect(document.querySelector("[data-unread]")).toBeNull();
    await comeBack(5_000);
    await waitFor(() => expect(document.querySelector("[data-adopted-line]")).toBeTruthy());
  });

  it("never while a form on it is open, so nothing typed is lost", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    net.read = [at("references", { referencesAsked: { given: null, mayAdd: true } }), at("final_interview")];
    render(<ApplicationStatus />);
    await waitFor(() => expect(card()).toContain("References and proposal"));
    fireEvent.click(document.querySelector('[data-task-action="references"]') as HTMLElement);
    const field = await waitFor(() => {
      const f = document.querySelector<HTMLInputElement>("[data-status-acts] input, [data-status-acts] textarea");
      expect(f).toBeTruthy();
      return f!;
    });
    fireEvent.change(field, { target: { value: "Robin" } });
    await comeBack(60_000);
    expect(reads).toHaveLength(1);
    expect(field.isConnected && field.value).toBe("Robin");
  });

  it("a page that could not be read is tried again when they return", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    net.read = [dropped, at("review")];
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { name: W.unread.heading });
    await comeBack(5_000);
    await waitFor(() => expect(card()).toContain("Our review"));
  });
});

describe("answering our counter-offer", () => {
  const KEYS = ["received", "review", "references", "final_interview", "agreement", "start"] as const;
  const row = (state: "waiting" | "accept") => ({ key: "allowance", label: "Allowance", ours: "A small allowance for tools.", theirs: null, theirCommitment: null, state, reply: state === "accept" ? { choice: "accept", note: "" } : null });
  const offer = (open: number) => ({ revision: 1, open, mayAnswer: true, rows: [row(open ? "waiting" : "accept")] });
  const atAgreement = (open: number) => ({
    step: "consent",
    sixStages: { stages: KEYS.map((key, i) => ({ key, state: i < 4 ? "done" : i === 4 ? "now" : "later" })), now: "agreement", refine: { open: false, frozen: true, why: "", aim: "", versions: 0 } },
    offer: offer(open),
  });

  it("as soon as the answers are saved the task is done and the move is the circle's, and it stays so after a reload", async () => {
    net.read = [opens(atAgreement(1))];
    net.post = says(200, { success: true, offer: offer(0) });
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    const task = () => document.querySelector('[data-stage-task="terms"]') as HTMLElement;
    expect(task().textContent).toMatch(/To do/);
    expect(document.querySelector("[data-stage-card]")?.textContent).toMatch(/Answer each change below/);
    fireEvent.click(screen.getByRole("button", { name: "I accept" }));
    fireEvent.click(screen.getByRole("button", { name: "Send my answers" }));
    await waitFor(() => expect(task().hasAttribute("data-task-done")).toBe(true));
    expect(document.body.textContent).not.toMatch(/To do|Answer each change/);
    expect(document.querySelector("[data-stage-card]")?.textContent).toMatch(/We have your answers\. The circle reads them next/);
    cleanup();
    reads = [];
    net.read = [opens(atAgreement(0))];
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    expect(task().textContent).toMatch(/Done/);
    // The answers may still change while the proposal is open: a quiet way to, and the panel below it.
    expect(screen.getByRole("link", { name: "Change your answers" }).getAttribute("href")).toBe("#changed-terms");
    expect(screen.getByRole("button", { name: "I accept" }).getAttribute("aria-pressed")).toBe("true");
  });
});
