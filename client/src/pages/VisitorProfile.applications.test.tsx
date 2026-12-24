// @vitest-environment jsdom
/**
 * THE VISITOR'S APPLICATIONS HAVE AN ADDRESS (ops, 7 Dec 2026): every screen after Send links to
 * /visitor#applications, so the section carries that id and the page brings it into view once it is drawn. A confirmed
 * application opens its own page from here, and a page that could not be read never asks for a code (23 Dec 2026).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IKIGAI_KEY } from "@shared/roleDiscover";
import VisitorProfile from "./VisitorProfile";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const PROFILE = {
  name: "Rowan",
  email: "rowan@gmail.com",
  whatsapp: null,
  link: null,
  interest: null,
  updates: null,
  verifiedAt: "2026-12-07T00:00:00Z",
  firstSeen: "2026-12-07T00:00:00Z",
  viaGoogle: false,
  applications: [{ id: "op-1", roles: ["Community Building Steward"], status: "confirmed", sentAt: "2026-12-07T00:00:00Z", decidedAt: null, open: true, statusToken: "signed.for/op-1" }],
  forms: [],
  pages: [],
  invite: null,
};

let scrolled: Element[] = [];
beforeEach(() => {
  scrolled = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  } as typeof Element.prototype.scrollIntoView;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ profile: PROFILE }), { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("/visitor#applications", () => {
  it("lands on the applications, and a confirmed one opens its own page, with no second proof", async () => {
    window.history.replaceState(null, "", "/visitor#applications");
    render(<VisitorProfile />);
    await screen.findByText("Community Building Steward");
    const section = document.getElementById("applications") as HTMLElement;
    expect(section.querySelector("h2")?.textContent).toBe("Your applications");
    await waitFor(() => expect(scrolled).toContain(section));
    expect(screen.getByRole("link", { name: "See where your proposal is" }).getAttribute("href")).toBe("/application-status/op-1?token=signed.for%2Fop-1");
    expect(section.textContent).not.toMatch(/linked in the email/);
  });

  it("without a link of its own, it says where the page is linked instead", async () => {
    const [{ statusToken: _none, ...plain }] = PROFILE.applications;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ profile: { ...PROFILE, applications: [plain] } }), { status: 200, headers: { "content-type": "application/json" } })));
    render(<VisitorProfile />);
    await screen.findByText("Community Building Steward");
    expect(screen.queryByRole("link", { name: "See where your proposal is" })).toBeNull();
    expect(document.querySelector("[data-visitor-status-hint]")?.textContent).toMatch(/status page linked in the email/);
  });

  it.each([
    ["the line dropped", async () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the server answered with a fault", async () => new Response("", { status: 503 })],
    ["the connection asked too often", async () => new Response(JSON.stringify({ error: "slow_down" }), { status: 429, headers: { "content-type": "application/json" } })],
  ])("when %s it says it could not open, never that they are signed out, and opens on the next try", async (_why, answer) => {
    const fetched = vi.fn(answer as () => Promise<Response>);
    vi.stubGlobal("fetch", fetched);
    render(<VisitorProfile />);
    expect(await screen.findByRole("heading", { name: "We couldn't open your profile just now" })).toBeTruthy();
    expect(screen.queryByText(/6-digit code/)).toBeNull();
    fetched.mockImplementation(async () => new Response(JSON.stringify({ profile: PROFILE }), { status: 200, headers: { "content-type": "application/json" } }));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Community Building Steward")).toBeTruthy();
  });

  it("asks for a code only when the server says nobody is signed in here (control)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "visitor_required" }), { status: 401, headers: { "content-type": "application/json" } })));
    render(<VisitorProfile />);
    expect(await screen.findByRole("link", { name: "Sign in with a code" })).toBeTruthy();
  });

  it("deleting their data takes the unsent proposals this browser keeps with it, and only once the server has deleted", async () => {
    const mine = ["apply-draft:v1:public:r-gate", "apply-draft:v1:by:rowan%40gmail.com:public:r-host", "apply-carried-draft:v1:public", "propose-quest-draft", "amora-work-with-us-draft", "amora-work-with-us-draft:by:rowan%40gmail.com:", `${IKIGAI_KEY}:by:rowan%40gmail.com:`]; // brand-ok: the form's real key
    for (const k of [...mine, "something-else"]) window.localStorage.setItem(k, "{}");
    let deleted = 503;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => new Response(JSON.stringify(init?.method === "DELETE" ? { ok: deleted === 200, error: "failed" } : { profile: PROFILE }), { status: init?.method === "DELETE" ? deleted : 200, headers: { "content-type": "application/json" } })));
    render(<VisitorProfile />);
    const form = (await screen.findByRole("button", { name: "Delete my data" })).closest("form") as HTMLFormElement;
    fireEvent.change(form.querySelector("input") as HTMLInputElement, { target: { value: "delete" } });
    fireEvent.submit(form);
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(Object.keys(window.localStorage).sort()).toEqual([...mine, "something-else"].sort());
    deleted = 200;
    fireEvent.submit(form);
    await waitFor(() => expect(Object.keys(window.localStorage)).toEqual(["something-else"]));
    window.localStorage.clear();
  });

  it("scrolls nowhere without a hash", async () => {
    window.history.replaceState(null, "", "/visitor");
    render(<VisitorProfile />);
    await screen.findByText("Community Building Steward");
    expect(scrolled).toHaveLength(0);
  });
});
