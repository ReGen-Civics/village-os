/**
 * THE ROWS OF A PREVIEW, KEPT FOR ITS SECOND CALL (the lead's first batch, 26 Dec 2026: forty letters had to be written
 * out whole twice, once to show and once to send). The coordinator's rules, 26 Dec 2026:
 *
 *   WHAT    each row as it was previewed: its reference, act, subject and body. No address, no name, no approval.
 *   WHERE   this server process's memory, here, and nowhere else: never the database, the disk, a log or an error.
 *   HOW LONG until the confirm token's own ten minutes end, or the batch is finished, whichever is first. At most
 *           `PER_HOLDER` previews for one person and `IN_ALL` for everybody, the oldest dropped first. A restart drops all.
 *
 * NOTHING HERE IS TRUSTED. The signed token binds every row, the holder and the quoted yes; rows taken from here are read
 * again and must match it like rows sent whole (server/lib/agentMcpLetters.ts). Kept rows save writing, and allow nothing.
 */
import { createHash } from "node:crypto";
import type { AgentLetterRow } from "../../shared/agentLetters";
import { CONFIRM_TTL_MS } from "./agentTokens";

export const KEPT_PER_HOLDER = 3;
export const KEPT_IN_ALL = 30;

export interface KeptLetterRows {
  keep(holder: string, token: string, rows: readonly AgentLetterRow[]): void;
  take(holder: string, token: string): AgentLetterRow[] | null;
  drop(holder: string, token: string): void;
  size(): number;
}

export function createKeptLetterRows(now: () => number = Date.now, ttlMs: number = CONFIRM_TTL_MS): KeptLetterRows {
  // Oldest first, as a Map keeps them. The token itself is not held, only its hash.
  const kept = new Map<string, { holder: string; until: number; rows: AgentLetterRow[] }>();
  const keyOf = (holder: string, token: string) => createHash("sha256").update(`${holder}\n${token}`).digest("hex");
  const prune = () => kept.forEach((v, k) => { if (v.until <= now()) kept.delete(k); });
  return {
    keep(holder, token, rows) {
      prune();
      const mine = Array.from(kept).filter(([, v]) => v.holder === holder).map(([k]) => k);
      for (const k of mine.slice(0, Math.max(0, mine.length - KEPT_PER_HOLDER + 1))) kept.delete(k);
      while (kept.size >= KEPT_IN_ALL) kept.delete(kept.keys().next().value as string);
      kept.set(keyOf(holder, token), { holder, until: now() + ttlMs, rows: rows.map((r) => ({ ...r })) });
      // Gone when its time ends even if nobody asks again.
      setTimeout(prune, ttlMs + 1).unref();
    },
    take(holder, token) {
      prune();
      return kept.get(keyOf(holder, token))?.rows.map((r) => ({ ...r })) ?? null;
    },
    drop: (holder, token) => void kept.delete(keyOf(holder, token)),
    size: () => (prune(), kept.size),
  };
}
