// @vitest-environment jsdom
/** The member's card: when it is silent, what it says before a first move, and that one ask is one move. */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BridgeMoveView, MyBridge } from "@shared/hyphaBridge";

vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-session" }));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: (id: string) => ({ id, lifecycle: "members" }) }));

import HyphaBridgeCard from "./HyphaBridgeCard";

const WALLET = "0x1111111111111111111111111111111111111111";
const HOME = "0x2222222222222222222222222222222222222222";

const mine = (over: Partial<MyBridge> = {}): MyBridge => ({
  mode: "live",
  paused: false,
  moduleOn: true,
  wallet: { address: WALLET, proof: "steward-checked" },
  tokens: [{ slug: "beans", name: "Beans", decimals: 2, balance: 1250, canMove: true, reason: null, onHypha: 0, contract: "0x3333333333333333333333333333333333333333", homeAddress: HOME }],
  moves: [],
  ...over,
});
const moveRow = (over: Partial<BridgeMoveView> = {}): BridgeMoveView => ({
  id: "m1", moveNo: 7, direction: "out", token: "beans", units: 500, state: "held", createdAt: "2027-01-02T10:00:00Z", txHash: null, ...over,
});

let posts: Array<{ url: string; body: any }>;
function serve(state: MyBridge, post: () => { status: number; body: any } | "dead" = () => ({ status: 200, body: {} })) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push({ url: String(url), body: JSON.parse(String(init.body)) });
      const a = post();
      if (a === "dead") throw new TypeError("network");
      return { ok: a.status < 400, status: a.status, json: async () => a.body };
    }
    return { ok: true, status: 200, json: async () => state };
  }));
}
const drawn = () => screen.findByRole("heading", { name: "Move tokens to Hypha and back" });
const settled = () => waitFor(() => expect(fetch).toHaveBeenCalled());

