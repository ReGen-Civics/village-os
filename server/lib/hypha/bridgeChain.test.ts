/**
 * THE READER AGAINST A NODE THAT MISBEHAVES.
 *
 * A local stub answers JSON-RPC from a small chain held in memory, so each case
 * can make the node slow, behind, forgetful or wrong, which a real local chain
 * will not do. The shapes it answers in were checked against Hypha's compiled
 * contracts on a local chain; those contracts are not kept in this repository.
 *
 * Needs no database.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { decodeFunctionData, encodeAbiParameters, encodeEventTopics, encodeFunctionResult, type Abi } from "viem";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSecrets } from "../secrets";
import { PROPOSALS_ABI, SPACE_FACTORY_ABI, SPACE_TOKEN_ABI, TOKEN_FACTORY_ABI, TRANSFER_EVENT } from "./abi";
import { createBridgeChain } from "./bridgeChain";

const PROPOSALS = "0x00000000000000000000000000000000000000c1";
const FACTORY = "0x00000000000000000000000000000000000000c2";
const TOKEN_FACTORY = "0x00000000000000000000000000000000000000c3";
const CONTRACT = "0x00000000000000000000000000000000000000aa";
const TREASURY = "0x00000000000000000000000000000000000000ee";
const ANA = "0x00000000000000000000000000000000000000a1";
const ZERO = `0x${"0".repeat(40)}`;
const ABIS: Record<string, Abi> = { [PROPOSALS]: PROPOSALS_ABI, [FACTORY]: SPACE_FACTORY_ABI, [TOKEN_FACTORY]: TOKEN_FACTORY_ABI, [CONTRACT]: SPACE_TOKEN_ABI };
const hex = (n: number | bigint) => `0x${n.toString(16)}`;
const word = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;
const n = (x: number) => BigInt(x);

/** `unsettled`: opened in a block newer than the settled one. */
interface Proposal { space: number; time: number; unsettled?: boolean; executed?: boolean; expired?: boolean; withdrawn?: boolean }
interface Asked { method: string; params: any[]; fn?: string; args?: readonly unknown[] }

/** The chain the stub serves. Block b is mined at second 1000 + 2b. */
let node: {
  finalized: number;
  latest: number;
  /** How this node words a refusal of the contract's own. */
  refusal: object;
  /** And how it words a fault of its own. */
  fault: object;
  chainSalt: number;
  facts: Record<string, unknown>;
  proposals: Proposal[];
  logs: Array<{ block: number; index: number; from: string; to: string; value: number; over?: object }>;
  /** Whether Hypha's own factory of ordinary tokens made this one. */
  ordinary: boolean;
  fail: ((a: Asked) => boolean) | null;
};
let asked: Asked[] = [];

