/**
 * The comparison stewards vote on. Every case but the first few is a proposal
 * that must NOT read as the village's list.
 */
import { encodeFunctionData, erc20Abi, parseAbi, toFunctionSelector } from "viem";
import { describe, expect, it } from "vitest";
import { MINT_SELECTOR, TRANSFER_SELECTOR } from "./abi";
import { couldReach, decodeMint, proposalDifferences as differences, touchesToken } from "./proposalMatch";

const CONTRACT = "0x00000000000000000000000000000000000000aa";
const ANA = "0x00000000000000000000000000000000000000a1";
const BO = "0x00000000000000000000000000000000000000b0";
const ABI = parseAbi(["function mint(address to, uint256 amount)", "function burnFrom(address from, uint256 amount)"]);
const E18 = BigInt(10) ** BigInt(18);
const wei = (n: number) => BigInt(n) * E18;
const data = (to: string, amount: bigint, functionName: "mint" | "burnFrom" = "mint") =>
  encodeFunctionData({ abi: ABI, functionName, args: [to as `0x${string}`, amount] });
const call = (to: string, amount: bigint) => ({ target: CONTRACT, value: BigInt(0), data: data(to, amount) as string });
const list = [
  { address: ANA, wei: wei(5) },
  { address: BO, wei: E18 / BigInt(2) },
  { address: ANA, wei: wei(5) },
];
const good = list.map((l) => call(l.address, l.wei));

describe("decodeMint", () => {
  it("knows the two selectors by their signatures", () => {
    expect(MINT_SELECTOR).toBe(toFunctionSelector("mint(address,uint256)"));
    expect(TRANSFER_SELECTOR).toBe(toFunctionSelector("transfer(address,uint256)"));
  });

  it("reads a mint exactly, at any size", () => {
    const max = BigInt(2) ** BigInt(256) - BigInt(1);
    expect(decodeMint(data(ANA, max))).toEqual({ address: ANA, wei: max });
    expect(decodeMint(data(ANA, wei(1)).toUpperCase().replace("0X", "0x"))).toEqual({ address: ANA, wei: wei(1) });
  });

  it.each([
    ["another function with the same shape", data(ANA, wei(1), "burnFrom")],
    ["bytes after the amount", data(ANA, wei(1)) + "00"],
    ["a short amount", data(ANA, wei(1)).slice(0, -2)],
    ["junk above the address", data(ANA, wei(1)).replace("0x40c10f1900", "0x40c10f1901")],
    ["nothing", "0x"],
  ])("refuses %s", (_what, bad) => {
    expect(decodeMint(bad)).toBeNull();
  });
});

/** The English alone. The codes it travels under have a case of their own. */
const proposalDifferences = (...of: Parameters<typeof differences>) => differences(...of).map((d) => d.error);

describe("proposalDifferences", () => {
  it("gives every difference a code and its values, so a page can say it in any language", () => {
    expect(differences([call(ANA, wei(6)), good[1], good[2]], CONTRACT, list)).toEqual([
      { error: `Action 1 makes 6 for ${ANA}. The list says 5.`, code: "hypha.actionOtherAmount", values: { n: 1, amount: "6", address: ANA, listed: "5" } },
    ]);
  });

  it("is empty when every action is one line, in any order and any letter case", () => {
    expect(proposalDifferences(good, CONTRACT, list)).toEqual([]);
    expect(proposalDifferences([...good].reverse(), CONTRACT.toUpperCase().replace("0X", "0x"), list)).toEqual([]);
  });

  it("uses a line once: a doubled action is not covered by one line", () => {
    const out = proposalDifferences([good[1], good[1], good[0]], CONTRACT, list);
    expect(out).toEqual([
      `Action 2 makes 0.5 for ${BO}, which is on no line of the list.`,
      `The list has 5 for ${ANA}, and the proposal does not make it.`,
    ]);
  });

  it("names a changed amount once, down to one wei", () => {
    const out = proposalDifferences([call(ANA, wei(5) + BigInt(1)), good[1], good[2]], CONTRACT, list);
    expect(out).toEqual([`Action 1 makes 5.000000000000000001 for ${ANA}. The list says 5.`]);
  });

  it("names an added action, whatever it does", () => {
    const more = { target: BO, value: BigInt(0), data: "0x12345678" };
    const out = proposalDifferences([...good, more], CONTRACT, list);
    expect(out).toEqual([
      "Actions in the proposal: 4. Lines on the village's list: 3.",
      `Action 4 calls another contract, ${BO}.`,
    ]);
  });

  it("names a missing line", () => {
    expect(proposalDifferences(good.slice(0, 2), CONTRACT, list)).toEqual([
      "Actions in the proposal: 2. Lines on the village's list: 3.",
      `The list has 5 for ${ANA}, and the proposal does not make it.`,
    ]);
  });

  it.each([
    ["the right mint on another token", { ...good[0], target: BO }, "calls another contract"],
    ["ETH sent along", { ...good[0], value: BigInt(1) }, "ETH from the treasury"],
    ["another call to the token", { ...good[0], data: data(ANA, wei(5), "burnFrom") }, "something other than a mint"],
    [
      "Transfer chosen on the form",
      { ...good[0], data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [ANA, wei(5)] }) },
      "The list needs Mint",
    ],
  ])("refuses %s, and the line it stood for stays open", (_what, bad, words) => {
    const out = proposalDifferences([bad, good[1], good[2]], CONTRACT, list);
    expect(out[0]).toContain("Action 1 ");
    expect(out[0]).toContain(words);
    expect(out[1]).toContain("the proposal does not make it");
  });

  it("never matches an empty list, even against an empty proposal", () => {
    expect(proposalDifferences([], CONTRACT, [])).toEqual(["The village's list has no lines."]);
  });
});

describe("touchesToken", () => {
  it("sees the token among other calls, and only the token", () => {
    const elsewhere = { target: BO, value: BigInt(0), data: "0x12345678" };
    expect(touchesToken([elsewhere, good[0]], CONTRACT.toUpperCase().replace("0X", "0x"))).toBe(true);
    expect(touchesToken([elsewhere], CONTRACT)).toBe(false);
  });
});

describe("couldReach", () => {
  it("finds the token and the wallet wherever they stand, and the amount beside the wallet", () => {
    const other = "0x00000000000000000000000000000000000000f1";
    const wrapped = { target: other, value: BigInt(0), data: `0x12345678${"0".repeat(24)}${CONTRACT.slice(2)}${"0".repeat(24)}${ANA.slice(2).toUpperCase()}${wei(5).toString(16).padStart(64, "0")}` };
    expect(couldReach(good, CONTRACT, ANA)).toBe(true);
    expect(couldReach([wrapped], CONTRACT, ANA, wei(5))).toBe(true);
    expect(couldReach([wrapped], CONTRACT, ANA, wei(6))).toBe(false);
    expect(couldReach([wrapped], CONTRACT, other.replace("f1", "f2"))).toBe(false);
    expect(couldReach([{ ...wrapped, data: wrapped.data.replace(CONTRACT.slice(2), other.slice(2)) }], CONTRACT, ANA)).toBe(false);
  });
});
