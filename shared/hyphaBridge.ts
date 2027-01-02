/**
 * THE HYPHA BRIDGE: the words and sums both sides of the wire share.
 *
 * A village token always works inside the village. While the Hypha module is
 * on, a member can also move some of it to Hypha, and bring it back. A token is
 * in one place at a time: it leaves the member's balance here before anybody
 * mints it there, and it is at the stewards' treasury there before it is
 * released here.
 *
 * Nothing in this file reads a chain, a database or a clock.
 */
import type { TokenHome } from "./hyphaHomes";

/** What the bridge does in this village. `shadow` shows its work and moves nothing. */
export const BRIDGE_MODES = ["off", "shadow", "live"] as const;
export type BridgeMode = (typeof BRIDGE_MODES)[number];

export type BridgeLinkState = "pending" | "linked" | "quarantined";
export type BridgeDirection = "out" | "home";
export type BridgeMoveState = "held" | "listed" | "confirmed" | "refunded" | "released" | "unclaimed";
export type BridgeBatchState = "listed" | "published" | "executed" | "dead";
/** `hypha-signin`: the member signed in to Hypha, and Hypha said which wallet is theirs. */
export type WalletProof = "steward-checked" | "signed" | "hypha-signin";

/** Hypha's airdrop form takes this many lines and no more. */
export const MAX_BATCH_LINES = 50;
/** Every Hypha token counts in this many decimals. */
export const HYPHA_DECIMALS = 18;
/**
 * A sentence of the server's inside an answer that went through: the English, and the code and values the page draws
 * it from in the reader's language, as a refusal carries them (server/lib/refuse.ts).
 */
export interface Said {
  error: string;
  code: string;
  values?: Record<string, string | number>;
}

/** Where everything that has left for Hypha sits in the village's ledger. Never a faucet. */
export const HYPHA_BRIDGE_ACCOUNT = "sys:hypha-bridge";

export interface BridgeMoveView {
  id: string;
  moveNo: number;
  direction: BridgeDirection;
  token: string;
  /** Village units, as the ledger counts them. */
  units: number;
  state: BridgeMoveState;
  createdAt: string;
  txHash: string | null;
  /** True while the village's own contract has it (0484): no steward's list and no vote is in the way. */
  byContract?: boolean;
  /** True while it waits for that contract, which takes it by itself. One the contract refused waits for a list. */
  contractNext?: boolean;
}

export interface BridgeTokenView {
  slug: string;
  name: string;
  decimals: number;
  balance: number;
  canMove: boolean;
  /** Why it cannot move, or null when it can. */
  reason: Said | null;
  /** Held on Hypha by this member, in every wallet of theirs together, in village units. Null when the chain did not answer for one. */
  onHypha: number | null;
  /**
   * The same, wallet by wallet: the linked one always, and an earlier one while it holds some, or while nobody can say
   * that it does not. What comes home from any of them is theirs.
   */
  inWallets: Array<{ address: string; units: number | null; linked: boolean }>;
  /** The stewards are looking into it: nothing crosses, either way. */
  stopped: boolean;
  contract: string | null;
  /** Where a member sends this token to bring it home. Null while it is stopped. */
  homeAddress: string | null;
  /** The village's own contract delivers it (0484), so a move waits for no list and no vote. */
  byContract?: boolean;
  /** It lives on Hypha (0480): what arrives here is sent on, and nobody sends or spends it here. */
  onlyThere?: boolean;
  /** It lives on Hypha and this member uses it here all the same: they have no wallet there, or a new one (`goesFrom`). */
  worksHere?: boolean;
  /** When what this member holds may first go to their new wallet by itself. Null when that day has come, or there is no wallet. */
  goesFrom?: string | null;
  /** Theirs stays here until they say to send it on: it came home, or they took a move back. */
  keptHere?: boolean;
}

export interface MyBridge {
  mode: BridgeMode;
  paused: boolean;
  moduleOn: boolean;
  /** `spoken`: they said it is theirs. */
  wallet: { address: string; proof: WalletProof; spoken: boolean } | null;
  tokens: BridgeTokenView[];
  moves: BridgeMoveView[];
}

export interface PreparedToken {
  name: string;
  symbol: string;
  /** Whole tokens. Hypha reads 0 as no limit, so 0 is refused here. */
  maxSupply: number;
}