function answer(a: Asked): unknown {
  const { method, params } = a;
  if (method === "eth_chainId") return hex(8453);
  if (method === "eth_blockNumber") return hex(node.latest);
  if (method === "eth_getBlockByNumber") {
    const b = params[0] === "finalized" ? node.finalized : Number(params[0]);
    return { number: hex(b), hash: word(node.chainSalt + b), timestamp: hex(1000 + 2 * b), transactions: [] };
  }
  if (method === "eth_getLogs") {
    const [from, to] = [Number(params[0].fromBlock), Number(params[0].toBlock)];
    return node.logs.filter((l) => l.block >= from && l.block <= to).map((l) => ({
      address: CONTRACT,
      topics: encodeEventTopics({ abi: [TRANSFER_EVENT], args: { from: l.from as `0x${string}`, to: l.to as `0x${string}` } }),
      data: encodeAbiParameters([{ type: "uint256" }], [n(l.value)]),
      blockNumber: hex(l.block), logIndex: hex(l.index), transactionIndex: "0x0",
      transactionHash: word(l.block * 100 + l.index), blockHash: word(l.block), removed: false,
      ...l.over,
    }));
  }
  if (method !== "eth_call") throw new Error(`unexpected ${method}`);
  const abi = ABIS[params[0].to.toLowerCase()];
  const fn = a.fn!;
  const p = node.proposals[Number(a.args?.[0] ?? 0) - 1];
  const result: unknown =
    fn === "proposalCounter" ? n(node.proposals.filter((x) => !x.unsettled || Number(params[1]) > node.finalized).length)
    : fn === "isProposalWithdrawn" ? !!p?.withdrawn
    : fn === "getSpaceExecutor" ? (a.args![0] === n(7) ? TREASURY : ZERO)
    : fn === "getProposalCore"
      ? [n(p?.space ?? 0), n(p?.time ?? 0), n(0), !!p?.executed, !!p?.expired, n(0), n(0), n(0), ZERO,
          p ? [{ target: CONTRACT, value: n(0), data: "0xAB01" }, { target: CONTRACT, value: n(2), data: "0xAB02" }] : []]
    : fn === "isTokenDeployedByFactory" ? node.ordinary && String(a.args![0]).toLowerCase() === CONTRACT
    : node.facts[fn];
  return encodeFunctionResult({ abi, functionName: fn, result } as any);
}

