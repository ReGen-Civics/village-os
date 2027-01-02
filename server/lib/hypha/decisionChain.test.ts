/**
 * WHICH PROPOSAL ON HYPHA MAY STAND FOR A DECISION HERE, and how the reader
 * behaves when the node does not. A local stub answers JSON-RPC from a few
 * proposals held in memory. Needs no database.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { decodeFunctionData, encodeFunctionData, encodeFunctionResult, toFunctionSelector, type Abi } from "viem";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSecrets } from "../secrets";
import { PROPOSALS_ABI } from "./abi";
import { ACCEPT_AGREEMENT_SELECTOR, bindingFault, createDecisionChain, seenOn, type DecisionProposal } from "./decisionChain";
import { SPACE_DETAILS_ABI, SPACE_PAYMENTS_ABI, createSpaceChain } from "./spaceChain";

const AGREEMENTS = "0x00000000000000000000000000000000000000a9";
const PROPOSALS = "0x00000000000000000000000000000000000000c1";
const FACTORY = "0x00000000000000000000000000000000000000c2";
const PAYMENTS = "0x00000000000000000000000000000000000000c3";
const n = (x: number) => BigInt(x);
const ABI = [{ type: "function", name: "acceptAgreement", stateMutability: "nonpayable", inputs: [{ name: "s", type: "uint256" }, { name: "p", type: "uint256" }], outputs: [] }] as const;
const accept = (space: number, id: number) => encodeFunctionData({ abi: ABI, functionName: "acceptAgreement", args: [n(space), n(id)] });

describe("what a proposal must be to carry a record", () => {
  const made = Date.parse("2027-01-10T12:00:00Z");
  const want = { spaceId: "7", agreements: AGREEMENTS, madeAt: made };
  const good: DecisionProposal = {
    id: "41", spaceId: "7", openedAt: made + 60_000, endsAt: made + 9e8, executed: false, expired: false, withdrawn: false, turnedDown: false,
    calls: [{ target: AGREEMENTS, value: n(0), data: accept(7, 41) }],
  };
  const one = good.calls[0];

  it("knows Hypha's own function by its name", () => {
    expect(ACCEPT_AGREEMENT_SELECTOR).toBe(toFunctionSelector("acceptAgreement(uint256,uint256)"));
  });

  it("takes a plain agreement of this space, opened after the record", () => {
    expect(bindingFault(good, want)).toBeNull();
    expect(bindingFault(good, { ...want, agreements: AGREEMENTS.toUpperCase().replace("0X", "0x") })).toBeNull();
    // The two clocks may disagree by a moment.
    expect(bindingFault({ ...good, openedAt: made - 90_000 }, want)).toBeNull();
  });

  it.each([
    ["another space's proposal", { ...good, spaceId: "8" }, "other_space"],
    ["one that was open before", { ...good, openedAt: made - 10 * 60_000 }, "too_early"],
    ["an agreement with a payment beside it", { ...good, calls: [one, { target: PROPOSALS, value: n(0), data: "0xa9059cbb" }] }, "does_more"],
    ["no call at all", { ...good, calls: [] }, "does_more"],
    ["the same call to another contract", { ...good, calls: [{ ...one, target: PROPOSALS }] }, "not_agreement"],
    ["another function of that contract", { ...good, calls: [{ ...one, data: `0xdeadbeef${one.data.slice(10)}` }] }, "not_agreement"],
    ["an agreement that also sends ETH", { ...good, calls: [{ ...one, value: n(1) }] }, "not_agreement"],
    ["something after the two numbers", { ...good, calls: [{ ...one, data: `${one.data}00` }] }, "not_agreement"],
    ["an agreement made for another space", { ...good, calls: [{ ...one, data: accept(8, 41) }] }, "wrong_number"],
    ["an agreement that names another proposal", { ...good, calls: [{ ...one, data: accept(7, 42) }] }, "wrong_number"],
  ])("refuses %s", (_what, p, fault) => {
    expect(bindingFault(p as DecisionProposal, want)).toBe(fault);
  });

  it("reads one that ran as passed even when Hypha has also marked it expired", () => {
    const at = (over: object, now = made) => seenOn({ ...good, ...over }, now);
    expect(at({ executed: true, expired: true })).toBe("passed");
    expect(at({ expired: true, turnedDown: true })).toBe("ended");
    // Nobody's votes ended these two: one was taken back, and too few voted on the other.
    expect(at({ withdrawn: true })).toBe("gone");
    expect(at({ withdrawn: true, expired: true })).toBe("gone");
    expect(at({ expired: true })).toBe("gone");
    expect(at({})).toBe("open");
    // Its time has passed and nobody settled it. That ends nothing.
    expect(at({}, good.endsAt + 2 * 3_600_000)).toBe("over");
    expect(at({ executed: true }, good.endsAt * 2)).toBe("passed");
    expect(at({ endsAt: 0 }, made * 2)).toBe("open");
  });
});

describe("the reader, against a node that may misbehave", () => {
  const ABIS: Record<string, Abi> = { [PROPOSALS]: PROPOSALS_ABI, [FACTORY]: SPACE_DETAILS_ABI, [PAYMENTS]: SPACE_PAYMENTS_ABI };
  let held: Array<{ space: number; time: number; expired?: boolean; yes?: number; no?: number; power?: number }> = [];
  let fail: string | null = null;
  let tags: unknown[] = [];
  let server: http.Server;
  const saved = process.env.BASE_RPC_URL;
  const ZERO = `0x${"0".repeat(40)}`;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        const { id, method, params } = JSON.parse(body);
        const say = (o: object) => res.setHeader("content-type", "application/json").end(JSON.stringify({ jsonrpc: "2.0", id, ...o }));
        if (method === "eth_chainId") return say({ result: "0x2105" });
        if (method === "eth_getBlockByNumber") return say({ result: { number: "0x64", hash: `0x${"1".repeat(64)}`, timestamp: "0x1", transactions: [] } });
        const to = params[0].to.toLowerCase();
        const { functionName, args } = decodeFunctionData({ abi: ABIS[to], data: params[0].data });
        tags.push(params[1]);
        if (functionName === fail) return say({ error: { code: -32000, message: "node is behind" } });
        const p = held[Number(args?.[0] ?? 0) - 1];
        const real = args?.[0] === n(7);
        const result: unknown =
          functionName === "proposalCounter" ? n(held.length)
          : functionName === "isProposalWithdrawn" ? false
          : functionName === "getSpaceDetails"
            ? [n(51), n(50), n(2), [], real ? ["0x00000000000000000000000000000000000000AB"] : [], n(1), n(2), n(1), real ? AGREEMENTS : ZERO, real ? AGREEMENTS : ZERO]
          : functionName === "isSpaceActive" ? true
          : functionName === "getSpaceExpiryTime" ? n(1_800_000_000)
          : functionName === "hasUsedFreeTrial" ? true
          : [n(p?.space ?? 0), n(p?.time ?? 0), n(0), false, !!p?.expired, n(p?.yes ?? 0), n(p?.no ?? 0), n(p?.power ?? 0), ZERO, []];
        say({ result: encodeFunctionResult({ abi: ABIS[to], functionName, result } as never) });
      });
    });
    server.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    await loadSecrets({ query: async () => [[]] } as never, {});
    process.env.BASE_RPC_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    if (saved === undefined) delete process.env.BASE_RPC_URL;
    else process.env.BASE_RPC_URL = saved;
    await new Promise((r) => server.close(r));
  });
  beforeEach(() => {
    fail = null;
    tags = [];
    held = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  const chain = () => createDecisionChain(() => PROPOSALS, () => FACTORY);

  it("finds the space's proposals since a moment, among everybody else's, and reads settled blocks only", async () => {
    held = [{ space: 7, time: 90 }, { space: 7, time: 200 }, ...Array.from({ length: 11 }, (_, i) => ({ space: 8, time: 210 + i })), { space: 7, time: 300 }];
    expect((await chain().openedSince("7", 150_000))?.map((p) => p.id)).toEqual(["14", "2"]);
    expect(new Set(tags)).toEqual(new Set(["0x64"]));
  });

  it("says none for a number nobody used, and null when it did not get an answer", async () => {
    held = [{ space: 7, time: 90 }];
    expect(await chain().proposal("2")).toBe("none");
    expect(await chain().proposal("1")).toMatchObject({ id: "1", spaceId: "7", openedAt: 90_000 });
    fail = "isProposalWithdrawn";
    expect(await chain().proposal("1")).toBeNull();
    expect(await chain().openedSince("7", 0)).toBeNull();
    fail = null;
    expect(await chain().proposal("not a number")).toBeNull();
    expect(await createDecisionChain(() => "nowhere", () => FACTORY).proposal("1")).toBeNull();
  });

  it("tells a proposal the votes turned down from one that ran out of time, by the space's own quorum and unity", async () => {
    // The space asks 50 of a hundred to vote and 51 of a hundred of them to agree.
    const closed = (yes: number, no: number, power: number) => ({ space: 7, time: 90, expired: true, yes, no, power });
    held = [closed(1, 2, 3), closed(0, 1, 3), closed(0, 0, 3), closed(2, 0, 3), { space: 7, time: 90, yes: 1, no: 2, power: 3 }];
    const said = await Promise.all(held.map((_, i) => chain().proposal(String(i + 1))));
    expect(said.map((p) => (p as DecisionProposal).turnedDown)).toEqual([true, false, false, false, false]);
    fail = "getSpaceDetails";
    expect(await chain().proposal("1"), "no answer is no answer").toBeNull();
  });

  it("reads a space's facts and its subscription, and never takes a missing space for an empty one", async () => {
    const space = createSpaceChain(() => ({ spaceFactory: FACTORY, payments: PAYMENTS }));
    expect(await space.spaceFacts("7")).toEqual({
      members: ["0x00000000000000000000000000000000000000ab"], quorum: 50, unity: 51, votingPowerSource: 2, joinMethod: 2, executor: AGREEMENTS, creator: AGREEMENTS,
    });
    expect(await space.spaceFacts("8")).toBeNull();
    expect(await space.subscription("7")).toEqual({ active: true, paidUntil: "2027-01-15T08:00:00.000Z", trialLeft: false });
    fail = "getSpaceExpiryTime";
    expect(await space.subscription("7")).toBeNull();
  });
});
