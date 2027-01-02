/**
 * THE CONTRACT, ITS COMPILED FORM AND WHAT THE SERVER EXPECTS are three files
 * that must say one thing. The contract's own behaviour is tested against a
 * real chain outside this suite (ops/hypha/README.md says how).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { keccak256, toEventSelector, toFunctionSelector } from "viem";
import { describe, expect, it } from "vitest";
import { BRIDGE_ABI, BRIDGE_CODE_HASH, BRIDGE_CREATION_BYTES, BRIDGE_CREATION_HASH, MOVE_MINTED_EVENT } from "./operatorAbi";

const read = (name: string) => fs.readFileSync(path.join(__dirname, "../../../ops/hypha", name), "utf8");
const artifact = JSON.parse(read("VillageBridge.json"));

describe("the village's bridge contract", () => {
  it("was compiled from the source beside it", () => {
    const source = read("VillageBridge.sol").replace(/\r\n/g, "\n");
    expect(crypto.createHash("sha256").update(source).digest("hex"), "Compile it again (ops/hypha/README.md) and update operatorAbi.ts").toBe(artifact.sourceSha256);
  });

  it("has the code and the deployment this server asks for", () => {
    expect(keccak256(artifact.deployedBytecode)).toBe(BRIDGE_CODE_HASH);
    expect(keccak256(artifact.bytecode)).toBe(BRIDGE_CREATION_HASH);
    expect(artifact.bytecode.length / 2 - 1).toBe(BRIDGE_CREATION_BYTES);
  });

  it("has every call, error and event this server names, shape for shape", () => {
    const shape = (x: any) => `${x.type} ${x.name}(${(x.inputs ?? []).map((i: any) => i.type).join()}) -> ${(x.outputs ?? []).map((o: any) => o.type).join()}`;
    const real = new Set(artifact.abi.map(shape));
    expect([...BRIDGE_ABI, MOVE_MINTED_EVENT].map(shape).filter((s) => !real.has(s))).toEqual([]);
    expect(artifact.deployedBytecode).toContain(toEventSelector(MOVE_MINTED_EVENT).slice(2));
  });

  it("writes to the chain through six doors and has no way to burn from anybody or to be upgraded", () => {
    const writes = artifact.abi.filter((x: any) => x.type === "function" && x.stateMutability !== "view").map((x: any) => x.name).sort();
    expect(writes).toEqual(["approve", "burnReturned", "mintMove", "pause", "seal", "withdrawApproval"]);
    expect(artifact.abi.filter((x: any) => x.stateMutability === "payable" || x.type === "receive" || x.type === "fallback")).toEqual([]);
    for (const f of ["burnFrom(address,uint256)", "upgradeToAndCall(address,bytes)", "batchSetAuthorizedMinters(address[],bool[])"]) {
      expect(artifact.deployedBytecode).not.toContain(toFunctionSelector(`function ${f}`).slice(2));
    }
  });
});