let server: http.Server;
const savedUrl = process.env.BASE_RPC_URL;
const reader = () => createBridgeChain(() => ({ proposals: PROPOSALS, spaceFactory: FACTORY, tokenFactory: TOKEN_FACTORY }));
const reads = (fn: string) => asked.filter((a) => a.fn === fn).length;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const { id, method, params } = JSON.parse(body);
      const a: Asked = { method, params: params ?? [] };
      if (method === "eth_call") {
        const d = decodeFunctionData({ abi: ABIS[params[0].to.toLowerCase()], data: params[0].data });
        a.fn = d.functionName;
        a.args = d.args as readonly unknown[];
      }
      asked.push(a);
      const bad = node.fail?.(a);
      // What the contract has no such function for, it refuses itself: an answer, and not a fault of the node.
      const reverts = !bad && params?.[0]?.to?.toLowerCase() === CONTRACT && a.fn !== undefined && !(a.fn in node.facts);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(reverts
        ? { jsonrpc: "2.0", id, error: node.refusal }
        : bad
        ? { jsonrpc: "2.0", id, error: node.fault }
        : { jsonrpc: "2.0", id, result: answer(a) }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  await loadSecrets({ query: async () => [[]] } as any, {});
  process.env.BASE_RPC_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterAll(async () => {
  vi.restoreAllMocks();
  if (savedUrl === undefined) delete process.env.BASE_RPC_URL;
  else process.env.BASE_RPC_URL = savedUrl;
  await new Promise<void>((r) => server.close(() => r()));
});

beforeEach(() => {
  asked = [];
  node = {
    finalized: 2_000,
    latest: 2_040,
    refusal: { code: 3, message: "execution reverted", data: "0x" },
    fault: { code: -32000, message: "missing state" },
    chainSalt: 1_000_000,
    facts: {
      name: "Bean", symbol: "BEAN", decimals: 18, totalSupply: n(0), balanceOf: n(9), transferable: true,
      useTransferWhitelist: false, archived: false, autoMinting: false, executor: TREASURY, spaceId: n(7),
      defaultCreditLimit: n(0), tokensForSale: n(0),
    },
    // Block 1000 is second 3000.
    proposals: [
      { space: 7, time: 2_000 }, { space: 7, time: 3_000 }, { space: 8, time: 3_100 },
      { space: 7, time: 3_200, executed: true, expired: true }, { space: 7, time: 3_300, withdrawn: true },
    ],
    logs: [],
    ordinary: true,
    fail: null,
  };
});

describe("a token and its space", () => {
  it("reads the settings at the finalized block, and zero supply as a real zero", async () => {
    expect(await reader().tokenFacts(CONTRACT)).toEqual({
      name: "Bean", symbol: "BEAN", decimals: 18, totalSupply: n(0), transferable: true, autoMinting: false, executor: TREASURY, spaceId: "7",
      regular: true, credit: false, selling: false,
    });
    const calls = asked.filter((a) => a.method === "eth_call");
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((a) => a.params[1] === hex(2_000))).toBe(true);
  });

  it.each(["useTransferWhitelist", "archived"])("is not transferable while %s is on", async (key) => {
    node.facts[key] = true;
    expect((await reader().tokenFacts(CONTRACT))?.transferable).toBe(false);
  });

  it("knows Hypha's ordinary token from the kinds that only look like it", async () => {
    const kind = async () => { const f = await reader().tokenFacts(CONTRACT); return f && { regular: f.regular, credit: f.credit, selling: f.selling }; };
    node.ordinary = false;
    expect(await kind(), "another factory made it").toMatchObject({ regular: false });
    node.ordinary = true;
    for (const [only, answer] of [["decayPercentage", n(0)], ["ownershipSpacesContract", FACTORY]] as const) {
      node.facts[only] = answer;
      expect(await kind(), only).toMatchObject({ regular: false });
      delete node.facts[only];
    }
    node.facts.defaultCreditLimit = n(1);
    expect(await kind()).toEqual({ regular: true, credit: true, selling: false });
    node.facts.defaultCreditLimit = n(0);
    node.facts.tokensForSale = n(5);
    expect(await kind()).toEqual({ regular: true, credit: false, selling: true });
    for (const fn of ["isTokenDeployedByFactory", "decayPercentage", "defaultCreditLimit"]) {
      node.fail = (a) => a.fn === fn;
      expect(await reader().tokenFacts(CONTRACT), `${fn} unread is not a yes`).toBeNull();
    }
  });

  it("tells a contract's refusal from a node's fault, however the node words either", async () => {
    for (const refusal of [{ code: 3, message: "execution reverted" }, { code: -32000, message: "execution reverted" }, { code: -32603, message: "execution reverted: nope" }, { code: -32015, message: "VM execution error.", data: "Reverted 0x" }]) {
      node.refusal = refusal;
      expect(await reader().tokenFacts(CONTRACT), JSON.stringify(refusal)).toMatchObject({ regular: true });
    }
    for (const fault of [{ code: -32603, message: "internal error" }, { code: -32005, message: "rate limited" }, { code: -32000, message: "request timed out" }, { code: -32000, message: "gas required exceeds allowance (0)" }]) {
      node.fault = fault;
      node.fail = (a) => a.fn === "decayPercentage";
      expect(await reader().tokenFacts(CONTRACT), JSON.stringify(fault)).toBeNull();
    }
  });

  it("answers nothing when one setting cannot be read", async () => {
    node.fail = (a) => a.fn === "autoMinting";
    expect(await reader().tokenFacts(CONTRACT)).toBeNull();
  });

  it("knows a space's treasury, and has no answer for a space that is not there", async () => {
    expect(await reader().spaceExecutor("7")).toBe(TREASURY);
    expect(await reader().spaceExecutor("99")).toBeNull();
    expect(await reader().spaceExecutor("seven")).toBeNull();
  });

  it("has no answer when the address setting is empty", async () => {
    const chain = createBridgeChain(async () => ({ proposals: "", spaceFactory: "", tokenFactory: "" }));
    expect(await chain.spaceExecutor("7")).toBeNull();
    expect(await chain.proposal("1")).toBeNull();
  });
});

describe("amounts at a block", () => {
  it("asks for the named block and refuses one that is not final", async () => {
    expect(await reader().balance(CONTRACT, ANA, 1_500)).toBe(n(9));
    expect(asked.find((a) => a.fn === "balanceOf")!.params[1]).toBe(hex(1_500));
    expect(await reader().supply(CONTRACT, 2_001)).toBeNull();
    expect(reads("totalSupply")).toBe(0);
  });
});

