// @vitest-environment jsdom
/** People and Launch, from the steward's side: what a silent chain may say, and that a press sends what was on the screen. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AdminPeople, HyphaLaunch } from "@shared/hyphaPeople";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-session" }));

import LaunchPart from "./LaunchPart";
import PeoplePart from "./PeoplePart";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
let sent: Array<{ method: string; url: string; body: any }>;
function serve(answers: Record<string, any>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url).replace("/api/admin/", "");
    if (init?.method) sent.push({ method: init.method, url: u, body: JSON.parse(String(init.body)) });
    const a = answers[u] ?? {};
    const status = a.status ?? 200;
    return { ok: status < 400, status, json: async () => (a.status ? a.body : a) };
  }));
}

const people = (over: Partial<AdminPeople> = {}): AdminPeople => ({
  on: true, because: "chosen", moduleOn: true, requests: [], linked: [], spaceId: "42", compared: null,
  signIn: { ready: false, started: false, missing: ["hypha.oauth_issuer"], redirectUri: "https://v.example/api/hypha/people/connected" }, ...over,
});
const launch = (over: Partial<HyphaLaunch> = {}): HyphaLaunch => ({
  steps: { space: "done", number: "done", voting: "todo", entry: "done", people: "todo", subscription: "done", token: "todo" },
  orgUrl: "https://app.hypha.earth/en/dho/our-place", spaceId: "42", spaceSlug: "our-place",
  paste: { name: "Our Place", purpose: "To live well", slug: "our-place" },
  space: { members: 2, linked: 1, quorum: 50, unity: 80, oneMemberOneVote: true, byInvitation: true },
  subscription: { active: false, paidUntil: null, trialLeft: true }, tokens: { linked: [], waiting: ["Beans"], stopped: [] }, ...over,
});

describe("the stewards' parts", () => {
  beforeEach(() => { sent = []; });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("confirms the address that was on the screen, and refuses only with a reason", async () => {
    serve({ "hypha/people": people({ requests: [{ id: "r1", userId: "u1", name: "Ana", address: A, profileSlug: "ana", askedAt: "2027-01-02T10:00:00Z", clash: true }] }) });
    render(<PeoplePart />);
    expect(await screen.findByText(/Somebody else here has this address/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "I checked, it is theirs" }));
    expect(sent).toEqual([{ method: "POST", url: "hypha/people/asks/r1/confirm", body: { address: A } }]);
    await userEvent.click(screen.getByRole("button", { name: "Send it back" }));
    expect((screen.getByRole("button", { name: "Send it back" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(screen.getByLabelText("What should they put right?"), "Wrong screen");
    await userEvent.click(screen.getByRole("button", { name: "Send it back" }));
    expect(sent.at(-1)).toEqual({ method: "POST", url: "hypha/people/asks/r1/refuse", body: { reason: "Wrong screen" } });
  });

  it("says Base did not answer, and lists nobody as missing", async () => {
    serve({ "hypha/people": people({ linked: [{ userId: "u1", name: "Ana", address: A, profileSlug: null, proof: "steward-checked" }] }) });
    render(<PeoplePart />);
    expect(await screen.findByText(/Base did not answer/)).toBeTruthy();
    expect(screen.queryByText(/Linked here, not in the space/)).toBeNull();
  });

  it("names a member's earlier wallet in the space", async () => {
    serve({ "hypha/people": people({ compared: { both: [], onlyThere: [{ address: B, name: "Ben" }], onlyHere: [{ name: "Ana", address: A }] } }) });
    render(<PeoplePart />);
    expect(await screen.findByText("Ben's earlier wallet")).toBeTruthy();
  });

  it("shows each step as the chain says it, and a silent one is not a failed one", async () => {
    serve({ "hypha/launch": launch() });
    const { container, unmount } = render(<LaunchPart />);
    expect(await screen.findByText(/4 of 7 done/)).toBeTruthy();
    const step = (id: string) => container.querySelector(`[data-step="${id}"]`) as HTMLElement;
    expect(step("voting").textContent).toMatch(/50% must vote, and 80%/);
    expect(within(step("voting")).getByRole("link").getAttribute("href")).toBe("https://app.hypha.earth/en/dho/our-place/agreements/create/change-voting-method");
    expect(step("subscription").textContent).toMatch(/free month/);
    // One unbroken address, on a page a founder opens on a phone: it has to be allowed to break.
    expect(within(step("space")).getByRole("link", { name: "https://app.hypha.earth/en/dho/our-place" }).className).toContain("overflow-wrap:anywhere");
    unmount();
    serve({ "hypha/launch": launch({ steps: { ...launch().steps, voting: "unread", people: "unread" }, space: null }) });
    const again = render(<LaunchPart />);
    await screen.findByText(/3 of 7|4 of 7/);
    const quiet = again.container.querySelector('[data-step="people"]') as HTMLElement;
    expect(quiet.textContent).toMatch(/Base did not answer/);
    expect(quiet.textContent).not.toMatch(/In the space: 0/);
  });

  it("saves the space's address and the number Hypha gives for it, and stops at a no", async () => {
    const fresh = launch({ steps: { ...launch().steps, space: "todo", number: "todo" }, orgUrl: "", spaceId: "", spaceSlug: null, space: null, subscription: null });
    serve({ "hypha/launch": fresh, "hypha/launch/number": { spaceId: "876" } });
    const { unmount } = render(<LaunchPart />);
    const box = await screen.findByLabelText(/paste its address here/);
    const save = screen.getByRole("button", { name: "Save and find its number" }) as HTMLButtonElement;
    await userEvent.type(box, "https://app.hypha.earth/our-place");
    expect(save.disabled).toBe(true);
    await userEvent.clear(box);
    await userEvent.type(box, "https://app.hypha.earth/es/dho/our-place/agreements?x=1");
    await userEvent.click(save);
    expect(sent).toEqual([
      { method: "PUT", url: "variables/hypha.org_url", body: { value: "https://app.hypha.earth/en/dho/our-place" } },
      { method: "PUT", url: "variables/hypha.space_id", body: { value: "876" } },
    ]);
    unmount();
    sent = [];
    serve({ "hypha/launch": fresh, "hypha/launch/number": { status: 404, body: { error: "Hypha knows no space at that address" } } });
    render(<LaunchPart />);
    await userEvent.type(await screen.findByLabelText(/paste its address here/), "https://app.hypha.earth/en/dho/nowhere");
    await userEvent.click(screen.getByRole("button", { name: "Save and find its number" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/knows no space/);
    expect(sent.map((s) => s.url)).toEqual(["variables/hypha.org_url"]);
  });
});
