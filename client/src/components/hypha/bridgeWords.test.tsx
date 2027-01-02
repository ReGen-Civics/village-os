// @vitest-environment jsdom
/**
 * WHAT THE SERVER SAYS INSIDE AN ANSWER IS READ IN THE READER'S LANGUAGE. These are the sentences a person decides on:
 * why not to vote, why a token stopped, why a move cannot be made. They come in an answer that went through, which the
 * refusals' own wrapper (lib/serverWords/install.ts) never touches.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { i18n } from "@lingui/core";
import type { AdminBridge, MyBridge } from "@shared/hyphaBridge";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-session" }));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: (id: string) => ({ id, lifecycle: "members" }) }));

import { SERVER_WORDS } from "@/lib/serverWords/words";
import { ask } from "./bridgeApi";
import HyphaBridgeCard from "./HyphaBridgeCard";
import HyphaBridgePanel from "./HyphaBridgePanel";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";

const admin: AdminBridge = {
  mode: "live", paused: false, moduleOn: true, network: { chainId: 8453, finalized: 100 }, wallets: [],
  links: [{
    slug: "beans", name: "Beans", state: "quarantined", reasons: [{ error: "This token was archived on Hypha", code: "hypha.stopArchived" }], contract: A, spaceId: "42",
    bridgeAddress: B, canMove: false, prepared: null, out: 1000, inFlight: 0, supply: 1000, circulating: 1000, agree: true, unclaimed: 0, alsoOpen: [],
  }],
  batches: [{
    id: "b1", token: "beans", state: "listed", lines: [{ moveNo: 3, name: "Ana", address: A, amount: "3" }], csv: "", proposalId: null,
    check: { result: "differs", proposalId: "9", warnings: [], problems: [{ error: `Action 2 makes 50 for ${B}, which is on no line of the list.`, code: "hypha.actionNotListed", values: { n: 2, amount: "50", address: B } }] },
  }],
  unclaimed: [{ id: "h1", token: "beans", units: 150, wei: "1500000000000000000", address: B, txHash: null, note: { error: "From an address nobody here has linked", code: "hypha.asideUnknownWallet" } }],
};
const mine: MyBridge = {
  mode: "live", paused: false, moduleOn: true, wallet: { address: A, proof: "steward-checked", spoken: true }, moves: [],
  tokens: [{ slug: "beans", name: "Beans", decimals: 2, balance: 1250, canMove: false, reason: { error: "The stewards have not opened Beans for moving", code: "hypha.movesNotOpen", values: { name: "Beans" } }, onHypha: 0, contract: A, homeAddress: B, inWallets: [{ address: A, units: 0, linked: true }], stopped: false }],
};

const SPANISH = {
  "hypha.stopArchived": "Este token fue archivado en Hypha",
  "hypha.actionNotListed": "La acción {n} crea {amount} para {address}, y eso no está en ninguna línea de la lista.",
  "hypha.asideUnknownWallet": "De una dirección que nadie ha vinculado aquí",
  "hypha.movesNotOpen": "Los stewards no han abierto {name} para mover",
};

describe("the bridge's reasons, on a Spanish page", () => {
  beforeEach(() => {
    i18n.setMessagesCompiler((m) => m.split(/(\{\w+\})/).filter(Boolean).map((p) => (p.startsWith("{") ? [p.slice(1, -1)] : p)) as never);
    i18n.loadAndActivate({ locale: "es", messages: Object.fromEntries(Object.entries(SPANISH).map(([code, said]) => [SERVER_WORDS[code].id, said])) });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = String(url);
      const body = u.endsWith("/admin/players") ? [] : u.endsWith("/admin/tokens") ? { tokens: [] } : u.endsWith("/bridge/me") ? mine : admin;
      return { ok: true, status: 200, json: async () => structuredClone(body) };
    }));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); i18n.loadAndActivate({ locale: "en", messages: {} }); });

  it("tells a steward in Spanish why not to vote, why a token stopped and why tokens were kept aside", async () => {
    render(<HyphaBridgePanel password="secret" />);
    expect(await screen.findByText(`La acción 2 crea 50 para ${B}, y eso no está en ninguna línea de la lista.`)).toBeInTheDocument();
    expect(screen.getAllByText("Este token fue archivado en Hypha").length).toBe(2);
    expect(screen.getByText("De una dirección que nadie ha vinculado aquí")).toBeInTheDocument();
  });

  it("tells a member in Spanish why a token cannot go", async () => {
    render(<HyphaBridgeCard />);
    expect(await screen.findByText("Los stewards no han abierto Beans para mover")).toBeInTheDocument();
  });

  it("keeps the server's English for a code it does not know", async () => {
    const said = { refused: { error: "Something newer", code: "hypha.newerThanThisPage" }, findings: [{ code: "archived", detail: "" }] };
    const got = await ask(Promise.resolve({ ok: true, status: 200, json: async () => said } as Response));
    expect(got).toEqual({ ok: true, body: said });
  });
});