describe("transfers", () => {
  const mint = (block: number, index: number, over?: object) => ({ block, index, from: ZERO, to: ANA, value: 5, over });

  it("covers the whole range with no gap and no overlap, in chain order", async () => {
    node.logs = [mint(1_400, 2), mint(1_400, 1), mint(100, 0), mint(599, 0), mint(600, 0), mint(99, 0)];
    const got = await reader().transfers(CONTRACT, 100, 1_400);
    expect(got!.map((t) => [t.block, t.logIndex])).toEqual([[100, 0], [599, 0], [600, 0], [1_400, 1], [1_400, 2]]);
    expect(got![0]).toMatchObject({ from: ZERO, to: ANA, wei: n(5) });
    const ranges = asked.filter((a) => a.method === "eth_getLogs").map((a) => [Number(a.params[0].fromBlock), Number(a.params[0].toBlock)]);
    expect(ranges).toEqual([[100, 599], [600, 1_099], [1_100, 1_400]]);
  });

  it("tells no events apart from no answer", async () => {
    expect(await reader().transfers(CONTRACT, 1, 10)).toEqual([]);
    node.fail = (a) => a.method === "eth_getLogs" && Number(a.params[0].fromBlock) > 500;
    expect(await reader().transfers(CONTRACT, 1, 900)).toBeNull();
  });

  it("reads past the settled blocks only when asked to, and never past the newest", async () => {
    node.logs = [mint(2_030, 0)];
    expect(await reader().latestBlock()).toBe(2_040);
    expect(await reader().transfers(CONTRACT, 2_001, 2_040)).toBeNull();
    expect(await reader().transfers(CONTRACT, 2_001, 2_040, true)).toMatchObject([{ block: 2_030, to: ANA }]);
    expect(await reader().transfers(CONTRACT, 2_001, 2_041, true)).toBeNull();
  });

  it("refuses a node that has not reached the end of the range", async () => {
    node.finalized = 50;
    expect(await reader().transfers(CONTRACT, 1, 60)).toBeNull();
    expect(asked.some((a) => a.method === "eth_getLogs")).toBe(false);
  });

  it.each([
    ["an amount that will not read", { data: "0x" }],
    ["another contract", { address: FACTORY }],
    ["a block outside the range", { blockNumber: hex(5_000) }],
    ["an event taken back by the chain", { removed: true }],
  ])("refuses the whole answer over %s", async (_what, over) => {
    node.logs = [mint(100, 0), mint(101, 0, over)];
    expect(await reader().transfers(CONTRACT, 1, 200)).toBeNull();
  });
});

