// @vitest-environment jsdom
/** The member's Hypha account: when the card is silent, what it says before an ask, and what a sign-in leaves on the page. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MyHypha } from "@shared/hyphaPeople";

vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-session" }));
vi.mock("./HyphaBridgeCard", () => ({ default: () => <p>the way home</p> }));

import HyphaProfileCard from "./HyphaProfileCard";

const A = "0x1111111111111111111111111111111111111111";
const mine = (over: Partial<MyHypha> = {}): MyHypha => ({ open: true, signIn: false, linked: null, request: null, moving: false, ...over });

let posts: Array<{ path: string; body: any }>;
function serve(state: MyHypha, answer: { status: number; body: any } = { status: 200, body: {} }) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return { ok: true, status: 200, json: async () => state };
    posts.push({ path: String(url).replace("/api/hypha/people/", ""), body: JSON.parse(String(init.body)) });
    return { ok: answer.status < 400, status: answer.status, json: async () => answer.body };
  }));
}
const title = () => screen.findByRole("heading", { name: "Your Hypha account" });

describe("HyphaProfileCard", () => {
  beforeEach(() => { posts = []; window.history.replaceState(null, "", "/profile"); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("says nothing of an account where linking is closed, and still shows the way home", async () => {
    serve(mine({ open: false }));
    render(<HyphaProfileCard />);
    expect(await screen.findByText("the way home")).toBeTruthy();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("heading", { name: "Your Hypha account" })).toBeNull();
  });

  it("says Hypha is public before the ask, and sends only an address that can be one", async () => {
    serve(mine());
    render(<HyphaProfileCard />);
    await title();
    expect(screen.queryByRole("button", { name: "Connect with Hypha" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Link by wallet address" }));
    expect(screen.getByRole("note").textContent).toMatch(/Hypha is public.*for good/);
    const send = screen.getByRole("button", { name: "Ask a steward to link it" }) as HTMLButtonElement;
    const [address, profile] = [screen.getByLabelText("Your Hypha wallet address"), screen.getByLabelText(/The link to your page there/)];
    await userEvent.type(address, "0x12");
    expect(send.disabled).toBe(true);
    await userEvent.clear(address);
    await userEvent.type(address, A);
    await userEvent.type(profile, "https://evil.example/me");
    expect(send.disabled).toBe(true);
    await userEvent.clear(profile);
    await userEvent.click(send);
    expect(posts).toEqual([{ path: "ask", body: { address: A, profile: "" } }]);
    expect((await screen.findByRole("status")).textContent).toMatch(/A steward will look at it/);
  });

  it("keeps what was typed when the village says no", async () => {
    serve(mine(), { status: 409, body: { error: "You already asked" } });
    render(<HyphaProfileCard />);
    await title();
    await userEvent.click(screen.getByRole("button", { name: "Link by wallet address" }));
    await userEvent.type(screen.getByLabelText("Your Hypha wallet address"), A);
    await userEvent.click(screen.getByRole("button", { name: "Ask a steward to link it" }));
    expect((await screen.findByRole("alert")).textContent).toBe("You already asked");
    expect((screen.getByLabelText("Your Hypha wallet address") as HTMLInputElement).value).toBe(A);
  });

  it("offers only to take a waiting ask back, and tells a refusal in the steward's own words", async () => {
    serve(mine({ signIn: true, request: { address: A, profileSlug: null, state: "waiting", reason: null, askedAt: "2027-01-02T10:00:00Z" } }));
    const { unmount } = render(<HyphaProfileCard />);
    await title();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Take it back"]);
    unmount();
    serve(mine({ request: { address: A, profileSlug: null, state: "refused", reason: "That is an exchange's", askedAt: "2027-01-02T10:00:00Z" } }));
    render(<HyphaProfileCard />);
    expect(await screen.findByText(/That is an exchange's/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Link by wallet address" })).toBeTruthy();
  });

  it("unlinks on a second press, with linking closed, and not while a move is on its way", async () => {
    const linked = { address: A, profileSlug: "ana", proof: "hypha-signin" as const, spoken: true };
    serve(mine({ open: false, linked }));
    const { unmount } = render(<HyphaProfileCard />);
    await title();
    expect(screen.getByText("confirmed by Hypha")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Your page on Hypha" }).getAttribute("href")).toBe("https://app.hypha.earth/en/profile/ana");
    await userEvent.click(screen.getByRole("button", { name: "Unlink" }));
    expect(posts).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Yes, unlink it" }));
    expect(posts).toEqual([{ path: "unlink", body: {} }]);
    unmount();
    serve(mine({ linked, moving: true }));
    render(<HyphaProfileCard />);
    await title();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("asks about a wallet a steward linked, and sends back the address they looked at", async () => {
    const linked = { address: A, profileSlug: null, proof: "steward-checked" as const, spoken: false };
    serve(mine({ open: false, linked }));
    render(<HyphaProfileCard />);
    await title();
    expect(screen.getByText(/Until you say so, nothing goes to it by itself/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Yes, this wallet is mine" }));
    expect(posts).toEqual([{ path: "mine", body: { address: A } }]);
    cleanup();
    serve(mine({ linked: { ...linked, spoken: true } }));
    render(<HyphaProfileCard />);
    await title();
    expect(screen.queryByRole("button", { name: "Yes, this wallet is mine" })).toBeNull();
  });

  it("says how a sign-in ended, takes the word out of the address, and believes no other word", async () => {
    window.history.replaceState(null, "", "/profile?hypha=cancelled&x=1#hypha");
    serve(mine({ signIn: true }));
    const { unmount } = render(<HyphaProfileCard />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/You said no on Hypha/);
    expect(window.location.href).toMatch(/\/profile\?x=1#hypha$/);
    unmount();
    window.history.replaceState(null, "", "/profile?hypha=constructor#hypha");
    render(<HyphaProfileCard />);
    await title();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Connect with Hypha" })).toBeTruthy();
  });
});
