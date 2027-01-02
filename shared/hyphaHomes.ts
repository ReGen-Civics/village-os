/**
 * WHERE A TOKEN LIVES, and what the daily look at Hypha can find. The words both
 * sides of the wire share. Pure: no chain, no database, no clock.
 */
import type { Said } from "./hyphaBridge";

/** `both` is the bridge as built: it works here, and a member may move some across. */
export const TOKEN_HOMES = ["village", "both", "hypha"] as const;
export type TokenHome = (typeof TOKEN_HOMES)[number];

export const isTokenHome = (v: unknown): v is TokenHome => (TOKEN_HOMES as readonly unknown[]).includes(v);

/** Why somebody's tokens stay here although the token lives on Hypha. */
export type HoldWhy = "came-home" | "cancelled";

/** People and ledger units. */
export interface HeldBy {
  people: number;
  units: number;
}

/** What choosing a home would do, before anybody presses it. */
export interface HomePreview {
  slug: string;
  name: string;
  decimals: number;
  from: TokenHome;
  to: TokenHome;
  /** Pressing this sets the day balances start going, so the name has to be typed. */
  starts: boolean;
  /** Days between telling the holders and the first balance going. */
  noticeDays: number;
  /** Members holding some here. */
  members: HeldBy;
  /** Of those: sent on by itself, because their Hypha wallet is linked. A new one waits the same days first. */
  goes: HeldBy;
  /** Of those: no wallet linked. They go on using it here until they link one. */
  waits: HeldBy;
  /** Of those: kept here, because it came home or they took a move back. */
  kept: HeldBy;
  /** Held by ventures, circles and the village itself. It stays. */
  elsewhere: HeldBy;
  /** Rooms and gatherings still priced in it. Nobody could pay them. */
  prices: string[];
  /** Why it cannot be chosen now, or null. */
  refused: Said | null;
}

export interface TokenHomeRow {
  slug: string;
  name: string;
  decimals: number;
  home: TokenHome;
  state: "none" | "pending" | "linked" | "quarantined";
  /** Members cannot use it here now, and what they get is sent on. */
  onlyThere: boolean;
  /** When balances start going by themselves, once somebody started it. Everybody who holds it was told. */
  startsAt: string | null;
  waits: HeldBy;
  kept: HeldBy;
  /** Whose stays here, so a steward can send it on for them. */
  keptBy: Array<{ userId: string; name: string }>;
}

/** Everything the daily look can find wrong. The screen has a sentence for each. */
export const WATCH_CODES = [
  "not-sendable", "send-list", "archived", "mints-alone", "other-owner", "new-code", "new-minter", "new-helper", "other-kind", "credit-on", "for-sale",
  "space-treasury", "weak-vote", "one-member", "member-in", "member-out", "vote-changed", "unpaid", "unpaid-soon", "other-space",
] as const;
export type WatchCode = (typeof WATCH_CODES)[number];

export interface WatchFinding {
  code: WatchCode;
  /** An address, or the numbers the sentence needs. Empty when there is nothing to add. */
  detail: string;
}

export interface WatchRow {
  /** `token:<slug>` or `space:<number>`. */
  subject: string;
  checkedAt: string | null;
  findings: WatchFinding[];
}

export interface HomesView {
  /** The dial: where a new token lives unless somebody says otherwise. */
  newTokens: TokenHome;
  tokens: TokenHomeRow[];
  watch: WatchRow[];
}
