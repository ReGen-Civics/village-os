/**
 * WHAT THE BRIDGE ASKS OF THE CHAIN, and nothing else.
 *
 * The engine (`bridge.ts`) is written against this interface, so its rules are
 * tested without a chain, and the one implementation that dials Base
 * (`bridgeChain.ts`) holds every address, event and call.
 *
 * Every method answers null when the chain did not answer. Null is never zero
 * and never "nothing happened": the engine leaves everything as it stands.
 * Everything is read at or below a finalized block, but for the two reads that
 * take `unsettled`. What is newer than that may still be undone, so it is only
 * ever a reason to hold something back, and never one to write anything down.
 */
import type { TokenKind } from "./tokenKind";

export interface ChainTransfer {
  from: string;
  to: string;
  wei: bigint;
  txHash: string;
  logIndex: number;
  block: number;
  /** Which move this was made for, when the village's own contract made it (0484). */
  moveNo?: bigint;
}

/** One move, as the village's own bridge contract says it made it. */
export interface MoveMint {
  moveNo: bigint;
  to: string;
  wei: bigint;
  txHash: string;
  logIndex: number;
}

export interface TokenFacts extends TokenKind {
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: bigint;
  transferable: boolean;
  autoMinting: boolean;
  executor: string;
  spaceId: string;
}

export interface ProposalFacts {
  id: string;
  spaceId: string;
  executed: boolean;
  /** Marked expired on the chain. Its end time having passed is not this. */
  expired: boolean;
  withdrawn: boolean;
  calls: Array<{ target: string; value: bigint; data: string }>;
}

export interface BridgeChain {
  chainId(): Promise<number | null>;
  finalizedBlock(): Promise<number | null>;
  /** The newest block there is, settled or not. */
  latestBlock(): Promise<number | null>;
  tokenFacts(contract: string): Promise<TokenFacts | null>;
  /** The address that acts for a space on the chain: its treasury. */
  spaceExecutor(spaceId: string): Promise<string | null>;
  supply(contract: string, atBlock: number): Promise<bigint | null>;
  balance(contract: string, holder: string, atBlock: number): Promise<bigint | null>;
  /** Every Transfer of the token in the closed range, in chain order. */
  transfers(contract: string, fromBlock: number, toBlock: number, unsettled?: boolean): Promise<ChainTransfer[] | null>;
  /** Every move one of the village's own bridge contracts made in the closed range. Asked only when a token has one. */
  moveMints?(contract: string, fromBlock: number, toBlock: number): Promise<MoveMint[] | null>;
  /** Proposals the space opened from a block on, newest last. */
  proposalsSince(spaceId: string, fromBlock: number, unsettled?: boolean): Promise<ProposalFacts[] | null>;
  proposal(id: string): Promise<ProposalFacts | null>;
}
