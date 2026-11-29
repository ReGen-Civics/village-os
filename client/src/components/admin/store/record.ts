/**
 * THE RECORD (design/STORE.md 2.13): what moved, by whom and when, from what is already kept. Pure: the rows are
 * worked out from existing reads and nothing is fetched here.
 *
 *   cash sent        GET /api/cash-owed/queue (`paid`): the line, who recorded it, the day and the reference
 *   tokens issued    GET /api/moon-review/pay-board: token lines issued, and who approved them
 *   grants           GET /api/admin/mint-requests: each grant signed or turned down, by whom
 *   by hand          GET /api/admin/audit: the admin record's money acts (hand mints, grants asked, redemptions, departures)
 *
 * There is no readable ledger yet (the founder's separate pull request, STORE.md Q5): this is what the existing
 * records already say, and nothing in it is a ledger row.
 */
import type { Amount, CashOwedRow, PayBoardRead } from "./picture";
import type { MintRequestsRead } from "./pictureMore";

export type RecordKind = "cash" | "tokens" | "grants" | "redemptions" | "departures";
export const RECORD_KINDS: readonly RecordKind[] = ["cash", "tokens", "grants", "redemptions", "departures"];

export interface PaidLine extends CashOwedRow {
  memberName?: string;
  workTitle?: string;
  paidAt?: string | null;
  paidByName?: string | null;
  paidNote?: string | null;
}
export interface AuditRow {
  id: string;
  at: string;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
}
export interface BoardMembers extends PayBoardRead {
  members?: Array<{ userId?: string; name?: string; tokens?: Array<{ key: string; title: string; token: string; units: number; status: string; approvedBy: string | null; approvedAt: string | null }>; tokenTotals?: Array<{ token: string; waiting: number; approved: number; issued: number }> }>;
}

export interface RecordRow {
  id: string;
  kind: RecordKind;
  /** What happened, as data: the act's own code, read by the words file. */
  act: "cash-sent" | "line-issued" | "grant-signed" | "grant-declined" | "hand-mint" | "grant-asked" | "redemption-asked" | "redemption-decided" | "departure";
  at: string;
  /** Who did it, by name, when the read names them; else null. */
  by: string | null;
  /** Whom it was for, by name. */
  for: string | null;
  /** The user id it was for, for the person filter. */
  forId: string | null;
  amounts: Amount[];
  /** The reference or note the act kept, as written. */
  note: string | null;
  /** The page that keeps it today. */
  door: string;
}

export interface RecordInputs {
  paid: PaidLine[] | null;
  board: BoardMembers | null;
  grants: MintRequestsRead | null;
  audit: AuditRow[] | null;
  /** id -> name, from the roster read. */
  names: ReadonlyMap<string, string>;
  tokenName: (slug: string) => string;
  /** A token's decimals, for the admin record's ledger units. */
  decimals: (slug: string) => number;
}

/**
 * The admin record writes money acts as codes (`mint:60:credits`, `redemption:opened:2000:credits`). Each code is read
 * by its own pattern; any other action is not a money act and is left out. A hand mint's figure is whole tokens (the
 * route records `amt`), a redemption's is ledger units.
 */
function fromAudit(r: AuditRow, i: RecordInputs): RecordRow | null {
  const name = (id: string | null) => (id ? i.names.get(id) ?? null : null);
  const parts = r.action.split(":");
  const tok = (slug: string, amount: number): Amount => ({ kind: "token", token: slug, name: i.tokenName(slug), amount });
  const base = { id: r.id, at: r.at, by: name(r.actorUserId), note: null };
  if (parts[0] === "mint" && parts.length === 3 && Number.isFinite(Number(parts[1])))
    return { ...base, kind: "tokens", act: "hand-mint", for: name(r.targetId), forId: r.targetId, amounts: [tok(parts[2], Number(parts[1]))], door: "/admin?tab=tokens" };
  if (parts[0] === "mint-requested" && parts.length === 3)
    return { ...base, kind: "grants", act: "grant-asked", for: name(r.targetId), forId: r.targetId, amounts: [tok(parts[2], Number(parts[1]))], door: "/admin?tab=tokens" };
  if (parts[0] === "redemption" && parts[1] === "opened" && parts.length === 4)
    return { ...base, kind: "redemptions", act: "redemption-asked", for: name(r.actorUserId), forId: r.actorUserId, amounts: [tok(parts[3], Number(parts[2]) / 10 ** i.decimals(parts[3]))], door: "/wallet" };
  if (parts[0] === "org-redemption" && parts[1] === "asked" && parts.length >= 6)
    return { ...base, kind: "redemptions", act: "redemption-asked", for: r.targetId, forId: null, amounts: [{ kind: "money", minor: Number(parts[5]), currency: parts[4] }], door: "/profile#venture-redemptions" };
  if (parts[0] === "exit" && parts[1] === "opened")
    return { ...base, kind: "departures", act: "departure", for: name(r.targetId), forId: r.targetId, amounts: [], door: "/admin?tab=exits-admin" };
  return null;
}

export function recordRows(i: RecordInputs): RecordRow[] {
  const rows: RecordRow[] = [];
  for (const p of i.paid ?? []) {
    if (!p.paidAt) continue;
    rows.push({ id: `cash:${p.id}`, kind: "cash", act: "cash-sent", at: p.paidAt, by: p.paidByName ?? null, for: p.memberName ?? null, forId: p.userId, amounts: [{ kind: "money", minor: p.amountMinor, currency: p.currency }], note: p.paidNote ?? null, door: "/governance/treasury#cash" });
  }
  for (const m of i.board?.members ?? []) {
    for (const l of m.tokens ?? []) {
      if (l.status !== "issued" || !l.approvedAt) continue;
      rows.push({ id: `line:${l.key}`, kind: "tokens", act: "line-issued", at: l.approvedAt, by: l.approvedBy, for: m.name ?? null, forId: m.userId ?? null, amounts: [{ kind: "token", token: l.token, name: i.tokenName(l.token), amount: l.units }], note: l.title, door: "/governance/treasury#pay-board" });
    }
  }
  for (const g of i.grants?.requests ?? []) {
    if (g.status === "pending" || !g.decidedAt) continue;
    rows.push({ id: `grant:${g.id}`, kind: "grants", act: g.status === "approved" ? "grant-signed" : "grant-declined", at: g.decidedAt, by: g.decidedByName ?? null, for: g.toName ?? null, forId: g.toUserId ?? null, amounts: [{ kind: "token", token: g.tokenSlug, name: g.tokenName ?? i.tokenName(g.tokenSlug), amount: g.amount }], note: g.decisionNote ?? null, door: "/admin?tab=tokens" });
  }
  for (const a of i.audit ?? []) {
    const r = fromAudit(a, i);
    if (r) rows.push(r);
  }
  return rows.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
}

/** The address's filters: `kind` (one of RECORD_KINDS) and `who` (a user id). Anything else is ignored. */
export function filterRecord(rows: readonly RecordRow[], params: Readonly<Record<string, string>>): RecordRow[] {
  const kind = RECORD_KINDS.includes(params.kind as RecordKind) ? (params.kind as RecordKind) : null;
  const who = params.who || null;
  return rows.filter((r) => (!kind || r.kind === kind) && (!who || r.forId === who));
}
