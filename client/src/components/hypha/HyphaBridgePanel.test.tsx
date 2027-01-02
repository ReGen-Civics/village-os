// @vitest-environment jsdom
/** The steward's panel: what the status line may claim, and the answer a steward votes on. */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AdminBridge, AdminBridgeBatch, AdminBridgeLink } from "@shared/hyphaBridge";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";
import HyphaBridgePanel, { totals } from "./HyphaBridgePanel";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";

/** A sentence under a code this client does not know, so the English shows as it came. */
const said = (error: string) => ({ error, code: "hypha.newerThanThisPage" });
const link = (over: Partial<AdminBridgeLink> = {}): AdminBridgeLink => ({
  slug: "beans", name: "Beans", state: "linked", reasons: [], contract: A, spaceId: "42", bridgeAddress: B, canMove: false,
  prepared: null, out: 1000, inFlight: 300, supply: 700, circulating: 700, agree: true, unclaimed: 0, alsoOpen: [], ...over,
});
const batch = (over: Partial<AdminBridgeBatch> = {}): AdminBridgeBatch => ({
  id: "b1", token: "beans", state: "listed", lines: [{ moveNo: 3, name: "Ana", address: A, amount: "3" }], csv: `recipient,amount\n${A},3\n`, proposalId: null, check: null, ...over,
});
const state = (over: Partial<AdminBridge> = {}): AdminBridge => ({
  mode: "live", paused: false, moduleOn: true, network: { chainId: 8453, finalized: 100 }, links: [link()], batches: [], wallets: [], unclaimed: [], ...over,
});

let posts: Array<{ url: string; body: any }>;
function serve(data: AdminBridge, post: (url: string) => { status?: number; body: any } = () => ({ body: {} })) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === "POST") {
      posts.push({ url: u, body: JSON.parse(String(init.body)) });
      const a = post(u);
      const status = a.status ?? 200;
      return { ok: status < 400, status, json: async () => a.body };
    }
    if (u.endsWith("/admin/players")) return { ok: true, status: 200, json: async () => [{ id: "u1", name: "Ana", handle: "ana" }] };
    if (u.endsWith("/admin/tokens")) return { ok: true, status: 200, json: async () => ({ tokens: [
      { slug: "beans", name: "Beans", kind: "credit", decimals: 2, governance: "platform" },
      { slug: "credits", name: "Village Credits", kind: "credit", decimals: 2, governance: "platform", transferable: false },
      { slug: "stay-credit", name: "Stay Credits", kind: "credit", decimals: 2, governance: "platform" },
      { slug: "gratitude", name: "Gratitude", kind: "recognition", decimals: 0, governance: "platform" },
      { slug: "usage", name: "Usage", kind: "credit", decimals: 2, governance: "platform", expiryPolicy: "month_end_first_holder" },
    ] }) };
    return { ok: true, status: 200, json: async () => data };
  }));
}
const draw = async () => {
  render(<HyphaBridgePanel password="secret" />);
  await screen.findByRole("heading", { name: "Token bridge" });
};

