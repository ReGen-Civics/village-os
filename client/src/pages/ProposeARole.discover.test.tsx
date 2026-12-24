// @vitest-environment jsdom
/**
 * THE APPLICATION BODY AFTER THE DISCOVER STEP (role journey, lane L3).
 *
 * R-Ikigai answers reach "Why you" only when the person ticked, as words they
 * can edit. Human Design and Gene Keys values, and the answers themselves,
 * never appear in the submit body as anything but that text.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OPEN_WORDS } from "@shared/openProposals";
import { IKIGAI_KEY } from "@shared/roleDiscover";

// fillGoals is audit B1's helper; the walk along the six steps is the test kit's.
import { SETUP, fillGoals, sendNow } from "@/test/proposeStones";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ user: null as null | { name: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: auth.user }) }));

import ProposeARole from "./ProposeARole";

const FORM = { open: true, village: "Test Village", season: { id: "s", name: "S", startsOn: "2099-01-01" }, roles: [{ id: "r-gate", name: "Gate Keeper", circle: "Land Circle", aim: null }], founding: SETUP };
/** The membership letter the form aligns with (PR-E, Rye's answer 8): its own sentence is the one box about it. */
const LETTER = { version: "lv-0123456789abcdef", title: "Membership agreement", body: "Dear friend, welcome home.", intent: "I align with the Membership agreement.", parts: {} };
let posted: any[] = [];

function serve() {
  posted = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posted.push({ url, raw: String(init.body), body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify({ sent: true, message: OPEN_WORDS.sent("a@b.test") }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (String(url).startsWith("/api/membership-letter")) return new Response(JSON.stringify(LETTER), { status: 200, headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify(FORM), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
}

async function fillAndSend() {
  await screen.findByRole("heading", { name: OPEN_WORDS.heading("Gate Keeper") });
  fireEvent.change(screen.getByLabelText(OPEN_WORDS.nameLabel), { target: { value: "Rowan" } });
  fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: "a@b.test" } });
  // Form v2 (#1071): the aim and the commitment are required (the terms step, joining lane PR 3).
  fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "Food grown here." } });
  fireEvent.change(screen.getByLabelText("Your commitment"), { target: { value: "50" } });
  const why = screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement;
  await waitFor(() => expect(why.value).not.toBe(""));
  const before = why.value;
  // The agreements as PR-E draws them: the membership letter aligned with here, the NDA promised for once approved.
  fireEvent.click(await screen.findByLabelText(LETTER.intent));
  fireEvent.click(screen.getByLabelText(/confidentiality agreement before I see/));
  // About you: no references, so the background-check consent is ticked (joining lane PR 2).
  fireEvent.click(await screen.findByLabelText(/agree to the background check/i));
  fillGoals();
  sendNow();
  await screen.findByRole("heading", { name: "Check your email" });
  return before;
}

beforeEach(() => {
  try { localStorage.clear(); } catch { /* jsdom */ }
  window.history.pushState({}, "", "/propose-a-role?role=r-gate");
});
afterEach(() => {
  cleanup();
  auth.user = null;
  vi.unstubAllGlobals();
});

describe("the open form after the discover step", () => {
  it("fills Why you from ticked answers, and the body holds them only there", async () => {
    // Values a Human Design step might have held are in the page's storage too; none may travel.
    localStorage.setItem("village.hd", JSON.stringify({ type: "Projector", lines: [3, 5] }));
    localStorage.setItem(IKIGAI_KEY, JSON.stringify({ answers: { love: "growing food", good: "", needs: "", pays: "" }, carry: true }));
    serve();
    render(<ProposeARole />);
    const before = await fillAndSend();
    expect(before).toContain("growing food");
    expect(posted).toHaveLength(1);
    const keys = Object.keys(posted[0].body).sort();
    // `membership` is PR-E's letter version (Rye's answer 8): an `lv-` fingerprint, never a discover value.
    expect(keys).toEqual(["about", "aim", "card", "checkConsent", "email", "hp", "knowUs", "link", "locale", "membership", "name", "references", "roles", "why"].filter((k) => keys.includes(k)));
    expect(posted[0].body.membership).toEqual({ letterVersion: LETTER.version });
    expect(posted[0].body.why).toContain("growing food");
    expect(posted[0].raw).not.toMatch(/Projector|humanDesign|geneKeys|ikigai/i);
  });

  it("does not fill Why you without the tick", async () => {
    localStorage.setItem(IKIGAI_KEY, JSON.stringify({ answers: { love: "growing food" }, carry: false }));
    serve();
    render(<ProposeARole />);
    await screen.findByRole("heading", { name: OPEN_WORDS.heading("Gate Keeper") });
    await new Promise((r) => setTimeout(r, 50)); // long enough for the piece that would fill it to arrive
    expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("");
  });
});