export type ProposalCheck =
  | { result: "matches"; proposalId: string; warnings: Said[] }
  | { result: "differs"; proposalId: string; problems: Said[]; warnings: Said[] }
  | { result: "not_found"; warnings: Said[] }
  | { result: "unknown" };

export interface AdminBridgeLink {
  slug: string;
  name: string;
  state: BridgeLinkState;
  /** What stopped it, one sentence for each thing found. Empty while nothing did. */
  reasons: Said[];
  contract: string | null;
  spaceId: string | null;
  bridgeAddress: string | null;
  canMove: boolean;
  prepared: PreparedToken | null;
  /** Where the token lives (0480). Absent reads as both places. */
  home?: TokenHome;
  /** Village units sitting in the bridge account. */
  out: number;
  /** Of those, units no mint has been seen for yet. */
  inFlight: number;
  supply: number | null;
  circulating: number | null;
  /** True when circulating is at most `out`. Null when the chain did not answer. */
  agree: boolean | null;
  /** Units that came home and wait for a steward to say whose they are. They are at the treasury there, and still counted as left here. */
  unclaimed: number;
  /** By how much everything that waits is more than the treasury stands behind, in whole tokens. Null when it is not. Then some of it is nobody's. */
  short?: string | null;
  /** Proposals still open on Hypha that would make a finished list's lines once more. */
  alsoOpen: string[];
}

export interface AdminBridgeBatch {
  id: string;
  token: string;
  state: BridgeBatchState;
  lines: Array<{ moveNo: number; name: string; address: string; amount: string; arrived?: boolean }>;
  /** The file for Hypha: while the list is open, the lines that have not arrived. */
  csv: string;
  proposalId: string | null;
  check: ProposalCheck | null;
}

/** Something that came home and waits for a steward to say whose it is. */
export interface BridgeArrival {
  id: string;
  token: string;
  units: number;
  wei: string;
  address: string;
  txHash: string | null;
  /** Why it was kept aside. */
  note: Said | null;
  /** More than one steward may give out alone, so a second has to agree. */
  takesTwo?: boolean;
  /** What one steward already said, for the second to agree to: whose it is, or with no `userId` that it is nobody's. `mine`: the one who said it is the one reading. */
  asked?: { by: string; mine: boolean; userId: string | null; person: string; why: string } | null;
}

export interface AdminBridge {
  mode: BridgeMode;
  paused: boolean;
  moduleOn: boolean;
  network: { chainId: number | null; finalized: number | null };
  /** The village's own space on Hypha. `fixed` once the Game has started: then no other can be linked to. */
  space?: { id: string; fixed: boolean };
  links: AdminBridgeLink[];
  batches: AdminBridgeBatch[];
  wallets: Array<{ userId: string; name: string; address: string; proof: WalletProof; active: boolean; spoken: boolean }>;
  unclaimed: BridgeArrival[];
}

const ten = (n: number): bigint => BigInt("1" + "0".repeat(n));

/** Village units to the chain's own count. Exact, always. */
export function unitsToWei(units: number, decimals: number): bigint {
  if (!Number.isSafeInteger(units) || units < 0) throw new Error(`not a ledger amount: ${units}`);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > HYPHA_DECIMALS) throw new Error(`not a token scale: ${decimals}`);
  return BigInt(units) * ten(HYPHA_DECIMALS - decimals);
}

/** The chain's count to whole village units, and whatever is too small to be one. Never rounds. */
export function weiToUnits(wei: bigint, decimals: number): { units: number; dust: bigint } {
  const scale = ten(HYPHA_DECIMALS - decimals);
  const units = wei / scale;
  if (units > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("more than this ledger can count");
  return { units: Number(units), dust: wei % scale };
}

/** A ledger amount the way a person, and Hypha's CSV, writes it: no separators, no trailing zeros. */
export function unitsToText(units: number, decimals: number): string {
  if (decimals === 0) return String(units);
  const s = String(units).padStart(decimals + 1, "0");
  const whole = s.slice(0, -decimals);
  const part = s.slice(-decimals).replace(/0+$/, "");
  return part ? `${whole}.${part}` : whole;
}

/** The file a steward uploads on Hypha's airdrop form. */
export function batchCsv(lines: ReadonlyArray<{ address: string; amount: string }>): string {
  return ["recipient,amount", ...lines.map((l) => `${l.address},${l.amount}`)].join("\n") + "\n";
}

/** An address as this codebase stores one, or null when it is not one. */
export function cleanAddress(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(s) && !/^0x0{40}$/.test(s) ? s : null;
}
