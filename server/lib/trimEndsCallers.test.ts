/**
 * The places that trim an address or a file name with shared/trimEnds.ts.
 *
 * Each one gives the same answer as before, and stays quick on a long text.
 */
import { describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { getCampaign, normalizeCampaign, trpcQueryUrl, type CrowdpoolDeps } from "./crowdpool";
import { isDedicatedRpc } from "./hypha/listener";
import { addPeer } from "./network";
import { vaultBase } from "./uploads";

const MANY = 60_000;
/** Generous for a loaded CI runner. */
const BUDGET = 250;
const row = (ch: string) => ch.repeat(MANY);
const longAddresses = (host: string) => [`https://${host}${row("/")}`, `https://${host}${row("/")}y`];

const timed = async <T>(work: () => T | Promise<T>): Promise<{ value: T; took: number }> => {
  const started = performance.now();
  const value = await work();
  return { value, took: performance.now() - started };
};

describe("an address with its trailing slashes dropped", () => {
  it("builds the same hub query address with or without them, and stays quick on a long one", async () => {
    expect(trpcQueryUrl("https://hub.example///", "meta.contract", {})).toBe(trpcQueryUrl("https://hub.example", "meta.contract", {}));
    for (const address of longAddresses("hub.example")) {
      const { value, took } = await timed(() => trpcQueryUrl(address, "meta.contract", {}));
      expect(value.startsWith("https://hub.example/")).toBe(true);
      expect(took).toBeLessThan(BUDGET);
    }
  });

  it("reads a campaign through its own hub address, and stays quick on a long one", async () => {
    for (const [i, address] of longAddresses("hub.example").entries()) {
      const asked: string[] = [];
      const deps: CrowdpoolDeps = {
        fetchJson: async (url) => {
          asked.push(url);
          throw new Error("the hub is out of reach");
        },
        villageCurrency: () => "USD",
      };
      const { value, took } = await timed(() => getCampaign(deps, { slug: `long-address-${i}`, hubBaseUrl: address }, "https://default.example/"));
      expect(value).toBeNull();
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.every((url) => url.startsWith("https://hub.example/"))).toBe(true);
      expect(took).toBeLessThan(BUDGET);
    }
  });

  it("lays out a hub's answer the same with or without them, and stays quick on a long one", async () => {
    const answer = { id: 7, title: "Orchard", totalValue: 100, pledgedTotal: 10 };
    const at = { now: Date.UTC(2026, 11, 29) };
    expect(normalizeCampaign(answer, [], [], [], { baseUrl: "https://hub.example///", ...at })).toEqual(normalizeCampaign(answer, [], [], [], { baseUrl: "https://hub.example", ...at }));
    for (const address of longAddresses("hub.example")) {
      const { value, took } = await timed(() => normalizeCampaign(answer, [], [], [], { baseUrl: address, ...at }));
      expect(value.id).toBe(7);
      expect(took).toBeLessThan(BUDGET);
    }
  });

  it("knows the public default RPC address with or without them, and stays quick on a long one", async () => {
    expect(isDedicatedRpc("https://mainnet.base.org///")).toBe(false);
    expect(isDedicatedRpc("https://mainnet.base.org")).toBe(false);
    expect(isDedicatedRpc("https://rpc.example///")).toBe(true);
    for (const address of longAddresses("rpc.example")) {
      const { value, took } = await timed(() => isDedicatedRpc(address));
      expect(value).toBe(true);
      expect(took).toBeLessThan(BUDGET);
    }
  });

  it("refuses a peer on this machine, and stays quick on a long address", async () => {
    for (const address of ["https://localhost///", ...longAddresses("localhost")]) {
      const { value, took } = await timed(() => addPeer({} as Pool, { baseUrl: address, addedBy: "usr-a", selfInstanceId: "self" }));
      expect(value.ok).toBe(false);
      expect(took).toBeLessThan(BUDGET * 4);
    }
  });
});

describe("the name a vault file is kept under", () => {
  /** The spelling the vault used, kept here only to be compared against. */
  const oldVaultBase = (originalName: string): string => {
    const dot = originalName.lastIndexOf(".");
    const stem = dot > 0 ? originalName.slice(0, dot) : originalName;
    return stem.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "doc";
  };

  it("names every ordinary file as it did before", () => {
    for (const name of ["Cap table 2026.pdf", "--plan--.pdf", "plan.final.v2.docx", "___.pdf", "---.pdf", "résumé (signed).PDF", "a--b__c.pdf", " spaced  out .txt", "x.pdf"]) {
      expect(vaultBase(name), name).toBe(oldVaultBase(name));
    }
    expect(vaultBase("Cap table 2026.pdf")).toBe("Cap-table-2026");
    expect(vaultBase("---.pdf")).toBe("doc");
  });

  it("stays quick on a long name", async () => {
    const cases: Array<[string, string]> = [
      [`a${row("-")}a.pdf`, `a${"-".repeat(59)}`],
      [`${row("-")}a.pdf`, "a"],
      [`a${row("-")}.pdf`, "a"],
      [`${row("a")}.pdf`, "a".repeat(60)],
    ];
    for (const [name, kept] of cases) {
      const { value, took } = await timed(() => vaultBase(name));
      expect(value).toBe(kept);
      expect(took).toBeLessThan(BUDGET);
    }
  });
});
