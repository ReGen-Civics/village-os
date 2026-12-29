/**
 * The places that trim an address or a file name with shared/trimEnds.ts.
 *
 * Each one gives the same answer as before.
 */
import { describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { getCampaign, normalizeCampaign, trpcQueryUrl, type CrowdpoolDeps } from "./crowdpool";
import { isDedicatedRpc } from "./hypha/listener";
import { addPeer } from "./network";
import { vaultBase } from "./uploads";

describe("an address with its trailing slashes dropped", () => {
  it("builds the same hub query address with or without them", () => {
    expect(trpcQueryUrl("https://hub.example///", "meta.contract", {})).toBe(trpcQueryUrl("https://hub.example", "meta.contract", {}));
    expect(trpcQueryUrl("https://hub.example/", "meta.contract", {})).toBe(trpcQueryUrl("https://hub.example", "meta.contract", {}));
  });

  it("reads a campaign through its own hub address", async () => {
    const asked: string[] = [];
    const deps: CrowdpoolDeps = {
      fetchJson: async (url) => {
        asked.push(url);
        throw new Error("the hub is out of reach");
      },
      villageCurrency: () => "USD",
    };
    expect(await getCampaign(deps, { slug: "orchard", hubBaseUrl: "https://hub.example///" }, "https://default.example/")).toBeNull();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((url) => url.startsWith("https://hub.example/") && !url.startsWith("https://hub.example//"))).toBe(true);
  });

  it("lays out a hub's answer the same with or without them", () => {
    const answer = { id: 7, title: "Orchard", totalValue: 100, pledgedTotal: 10 };
    const at = { now: Date.UTC(2026, 11, 29) };
    expect(normalizeCampaign(answer, [], [], [], { baseUrl: "https://hub.example///", ...at })).toEqual(normalizeCampaign(answer, [], [], [], { baseUrl: "https://hub.example", ...at }));
  });

  it("knows the public default RPC address with or without them", () => {
    expect(isDedicatedRpc("https://mainnet.base.org///")).toBe(false);
    expect(isDedicatedRpc("https://mainnet.base.org")).toBe(false);
    expect(isDedicatedRpc("https://rpc.example///")).toBe(true);
  });

  it("refuses a peer on this machine", async () => {
    const answer = await addPeer({} as Pool, { baseUrl: "https://localhost///", addedBy: "usr-a", selfInstanceId: "self" });
    expect(answer.ok).toBe(false);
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
});