describe("HyphaBridgePanel", () => {
  beforeEach(() => { posts = []; });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

  it("says the totals agree only when every linked token was read and agrees", () => {
    expect(totals(state()).tone).toBe("good");
    expect(totals(state({ links: [link(), link({ slug: "x", agree: null })] })).tone).toBe("unknown");
    expect(totals(state({ network: { chainId: null, finalized: null } })).tone).toBe("unknown");
    expect(totals(state({ links: [link({ agree: false, reasons: [said("More there than left here")] })] }))).toMatchObject({ tone: "bad", reasons: [{ error: "More there than left here" }] });
    // A stopped token stays red while the chain is silent.
    expect(totals(state({ network: { chainId: null, finalized: null }, links: [link({ state: "quarantined", agree: null })] })).tone).toBe("bad");
    expect(totals(state({ links: [link({ state: "pending", agree: null })] })).tone).toBe("none");
  });

  it("lists the settings to choose on Hypha and links with the address and the space", async () => {
    serve(state({ links: [link({ state: "pending", contract: null, prepared: { name: "Beans", symbol: "BEAN", maxSupply: 5000 } })] }));
    await draw();
    expect(screen.getByText("BEAN")).toBeInTheDocument();
    expect(screen.getByText("5000")).toBeInTheDocument();
    expect(screen.getByText(/Enable Proposal Auto-Minting/)).toBeInTheDocument();
    const go = screen.getByRole("button", { name: "Check it and link" });
    await userEvent.type(screen.getByLabelText("The new token's contract address"), "0x12");
    await userEvent.type(screen.getByLabelText("Your space's number on Hypha"), "42");
    expect(go).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("The new token's contract address"));
    await userEvent.type(screen.getByLabelText("The new token's contract address"), A);
    await userEvent.click(go);
    await waitFor(() => expect(posts).toEqual([{ url: "/api/admin/hypha/bridge/links", body: { slug: "beans", contract: A, spaceId: "42" } }]));
  });

  it("offers an existing credit token for linking, and never recognition or one that expires", async () => {
    serve(state());
    await draw();
    const picker = await screen.findByLabelText("Take a token you already have to Hypha");
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a token", "Village Credits"]);
    // Said before anybody makes it on Hypha, not after.
    await userEvent.selectOptions(picker, "credits");
    expect(screen.getByText(/Members cannot send Village Credits to each other, so it cannot cross/)).toBeInTheDocument();
    expect(screen.queryByText(/Token Type/)).toBeNull();
  });

  it("starts a stopped token again only with a reason", async () => {
    serve(state({ links: [link({ state: "quarantined", reasons: [said("A mint nobody listed"), said("It was archived")] })] }));
    await draw();
    expect(screen.getByTestId("bridge-totals")).toHaveAttribute("data-tone", "bad");
    for (const why of ["A mint nobody listed", "It was archived"]) expect(screen.getAllByText(why).length).toBeGreaterThan(0);
    const go = screen.getByRole("button", { name: "Start it again" });
    expect(go).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/What did you find/), "It was ours");
    await userEvent.click(go);
    await waitFor(() => expect(posts[0]).toEqual({ url: "/api/admin/hypha/bridge/links/beans/release", body: { reason: "It was ours" } }));
  });

  it("links a wallet only when the address was typed the same twice", async () => {
    serve(state());
    await draw();
    await screen.findByRole("option", { name: "Ana (@ana)" });
    await userEvent.selectOptions(screen.getByLabelText("Person"), "u1");
    await userEvent.type(screen.getByLabelText("Their wallet address"), A);
    await userEvent.type(screen.getByLabelText("The address again"), B);
    expect(screen.getByText(/The two addresses are different/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Link this wallet" })).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("The address again"));
    await userEvent.type(screen.getByLabelText("The address again"), A);
    await userEvent.click(screen.getByRole("button", { name: "Link this wallet" }));
    await waitFor(() => expect(posts[0].body).toEqual({ userId: "u1", address: A, confirmAddress: A }));
  });

  it.each([
    ["matches", { check: { result: "matches", proposalId: "9", warnings: [] } }, "Matches the list"],
    ["differs", { check: { result: "differs", proposalId: "9", problems: [said("One line too many")], warnings: [said("Proposal 8 also touches it")] } }, "Do not vote"],
    ["a bare answer", { result: "not_found", warnings: [] }, "No proposal yet"],
    ["a silent chain", { check: { result: "unknown" } }, "Not known. Do not vote yet"],
  ])("answers a check in large words: %s", async (_name, body, words) => {
    serve(state({ batches: [batch()] }), () => ({ body }));
    await draw();
    await userEvent.click(screen.getByRole("button", { name: "Check the proposal" }));
    expect(await screen.findByText(words)).toBeInTheDocument();
    if (words === "Do not vote") {
      expect(screen.getByText("One line too many")).toBeInTheDocument();
      expect(screen.getByText("Proposal 8 also touches it")).toBeInTheDocument();
    }
  });

  it("fills an empty place only: whoever has a wallet changes it themselves", async () => {
    serve(state({ wallets: [{ userId: "u1", name: "Ana", address: A, proof: "hypha-signin", spoken: true, active: true }] }));
    await draw();
    await userEvent.selectOptions(screen.getByLabelText("Person"), "u1");
    await userEvent.type(screen.getByLabelText("Their wallet address"), B);
    await userEvent.type(screen.getByLabelText("The address again"), B);
    expect(screen.getByText(/only they can change it\. They do that on their own profile/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Link this wallet" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /retire/i })).toBeNull();
  });

  it("calls what waits for a steward theirs to settle, and only the rest nothing to fix", async () => {
    serve(state({ links: [link({ out: 3000, inFlight: 0, circulating: 500, unclaimed: 2000 })] }));
    await draw();
    expect(screen.getByText(/20 Beans came home and waits for you to say whose it is/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Say whose it is" })).toHaveAttribute("href", "#bridge-unclaimed");
    expect(document.getElementById("bridge-unclaimed")).not.toBeNull();
    expect(screen.getByText(/Held there is 5 less than what arrived.*Nothing to fix/)).toBeInTheDocument();
    cleanup();
    serve(state({ links: [link({ out: 3000, inFlight: 0, circulating: 1000, unclaimed: 2000 })] }));
    await draw();
    expect(screen.queryByText(/Nothing to fix/)).toBeNull();
  });

  it("names a second proposal for a finished list for as long as it is open", async () => {
    serve(state({ links: [link({ alsoOpen: ["821"] })] }));
    await draw();
    expect(screen.getByText(/Proposal 821 on Hypha would make a finished list's tokens a second time/)).toBeInTheDocument();
  });

  it("drops an old yes when the next check fails", async () => {
    serve(state({ batches: [batch({ check: { result: "matches", proposalId: "9", warnings: [] } })] }), () => ({ status: 500, body: { message: "no" } }));
    await draw();
    expect(screen.getByText("Matches the list")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Check the proposal" }));
    expect(await screen.findByText("Not known. Do not vote yet")).toBeInTheDocument();
    expect(screen.queryByText("Matches the list")).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("closes a list only when it was never published and the word was typed", async () => {
    serve(state({ batches: [batch()] }));
    await draw();
    await userEvent.click(screen.getByRole("button", { name: "Close this list" }));
    const go = screen.getByRole("button", { name: "Close the list" });
    expect(go).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Type close to close it"), "close");
    await userEvent.click(go);
    await waitFor(() => expect(posts[0].url).toBe("/api/admin/hypha/bridge/batches/b1/close"));
    cleanup();
    serve(state({ batches: [batch({ state: "published" })] }));
    await draw();
    expect(screen.queryByRole("button", { name: "Close this list" })).toBeNull();
  });

  it("makes one list at a time, and none while paused", async () => {
    serve(state());
    await draw();
    expect(await screen.findByText("3 Beans waiting to go")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make list" })).toBeEnabled();
    cleanup();
    serve(state({ paused: true }));
    await draw();
    expect(screen.getByTestId("bridge-mode")).toHaveTextContent("Paused");
    expect(screen.getByRole("button", { name: "Make list" })).toBeDisabled();
    cleanup();
    serve(state({ batches: [batch()] }));
    await draw();
    expect(screen.queryByRole("button", { name: "Make list" })).toBeNull();
  });

  it("gives tokens from an unknown wallet to a person, with a reason, and never rounds dust", async () => {
    serve(state({ unclaimed: [
      { id: "h1", token: "beans", units: 150, wei: "1500000000000000000", address: B, txHash: null, note: null },
      { id: "h2", token: "beans", units: 0, wei: "5", address: B, txHash: null, note: null },
    ] }));
    await draw();
    expect(await screen.findByText("1.5 Beans")).toBeInTheDocument();
    expect(screen.getByText("Beans: less than this village can count")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Whose are they?"), "u1");
    await userEvent.type(screen.getByLabelText("How do you know?"), "She told me");
    await userEvent.click(screen.getByRole("button", { name: "Put them in their balance" }));
    await waitFor(() => expect(posts[0]).toEqual({ url: "/api/admin/hypha/bridge/unclaimed/h1/assign", body: { userId: "u1", reason: "She told me" } }));
  });

  it("says when more waits than the treasury stands behind, gives nothing out then, and closes what is nobody's", async () => {
    const row = { id: "h1", token: "beans", units: 5000, wei: "1", address: B, txHash: null, note: null };
    serve(state({ links: [link({ unclaimed: 8000, short: "30" })], unclaimed: [row] }), () => ({ body: { success: true, rest: true } }));
    await draw();
    expect(await screen.findByText(/What waits is 30 Beans more than the treasury stands behind/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Whose are they?"), "u1");
    await userEvent.type(screen.getByLabelText("How do you know?"), "It was the mistake");
    expect(screen.getByRole("button", { name: "Put them in their balance" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Close it: these are nobody's" }));
    await waitFor(() => expect(posts[0]).toEqual({ url: "/api/admin/hypha/bridge/unclaimed/h1/close", body: { reason: "It was the mistake" } }));
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/The missing part is closed/));
    cleanup();
    serve(state({ links: [link({ short: "30" })], unclaimed: [{ ...row, asked: { by: "Bo", mine: false, userId: null, person: "", why: "sent back" } }] }));
    await draw();
    expect(await screen.findByText("Bo says these are nobody's: sent back")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agree, and close it" })).toBeInTheDocument();
  });

  it("only shows the village's own space once the Game has started", async () => {
    const bare = link({ state: "pending", contract: null, prepared: { name: "Beans", symbol: "BEAN", maxSupply: 5000 } });
    serve(state({ links: [bare], space: { id: "42", fixed: true } }));
    await draw();
    const box = screen.getByLabelText("Your space's number on Hypha");
    expect(box).toHaveValue("42");
    expect(box).toHaveAttribute("readonly");
    expect(screen.getByText(/Changing it takes the village's vote/)).toBeInTheDocument();
  });

  it("gives Hypha only the lines that still wait, and marks the ones that arrived", async () => {
    serve(state({ batches: [batch({ lines: [{ moveNo: 3, name: "Ana", address: A, amount: "3", arrived: true }, { moveNo: 4, name: "Bo", address: B, amount: "1" }] })] }));
    await draw();
    expect(screen.getByText("Arrived")).toBeInTheDocument();
    expect(screen.getByText(/It should count 1/)).toBeInTheDocument();
    expect(screen.getByText(/Part of this list has arrived/)).toBeInTheDocument();
  });

  it("says that a member has not spoken for their wallet, and lets a wrong link go", async () => {
    serve(state({ wallets: [{ userId: "u1", name: "Ana", address: A, proof: "steward-checked", active: true, spoken: false }] }));
    await draw();
    expect(screen.getByText("They have not said it is theirs")).toBeInTheDocument();
    await userEvent.click(screen.getByText("This link is wrong"));
    await userEvent.click(screen.getByRole("button", { name: "Take the link away" }));
    await waitFor(() => expect(posts[0]).toEqual({ url: "/api/admin/hypha/bridge/wallets/free", body: { address: A } }));
  });

  it("takes a large arrival to a second steward, and shows them what the first one said", async () => {
    const row = { id: "h1", token: "beans", units: 20000, wei: "1", address: B, txHash: null, note: null, takesTwo: true };
    serve(state({ unclaimed: [row] }), () => ({ status: 202, body: { success: true, waits: true } }));
    await draw();
    expect(await screen.findByText(/more than one steward may give alone/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Whose are they?"), "u1");
    await userEvent.type(screen.getByLabelText("How do you know?"), "She told me");
    await userEvent.click(screen.getByRole("button", { name: "Put them in their balance" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Written down. Another steward has to agree"));
    cleanup();
    posts = [];
    const asked = { by: "Bo", userId: "u1", person: "Ana", why: "She told me" };
    serve(state({ unclaimed: [{ ...row, asked: { ...asked, mine: true } }] }));
    await draw();
    expect(await screen.findByText("You said these belong to Ana. Another steward has to agree.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Put them in their balance" })).toBeDisabled();
    cleanup();
    serve(state({ unclaimed: [{ ...row, asked: { ...asked, mine: false } }] }));
    await draw();
    expect(await screen.findByText("Bo says these belong to Ana: She told me")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("How do you know?"), "I asked her too");
    await userEvent.click(screen.getByRole("button", { name: "Agree, and put them in their balance" }));
    await waitFor(() => expect(posts[0].body).toEqual({ userId: "u1", reason: "I asked her too" }));
  });
});
