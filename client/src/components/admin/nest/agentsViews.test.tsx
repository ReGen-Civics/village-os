// @vitest-environment jsdom
/**
 * THE AGENTS SECTION'S VIEWS (design/AGENTS.md build steps 1 to 3), drawn over stubbed answers in the shapes the
 * existing routes give. Every call the views make is one of SECTION_READS, a GET, until a person presses Stop it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AgentsSection from "./AgentsSection";
import { forgetSharedReads, SECTION_READS } from "./agentReads";
import { Rail } from "./panel";
import { PLACE } from "./place";
import { DEFAULT_AGENT_ADMIN_PATHS } from "@shared/agentAdmin";
import { AWAITING_INSTRUCTION_CHECK } from "@shared/valueRoutes";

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
    "/api/agent/tokens": { body: { tokens: [{ id: "t-own", name: "My laptop", prefix: "abcd", scopes: ["admin"], createdAt: "2026-11-01T00:00:00Z", lastUsedAt: null, expiresAt: "2027-01-01T00:00:00Z", revokedAt: null, live: true }] } },
    "/api/admin/agent-accounts/ops/stop": { body: { userId: "ops", stopped: true, tokensEnded: 2 } },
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
  forgetSharedReads();
  window.history.replaceState({}, "", "/");
});

const draw = (view: string, params: Record<string, string> = {}) =>
  render(<AgentsSection view={view} params={params} token="pw" onOpenView={() => {}} />);

describe("What agents did", () => {
  it("lists every act and every refusal newest first, and says what the record does not hold", async () => {
    const calls = server();
    draw("did");
    expect(await screen.findByText(/^4 of the 4 newest agent acts\. From the agent record, read at /)).toBeTruthy();
    const list = screen.getByRole("list", { name: "What agents did" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toMatch(/An agent: Changed the Gardener role card\./);
    expect(rows[0].textContent).toMatch(/What it changed: Gardener\. No person confirmed it in the app\. The agent says Rye approved it: "yes, turn hers on"$/);
    expect(rows[1].textContent).toMatch(/Ops agent, an agent account: called Turn a member's task board on or off\./);
    expect(rows[1].textContent).toMatch(/It touched Jess\./);
    // A refusal reads "Refused" first, in its mark, and the rule it falls under sits under it.
    const mark = rows[2].querySelector("[data-kind]") as HTMLElement;
    expect(mark.dataset.kind).toBe("refused");
    expect(mark.textContent).toBe("Refused");
    expect(rows[2].textContent).toMatch(/Under the rule: Applicant and member personal data/);
    expect(rows[3].textContent).toMatch(/Rye's own connector/);
    expect(rows[3].textContent).toMatch(/For Rye, acting only as them\./);
    // What the record never holds is said once, above the list, and no row repeats it.
    expect(screen.getByText(/^Not recorded for any act: the words of the instruction/)).toBeTruthy();
    for (const row of rows) expect(row.textContent).not.toMatch(/not recorded|answers to|not built/i);
    // The raw route waits behind "more", never in the sentence.
    const routeOf = rows[1].querySelector(".agents-route") as HTMLElement;
    expect(routeOf.closest("details")).toBeTruthy();
    expect(rows[1].querySelector(".kit-row-title")!.textContent).not.toMatch(/\/api\//);

    for (const c of calls) {
      expect(c.method).toBe("GET");
      expect(SECTION_READS as readonly string[]).toContain(c.url);
    }
  });

  it("narrows to one kind from the view's address", async () => {
    server();
    draw("did", { kind: "refused" });
    expect(await screen.findByText(/^1 of the 4 newest agent acts\./)).toBeTruthy();
  });

  it("draws the Block line when the record is refused, and the gap when only approvals are", async () => {
    server({ "/api/admin/agent-actions": { status: 401, body: { error: "auth_required" } } });
    draw("did");
    expect(await screen.findByText("Opens to admins. Ask a founder to open it for you.")).toBeTruthy();
    cleanup();
    forgetSharedReads();
    server({ "/api/admin/agent-approvals": { status: 403, body: { error: "person_only" } } });
    draw("did");
    expect(await screen.findByText(/^Approved writes open only to a person's admin account/)).toBeTruthy();
  });

  it("says so when no agent has acted", async () => {
    server({ "/api/admin/agent-actions": { body: { actions: [] } }, "/api/admin/agent-approvals": { body: { writes: [] } } });
    draw("did");
    expect(await screen.findByText("No agent has used the admin or Sera tools yet.")).toBeTruthy();
  });

  it("says what the record holds, and that proposals are not in it", async () => {
    server({ "/api/admin/agent-actions": { body: { actions: [] } }, "/api/admin/agent-approvals": { body: { writes: [] } } });
    draw("did");
    const lede = await screen.findByText(/through the connector's admin and Sera tools/);
    expect(lede.textContent).toContain("Changes an agent proposes are not listed here; they wait in the Hall.");
    expect(lede.textContent).not.toMatch(/^Everything/);
  });
});

describe("Each agent", () => {
  it("shows each agent account, its mark, what is not shown, and its last act", async () => {
    const calls = server();
    draw("agents");
    const card = await screen.findByRole("article", { name: "Ops agent" });
    expect(await within(card).findByText(/Marked as an agent's by Rye on/)).toBeTruthy();
    expect(within(card).getByText(/It may hold the admin scope/)).toBeTruthy();
    expect(within(card).getByText(/^No person is named\. Every agent account will name the one person it answers to/)).toBeTruthy();
    expect(within(card).getByText(/^Not shown to an admin today/)).toBeTruthy();
    expect(within(card).getByText(/The record shows it acting with 1 key\./)).toBeTruthy();
    // The stop holds now (shared/agentStop.ts), so the line saying it did not is gone.
    expect(screen.queryByText(/A stop that holds until a person lifts it is not built yet/)).toBeNull();
    expect(screen.getByText("Full access is off. No role's agent has it.")).toBeTruthy();
    // Your own connector: its name and the start of its key, as Your agent shows it.
    expect(screen.getByText("My laptop")).toBeTruthy();
    expect(screen.getByText(/^Key starting abcd\.\.\., made/)).toBeTruthy();
    expect(calls.every((c) => c.method === "GET" && (SECTION_READS as readonly string[]).includes(c.url))).toBe(true);
  });

  it("opens each agent's place on Players, and the full-access seat's, by a link that reads and writes nothing", async () => {
    const calls = server();
    draw("agents");
    const card = await screen.findByRole("article", { name: "Ops agent" });
    const door = within(card).getByRole("link", { name: "Open it on Players" }) as HTMLAnchorElement;
    expect(door.getAttribute("href")).toBe("/admin?tab=players&agent=ops");
    expect(within(card).getByText(/^What it may do is changed on Players, by a person\./)).toBeTruthy();
    const full = screen.getByRole("link", { name: "Open full access on Players" }) as HTMLAnchorElement;
    expect(full.getAttribute("href")).toBe("/admin?tab=players&agent=full-access");
    // A link only: every call the view made is still one of its own reads.
    expect(calls.every((c) => c.method === "GET" && (SECTION_READS as readonly string[]).includes(c.url))).toBe(true);
  });

  it("asks for a reason and once in the page before Stop it, and calls the held stop only on the yes", async () => {
    const calls = server();
    draw("agents");
    const card = await screen.findByRole("article", { name: "Ops agent" });
    // What it does is drawn at the moment of the press, never standing open under the button.
    expect(within(card).queryByText(/The account itself stays/)).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Stop Ops agent" }));
    expect(within(card).getByText(/The account itself stays/)).toBeTruthy();
    expect(within(card).getByText(/^Stop Ops agent now\? Its sessions and keys end, and it cannot sign in or make a key until a person lifts the stop\./)).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Not yet" }));
    expect(calls.some((c) => c.method !== "GET")).toBe(false);
    fireEvent.click(within(card).getByRole("button", { name: "Stop Ops agent" }));
    fireEvent.change(within(card).getByLabelText("Why, in a line (kept in the record)"), { target: { value: "it kept retrying a refused path" } });
    fireEvent.click(within(card).getByRole("button", { name: "Yes, stop it" }));
    expect(await within(card).findByText(/^Ops agent is stopped\. 2 agent keys ended\. It gets no new key and cannot sign in until a person lifts the stop\./)).toBeTruthy();
    const writes = calls.filter((c) => c.method !== "GET");
    expect(writes).toEqual([{ url: "/api/admin/agent-accounts/ops/stop", method: "PUT" }]);
  });

  it("a stopped agent's card says who stopped it, when and why, and lifts it only on the yes", async () => {
    const calls = server({
      "/api/admin/agent-accounts": { body: { agents: ["ops"], stops: [{ userId: "ops", at: "2026-11-28T21:04:00Z", by: "rye", reason: "it kept retrying a refused path" }] } },
    });
    draw("agents");
    const card = await screen.findByRole("article", { name: "Ops agent" });
    expect(await within(card).findByText(/^Stopped by Rye on .+: "it kept retrying a refused path"\. It gets no new key and cannot sign in until a person lifts the stop\./)).toBeTruthy();
    expect(within(card).queryByRole("button", { name: "Stop Ops agent" })).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Lift the stop" }));
    expect(within(card).getByText("Lift the stop on Ops agent? It can make a key and sign in again at once.")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Not yet" }));
    expect(calls.some((c) => c.method !== "GET")).toBe(false);
    fireEvent.click(within(card).getByRole("button", { name: "Lift the stop" }));
    fireEvent.click(within(card).getByRole("button", { name: "Yes, lift it" }));
    await waitFor(() => expect(calls.filter((c) => c.method !== "GET")).toEqual([{ url: "/api/admin/agent-accounts/ops/stop", method: "PUT" }]));
  });

  it("draws the Block line for an account the agent list refuses", async () => {
    server({ "/api/admin/agent-accounts": { status: 401, body: { error: "auth_required" } } });
    draw("agents");
    await waitFor(() => expect(screen.getAllByText("Opens to admins. Ask a founder to open it for you.").length).toBeGreaterThan(0));
  });
});

describe("the guide is given none of this", () => {
  it("is imported by nothing outside its own folder (the shell reads place.ts and panel.tsx by its glob)", () => {
    const root = path.resolve(__dirname, "../../..");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(e.name) && /(from|import\()\s*["'][^"']*admin\/nest\//.test(fs.readFileSync(full, "utf8"))) hits.push(path.relative(root, full).split(path.sep).join("/"));
      }
    };
    walk(root);
    expect(hits.filter((f) => !f.startsWith("components/admin/nest/")).sort()).toEqual([]);
  });
});

describe("What agents may do", () => {
  it("says the agents' list is one list shared by every agent (P4-12)", async () => {
    server();
    draw("may");
    const title = await screen.findByText("The agents' list, as this village keeps it");
    const line = screen.getByText("One list, shared by every agent in this village. A change to it applies to all of them.");
    // Said directly under the list's title, before the list itself.
    expect(title.nextElementSibling).toBe(line);
  });

  it("draws the three shelves, read only, with the middle one open", async () => {
    const calls = server();
    draw("may");
    expect(await screen.findByRole("heading", { name: "A person's alone" })).toBeTruthy();
    // The count is the list's own length, so a route added to or taken off that list cannot leave this number stale.
    const n = AWAITING_INSTRUCTION_CHECK.length;
    expect(screen.getByRole("heading", { name: `${n} routes that can move value, left as they are` })).toBeTruthy();
    // Every number in the first line is computed: refused to a listed agent on the shipped list, reached under full access.
    expect(screen.getByText(`The founder left these ${n} routes as they are. Today the connector refuses an agent on the agents' list ${n} of the ${n}, and the full-access role's agent reaches 0.`)).toBeTruthy();
    // The route lists fold to one line each; the first shelf's rules stay open.
    const folds = Array.from(document.querySelectorAll("details.agents-fold")) as HTMLDetailsElement[];
    expect(folds.length).toBeGreaterThan(10);
    expect(folds.every((d) => !d.open)).toBe(true);
    expect(screen.getByText(/^events, \d+ routes$/)).toBeTruthy();
    expect(document.querySelectorAll("[data-rule]").length).toBeGreaterThan(5);
    expect(screen.getByRole("heading", { name: "Open by the founder's ruling" })).toBeTruthy();
    expect(screen.getByText(/NO leave them open to agents\./)).toBeTruthy();
    expect(screen.queryByText(/needs a recorded instruction/i)).toBeNull();
    // No control on the page changes a list: no button at all once read.
    const page = document.querySelector('[data-agents-view="may"]') as HTMLElement;
    expect(within(page).queryAllByRole("button")).toHaveLength(0);
    expect(page.querySelectorAll("input, select, textarea")).toHaveLength(0);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
  });
});

describe("the Macaw Nest as its own place", () => {
  it("declares its three views and its door", () => {
    expect(PLACE.views!.map((v) => v.key)).toEqual(["did", "agents", "may"]);
    expect(PLACE.first).toBe("did");
  });

  it("its Filter disclosure is open where the Rail is drawn and its summary carries a drawn marker (train 155, item 5)", async () => {
    server();
    window.history.replaceState({}, "", "/admin?place=nest&view=did");
    // Narrow: the Rail used to draw the filters closed below the wide width.
    const mm = vi.fn((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.stubGlobal("matchMedia", mm);
    window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
    const { container } = render(<Rail tab={null} view="did" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByRole("button", { name: "Refused" });
    const filters = container.querySelector("details[data-agents-filters]") as HTMLDetailsElement;
    expect(filters.open).toBe(true);
    const summary = filters.querySelector(":scope > summary")!;
    expect(summary.querySelector(".agents-marker")).toBeTruthy();
    expect(summary.querySelector(".agents-marker")!.getAttribute("aria-hidden")).toBe("true");
    vi.unstubAllGlobals();
  });

  it("puts What agents did's filters in its Rail, read from the view's address", async () => {
    server();
    window.history.replaceState({}, "", "/admin?place=nest&view=did&kind=refused");
    const opened: Array<[string, Readonly<Record<string, string>> | undefined]> = [];
    render(<Rail tab={null} view="did" onOpenTab={() => {}} onOpenView={(v, p) => opened.push([v, p])} />);
    const refused = await screen.findByRole("button", { name: "Refused" });
    expect(refused.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Read" }));
    expect(opened).toEqual([["did", { kind: "read" }]]);
    cleanup();
    forgetSharedReads();
    const { container } = render(<Rail tab={null} view="agents" onOpenTab={() => {}} onOpenView={() => {}} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("the Nest, when a read FAILS (QA P9-8, P9-9)", () => {
  it("P9-8: players and audit answering 500 say each fact is not known, and never 'is not an admin' or 'not among the 200 newest'", async () => {
    server({ "/api/admin/players": { status: 500, body: { error: "boom" } }, "/api/admin/audit": { status: 500, body: { error: "boom" } } });
    const { container } = draw("agents");
    await waitFor(() => expect(container.querySelector('[data-agents-card="ops"]')?.textContent).toContain("Whether the account is an admin is not known"));
    const card = container.querySelector('[data-agents-card="ops"]') as HTMLElement;
    expect(card.textContent).toContain("Who marked it is not known: the admin record didn't load.");
    expect(card.textContent).not.toContain("the account is not an admin");
    expect(card.textContent).not.toContain("not among the 200 newest");
  });

  it("P9-9: agent-approvals and agent-accounts failing on What agents did are said, with Read it again; {} on Each agent is a failed read", async () => {
    server({ "/api/admin/agent-approvals": { status: 500, body: { error: "boom" } }, "/api/admin/agent-accounts": { status: 500, body: { error: "boom" } } });
    const did = draw("did");
    const line = await did.findByText("The approved writes didn't load, so who directed each act is not shown here.");
    expect(line.closest("[role=alert]")?.textContent).toContain("The list of agent accounts didn't load");
    did.unmount();
    forgetSharedReads();
    server({ "/api/admin/agent-accounts": { body: {} } });
    const each = draw("agents");
    expect(await each.findByText(/didn't load/)).toBeTruthy();
    expect(each.container.textContent).not.toContain("No account is marked as an agent's yet");
  });
});
