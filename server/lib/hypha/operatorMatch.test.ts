import { describe, expect, it } from "vitest";
import type { ChainTransfer, MoveMint } from "./bridgePort";
import { isThisMove, numberTheMints } from "./operatorMatch";

const ZERO = "0x" + "0".repeat(40);
const ana = "0x" + "a".repeat(40);
const ten = BigInt(10);
const mint = (tx: string, logIndex: number, over: Partial<ChainTransfer> = {}): ChainTransfer => ({ from: ZERO, to: ana, wei: ten, txHash: tx, logIndex, block: 1, ...over });
const made = (tx: string, logIndex: number, moveNo: number, over: Partial<MoveMint> = {}): MoveMint => ({ moveNo: BigInt(moveNo), to: ana, wei: ten, txHash: tx, logIndex, ...over });
const nos = (t: ChainTransfer[] | null) => t && t.map((x) => (x.moveNo === undefined ? null : Number(x.moveNo)));

describe("which mint was which move", () => {
  it("gives each mint the number said just after it, in its own transaction", () => {
    expect(nos(numberTheMints([mint("t1", 1), mint("t2", 5)], [made("t1", 2, 7), made("t2", 6, 8)]))).toEqual([7, 8]);
    expect(nos(numberTheMints([mint("t1", 1), mint("t1", 3)], [made("t1", 4, 8), made("t1", 2, 7)]))).toEqual([7, 8]);
  });
  it("leaves a mint nobody numbered without one, and never numbers an ordinary transfer", () => {
    expect(nos(numberTheMints([mint("t1", 1), mint("t3", 1)], [made("t1", 2, 7)]))).toEqual([7, null]);
    expect(numberTheMints([mint("t1", 1, { from: ana })], [made("t1", 2, 7)])).toBeNull();
  });
  it("answers nothing when the contract says it made what the token does not show", () => {
    for (const m of [made("t9", 2, 7), made("t1", 2, 7, { wei: BigInt(11) }), made("t1", 2, 7, { to: ZERO }), made("t1", 0, 7)]) expect(numberTheMints([mint("t1", 1)], [m])).toBeNull();
  });
  it("counts what a node says twice once", () => {
    expect(nos(numberTheMints([mint("t1", 1), mint("t1", 1)], [made("t1", 2, 7), made("t1", 2, 7)]))).toEqual([7]);
  });
  it("matches by number alone when there is one, and never by address and amount for a move that is with the contract", () => {
    const row = { moveNo: 7, address: ana, wei: ten, state: "listed", batchId: null };
    expect(isThisMove(row, mint("t", 1, { moveNo: BigInt(7) }))).toBe(true);
    expect(isThisMove(row, mint("t", 1, { moveNo: BigInt(8) }))).toBe(false);
    expect(isThisMove(row, mint("t", 1, { moveNo: BigInt(7), wei: BigInt(9) }))).toBe(false);
    expect(isThisMove(row, mint("t", 1))).toBe(false);
    expect(isThisMove({ ...row, batchId: "b" }, mint("t", 1))).toBe(true);
    // A number past anything this village ever gave out is nobody's move.
    expect(isThisMove(row, mint("t", 1, { moveNo: BigInt("0x" + "f".repeat(64)) }))).toBe(false);
  });
});