describe("proposals", () => {
  it("finds the space's own since a block, oldest first, with every call and every flag", async () => {
    const got = await reader().proposalsSince("7", 1_000);
    expect(got!.map((p) => [p.id, p.executed, p.expired, p.withdrawn])).toEqual([
      ["2", false, false, false], ["4", true, true, false], ["5", false, false, true],
    ]);
    expect(got![0].calls).toEqual([{ target: CONTRACT, value: n(0), data: "0xab01" }, { target: CONTRACT, value: n(2), data: "0xab02" }]);
  });

  it("reads only new numbers the second time, and still sees a changed flag", async () => {
    const chain = reader();
    await chain.proposalsSince("7", 1_000);
    node.proposals.push({ space: 8, time: 3_400 }, { space: 7, time: 3_500 });
    node.proposals[1].executed = true;
    asked = [];
    const got = await chain.proposalsSince("7", 1_000);
    expect(got!.map((p) => p.id)).toEqual(["2", "4", "5", "7"]);
    expect(got![0].executed).toBe(true);
    // Two new numbers looked at, four of the space's own read again.
    expect(reads("getProposalCore")).toBe(6);
  });

  it("looks at the newest block when asked to, and keeps nothing of what is not settled", async () => {
    const chain = reader();
    await chain.proposalsSince("7", 1_000);
    asked = [];
    await chain.proposalsSince("7", 1_000, true);
    // What is settled is brought up to date first, and every state is read at the newest block.
    expect(asked.filter((a) => a.fn === "proposalCounter").map((a) => a.params[1])).toEqual([hex(2_000), hex(2_040)]);
    expect(asked.filter((a) => a.fn === "getProposalCore").every((a) => a.params[1] === hex(2_040))).toBe(true);
    node.proposals.push({ space: 7, time: 3_600, unsettled: true });
    expect((await chain.proposalsSince("7", 1_000, true))!.at(-1)!.id).toBe("6");
    node.proposals.pop();
    expect((await chain.proposalsSince("7", 1_000))!.at(-1)!.id).toBe("5");
  });

  it("starts over on another chain with the same addresses", async () => {
    const chain = reader();
    await chain.proposalsSince("7", 1_000);
    node.chainSalt = 2_000_000;
    node.proposals = [{ space: 7, time: 3_050 }];
    expect((await chain.proposalsSince("7", 1_000))!.map((p) => p.id)).toEqual(["1"]);
  });

  it("finishes a walk past any number of other spaces' proposals over a few calls, and then reads only what is new", async () => {
    node.proposals = [{ space: 8, time: 2_000 }, { space: 7, time: 3_050 }, ...Array.from({ length: 3_001 }, () => ({ space: 999, time: 3_060 }))];
    const chain = reader();
    expect(await chain.proposalsSince("7", 1_000), "more than one call reads").toBeNull();
    expect((await chain.proposalsSince("7", 1_000))!.map((p) => p.id)).toEqual(["2"]);
    // As many again while the village was not looking.
    node.proposals.push(...Array.from({ length: 3_001 }, () => ({ space: 999, time: 3_070 })), { space: 7, time: 3_080 });
    expect(await chain.proposalsSince("7", 1_000)).toBeNull();
    expect((await chain.proposalsSince("7", 1_000))!.map((p) => p.id)).toEqual(["2", "6005"]);
    asked = [];
    // Another block to start from, or another space, needs nothing read twice.
    expect((await chain.proposalsSince("7", 1_035, true))!.map((p) => p.id)).toEqual(["6005"]);
    expect(reads("getProposalCore")).toBe(1);
    expect((await chain.proposalsSince("999", 1_000, true))!.length).toBe(6_002);
  }, 60_000);

  it("leaves no gap when two searches run at once, or when one broke off", async () => {
    const chain = reader();
    node.fail = (a) => a.fn === "getProposalCore" && a.args![0] === n(2);
    expect(await chain.proposalsSince("7", 1_040)).toBeNull();
    node.fail = null;
    node.proposals.push({ space: 7, time: 3_400 });
    const [late, early] = await Promise.all([chain.proposalsSince("7", 1_150), chain.proposalsSince("7", 500)]);
    expect([late!.map((p) => p.id), early!.map((p) => p.id)]).toEqual([["5", "6"], ["1", "2", "4", "5", "6"]]);
  });

  it("answers nothing when one proposal cannot be read, and remembers nothing from that try", async () => {
    const chain = reader();
    node.fail = (a) => a.fn === "getProposalCore" && a.args![0] === n(4);
    expect(await chain.proposalsSince("7", 1_000)).toBeNull();
    node.fail = null;
    expect((await chain.proposalsSince("7", 1_000))!.map((p) => p.id)).toEqual(["2", "4", "5"]);
  });

  it("reads one by number, and has no answer for a number nobody opened", async () => {
    expect(await reader().proposal("4")).toMatchObject({ id: "4", spaceId: "7", executed: true, expired: true });
    expect(await reader().proposal("77")).toBeNull();
    expect(await reader().proposal("-1")).toBeNull();
  });
});
