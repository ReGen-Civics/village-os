// @vitest-environment jsdom
/**
 * A VISITOR'S HUMAN DESIGN AND GENE KEYS ON THE MEMBER'S OWN PAGE (the lead, 7 Dec 2026, Q2). /visitor/gene-keys
 * is client/src/pages/GeneKeys.tsx reading and saving only through /api/visitor/me/gene-keys
 * (server/routes/visitorGeneKeys.ts): no member route, no "who sees" step, and no birth detail in what it sends.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }), useOptionalAuth: () => ({ user: null }) }));
// The module as the app's provider reports it. Undefined by default; the page must read nothing of a member's
// own even when the provider says the module is open, which is the only time a visitor reaches the steps.
const provider = vi.hoisted(() => ({ geneKeys: undefined as { id: string; lifecycle: string } | undefined }));
vi.mock("@/modules/ModuleProvider", () => ({
  useModules: () => ({ loaded: true, modules: provider.geneKeys ? [provider.geneKeys] : [], signInToSee: [], failed: false }),
  useModule: (id: string) => (id === "gene-keys" ? provider.geneKeys : undefined),
}));

import { VisitorGeneKeys } from "./GeneKeys";

const ok = (body: unknown, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": typeof body === "string" ? "text/plain" : "application/json" } });
const PLACES = "# towns\nAmerica/New_York\n\nNew York\t\tUS\t0\t40.71\t-74.01\n";

let sent: Array<{ path: string; method: string; body: string }> = [];
let standing: { status: number; body: unknown } = { status: 200, body: { geneKeys: null, fromApplication: null } };

beforeEach(() => {
  provider.geneKeys = undefined;
  sent = [];
  standing = { status: 200, body: { geneKeys: null, fromApplication: null } };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (p: string, init?: RequestInit) => {
      const path = String(p);
      const method = init?.method ?? "GET";
      sent.push({ path, method, body: typeof init?.body === "string" ? init.body : "" });
      if (path === "/api/visitor/me/gene-keys/places") return ok(PLACES);
      if (path === "/api/visitor/me/gene-keys" && method === "PUT") return ok({ geneKeys: null });
      if (path === "/api/visitor/me/gene-keys") return ok(standing.body, standing.status);
      return ok({});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/visitor/gene-keys", () => {
  it("says so plainly when the module is closed to visitors, and asks a stranger to sign in", async () => {
    // Off or preview (404), and members only (401 auth_required): both closed to a visitor, never "sign in".
    for (const closed of [{ status: 404, body: { error: "module_disabled" } }, { status: 401, body: { error: "auth_required", module: "gene-keys" } }]) {
      standing = closed;
      render(<VisitorGeneKeys />);
      expect(await screen.findByText("Human Design and Gene Keys are not open to visitors yet.")).toBeTruthy();
      expect(screen.getByRole("link", { name: "Back to your profile" }).getAttribute("href")).toBe("/visitor#about");
      expect(screen.queryByRole("link", { name: "Sign in with your email" })).toBeNull();
      cleanup();
    }
    standing = { status: 401, body: { error: "visitor_required" } };
    render(<VisitorGeneKeys />);
    expect((await screen.findByRole("link", { name: "Sign in with your email" })).getAttribute("href")).toBe("/visitor/sign-in");
  });

  it("offers back what they wrote about their Human Design in an application", async () => {
    standing = { status: 200, body: { geneKeys: null, fromApplication: "Projector, 4/6, emotional authority." } };
    render(<VisitorGeneKeys />);
    expect(await screen.findByText("Projector, 4/6, emotional authority.")).toBeTruthy();
    expect(screen.getByText("In your application you wrote")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to your profile" }).getAttribute("href")).toBe("/visitor#about");
    // The town list comes through the visitor's own door (read once per page load, so only here).
    await waitFor(() => expect(sent.some((s) => s.path === "/api/visitor/me/gene-keys/places")).toBe(true));
  });

  it("finds the lines on the device and saves only the chart and sign numbers, through the visitor's own door", async () => {
    const { container } = render(<VisitorGeneKeys />);
    await screen.findByText("When and where were you born?");
    fireEvent.change(container.querySelector('input[type="date"]')!, { target: { value: "1990-06-15" } });
    fireEvent.change(container.querySelector('input[type="time"]')!, { target: { value: "14:30" } });
    await waitFor(() => expect((document.getElementById("gk-town") as HTMLInputElement).placeholder).not.toBe("Loading towns"));
    fireEvent.change(document.getElementById("gk-town")!, { target: { value: "New Yo" } });
    fireEvent.click(await screen.findByRole("button", { name: /New York/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show my lines" }));
    // One more check only when the time sits close to a change; then their own time's window.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save my lines" }) ?? screen.queryByText("Your time")).toBeTruthy());
    if (!screen.queryByRole("button", { name: "Save my lines" })) fireEvent.click(screen.getByText("Your time"));
    expect(screen.queryByText("Who sees your lines?")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Save my lines" }));
    await screen.findByText(/If you are invited in, they come with you, hidden until you choose to show them/);
    const put = sent.filter((s) => s.method === "PUT");
    expect(put.map((s) => s.path)).toEqual(["/api/visitor/me/gene-keys"]);
    const body = JSON.parse(put[0].body);
    expect(Object.keys(body).sort()).toEqual(["chart", "signs", "source"]);
    for (const leak of ["1990", "14:30", "New York", "40.71"]) expect(put[0].body).not.toContain(leak);
    expect(sent.some((s) => s.path.startsWith("/api/gene-keys/"))).toBe(false);
    expect(screen.getByRole("link", { name: "See them on your profile" }).getAttribute("href")).toBe("/visitor#about");
    expect(screen.queryByRole("link", { name: "Pull today's card" })).toBeNull();
  });

  it("reads no member route while the module is public, the only time a visitor reaches the steps", async () => {
    provider.geneKeys = { id: "gene-keys", lifecycle: "public" };
    render(<VisitorGeneKeys />);
    await screen.findByText("When and where were you born?");
    expect(sent.filter((s) => s.path.startsWith("/api/gene-keys")).map((s) => s.path)).toEqual([]);
  });
});
