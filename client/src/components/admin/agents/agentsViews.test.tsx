// @vitest-environment jsdom
/**
 * THE AGENTS SECTION'S VIEWS (design/AGENTS.md build steps 1 to 3), drawn over stubbed answers in the shapes the
 * existing routes give. Every call the views make is one of SECTION_READS, a GET, until a person presses Stop it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import AgentsSection from "./AgentsSection";
import { SECTION_READS } from "./agentReads";
import { DEFAULT_AGENT_ADMIN_PATHS } from "@shared/agentAdmin";

const ACTIONS = [
  { id: "a1", tokenId: "tok-1", actorUserId: "ops", scope: "admin", tool: "admin_request", method: "PUT", path: "/api/admin/member-tasks/access/jess", subjectUserId: "jess", subjectName: "Jess", state: "done", createdAt: "2026-11-20T14:02:00Z", undoneAt: null, undoneByUserId: null },
  { id: "a2", tokenId: "tok-1", actorUserId: "ops", scope: "admin", tool: "admin_request", method: "PUT", path: "/api/admin/players/jess/role", subjectUserId: null, state: "refused", createdAt: "2026-11-20T13:40:00Z", undoneAt: null, undoneByUserId: null },
  { id: "a3", tokenId: "tok-9", actorUserId: "rye", scope: "admin", tool: "admin_request", method: "GET", path: "/api/sessions", subjectUserId: null, state: "done", createdAt: "2026-11-19T09:10:00Z", undoneAt: null, undoneByUserId: null },
];
const APPROVALS = [{ writeKey: "w1", at: "2026-11-20T15:00:00Z", what: "Changed the Gardener role card", target: "Gardener", approvedBy: "Rye", approvalNote: "yes, turn hers on", text: "", memory: "sent", memoryError: null }];
const PLAYERS = [
  { id: "ops", name: "Ops agent", role: "admin", adminVia: [] },
  { id: "rye", name: "Rye", role: "founder", adminVia: [] },
  { id: "jess", name: "Jess", role: "member", adminVia: [] },
];

type Answer = { status?: number; body: unknown };
function server(over: Record<string, Answer> = {}) {
  const answers: Record<string, Answer> = {
    "/api/admin/agent-actions": { body: { actions: ACTIONS } },
    "/api/admin/agent-approvals": { body: { writes: APPROVALS } },
    "/api/admin/agent-accounts": { body: { agents: ["ops"] } },
    "/api/admin/agent-accounts/full-access": { body: { on: false, roleId: null, roleName: null, setBy: null, setAt: null, readsOpen: false, roles: [] } },
    "/api/admin/agent-admin-paths": { body: { document: DEFAULT_AGENT_ADMIN_PATHS, shipped: DEFAULT_AGENT_ADMIN_PATHS, edited: false, alwaysAPerson: [], leadApprovedWrites: { on: true, routes: [] } } },
    "/api/admin/players": { body: PLAYERS },
    "/api/admin/audit": { body: [{ id: 1, at: "2026-11-03T08:00:00Z", actorUserId: "rye", action: "marked an account as an agent's, ending 0 agent tokens", targetType: "user", targetId: "ops" }] },
    "/api/agent/tokens": { body: { tokens: [] } },
    ...over,
  };
  const calls: Array<{ url: string; method: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url).split("?")[0];
      calls.push({ url: path, method: init?.method ?? "GET" });
      const a = answers[path] ?? { status: 404, body: { error: "Not found" } };
      return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
    }),
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const draw = (view: string, params: Record<string, string> = {}) =>
  render(<AgentsSection view={view} params={params} token="pw" onOpenView={() => {}} />);

describe("What agents did", () => {
  it("lists every act and every refusal newest first, and says what the record does not hold", async () => {
    const calls = server();
    draw("did");
    expect(await screen.findByText("4 of the 4 newest agent acts.")).toBeTruthy();
    const list = screen.getByRole("list", { name: "What agents did" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toMatch(/An agent: Changed the Gardener role card\./);
    expect(rows[0].textContent).toMatch(/The agent says Rye approved it: "yes, turn hers on"\. No person confirmed it in the app\./);
    expect(rows[1].textContent).toMatch(/Ops agent, an agent account: called Turn a member's task board on or off\./);
    expect(rows[1].textContent).toMatch(/It touched Jess\. Who told it is not recorded\./);
    expect(rows[2].textContent).toMatch(/A guard refused it\. The record keeps no reason\. This path falls under a rule:/);
    expect(rows[3].textContent).toMatch(/Rye's own connector/);
    expect(rows[3].textContent).toMatch(/For Rye: it acts only as them\./);
    expect(screen.getByText(/^Not recorded: the words of the instruction, and why a guard refused\./)).toBeTruthy();
    expect(screen.getByText("4 of the 4 newest agent acts.")).toBeTruthy();
    for (const c of calls) {
      expect(c.method).toBe("GET");
      expect(SECTION_READS as readonly string[]).toContain(c.url);
    }
  });

  it("narrows to one kind from the view's address", async () => {
    server();
    draw("did", { kind: "refused" });
    expect(await screen.findByText("1 of the 4 newest agent acts.")).toBeTruthy();
  });

  it("draws the Block line when the record is refused, and the gap when only approvals are", async () => {
    server({ "/api/admin/agent-actions": { status: 401, body: { error: "auth_required" } } });
    draw("did");
    expect(await screen.findByText("Opens to admins. Ask a founder to open it for you.")).toBeTruthy();
    cleanup();
    server({ "/api/admin/agent-approvals": { status: 403, body: { error: "person_only" } } });
    draw("did");
    expect(await screen.findByText(/^Approved writes open only to a person's admin account/)).toBeTruthy();
  });

  it("says so when no agent has acted", async () => {
    server({ "/api/admin/agent-actions": { body: { actions: [] } }, "/api/admin/agent-approvals": { body: { writes: [] } } });
    draw("did");
    expect(await screen.findByText("No agent has acted yet.")).toBeTruthy();
  });
});
