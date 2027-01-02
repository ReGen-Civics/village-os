/**
 * THE DEPLOY SCRIPT SAYS WHAT IS TRUE ABOUT WHO HOLDS WHAT, run for real against
 * a small endpoint that answers like a chain. It never sends: no `--yes`.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { decodeFunctionData, encodeFunctionResult, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TOKEN = parseAbi([
  "function name() view returns (string)", "function symbol() view returns (string)", "function decimals() view returns (uint8)",
  "function spaceId() view returns (uint256)", "function isAuthorizedMinter(address) view returns (bool)",
]);
const ANSWERS: Record<string, unknown> = { name: "Beans", symbol: "BEAN", decimals: 18, spaceId: BigInt(7), isAuthorizedMinter: false };
const addr = (n: number) => "0x" + n.toString(16).padStart(40, "0");
const VAULT = addr(0xc0de);
const LENT = addr(0x7702);

function answer(method: string, params: any[]): unknown {
  if (method === "eth_chainId") return "0x2105";
  if (method === "eth_getCode") return { [VAULT]: "0x6001", [LENT]: "0xef0100" + "11".repeat(20) }[String(params[0]).toLowerCase()] ?? "0x";
  if (method === "eth_call") {
    const { functionName } = decodeFunctionData({ abi: TOKEN, data: params[0].data });
    return encodeFunctionResult({ abi: TOKEN, functionName, result: ANSWERS[functionName] } as never);
  }
  if (method === "eth_getBlockByNumber") return { number: "0x1", baseFeePerGas: "0x3b9aca00", timestamp: "0x1", transactions: [] };
  return "0x3b9aca00"; // a fee, a gas figure or a balance
}

describe("hypha-deploy-bridge", () => {
  let server: http.Server;
  const key = generatePrivateKey();
  const mine = privateKeyToAccount(key).address;
  const run = (stewards: string[], threshold = "2") => new Promise<{ code: number | null; out: string }>((resolve) => {
    const child = spawn(process.execPath, [
      path.join(__dirname, "../../../scripts/hypha-deploy-bridge.mjs"), "--token", addr(0xaaaa), "--operator", addr(0xbbbb),
      "--stewards", stewards.join(","), "--threshold", threshold, "--cap", "5", "--period-hours", "24",
    ], { env: { ...process.env, DEPLOYER_KEY: key, BASE_RPC_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("close", (code) => resolve({ code, out }));
  });

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        const { id, method, params } = JSON.parse(body);
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ jsonrpc: "2.0", id, result: answer(method, params ?? []) }));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  });
  afterAll(() => { server.close(); });

  it("refuses a deployer who is also a steward, however the address is written", async () => {
    for (const as of [mine, mine.toLowerCase()]) {
      const { code, out } = await run([as, addr(1)], "1");
      expect(code, out).toBe(1);
      expect(out).toContain("Your own key is one of the stewards");
      expect(out).toContain("Nothing was sent.");
    }
  }, 30_000);

  it("warns about a steward that is a contract, and about no other", async () => {
    const { code, out } = await run([addr(1), VAULT, LENT]);
    expect(code, out).toBe(0);
    const care = out.split("\n").filter((l) => l.includes("is a contract"));
    expect(care).toHaveLength(1);
    expect(care[0].toLowerCase()).toContain(VAULT);
    expect(out).toContain("Everything checks out. Nothing was sent.");
  }, 30_000);
});
