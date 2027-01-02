/**
 * AUTOMATIC DELIVERY TO HYPHA: the words both sides of the wire share.
 *
 * By default a steward publishes each list of moves on Hypha and the stewards
 * vote. A village may choose to have a contract of its own make the moves
 * instead, one by one, under a cap the stewards hold on the chain. It ships off.
 */
export const DELIVERY_MODES = ["people", "automatic"] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

/** What an admin types to switch a token on. The server compares it, so the two can never drift. */
export const NO_REVIEW_WORDS = "no outside review";

/** Every fact that must hold before anything is made automatically. True, false, or null when the chain did not say. */
export interface DeliveryChecks {
  /** The village holds a key, and it is one. */
  key: boolean;
  /** The code at the address is the code we publish. */
  code: boolean | null;
  /** The contract is for this token. */
  token: boolean | null;
  /** The contract takes its moves from this village's key. */
  operator: boolean | null;
  /** The token lets the contract make it: the space has voted for that. */
  minter: boolean | null;
  /** The cap is above zero. */
  cap: boolean | null;
  /** No steward has paused it. */
  running: boolean | null;
}
export const CHECK_ORDER = ["key", "code", "token", "operator", "minter", "cap", "running"] as const satisfies ReadonlyArray<keyof DeliveryChecks>;

export const allGood = (c: DeliveryChecks): boolean => CHECK_ORDER.every((k) => c[k] === true);

export type SendState = "open" | "mined" | "done" | "failed";

export interface DeliveryToken {
  slug: string;
  name: string;
  /** The token's own contract on Hypha. */
  tokenContract: string;
  /** The village's bridge contract for it, or null while there is none. */
  contract: string | null;
  armed: boolean;
  checks: DeliveryChecks | null;
  /** In the village's own units, as text. Null when the chain did not say. */
  limits: { cap: string; left: string; hours: number; threshold: number; stewards: string[] } | null;
  /** Moves waiting for anybody to take them. */
  waiting: number;
}

export interface DeliverySend {
  moveNo: number;
  token: string;
  state: SendState;
  tries: number;
  txHash: string | null;
  reason: string | null;
}

export interface AdminDelivery {
  delivery: DeliveryMode;
  key: { set: boolean; address: string | null };
  /** What the key has to pay the chain with, in ether, as text. Null when the chain did not say. */
  gas: string | null;
  gasLow: boolean | null;
  /** The least it should hold, in ether, as text. Null when the chain did not say what it holds. */
  gasNeeded: string | null;
  tokens: DeliveryToken[];
  sends: DeliverySend[];
}
