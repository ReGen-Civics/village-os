/**
 * A TRIAL OF A MOVE AGAINST NODES THAT WORD A REFUSAL IN THEIR OWN WAY.
 *
 * The answer decides what happens to somebody's move: one the contract would
 * not take waits for a steward's list, and one whose number is already spent
 * never does. So a refusal with no name on it is looked into, and a fault of the
 * node's is no refusal at all. Needs no database.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { decodeFunctionData, encodeErrorResult, encodeFunctionResult } from "viem";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadSecrets } from "../secrets";
import { BRIDGE_ABI } from "./operatorAbi";
import { createOperatorChain } from "./operatorChain";

const BRIDGE = "0x00000000000000000000000000000000000000b1";
const MOVE = { from: "0x00000000000000000000000000000000000000f1", contract: BRIDGE, moveNo: 7, to: "0x00000000000000000000000000000000000000a1", wei: BigInt(5) };
const SPENT = encodeErrorResult({ abi: BRIDGE_ABI, errorName: "MoveAlreadyMade", args: [BigInt(7)] });

let says: object;
let done = false;
let server: http.Server;
const savedUrl = process.env.BASE_RPC_URL;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const { id, method, params } = JSON.parse(body);
      const fn = method === "eth_call" ? decodeFunctionData({ abi: BRIDGE_ABI, data: params[0].data }).functionName : method;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(fn === "moveDone"
        ? { jsonrpc: "2.0", id, result: encodeFunctionResult({ abi: BRIDGE_ABI, functionName: "moveDone", result: done }) }
        : { jsonrpc: "2.0", id, error: says }));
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

describe("a trial of a move", () => {
  const trial = () => createOperatorChain().tryMove(MOVE);

  it("passes on the contract's own name for it", async () => {
    says = { code: 3, message: "execution reverted", data: SPENT };
    expect(await trial()).toEqual({ ok: false, why: "MoveAlreadyMade" });
  });

  it.each([{ code: -32000, message: "execution reverted" }, { code: 3, message: "execution reverted" }])("asks whether the number is spent when the refusal has no name: $code", async (refusal) => {
    says = refusal;
    done = true;
    expect(await trial()).toEqual({ ok: false, why: "MoveAlreadyMade" });
    done = false;
    expect(await trial()).toEqual({ ok: false, why: "refused" });
  });

  it.each([{ code: -32603, message: "internal error" }, { code: -32000, message: "missing state" }])("takes a node's own fault for no answer: $message", async (fault) => {
    says = fault;
    expect(await trial()).toBeNull();
  });
});
