/**
 * WHAT THE TWO READS SAY OF ONE APPLICATION, for the acts on its path (gateActs.ts): the walkthrough (its stage, who may
 * press what) and the proposal (its first name, its roles, its conversations). The Next act panel and the board's Move
 * both ask it, so the same press is said the same way in both. PURE.
 */
import type { ActFacts, ActPower, TalkFacts } from "./gateActs";

/** The conversations an invitation opens, in order, as the proposal's own read serves them to whoever may decide it. */
function talksOf(p: any): TalkFacts[] | null {
  const list = p?.review?.conversations;
  if (!Array.isArray(list)) return null;
  return list.map((c: any, i: number) => ({ roleId: String(c?.roleId ?? i), role: String(c?.role ?? ""), minutes: Number(c?.minutes) || 0, booking: c?.booking !== false, final: c?.final === true }));
}

export function actFactsOf(walk: any, proposal: any, fall: { village: string; first: string; roles: string }): { facts: ActFacts; flags: Partial<Record<ActPower, boolean>> } {
  const p = proposal?.proposal;
  const names = (Array.isArray(p?.roles) ? (p.roles as Array<{ name?: string | null }>) : []).map((r) => r?.name).filter((n): n is string => !!n);
  return {
    facts: {
      village: fall.village,
      first: (typeof p?.proposer === "string" && p.proposer.trim()) || fall.first,
      roles: names.length ? new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(names) : fall.roles,
      circle: walk?.roleNames?.anchorCircle ?? null,
      finalCallRole: walk?.roleNames?.finalCall ?? null,
      talks: talksOf(p),
      onlyTalk: p?.kind === "conversation",
    },
    // Each read says what this reader may press by the same names (`ActPower`), and neither names the other's.
    flags: { ...walk?.you, ...p?.you },
  };
}
