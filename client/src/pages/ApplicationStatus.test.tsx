// @vitest-environment jsdom
/**
 * The applicant's page for a founding application (design G2, D-07): quiet while it waits, with no
 * gold act; one order, where it stands first and leaving last; and the adopted line in the lead's words.
 */
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/modules/ModuleProvider", () => ({
  useModuleOn: () => true,
}));
vi.mock("@/components/natural/useReducedMotion", () => ({
  useReducedMotion: () => true,
  prefersReducedMotion: () => true,
}));
vi.mock("wouter", async (orig) => ({
  ...(await orig<typeof import("wouter")>()),
  useParams: () => ({ ref: "op_status_1" }),
}));

let served: Record<string, unknown> = {};
vi.mock("@/lib/gameApi", () => ({
  authToken: () => null,
  gameFetch: async () => new Response(JSON.stringify({ status: served }), { status: 200, headers: { "content-type": "application/json" } }),
}));

import ApplicationStatus from "./ApplicationStatus";

const PATH = [
  { label: "Received", state: "done" },
  { label: "Our review", state: "now" },
  { label: "Invitation", state: "later" },
  { label: "Decision", state: "later" },
  { label: "First cycle", state: "later" },
] as const;

const WAITING = {
  step: "review",
  stepWords: "Our review",
  actsNext: "We read your proposal.",
  by: null,
  roles: ["Lead Finance Steward"],
  path: PATH,
  booking: null,
  mode: "block",
  outcome: null,
  replyMoons: 1,
  referencesGiven: 1,
  reviewFirst: true,
};

/** Gold, the way the look draws it: a filled button or link in the notice colour. */
const goldActs = () => Array.from(document.querySelectorAll("a.bg-notice, button.bg-notice"));

afterEach(cleanup);

describe("erase my details (the lead, 30 Nov 2026)", () => {
  it("offers it at any stage, asks once, and then reads as closed and cleared", async () => {
    served = WAITING;
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    const open = document.querySelector("[data-erase-open]") as HTMLElement;
    expect(open.textContent).toBe("Erase my details");
    // Its own button, apart from Withdraw.
    expect(document.querySelectorAll("[data-withdraw-open]").length).toBeLessThanOrEqual(1);
    fireEvent.click(open);
    expect(screen.getByText(/Erase your details\? Your name, address, references, files and recordings go now/)).toBeTruthy();
    fireEvent.click(document.querySelector("[data-erase-yes]") as HTMLElement);
    expect(await screen.findByText((_, el) => el?.hasAttribute("data-closed-link") ?? false)).toBeTruthy();
  });
});

describe("a founding application's status page (D-07)", () => {
  it("while it waits there is no gold act: the role to read again, edged, and a quiet link to the events", async () => {
    served = WAITING;
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    expect(goldActs()).toHaveLength(0);
    const wait = document.querySelector("[data-founding-wait]") as HTMLElement;
    expect(screen.getByRole("link", { name: "Read the role again" }).className).toContain("border");
    expect(wait.querySelectorAll("a")).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/Open the quests|take a quest/i);
  });

  it("ONE ORDER (23 Dec 2026): where it stands, what they can do, the path, what is optional, and leaving last", async () => {
    served = { ...WAITING, referencesGiven: 0, sixStages: { stages: ["received", "review", "references", "final_interview", "agreement", "start"].map((key, i) => ({ key, state: i === 0 ? "done" : i === 1 ? "now" : "later" })), now: "review", refine: { open: true, frozen: false, why: "a", aim: "b", versions: 0 } } };
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    const parts = ["[data-stage-card]", "[data-stage-tasks]", "[data-path-state]", "[data-while-you-wait]", "[data-withdraw]", "[data-erase]"].map((s) => document.querySelector(s) as Element);
    for (const [i, part] of parts.slice(1).entries()) expect(parts[i].compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The check we run without references is news for them: said in the first card, once.
    expect(document.querySelector("[data-references-given]")?.closest("[data-stage-card]")).toBeTruthy();
    expect(screen.getAllByText(/You gave no references, so we run a background check/)).toHaveLength(1);
    // The drawing stands under the card at every width, and on a phone it falls in beside the path, behind the acts.
    const seed = document.querySelector("[data-status-seed]") as HTMLElement;
    expect(parts[0].compareDocumentPosition(seed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(seed.className).toContain("order-1");
    expect((document.querySelector("[data-status-acts]") as HTMLElement).className).not.toMatch(/\border-/);
  });

  it("adopted: the circle said yes, in the lead's words, and the old game line is gone", async () => {
    served = { ...WAITING, step: "consent", outcome: "adopted", path: PATH.map((p) => ({ ...p, state: "done" })) };
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    expect(document.querySelector("[data-adopted-line]")?.textContent).toBe("The circle said yes. We'd love you on the team. Your invitation to make your account is in your email.");
    expect(document.body.textContent).not.toMatch(/seed is whole/);
  });

  it("a game role's page keeps its doors and its one lit act", async () => {
    served = { ...WAITING, reviewFirst: false, step: "first_reply" };
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    expect(document.querySelector("[data-founding-wait]")).toBeNull();
    expect(document.querySelector("[data-while-you-wait]")).not.toBeNull();
  });
});

describe("one door to change it (the lead, 9 Dec 2026, Q78)", () => {
  const KEYS = ["received", "review", "references", "final_interview", "agreement", "start"] as const;
  const six = (open: boolean) => ({
    stages: KEYS.map((key, i) => ({ key, state: i < 1 ? "done" : i === 1 ? "now" : "later" })),
    now: "review",
    refine: { open, frozen: !open, why: "Because.", aim: "Books.", versions: 0 },
  });

  it("while it may change: the step's button opens the change form, it shows once, and the in-page form and its \"Refine\" are gone", async () => {
    served = { ...WAITING, sixStages: six(true) };
    render(<ApplicationStatus />);
    await screen.findByRole("heading", { level: 1 });
    const doors = await screen.findAllByRole("link", { name: "Change your proposal" });
    expect(doors).toHaveLength(1);
    expect(doors[0].getAttribute("href")).toBe("/propose-a-role?edit=op_status_1");
    expect(document.querySelector("[data-refine-folded]")).toBeNull();
    expect(document.querySelector("[data-refine]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Refine/);
  });
});
