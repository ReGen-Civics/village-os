// @vitest-environment jsdom
/**
 * THE MACAW NEST, FOR EVERY MEMBER (the lead, 7 and 8 Dec 2026). Pinned here:
 *   1. A signed-in member, admin or not, gets "Make your token" up top, and it leads to the mint, "What is it for?"
 *      first; "Connect Claude" leads to the connector's card with the address.
 *   2. The panel is open on arrival, and the member's own acts are listed from /api/agent/nest/acts.
 *   3. The admin doors show to an admin only.
 *   4. A signed-out visitor is asked to sign in and offered no token.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import type { ReactNode } from "react";

const who = vi.hoisted(() => ({ user: { id: "u-1", name: "Member Example" } as { id: string; name: string } | null, admin: false }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/voice/VoiceArea", () => ({ default: () => null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: who.user, loading: false }), useIsAdmin: () => who.admin }));
vi.mock("@/lib/gameApi", async (orig) => ({ ...(await orig<object>()), authToken: () => (who.user ? "a-token" : null) }));

import Nest from "./Nest";

const SETUP = { origin: "https://village.example.org", skillsUrl: "", openapiUrl: "", tokenEnvVar: "VILLAGE_AGENT_TOKEN", scopes: ["calendar.read", "me.read", "moon.read", "sessions.write"], readScopes: ["calendar.read", "me.read"], intentsOpen: false, memberSecrets: true, memberSecretsSentence: "", providers: [], signatureHeader: "" };
const ACT = { id: "ev-1", kind: "agent_token", what: "Made a token (vat_ab12) that may: moon.read. It lasts until 2027-03-08.", text: "minted agent token vat_ab12... (moon.read), expires 2027-03-08", at: "2026-12-08T10:00:00.000Z", by: { kind: "token", name: "laptop", prefix: "vat_ab12" } };
const OLDER = { id: "ev-0", kind: "agent_mcp", what: "Through the connector: get my moon, done.", text: "get_my_moon through the connector (vat_ab12...): written, echo 0", at: "2026-12-01T10:00:00.000Z", by: null };
const state = vi.hoisted(() => ({ setUp: true }));

function answer(url: string, init?: { method?: string }) {
  const body = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as any;
  if (url.startsWith("/api/agent/nest/acts") && !state.setUp) return body({ acts: [], next: null });
  if (url.startsWith("/api/agent/nest/acts")) return url.includes("before=") ? body({ acts: [OLDER], next: null }) : body({ acts: [ACT], next: `${ACT.at}|${ACT.id}` });
  if (url === "/api/me/nest/summary") return body({ setUp: state.setUp, connected: false, liveTokens: state.setUp ? 1 : 0, waiting: 0, href: "/nest" });
  if (url === "/api/agent/setup") return body(SETUP);
  if (url === "/api/agent/tokens" && init?.method === "POST") {
    state.setUp = true;
    return body({ token: "vat_ab12_secret", prefix: "vat_ab12" });
  }
  if (url === "/api/agent/tokens") return body({ tokens: [] });
  if (url === "/api/agent/inbox") return body({ inbox: null, deliveries: [] });
  if (url === "/api/agent/key") return body({ key: null });
  if (url === "/api/agent/profile") return body({ profile: { aboutMe: "", aboutTier: "private", matchingConsent: false }, consentSentence: "" });
  if (url === "/api/agent/statements") return body({ statements: [] });
  if (url === "/api/agent/drafts") return body({ drafts: [] });
  if (url === "/api/agent/confirmations") return body({ waiting: [] });
  return body({});
}

const show = () =>
  render(
    <Router>
      <Nest />
    </Router>,
  );

beforeEach(() => {
  who.user = { id: "u-1", name: "Member Example" };
  who.admin = false;
  state.setUp = true;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { method?: string }) => answer(String(url), init)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Macaw Nest", () => {
  it("gives a member Make your token up top, leading to the mint with What is it for? first", async () => {
    show();
    const make = screen.getByRole("button", { name: "Make your token" });
    const mint = document.getElementById("make-your-token")!;
    expect(mint).toBeTruthy();
    expect(within(mint).getByText("What is it for?")).toBeTruthy();
    await userEvent.click(make);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    // The panel is open on arrival: nothing to unfold first.
    expect(document.getElementById("agent-body")!.hidden).toBe(false);
  });

  it("leads Connect Claude to the connector's address", async () => {
    show();
    expect(screen.getByRole("button", { name: "Connect Claude" })).toBeTruthy();
    const card = document.getElementById("connect-claude")!;
    await waitFor(() => expect(within(card).getByTestId("connector-url").textContent).toBe("https://village.example.org/api/agent/v1/mcp"));
  });

  it("lists what the member's own agents did, in plain words and by which token, and Show all loads the rest in place", async () => {
    show();
    const list = await screen.findByTestId("nest-acts");
    expect(within(list).getByText(ACT.what)).toBeTruthy();
    expect(within(list).getByText(/By your token laptop \(vat_ab12\)/)).toBeTruthy();
    expect(within(list).queryByText(OLDER.what)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all" }));
    await waitFor(() => expect(within(screen.getByTestId("nest-acts")).getByText(OLDER.what)).toBeTruthy());
    // The last page says so: no Show all left.
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
    const calls = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));
    expect(calls.some((c) => c.startsWith("/api/agent/nest/acts"))).toBe(true);
    expect(calls.some((c) => c.startsWith("/api/admin/"))).toBe(false);
  });

  it("opens What your agents did on Get your agent set up while the member has no agent, and not once they do", async () => {
    state.setUp = false;
    show();
    const guide = await screen.findByTestId("nest-setup-guide");
    expect(within(guide).getByText("Get your agent set up")).toBeTruthy();
    expect(within(document.getElementById("what-your-agents-did")!).getByTestId("nest-setup-guide")).toBe(guide);
    cleanup();
    state.setUp = true;
    show();
    await screen.findByTestId("nest-acts");
    expect(screen.queryByTestId("nest-setup-guide")).toBeNull();
  });

  it("words each act from its parts, naming scopes by what they let a token do, never by their ids", async () => {
    const parted = { ...ACT, id: "ev-9", parts: { form: "minted", prefix: "vat_ab12", scopes: ["moon.read", "sessions.write"], until: "2027-03-08" } };
    const tool = { ...OLDER, id: "ev-8", parts: { form: "tool", tool: "mark_my_task", outcome: "asked" } };
    const base = answer;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).startsWith("/api/agent/nest/acts") ? ({ ok: true, status: 200, json: async () => ({ acts: [parted, tool], next: null }) } as any) : base(String(url)))));
    show();
    const list = await screen.findByTestId("nest-acts");
    const text = list.textContent ?? "";
    expect(text).toContain("read your moon, your roles, the season and your task board; add items to the agenda library for a circle's sessions, after your yes");
    expect(text).not.toContain("moon.read");
    expect(text).toContain("It lasts until March 8, 2027.");
    expect(text).toContain("Through the connector: mark my task, it asked for your yes first.");
  });

  it("leaves Get your agent set up and lists the new token as soon as the member mints one, with no reload", async () => {
    state.setUp = false;
    show();
    await screen.findByTestId("nest-setup-guide");
    await screen.findByTestId("nest-acts-empty");
    await userEvent.type(document.getElementById("agent-token-name") as HTMLInputElement, "laptop");
    await userEvent.click(screen.getByRole("button", { name: "Mint token" }));
    await waitFor(() => expect(screen.queryByTestId("nest-setup-guide")).toBeNull());
    expect(within(await screen.findByTestId("nest-acts")).getByText(ACT.what)).toBeTruthy();
    expect(screen.queryByTestId("nest-acts-empty")).toBeNull();
  });

  it("shows the admin doors to an admin only", async () => {
    show();
    expect(screen.queryByTestId("nest-admin")).toBeNull();
    cleanup();
    who.admin = true;
    show();
    const doors = screen.getByTestId("nest-admin");
    expect(within(doors).getByRole("link", { name: "What every agent did" }).getAttribute("href")).toBe("/admin?place=nest&view=did");
  });

  it("asks a signed-out visitor to sign in, and offers no token", () => {
    who.user = null;
    show();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login?next=%2Fnest");
    expect(screen.queryByRole("button", { name: "Make your token" })).toBeNull();
    expect(document.getElementById("make-your-token")).toBeNull();
  });
});
