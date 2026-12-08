// @vitest-environment jsdom
/**
 * CONNECTING CLAUDE, FINDABLE TODAY (the Macaw Nest audit, F2 and F3, 8 Dec 2026).
 *
 *   1. The connector's address is in sight the moment the panel draws, with no key saved and the section still folded,
 *      and it says there is no secret to copy. It used to show only right after a key was saved.
 *   2. Saving an Anthropic key turns that one card into "One more step": one address on the page, never two.
 *   3. A token starts on what it is for: Claude through the connector starts on the connector's own ticks, a script on
 *      the reads, and the member can switch between them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import YourAgentPanel, { SCOPE_WORDS } from "./YourAgentPanel";
import { AGENT_SCOPES } from "../../../server/lib/agentTokens";

vi.mock("@/components/voice/VoiceArea", () => ({ default: () => null }));

const SCOPES = ["calendar.read", "directory.read", "me.read", "moon.read", "sessions.write", "tasks.write"];
const SETUP = { origin: "https://village.example.org", skillsUrl: "", openapiUrl: "", tokenEnvVar: "VILLAGE_AGENT_TOKEN", scopes: SCOPES, readScopes: ["calendar.read", "directory.read", "me.read"], intentsOpen: false, memberSecrets: true, memberSecretsSentence: "", providers: [], signatureHeader: "" };

function answer(url: string, init?: RequestInit) {
  const body = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as any;
  if (url === "/api/agent/setup") return body(SETUP);
  if (url === "/api/agent/tokens") return body({ tokens: [] });
  if (url === "/api/agent/inbox") return body({ inbox: null, deliveries: [] });
  if (url === "/api/agent/key") return init?.method === "PUT" ? body({ ok: true }) : body({ key: null });
  if (url === "/api/agent/profile") return body({ profile: { aboutMe: "", aboutTier: "private", matchingConsent: false }, consentSentence: "" });
  if (url === "/api/agent/statements") return body({ statements: [] });
  if (url === "/api/agent/drafts") return body({ drafts: [] });
  return body({});
}

beforeEach(() => {
  try { window.localStorage.clear(); } catch { /* refused */ }
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => answer(String(url), init)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ticked = (scope: string) => (screen.getByText(scope).closest("label")!.querySelector("input") as HTMLInputElement).checked;

describe("your agent, connecting Claude", () => {
  it("shows the connector's address at once, folded and with no key saved, and says there is no secret to copy", async () => {
    render(<YourAgentPanel person="u-1" />);
    await waitFor(() => expect(screen.getByTestId("connector-url").textContent).toBe("https://village.example.org/api/agent/v1/mcp"));
    expect(screen.getByTestId("connector-standing")).toBeTruthy();
    expect(screen.getByTestId("connector-no-secret")).toBeTruthy();
    // The section is still folded: the address sits above it.
    expect(document.getElementById("agent-body")!.hidden).toBe(true);
    expect(screen.queryByRole("button", { name: "Got it" })).toBeNull();
  });

  it("is still there for a member who dismissed the old pop-up in this browser", async () => {
    window.localStorage.setItem("village.connectorSetup.dismissed.u-1", "1");
    render(<YourAgentPanel person="u-1" />);
    await waitFor(() => expect(screen.getByTestId("connector-standing")).toBeTruthy());
  });

  it("turns into One more step when an Anthropic key is saved, with one address on the page", async () => {
    render(<YourAgentPanel person="u-1" />);
    await userEvent.click(screen.getByRole("button", { name: "Set up" }));
    await userEvent.type(await screen.findByLabelText("API key"), "sk-ant-0123456789");
    await userEvent.click(screen.getByRole("button", { name: "Save key" }));
    await waitFor(() => expect(screen.getByTestId("connector-setup")).toBeTruthy());
    expect(screen.getByText("One more step")).toBeTruthy();
    expect(screen.getAllByTestId("connector-url")).toHaveLength(1);
  });

  it("starts a token for Claude on the connector's ticks, and a script on the reads", async () => {
    render(<YourAgentPanel person="u-1" />);
    await userEvent.click(screen.getByRole("button", { name: "Set up" }));
    await screen.findByText("moon.read");
    expect(ticked("moon.read")).toBe(true);
    expect(ticked("sessions.write")).toBe(true);
    expect(ticked("calendar.read")).toBe(false);
    await userEvent.click(screen.getByRole("radio", { name: "A script or another tool" }));
    expect(ticked("moon.read")).toBe(false);
    expect(ticked("calendar.read")).toBe(true);
    expect(ticked("me.read")).toBe(true);
    await userEvent.click(screen.getByRole("radio", { name: "Claude, or another assistant, through the connector" }));
    expect(ticked("moon.read")).toBe(true);
  });
});

describe("your agent, the words for each scope", () => {
  it("has words for every scope the server knows, never the scope's own id", () => {
    const missing = AGENT_SCOPES.filter((s) => !SCOPE_WORDS[s] || SCOPE_WORDS[s].message === s);
    expect(missing).toEqual([]);
  });

  it("says every scope through the catalog, so a member reading in Spanish is not handed English", () => {
    // Each sentence is a Lingui message (an id and its English), never a bare string the catalog cannot reach.
    const bare = Object.entries(SCOPE_WORDS).filter(([, w]) => typeof w === "string" || !(w as { id?: unknown }).id).map(([s]) => s);
    expect(bare).toEqual([]);
  });
});
