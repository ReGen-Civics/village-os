/**
 * WHAT AUTOMATIC DELIVERY ASKS OF THE CHAIN, and nothing else.
 *
 * `operator.ts` is written against this interface and `operatorChain.ts` is the
 * one implementation that dials Base. Null is "the chain did not say", and then
 * nothing changes: no move is taken, none is given back, none is called made.
 */
export interface BridgeLimits {
  token: string;
  operator: string;
  paused: boolean;
  cap: bigint;
  left: bigint;
  periodSeconds: number;
  threshold: number;
  stewards: string[];
}

export interface Fees {
  maxFee: bigint;
  tip: bigint;
}

export interface OperatorChain {
  chainId(): Promise<number | null>;
  finalizedBlock(): Promise<number | null>;
  /** Whether the code at the address is the code we publish, as the chain has settled it. */
  codeIsOurs(contract: string): Promise<boolean | null>;
  /** Whether this transaction made that contract out of the bytes we publish. Any other way of making it is false. */
  deployIsOurs(contract: string, txHash: string): Promise<boolean | null>;
  limits(contract: string): Promise<BridgeLimits | null>;
  mayMint(token: string, contract: string): Promise<boolean | null>;
  /** Ask the chain what would happen, without doing it. */
  tryMove(m: { from: string; contract: string; moveNo: number; to: string; wei: bigint }): Promise<{ ok: true; gas: bigint } | { ok: false; why: string } | null>;
  /** How many transactions this address has had accepted: now, or at a settled block. */
  sentCount(address: string, atBlock?: number): Promise<number | null>;
  moveDone(contract: string, moveNo: number, atBlock: number): Promise<boolean | null>;
  /** The number of every move this contract made from a block on, up to the newest block, settled or not. */
  madeSince(contract: string, fromBlock: number): Promise<bigint[] | null>;
  gasMoney(address: string): Promise<bigint | null>;
  fees(): Promise<Fees | null>;
  /** Hand over a signed transaction. `taken` is false when the node refused it, which proves nothing about what is already out there. */
  send(raw: string): Promise<{ taken: boolean; answer: string } | null>;
}
