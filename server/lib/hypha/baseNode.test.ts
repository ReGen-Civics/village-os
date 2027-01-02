/**
 * WHICH NODE MAY ANSWER FOR BASE, against little nodes on this machine. The public node is one of them too, so nothing
 * here leaves the machine and nothing here depends on what Base does today.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const publicUrl = vi.hoisted(() => ({ url: "" }));
vi.mock("../base-reads", async (real) => {
  const all = await real<typeof import("../base-reads")>();
  return { ...all, get PUBLIC_BASE_RPC_URL() { return publicUrl.url; }, baseRpcUrl: (env: NodeJS.ProcessEnv) => env.BASE_RPC_URL || publicUrl.url };
});
import { baseNodeRefusal } from "./baseNode";

const NOW = Math.floor(Date.now() / 1000);
interface Said { chainId: number; finalized: number; fork: string; behindS?: number; silent?: boolean }
const servers: http.Server[] = [];

/** A node whose blocks all follow from `fork`: two that share it are reading the same chain. */
async function node(said: Said): Promise<string> {
  const word = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
  const block = (n: number) => ({
    number: `0x${n.toString(16)}`, timestamp: `0x${(NOW - (said.behindS ?? 0) - (said.finalized - n) * 2).toString(16)}`, hash: `0x${said.fork}${n.toString(16).padStart(62, "0")}`,
    parentHash: word(1), transactions: [], baseFeePerGas: "0x1", gasLimit: "0x1", gasUsed: "0x1", size: "0x1", difficulty: "0x0", totalDifficulty: "0x0", nonce: "0x0000000000000000",
    logsBloom: "0x", extraData: "0x", miner: `0x${"1".repeat(40)}`, mixHash: word(1), receiptsRoot: word(1), sha3Uncles: word(1), stateRoot: word(1), transactionsRoot: word(1), uncles: [],
  });
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      if (said.silent) return void res.writeHead(503).end("down");
      const one = (q: { id: number; method: string; params: unknown[] }) => ({
        jsonrpc: "2.0", id: q.id,
        result: q.method === "eth_chainId" ? `0x${said.chainId.toString(16)}` : q.method === "eth_getBlockByNumber" ? block(q.params[0] === "finalized" ? said.finalized : Number(q.params[0])) : null,
      });
      const q = JSON.parse(body);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(Array.isArray(q) ? q.map(one) : one(q)));
    });
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("the node that answers for Base", () => {
  const at: Record<string, string> = {};
  const ask = (next: string, now: string, open = "public") => {
    publicUrl.url = at[open];
    return baseNodeRefusal(at[next] ?? next, { NODE_ENV: "test", BASE_RPC_URL: at[now] });
  };
  beforeAll(async () => {
    at.public = await node({ chainId: 8453, finalized: 1000, fork: "aa" });
    at.ours = await node({ chainId: 8453, finalized: 990, fork: "aa" });
    at.same = await node({ chainId: 8453, finalized: 1003, fork: "aa" });
    at.testnet = await node({ chainId: 84532, finalized: 1000, fork: "aa" });
    at.copy = await node({ chainId: 8453, finalized: 1000, fork: "bb" });
    at.stale = await node({ chainId: 8453, finalized: 400, fork: "aa", behindS: 2 * 60 * 60 });
    at.down = await node({ chainId: 8453, finalized: 1000, fork: "aa", silent: true });
  });
  afterAll(() => servers.forEach((s) => s.close()));

  it("takes one that reads the same chain as the one in use, or as the public one while ours is down", async () => {
    expect(await ask("same", "ours")).toBeNull();
    expect(await ask("same", "down")).toBeNull();
    expect(await ask("same", "ours", "down")).toBeNull();
    // Ours was wrong, and the public one says so.
    expect(await ask("same", "copy")).toBeNull();
  });

  it.each(["testnet", "copy", "stale"])("refuses one that reads another chain, or an old stretch of it: %s", async (which) => {
    expect(await ask(which, "ours")).toMatchObject({ code: "hypha.nodeDiffers" });
  });

  it("refuses one that does not answer, one this server may not dial, and any while nobody can be asked about it", async () => {
    expect(await ask("down", "ours")).toMatchObject({ code: "hypha.nodeSilent" });
    expect(await ask("not an address", "ours")).toMatchObject({ code: "hypha.nodeSilent" });
    expect(await ask("same", "down", "down")).toMatchObject({ code: "hypha.nodeUnchecked" });
  });

  it("asks nothing about going back to the public one", async () => {
    expect(await ask("public", "ours", "public")).toBeNull();
    expect(await baseNodeRefusal(" ", { NODE_ENV: "test", BASE_RPC_URL: "" })).toBeNull();
  });
});