/** Several people use one browser: Why you starts from nobody else's answers unless the way out stands under them. */
describe("whose answers Why you starts from", () => {
  const TICKED = (love: string) => JSON.stringify({ answers: { love, good: "", needs: "", pays: "" }, carry: true });
  const byAna = `${IKIGAI_KEY}:by:${encodeURIComponent("ana@example.test")}:`;
  const why = () => screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement;
  const wayOut = () => screen.queryByRole("button", { name: "Not yours? Clear them." });
  const open = async (user: typeof auth.user) => {
    cleanup();
    auth.user = user;
    serve();
    render(<ProposeARole />);
    await screen.findByRole("heading", { name: OPEN_WORDS.heading("Gate Keeper") });
  };

  it("the ones somebody signed in wrote start only theirs, and theirs need no way out", async () => {
    localStorage.setItem(byAna, TICKED("growing food"));
    for (const other of [null, { name: "Ben", email: "ben@example.test" }]) {
      await open(other);
      await new Promise((r) => setTimeout(r, 50));
      expect(why().value, other?.name ?? "signed out").toBe("");
    }
    await open({ name: "Ana", email: "ana@example.test" });
    await waitFor(() => expect(why().value).toContain("growing food"));
    expect(wayOut()).toBeNull();
  });

  it("the ones written signed out stand over the way out, which clears the field and what this browser keeps", async () => {
    localStorage.setItem(IKIGAI_KEY, TICKED("growing food"));
    await open(null);
    await waitFor(() => expect(why().value).toContain("growing food"));
    expect(await screen.findByText(/This starts from the Ikigai answers kept in this browser\./)).toBeTruthy();
    fireEvent.click(wayOut() as HTMLElement);
    fireEvent.click(await screen.findByRole("button", { name: "Yes, clear them" }));
    expect(why().value).toBe("");
    expect(localStorage.getItem(IKIGAI_KEY)).toBeNull();
    expect(wayOut()).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(why()));
    // Nobody wrote a word, so nothing is kept as a proposal.
    expect(Object.keys(localStorage).filter((k) => k.startsWith("apply-"))).toEqual([]);
  });

  it("once they write on, the words are theirs and the line goes; an answer they already gave is never replaced", async () => {
    localStorage.setItem(IKIGAI_KEY, TICKED("growing food"));
    await open(null);
    await waitFor(() => expect(why().value).toContain("growing food"));
    fireEvent.change(why(), { target: { value: "Because I grow food, and gates need opening." } });
    await waitFor(() => expect(wayOut()).toBeNull());
    await open(null);
    await waitFor(() => expect(why().value).toBe("Because I grow food, and gates need opening."));
    await new Promise((r) => setTimeout(r, 50));
    expect(why().value).toBe("Because I grow food, and gates need opening.");
  });

  it("forgetting the answers on this device takes these too", async () => {
    localStorage.setItem(IKIGAI_KEY, TICKED("growing food"));
    localStorage.setItem(byAna, TICKED("bread"));
    await open(null);
    await waitFor(() => expect(why().value).toContain("growing food"));
    fireEvent.click(screen.getByRole("button", { name: "Forget my answers on this device" }));
    await waitFor(() => expect(Object.keys(localStorage).filter((k) => k.startsWith(IKIGAI_KEY))).toEqual([]));
    await waitFor(() => expect(wayOut()).toBeNull());
  });
});
