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
const ACT = { id: "ev-1", kind: "agent_token", text: "minted agent token vat_ab12... (moon.read), expires 2027-03-08", at: "2026-12-08T10:00:00.000Z" };

function answer(url: string) {
  const body = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as any;
  if (url.startsWith("/api/agent/nest/acts")) return body({ acts: [ACT] });
  if (url === "/api/agent/setup") return body(SETUP);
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
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => answer(String(url))));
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

  it("lists what the member's own agents did", async () => {
    show();
    const list = await screen.findByTestId("nest-acts");
    expect(within(list).getByText(ACT.text)).toBeTruthy();
    const calls = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));
    expect(calls.some((c) => c.startsWith("/api/agent/nest/acts"))).toBe(true);
    expect(calls.some((c) => c.startsWith("/api/admin/"))).toBe(false);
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
