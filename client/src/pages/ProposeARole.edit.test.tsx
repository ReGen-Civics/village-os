// @vitest-environment jsdom
/**
 * CHANGING A SENT APPLICATION ON ITS OWN FORM (the lead, 8 Dec 2026: "Can we change it that they can edit EVERYTHING
 * and this is accessible in their profile - and that any edits are noted"; components/fireflyPath/applyEdit.ts).
 *
 * The emailed link's `?edit=<ref>&token=<t>` opens the form with every sent answer back in its place, on the last step.
 * Saving posts to the same application's edit door, never to a new application, and sends neither the membership
 * letter nor the letters yes. A decided application, or one the link does not open, says so and changes nothing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OPEN_WORDS } from "@shared/openProposals";
import { SETUP, stoneNow } from "@/test/proposeStones";
import { browserTimeZone } from "@/components/openProposal/RoleCardBridge";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: null }) }));

import ProposeARole from "./ProposeARole";

const FORM = {
  open: true,
  village: "Test Village",
  season: { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01" },
  goals: [{ id: "g-team", text: "Build the team that can build the village" }],
  roles: [{ id: "r-gate", name: "Gate Keeper", circle: "Anchor Circle", aim: "Open the gate at dawn." }],
  founding: SETUP,
};
const REF = "op-0123456789abcdef";
const TOKEN = "T".repeat(40);

function own(over: Record<string, unknown> = {}) {
  return {
    open: true,
    name: "TEST Ana",
    email: "test+ana@example.invalid",
    files: [{ id: "pf-0123456789abcdef", name: "plan.pdf", size: 1200 }],
    voice: null,
    termsFixed: false,
    edits: [],
    answers: {
      kind: "full",
      roles: [{ roleId: "r-gate", commitmentPct: 60 }],
      why: "TEST why me",
      aim: "TEST my aim",
      knowUs: ["Visit the land"],
      about: { based: "Up the road", languages: "Spanish", story: "TEST my story", location: "nearby", experienceYears: 5, wouldLive: "yes" },
      references: [
        { name: "TEST Ref", how: "We farmed together", contact: "ref@example.invalid" },
        { name: "TEST Second", how: "We taught together", contact: "second@example.invalid" },
      ],
      checkConsent: true,
      selfKnowledge: "",
      links: [],
      pieceSuggestions: [],
      rampUp: false,
      card: {
        roles: [{ roleId: "r-gate", moves: [], firstMoon: [{ quest: "Open the gate each dawn", doneWhen: "the gate is open by sunrise", serves: "g-team" }] }],
        serves: [{ goalId: "g-team", how: "Open the gate each dawn", roleId: "r-gate" }],
        hours: "",
        commitmentPct: 60,
        agreed: { loveLetter: false, nda: true },
        timeZone: "America/Costa_Rica",
        windows: [],
        earliestStart: "",
        terms: { choice: "accept", note: "", answers: {} },
      },
    },
    ...over,
  };
}

let calls: Array<{ url: string; method: string; body: any }> = [];
function serve(answers: { status: number; body: unknown }) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      const u = String(url);
      const body = init?.body instanceof FormData ? Object.fromEntries(init.body.entries()) : init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url: u, method: init?.method ?? "GET", body });
      if (u.startsWith(`/api/application-status/${REF}/answers`)) return json(answers.body, answers.status);
      if (u.startsWith(`/api/application-status/${REF}/edit`)) return json({ ok: true, changed: ["why"] });
      if (u.startsWith("/api/membership-letter")) return json({ version: "lv-1", title: "", body: "", intent: "", parts: {} });
      if (u.startsWith("/api/profile/alignments")) return json({ alignments: [] });
      return json(FORM);
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.pushState({}, "", "/");
});

describe("changing a sent application on its own form", () => {
  it("opens with every sent answer in place and saves to the same application, never as a new one", async () => {
    window.history.pushState({}, "", `/propose-a-role?edit=${REF}&token=${TOKEN}`);
    serve({ status: 200, body: own() });
    render(<ProposeARole />);
    await screen.findByRole("heading", { level: 1, name: /Gate Keeper/ });
    expect(calls.some((c) => c.url === `/api/application-status/${REF}/answers?token=${TOKEN}`)).toBe(true);
    expect(document.querySelector("[data-editing-note]")).not.toBeNull();
    await waitFor(() => expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("TEST why me"));
    expect(stoneNow()).toBe("review");
    // The promises for an unconfirmed first send do not apply to a confirmed application being changed.
    expect(document.body.textContent).not.toContain("Nothing reaches us until you confirm your email");
    expect(document.body.textContent).not.toContain("we delete what you sent");
    expect(document.querySelector("[data-review-promises]")).not.toBeNull();
    const email = screen.getByLabelText(OPEN_WORDS.emailLabel) as HTMLInputElement;
    expect(email.value).toBe("test+ana@example.invalid");
    expect(email.readOnly).toBe(true);
    expect(document.querySelector('[data-kept-file="pf-0123456789abcdef"]')?.getAttribute("data-kept")).toBe("yes");
    // Nothing the edit opens is kept on the device.
    expect(JSON.stringify({ ...window.localStorage })).not.toContain("TEST why me");

    fireEvent.change(screen.getByLabelText(OPEN_WORDS.whyLabel), { target: { value: "TEST a better why" } });
    fireEvent.click(screen.getByRole("button", { name: "Save my changes" }));
    expect(await screen.findByText("Your changes are saved")).toBeTruthy();

    const save = calls.find((c) => c.method === "POST" && c.url.startsWith(`/api/application-status/${REF}/edit`))!;
    expect(save.url).toBe(`/api/application-status/${REF}/edit?token=${TOKEN}`);
    const sent = typeof save.body?.proposal === "string" ? JSON.parse(save.body.proposal) : save.body;
    expect(sent.why).toBe("TEST a better why");
    expect(sent.keepFiles).toEqual(["pf-0123456789abcdef"]);
    for (const k of ["membership", "lettersYes", "link", "hp"]) expect(sent[k]).toBeUndefined();
    expect(calls.some((c) => c.method === "POST" && (c.url === "/api/open-proposals" || c.url.startsWith("/api/open-proposals?")))).toBe(false);
    expect(document.querySelector("[data-edit-back]")?.getAttribute("href")).toBe(`/application-status/${REF}?token=${TOKEN}`);
  });

  it("an older card with no time zone stays without one: the browser's zone is never saved as their change", async () => {
    expect(browserTimeZone()).not.toBe(""); // the guess the form would otherwise fill in
    const older = own();
    const { timeZone: _none, ...card } = older.answers.card;
    window.history.pushState({}, "", `/propose-a-role?edit=${REF}&token=${TOKEN}`);
    serve({ status: 200, body: { ...older, answers: { ...older.answers, card } } });
    render(<ProposeARole />);
    await waitFor(() => expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("TEST why me"));
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.whyLabel), { target: { value: "TEST a better why" } });
    fireEvent.click(screen.getByRole("button", { name: "Save my changes" }));
    expect(await screen.findByText("Your changes are saved")).toBeTruthy();
    const save = calls.find((c) => c.method === "POST" && c.url.startsWith(`/api/application-status/${REF}/edit`))!;
    const sent = typeof save.body?.proposal === "string" ? JSON.parse(save.body.proposal) : save.body;
    expect(sent.card.timeZone).toBe("");
  });

  it("a card with its own time zone sends that zone back", async () => {
    window.history.pushState({}, "", `/propose-a-role?edit=${REF}&token=${TOKEN}`);
    serve({ status: 200, body: own() });
    render(<ProposeARole />);
    await waitFor(() => expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("TEST why me"));
    fireEvent.click(screen.getByRole("button", { name: "Save my changes" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.url.startsWith(`/api/application-status/${REF}/edit`))).toBe(true));
    const save = calls.find((c) => c.method === "POST" && c.url.startsWith(`/api/application-status/${REF}/edit`))!;
    const sent = typeof save.body?.proposal === "string" ? JSON.parse(save.body.proposal) : save.body;
    expect(sent.card.timeZone).toBe("America/Costa_Rica");
  });

  it("a decided application, or one sent to the anchor circle, says it can no longer change here", async () => {
    window.history.pushState({}, "", `/propose-a-role?edit=${REF}&token=${TOKEN}`);
    serve({ status: 200, body: own({ open: false }) });
    render(<ProposeARole />);
    await waitFor(() => expect(document.querySelector('[data-edit-cannot-open="closed"]')).not.toBeNull());
    expect(screen.queryByRole("button", { name: "Save my changes" })).toBeNull();
  });

  it("a link that does not open the application says so and shows no form", async () => {
    window.history.pushState({}, "", `/propose-a-role?edit=${REF}&token=${TOKEN}`);
    serve({ status: 404, body: { error: "not_found" } });
    render(<ProposeARole />);
    await waitFor(() => expect(document.querySelector('[data-edit-cannot-open="missing"]')).not.toBeNull());
    expect(screen.queryByLabelText(OPEN_WORDS.whyLabel)).toBeNull();
  });
});
