/**
 * WHICH MINT WAS WHICH MOVE, when the village's own contract made it.
 *
 * The token says an amount was made for an address. The contract says, in the
 * same transaction and just after, which move that was. Put together, a mint
 * belongs to exactly one move, whatever else has the same address and amount.
 *
 * Pure: nothing here reads a chain, a database or a clock.
 */
import type { ChainTransfer, MoveMint } from "./bridgePort";

const NOBODY = "0x" + "0".repeat(40);

/**
 * The transfers, each mint carrying the number of its move. Null when the
 * contract names a move the token shows no mint for: our contract cannot do
 * that, so the node gave half an answer.
 */
export function numberTheMints(transfers: readonly ChainTransfer[], made: readonly MoveMint[]): ChainTransfer[] | null {
  const seen = new Set<string>();
  const once = (x: { txHash: string; logIndex: number }) => {
    const key = `${x.txHash}:${x.logIndex}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  // A node may say one event twice. Each counts once, or the second would stand here with no number.
  const out = transfers.filter(once).map((t) => ({ ...t }));
  for (const m of made.filter(once).sort((a, b) => a.logIndex - b.logIndex)) {
    const mint = out
      .filter((t) => t.from === NOBODY && t.moveNo === undefined && t.txHash === m.txHash && t.to === m.to && t.wei === m.wei && t.logIndex < m.logIndex)
      .reduce<ChainTransfer | null>((best, t) => (!best || t.logIndex > best.logIndex ? t : best), null);
    if (!mint) return null;
    mint.moveNo = m.moveNo;
  }
  return out;
}

/** Whether a mint is this move. A move that is with the contract is made by its number and by nothing else. */
export function isThisMove(row: { moveNo: number; address: string; wei: bigint; state: string; batchId: string | null }, mint: ChainTransfer): boolean {
  if (row.address !== mint.to || row.wei !== mint.wei) return false;
  if (mint.moveNo !== undefined) return BigInt(row.moveNo) === mint.moveNo;
  return row.state !== "listed" || row.batchId !== null;
}