describe("HyphaBridgeCard", () => {
  beforeEach(() => { posts = []; });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("draws nothing with the module off and nothing on Hypha", async () => {
    serve(mine({ moduleOn: false }));
    const { container } = render(<HyphaBridgeCard />);
    await settled();
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing where the server has no bridge", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
    const { container } = render(<HyphaBridgeCard />);
    await settled();
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the way home open with the module off, and no way out", async () => {
    const state = mine({ moduleOn: false });
    state.tokens[0].onHypha = 300;
    serve(state);
    render(<HyphaBridgeCard />);
    await drawn();
    expect(screen.queryByRole("button", { name: "Move Beans to Hypha" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Bring Beans home" }));
    expect(screen.getByText(HOME)).toBeInTheDocument();
    expect(screen.getByText("Send only from your linked wallet")).toBeInTheDocument();
  });

  it("never reads a silent chain as zero", async () => {
    const state = mine({ moduleOn: false });
    state.tokens[0].onHypha = null;
    serve(state);
    render(<HyphaBridgeCard />);
    await drawn();
    expect(screen.getByText("No answer just now")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bring Beans home" })).toBeInTheDocument();
  });

  it("says Hypha is public before the first move, then sends ledger units", async () => {
    serve(mine());
    const onMoved = vi.fn();
    render(<HyphaBridgeCard onMoved={onMoved} />);
    await drawn();
    expect(screen.getByText("checked by a steward")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Move Beans to Hypha" }));
    expect(screen.getByText(/are public, for good, and can be connected to your name/)).toBeInTheDocument();
    expect(screen.getByText(/changes nothing about your pay, your role or your place/)).toBeInTheDocument();
    expect(screen.queryByLabelText("How much Beans to move")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "I understand, go on" }));
    await userEvent.type(screen.getByLabelText("How much Beans to move"), "2.5");
    await userEvent.click(screen.getByRole("button", { name: "Move to Hypha" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].url).toBe("/api/hypha/bridge/move");
    expect(posts[0].body).toEqual({ token: "beans", units: 250, nonce: expect.any(String) });
    await waitFor(() => expect(onMoved).toHaveBeenCalledTimes(1));
  });

  it("skips the notice after the first move, and refuses what the token or the balance cannot hold", async () => {
    serve(mine({ moves: [moveRow({ state: "confirmed" })] }));
    render(<HyphaBridgeCard />);
    await drawn();
    await userEvent.click(screen.getByRole("button", { name: "Move Beans to Hypha" }));
    const box = screen.getByLabelText("How much Beans to move");
    const go = screen.getByRole("button", { name: "Move to Hypha" });
    for (const [typed, words] of [["1.005", /at most 2 decimals/], ["99", /You hold 12\.5 here/], ["0", /at most 2 decimals/], ["1e1", /at most 2 decimals/]] as const) {
      await userEvent.clear(box);
      await userEvent.type(box, typed);
      expect(go).toBeDisabled();
      expect(screen.getByText(words)).toBeInTheDocument();
    }
    expect(posts).toHaveLength(0);
  });

  it("sends the same key again when the server did not answer, and a new one for a new amount", async () => {
    serve(mine({ moves: [moveRow({ state: "confirmed" })] }), () => "dead");
    render(<HyphaBridgeCard />);
    await drawn();
    await userEvent.click(screen.getByRole("button", { name: "Move Beans to Hypha" }));
    await userEvent.type(screen.getByLabelText("How much Beans to move"), "1");
    await userEvent.click(screen.getByRole("button", { name: "Move to Hypha" }));
    expect(await screen.findByText(/we do not know if that went through/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Move to Hypha" }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1].body.nonce).toBe(posts[0].body.nonce);
    await userEvent.type(screen.getByLabelText("How much Beans to move"), "0");
    await userEvent.click(screen.getByRole("button", { name: "Move to Hypha" }));
    await waitFor(() => expect(posts).toHaveLength(3));
    expect(posts[2].body.nonce).not.toBe(posts[0].body.nonce);
  });

  it("offers Cancel only while a move is held, and shows the server's reason when it is too late", async () => {
    serve(mine({ moves: [moveRow(), moveRow({ id: "m2", moveNo: 8, state: "listed" }), moveRow({ id: "m3", moveNo: 9, direction: "home", state: "released" })] }),
      () => ({ status: 409, body: { error: "x", message: "It is on a list now." } }));
    render(<HyphaBridgeCard />);
    await drawn();
    // One move of a token at a time.
    expect(screen.queryByRole("button", { name: "Move Beans to Hypha" })).toBeNull();
    expect(screen.getByText("You have a move of Beans on its way. One at a time.")).toBeInTheDocument();
    expect(screen.getByText("On a list. The stewards vote on it on Hypha")).toBeInTheDocument();
    expect(screen.getByText("Home again, in your balance here")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Cancel move/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Cancel move 7" }));
    expect(posts[0].url).toBe("/api/hypha/bridge/moves/m1/cancel");
    expect(await screen.findByRole("alert")).toHaveTextContent("It is on a list now.");
    expect(screen.queryByText(/^Cancelled\./)).toBeNull();
  });

  it("closes the way out while paused or in shadow, and says which", async () => {
    serve(mine({ paused: true }));
    render(<HyphaBridgeCard />);
    const note = await screen.findByRole("note");
    expect(within(note).getByText(/are paused/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move Beans to Hypha" })).toBeNull();
    cleanup();
    serve(mine({ mode: "shadow" }));
    render(<HyphaBridgeCard />);
    expect(await screen.findByText(/testing the bridge/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move Beans to Hypha" })).toBeNull();
  });

  // ── A token that lives on Hypha only (0480) ──────────────────────────────

  const livesThere = (over: object = {}, rest: Partial<MyBridge> = {}) => {
    const state = mine(rest);
    Object.assign(state.tokens[0], { onlyThere: true, keptHere: false, onHypha: 300 }, over);
    return state;
  };

  it("offers neither a move nor a way home for a token that lives on Hypha, and says it goes by itself", async () => {
    serve(livesThere());
    render(<HyphaBridgeCard />);
    await drawn();
    expect(screen.getByText(/Beans lives on Hypha/)).toBeInTheDocument();
    expect(screen.getByText(/goes to your wallet by itself/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move Beans|Bring Beans/ })).toBeNull();
  });

  it("says what waits for a wallet", async () => {
    serve(livesThere({ onHypha: null }, { wallet: null }));
    render(<HyphaBridgeCard />);
    await drawn();
    expect(screen.getByText(/waiting for your Hypha account/)).toBeInTheDocument();
  });

  it("sends a kept balance on when the member says so", async () => {
    serve(livesThere({ keptHere: true }));
    render(<HyphaBridgeCard />);
    await drawn();
    expect(screen.queryByText(/by itself/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Send Beans on to Hypha" }));
    await waitFor(() => expect(posts.map((p) => p.url)).toEqual(["/api/hypha/bridge/tokens/beans/send-on"]));
  });
});
