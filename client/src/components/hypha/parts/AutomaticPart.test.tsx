// @vitest-environment jsdom
/** Automatic delivery as a steward meets it: what stays closed until it is ready, and what a press sends. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AdminDelivery, DeliveryToken } from "@shared/hyphaOperator";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "tok" }));

import { toast } from "sonner";
import AutomaticPart from "./AutomaticPart";

const A = "0x" + "a".repeat(40);
const C = "0x" + "c".repeat(40);
const TX = "0x" + "d".repeat(64);
const good = { key: true, code: true, token: true, operator: true, minter: true, cap: true, running: true };
const token = (over: Partial<DeliveryToken> = {}): DeliveryToken => ({
  slug: "beans", name: "Beans", tokenContract: A, contract: C, armed: false, checks: good,
  limits: { cap: "500", left: "120", hours: 24, threshold: 2, stewards: [A, C, "0x" + "e".repeat(40)] }, waiting: 2, ...over,
});
const view = (over: Partial<AdminDelivery> = {}): AdminDelivery => ({ delivery: "people", key: { set: true, address: A }, gas: "0.02", gasLow: false, gasNeeded: "0.0003", tokens: [token()], sends: [], ...over });

let posts: Array<{ url: string; body: any }>;
function serve(v: AdminDelivery | null, answer: { ok: boolean; body: unknown } = { ok: true, body: { success: true } }) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return { ok: answer.ok, status: answer.ok ? 200 : 409, json: async () => answer.body };
    }
    return { ok: !!v, status: v ? 200 : 500, json: async () => v };
  }));
}
beforeEach(() => { posts = []; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("automatic delivery, for stewards", () => {
  it("says first that nobody outside has reviewed it", async () => {
    serve(view());
    render(<AutomaticPart />);
    expect(await screen.findByRole("note")).toHaveTextContent(/Nobody outside has reviewed this contract/);
  });

  it("starts with the key, and keeps the contract's door shut until there is one", async () => {
    serve(view({ key: { set: false, address: null }, gas: null, gasLow: null, tokens: [token({ contract: null, checks: null, limits: null })] }));
    render(<AutomaticPart />);
    await userEvent.type(await screen.findByLabelText("The contract's address"), C);
    await userEvent.type(screen.getByLabelText("The transaction that deployed it"), TX);
    expect(screen.getByRole("button", { name: "Check it and keep it" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Make a key" }));
    expect(posts).toEqual([{ url: "/api/admin/hypha/auto-mint/key", body: { make: true, replace: false } }]);
  });

  it("asks twice before it makes another key", async () => {
    serve(view());
    render(<AutomaticPart />);
    await userEvent.click(await screen.findByRole("button", { name: "Make another key" }));
    expect(posts).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Yes, make another key" }));
    expect(posts[0].body).toEqual({ make: true, replace: true });
  });

  it("sends the contract and its transaction, and says the server's own reason when it refuses", async () => {
    serve(view({ tokens: [token({ contract: null, checks: null, limits: null })] }), { ok: false, body: { error: "That is not the bridge contract" } });
    render(<AutomaticPart />);
    await userEvent.type(await screen.findByLabelText("The contract's address"), C);
    await userEvent.type(screen.getByLabelText("The transaction that deployed it"), TX);
    await userEvent.click(screen.getByRole("button", { name: "Check it and keep it" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("That is not the bridge contract"));
    expect(posts[0]).toEqual({ url: "/api/admin/hypha/auto-mint/contracts", body: { slug: "beans", contract: C, deployTx: TX } });
    expect(screen.getByLabelText("The contract's address")).toHaveValue(C);
  });

  it("allows a token only when every check holds and the words are typed", async () => {
    serve(view());
    render(<AutomaticPart />);
    const allow = await screen.findByRole("button", { name: "Allow for this token" });
    expect(allow).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Type: no outside review"), "No outside review");
    expect(allow).toBeEnabled();
    await userEvent.click(allow);
    expect(posts[0]).toEqual({ url: "/api/admin/hypha/auto-mint/contracts/beans/arm", body: { words: "No outside review" } });
  });

  it("keeps a silent check apart from a failed one, and neither lets a token through", async () => {
    serve(view({ tokens: [token({ checks: { ...good, minter: false, running: null } })] }));
    const { container } = render(<AutomaticPart />);
    await userEvent.type(await screen.findByLabelText("Type: no outside review"), "no outside review");
    expect(screen.getByRole("button", { name: "Allow for this token" })).toBeDisabled();
    expect(container.querySelector("[data-check=minter]")).toHaveTextContent("not yet");
    expect(container.querySelector("[data-check=running]")).toHaveTextContent("Base did not say");
    expect(screen.getByText(/Authorized Minters/)).toBeInTheDocument();
  });

  it("shows the cap, who can change it, and what was sent", async () => {
    serve(view({ gasLow: true, tokens: [token({ armed: true })], sends: [{ moveNo: 7, token: "beans", state: "failed", tries: 1, txHash: TX, reason: "not-made" }] }));
    render(<AutomaticPart />);
    expect(await screen.findByText("At most 500 Beans in any 24 hours. 120 left now.")).toBeInTheDocument();
    expect(screen.getByText(/2 of 3 can change it/)).toBeInTheDocument();
    expect(screen.getByText("Not made. It waits for a list again")).toBeInTheDocument();
    expect(screen.getByText(/holds 0\.02 ether on Base and needs at least 0\.0003/)).toBeInTheDocument();
    expect(screen.getByText(/up to the cap your stewards set, again in every period, until one of them pauses it/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Stop for this token" }));
    expect(posts[0].url).toBe("/api/admin/hypha/auto-mint/contracts/beans/disarm");
  });

  it("offers to try again when it did not load", async () => {
    serve(null);
    render(<AutomaticPart />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
