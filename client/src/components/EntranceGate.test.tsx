// @vitest-environment jsdom
/**
 * When the portal entrance stands in front of a page (components/EntranceGate.tsx): only on a path
 * behind it, only for a visitor who is not signed in and has not entered, and only while the
 * village keeps an entrance. The screen itself is stubbed; this is about the decision.
 */
import { Fragment } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Router, useLocation } from "wouter";
import { memoryLocation } from "wouter/memory-location";

const auth = vi.hoisted(() => ({ user: null as unknown, loading: false }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/pages/Entrance", () => ({
  default: ({ next, siteKey }: { next: string; siteKey: string | null }) => <p data-testid="entrance">{`entrance:${next}:${siteKey ?? "none"}`}</p>,
  KeepInTouch: ({ goTo }: { goTo: string }) => <p data-testid="keep-in-touch">{`keep:${goTo}`}</p>,
}));
vi.mock("@/pages/EntranceCode", () => ({ default: ({ sentTo, next }: { sentTo: string; next: string }) => <p data-testid="code">{`code:${sentTo}:${next}`}</p> }));
vi.mock("@/hooks/useVillageName", () => ({ useVillageName: () => "Village" }));

import EntranceGate, { forgetEntranceStatus } from "./EntranceGate";

let status: unknown = { required: true, entered: false, siteKey: null };
let asked = 0;

beforeEach(() => {
  document.cookie = "vos_gate=1; path=/";
  forgetEntranceStatus();
  auth.user = null;
  auth.loading = false;
  status = { required: true, entered: false, siteKey: null };
  asked = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/entrance") asked += 1;
    return { ok: status !== null, json: async () => status } as Response;
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function at(path: string) {
  const { hook } = memoryLocation({ path });
  return render(
    <Router hook={hook}>
      <EntranceGate waiting={<p data-testid="waiting">waiting</p>}>
        <p data-testid="page">page</p>
      </EntranceGate>
    </Router>,
  );
}

describe("the entrance gate", () => {
  it("stands in front of a role for a visitor who has not entered, and remembers where they were going", async () => {
    at("/roles/community-steward");
    expect(await screen.findByTestId("entrance")).toHaveTextContent("entrance:/roles/community-steward:none");
    expect(screen.queryByTestId("page")).toBeNull();
  });

  it("never asks on an open page: signing in, the legal pages", async () => {
    for (const p of ["/login", "/privacy"]) {
      at(p);
      expect(screen.getByTestId("page")).toBeInTheDocument();
      cleanup();
    }
    expect(asked).toBe(0);
  });

  it("stands in front of the home page too, and sends the visitor back to it", async () => {
    at("/");
    expect(await screen.findByTestId("entrance")).toHaveTextContent("entrance:/:none");
  });

  it("notes the pages an entered visitor opens, and never a member's", async () => {
    const posted: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/entrance/view") posted.push(JSON.parse(String(init?.body)).path);
      return { ok: true, json: async () => ({ required: true, entered: true, siteKey: null, visitor: true }) } as Response;
    }));
    at("/roles/community-steward");
    expect(await screen.findByTestId("page")).toBeInTheDocument();
    await waitFor(() => expect(posted).toEqual(["/roles/community-steward"]));
    cleanup();
    forgetEntranceStatus();
    posted.length = 0;
    auth.user = { id: "u1" };
    at("/roles");
    expect(screen.getByTestId("page")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 20));
    expect(posted).toEqual([]);
  });

  it("lets a signed-in member straight through without asking", () => {
    auth.user = { id: "u1" };
    at("/roles");
    expect(screen.getByTestId("page")).toBeInTheDocument();
    expect(asked).toBe(0);
  });

  it("lets a visitor who has entered through", async () => {
    status = { required: true, entered: true, siteKey: null };
    at("/quests");
    expect(await screen.findByTestId("page")).toBeInTheDocument();
  });

  it("stands nowhere while the village keeps no entrance", async () => {
    status = { required: false, entered: true, siteKey: null };
    at("/roles");
    expect(await screen.findByTestId("page")).toBeInTheDocument();
  });

  it("falls through to the page when the status cannot be read, where the server's own refusal stands", async () => {
    status = null;
    at("/roles");
    await waitFor(() => expect(screen.getByTestId("page")).toBeInTheDocument());
  });

  it("waits while the session is still being read", () => {
    auth.loading = true;
    at("/roles");
    expect(screen.getByTestId("waiting")).toBeInTheDocument();
  });

  it("lets an invited guest onto the calendar with their gathering's pass, and nowhere else", async () => {
    status = { required: true, entered: false, siteKey: null, eventPass: "ev-1" };
    at("/events");
    expect(await screen.findByTestId("page")).toBeInTheDocument();
    cleanup();
    forgetEntranceStatus();
    at("/roles");
    expect(await screen.findByTestId("entrance")).toBeInTheDocument();
  });

  it("a saved application's resume link trades its token for an entry, once per token in a tab (the lead, 30 Nov 2026)", async () => {
    const token = "a".repeat(43);
    const passes: string[] = [];
    let passOk = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/entrance/resume-pass") {
        passes.push(JSON.parse(String(init?.body)).token);
        return { ok: passOk, json: async () => ({}) } as Response;
      }
      return { ok: true, json: async () => status } as Response;
    }));
    window.sessionStorage.clear();
    window.history.replaceState({}, "", `/propose-a-role#resume=${token}`);
    // A token that does not hold: the visitor meets the entrance, and the tab does not ask again for that token.
    at("/propose-a-role");
    expect(await screen.findByTestId("entrance")).toBeInTheDocument();
    expect(passes).toEqual([token]);
    cleanup();
    forgetEntranceStatus();
    at("/propose-a-role");
    expect(await screen.findByTestId("entrance")).toBeInTheDocument();
    expect(passes).toEqual([token]);
    // A token that holds: nothing is drawn but the wait while the page loads again with the entry.
    cleanup();
    forgetEntranceStatus();
    window.sessionStorage.clear();
    passOk = true;
    at("/propose-a-role");
    await waitFor(() => expect(passes).toEqual([token, token]));
    expect(screen.getByTestId("waiting")).toBeInTheDocument();
    expect(screen.queryByTestId("entrance")).toBeNull();
    // CONTROL: the same fragment on another page is not a resume link.
    cleanup();
    forgetEntranceStatus();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", `/roles#resume=${token}`);
    at("/roles");
    expect(await screen.findByTestId("entrance")).toBeInTheDocument();
    expect(passes).toHaveLength(2);
    window.history.replaceState({}, "", "/");
  });

  it("hands the Turnstile site key to the screen when the village has one", async () => {
    status = { required: true, entered: false, siteKey: "0x4AAA" };
    at("/circles");
    expect(await screen.findByTestId("entrance")).toHaveTextContent("entrance:/circles:0x4AAA");
  });

  it("lets a visitor with a code waiting look at pages until the look is spent, then asks on the next page", async () => {
    const look = { needsCode: true, startedAt: Date.now(), pages: 2, lookMs: 3 * 60 * 1000, lookPages: 3, sentTo: "ana@example.org" };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ required: true, entered: true, siteKey: null, visitor: true, look }) }) as Response));
    const { hook, navigate } = memoryLocation({ path: "/about", record: true });
    render(
      <Router hook={hook}>
        <EntranceGate waiting={<p data-testid="waiting">waiting</p>}>
          <p data-testid="page">page</p>
        </EntranceGate>
      </Router>,
    );
    // The third page of three: still open.
    expect(await screen.findByTestId("page")).toBeInTheDocument();
    // Rehearsal finding 2: the role and apply pages are read free, however many.
    navigate("/roles");
    expect(await screen.findByTestId("page")).toBeInTheDocument();
    navigate("/roles/garden-steward");
    expect(await screen.findByTestId("page")).toBeInTheDocument();
    navigate("/propose-a-role");
    expect(await screen.findByTestId("page")).toBeInTheDocument();
    // The fourth page that counts: the code, in place of the page, with the page kept to go back to.
    navigate("/circles");
    expect(await screen.findByTestId("code")).toHaveTextContent("code:ana@example.org:/circles");
  });

  /** The look as a visitor lives it: the router's boundary is keyed on the address (App.tsx), so each page gets a new gate. */
  async function visit(path: string, look: Record<string, unknown>) {
    const start = Date.now();
    let later = 0;
    vi.spyOn(Date, "now").mockImplementation(() => start + later);
    status = { required: true, entered: true, siteKey: null, visitor: true, look: { needsCode: true, startedAt: start, pages: 0, lookMs: 3 * 60 * 1000, lookPages: 3, sentTo: "ana@example.org", over: false, ...look } };
    const { hook, navigate } = memoryLocation({ path, record: true });
    function Pages() {
      const [here] = useLocation();
      return (
        <Fragment key={here}>
          <EntranceGate waiting={<p data-testid="waiting">waiting</p>}>
            <p data-testid="page">page</p>
          </EntranceGate>
        </Fragment>
      );
    }
    render(
      <Router hook={hook}>
        <Pages />
      </Router>,
    );
    const seen = async () => (await waitFor(() => screen.queryByTestId("page") ?? screen.getByTestId("code"))).dataset.testid;
    return {
      seen,
      go: async (to: string, minutes = 0) => {
        later += minutes * 60 * 1000;
        await act(async () => navigate(to));
        return seen();
      },
    };
  }

  it("counts the pages of the whole visit, though every address gets a gate of its own", async () => {
    const v = await visit("/about", {});
    expect(await v.seen()).toBe("page");
    expect(await v.go("/quests")).toBe("page");
    expect(await v.go("/events")).toBe("page");
    // The fourth page that counts: the server refuses its reads, so the code stands in its place.
    expect(await v.go("/circles")).toBe("code");
  });

  it("asks on a role page too once the time has closed the look in the middle of the visit", async () => {
    const v = await visit("/about", {});
    expect(await v.seen()).toBe("page");
    expect(await v.go("/roles", 2)).toBe("page");
    // Past the three minutes, inside the server's minute of grace: still read free.
    expect(await v.go("/roles/garden-steward", 1.5)).toBe("page");
    expect(await v.go("/roles/finance-steward", 1)).toBe("code");
  });

  it("starts the clock at the first page that counts, never at a role page", async () => {
    const v = await visit("/roles", {});
    expect(await v.go("/roles/garden-steward", 20)).toBe("page");
    expect(await v.go("/propose-a-role", 20)).toBe("page");
    expect(await v.go("/circles")).toBe("page");
    expect(await v.go("/quests", 2)).toBe("page");
    expect(await v.go("/events", 1)).toBe("code");
  });

  it("asks for the code at once when the minutes ran out before this page", async () => {
    const look = { needsCode: true, startedAt: Date.now() - 4 * 60 * 1000, pages: 1, lookMs: 3 * 60 * 1000, lookPages: 3, sentTo: "ana@example.org" };
    status = { required: true, entered: true, siteKey: null, visitor: true, look };
    at("/about");
    expect(await screen.findByTestId("code")).toBeInTheDocument();
  });

  it("REHEARSAL FINDING 2: a role page is read free until the server has closed the look, then asks too", async () => {
    const look = { needsCode: true, startedAt: Date.now() - 3.5 * 60 * 1000, pages: 3, lookMs: 3 * 60 * 1000, lookPages: 3, sentTo: "ana@example.org", over: false };
    status = { required: true, entered: true, siteKey: null, visitor: true, look };
    at("/roles/garden-steward");
    expect(await screen.findByTestId("page")).toBeInTheDocument();
  });

  it("CONTROL for finding 2: closed by the server (its reads now answer code_required), a role page asks for the code as well", async () => {
    const look = { needsCode: true, startedAt: Date.now() - 4 * 60 * 1000, pages: 3, lookMs: 3 * 60 * 1000, lookPages: 3, sentTo: "ana@example.org", over: true };
    status = { required: true, entered: true, siteKey: null, visitor: true, look };
    at("/roles/garden-steward");
    expect(await screen.findByTestId("code")).toBeInTheDocument();
  });

  it("asks the keep-in-touch question on the page a Google visitor lands on", async () => {
    status = { required: true, entered: true, siteKey: null, visitor: true, look: null };
    window.history.replaceState(null, "", "/roles?x=1&keep-in-touch=1");
    at("/roles");
    expect(await screen.findByTestId("keep-in-touch")).toHaveTextContent("keep:/roles?x=1");
    window.history.replaceState(null, "", "/");
  });

  it("asks nothing and draws the page at once when the server gave no hint of an entrance", async () => {
    document.cookie = "vos_gate=; path=/; max-age=0";
    at("/roles");
    expect(screen.getByTestId("page")).toBeInTheDocument();
    expect(asked).toBe(0);
  });
});
