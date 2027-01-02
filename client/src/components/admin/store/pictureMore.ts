/**
 * THE REST OF THE PICTURE (design/STORE.md 2.4): circle budgets, role accounts, postings owed, redemptions waiting,
 * departures, the next settlement and grants waiting for a second signer. Pure, beside picture.ts, and held to its
 * rules: every figure in its own unit, nothing added across units, a read that fails is unknown and never zero, a
 * refused read names its power. Only routes that already exist; where a figure has no read, the row says so.
 */
import type { Amount, Figure, Read, Source } from "./picture";
import { moduleOffOf } from "@/lib/moduleOff";

// ── The answers, as far as this file reads them ─────────────────────────────────────────────────────────────────

/** GET /api/admin/resources: admin, or a holder of org.declare / proposal.open. */
export interface ResourcesRead {
  budgets?: Array<{ id: string; circleId: string; amountMinor: number; cycleAmountMinor?: number | null; mode?: string; unit: string; isExample?: boolean }>;
  circles?: Array<{ id: string; name: string }>;
  tokens?: Array<{ slug: string; name?: string; decimals?: number }>;
}
/** GET /api/admin/resources/treasuries: the balances of budgets that run as a treasury, by budget id. */
export interface TreasuriesRead {
  treasuries?: Record<string, { account: string; balanceMinor: number; slug: string }>;
}
/** GET /api/admin/org-accounts: operator.config. */
export interface OrgAccountsRead {
  accounts?: Array<{ orgRoleId: string; label: string; balances: Record<string, number>; decimals: Record<string, number>; tokenNames: Record<string, string> }>;
}
/** GET /api/admin/quest-claims/owed: whoever the consent gate admits. */
export type OwedRead = Array<{ key: string; holder: string | null; tokenSlug: string; units: number; decimals: number; state: string }>;
/** GET /api/admin/redemptions: redemption.confirm. Amounts in the token's own whole amount. */
export interface RedemptionsRead {
  redemptions?: Array<{ id: string; userId?: string; token: string; tokenName?: string; amount: number; state: string; memberName?: string }>;
}
/** GET /api/admin/org-redemptions: readable by members; `holdsKey` says whether the reader may decide. */
export interface OrgRedemptionsRead {
  holdsKey?: boolean;
  waiting?: Array<{ id: string; ventureLabel: string; token: string; tokenName?: string; credits: number; currency: string; grossMinor: number; /** What there is to pay, after the fee. */ netMinor?: number }>;
}
/** GET /api/admin/exits: admin or operator.accounts. */
export interface ExitsRead {
  exits?: Array<{ id: string; userId?: string; userName: string; status: string; noticeEndsAt?: string | null }>;
}
/** GET /api/admin/economy: admin. What one settlement would mint, per token, in units with their scale. */
export interface EconomyRead {
  settlementPreview?: { mints?: Array<{ token: string; units: number; decimals: number }> };
  rules?: Array<{ token: string; tokenName?: string }>;
}
/** GET /api/admin/mint-requests: token.mint. Whole amounts. */
export interface MintRequestsRead {
  requests?: Array<{ id: string; tokenSlug: string; tokenName?: string; amount: number; status: string; toName?: string; toUserId?: string; requestedByName?: string; decidedAt?: string | null; decidedByName?: string | null; decisionNote?: string | null }>;
}

export interface MoreReads {
  resources: Read<ResourcesRead>;
  treasuries: Read<TreasuriesRead>;
  accounts: Read<OrgAccountsRead>;
  owed: Read<OwedRead>;
  redemptions: Read<RedemptionsRead>;
  orgRedemptions: Read<OrgRedemptionsRead>;
  exits: Read<ExitsRead>;
  economy: Read<EconomyRead>;
  grants: Read<MintRequestsRead>;
}
export type MoreReadName = keyof MoreReads;

/** The power each read needs, for the refusal's line. Null: an admin. */
export const MORE_READ_POWER: Record<MoreReadName, string | null> = {
  resources: "org.declare",
  treasuries: "org.declare",
  accounts: "operator.config",
  owed: null,
  redemptions: "redemption.confirm",
  orgRedemptions: "redemption.confirm",
  exits: "operator.accounts",
  economy: null,
  grants: "token.mint",
};

export interface MoreRow {
  key: "circle-budgets" | "role-accounts" | "postings-owed" | "redemptions" | "departures" | "next-settlement" | "grants";
  read: MoreReadName;
  source: Source;
  /** Each figure's `label` is a name from the read (a circle, an account, a person); never words of the Store's own. */
  figures: Array<Figure & { label?: string; detail?: string }>;
}

export interface MorePicture {
  holds: MoreRow[];
  owes: MoreRow[];
  promised: MoreRow[];
}

function sourceOf(read: Read<unknown>, name: MoreReadName): Source {
  if (read.phase === "loading") return { state: "loading" };
  if (read.phase === "ready") return { state: "read", at: read.at };
  if (read.status === 401 || read.status === 403) return { state: "refused", power: MORE_READ_POWER[name], message: read.message };
  const off = moduleOffOf(read.code ?? read.message, read.module);
  if (off !== null) return { state: "off", module: off };
  return { state: "unknown", message: read.message };
}
const ready = <T,>(r: Read<T>): T | null => (r.phase === "ready" ? r.body : null);

/** Sums by token, never across tokens. */
function byToken(items: Array<{ token: string; name: string; amount: number }>): Amount[] {
  const out = new Map<string, { name: string; amount: number }>();
  for (const i of items) out.set(i.token, { name: i.name, amount: (out.get(i.token)?.amount ?? 0) + i.amount });
  return Array.from(out.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([token, v]) => ({ kind: "token", token, name: v.name, amount: v.amount }));
}
function byCurrency(items: Array<{ minor: number; currency: string }>): Amount[] {
  const out = new Map<string, number>();
  for (const i of items) out.set(i.currency, (out.get(i.currency) ?? 0) + i.minor);
  return Array.from(out.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([currency, minor]) => ({ kind: "money", currency, minor }));
}

/** A budget's unit is a currency code or `token:<slug>` (server/lib/resources.ts unitProblem). */
function unitAmount(minor: number, unit: string, tokens: ResourcesRead["tokens"]): Amount {
  const m = /^token:(.+)$/.exec(unit);
  if (!m) return { kind: "money", minor, currency: unit };
  const t = tokens?.find((x) => x.slug === m[1]);
  return { kind: "token", token: m[1], name: t?.name ?? m[1], amount: minor / 10 ** (t?.decimals ?? 0) };
}

export function morePicture(reads: MoreReads, tokenName: (slug: string) => string = (s) => s): MorePicture {
  const resources = ready(reads.resources);
  const treasuries = ready(reads.treasuries);
  const accounts = ready(reads.accounts);
  const owed = ready(reads.owed);
  const redemptions = ready(reads.redemptions);
  const orgRedemptions = ready(reads.orgRedemptions);
  const exits = ready(reads.exits);
  const economy = ready(reads.economy);
  const grants = ready(reads.grants);

  // ── Holds ──
  const circleName = (id: string) => resources?.circles?.find((c) => c.id === id)?.name ?? id;
  const circleBudgets: MoreRow = {
    key: "circle-budgets",
    read: "resources",
    source: sourceOf(reads.resources, "resources"),
    figures: (resources?.budgets ?? [])
      .filter((b) => !b.isExample)
      .map((b) => {
        // A budget that runs as a treasury has a balance (the treasuries read); one that runs as a cap has its ceiling.
        // The treasury's balance is held in its token's ledger units (server/lib/circleTreasury.ts budgetTreasuries).
        const t = treasuries?.treasuries?.[b.id];
        const dec = (slug: string) => resources?.tokens?.find((x) => x.slug === slug)?.decimals ?? 0;
        return {
          key: `budget:${b.id}`,
          label: circleName(b.circleId),
          amounts: [t ? { kind: "token" as const, token: t.slug, name: tokenName(t.slug), amount: t.balanceMinor / 10 ** dec(t.slug) } : unitAmount(b.amountMinor, b.unit, resources?.tokens)],
          detail: t ? "balance" : "cap",
        };
      }),
  };
  const roleAccounts: MoreRow = {
    key: "role-accounts",
    read: "accounts",
    source: sourceOf(reads.accounts, "accounts"),
    figures: (accounts?.accounts ?? []).map((a) => ({
      key: `account:${a.orgRoleId}`,
      label: a.label,
      amounts: Object.entries(a.balances).sort(([x], [y]) => x.localeCompare(y)).map(([tok, units]) => ({ kind: "token" as const, token: tok, name: a.tokenNames[tok] ?? tokenName(tok), amount: units / 10 ** (a.decimals[tok] ?? 0) })),
    })),
  };

  // ── Owes ──
  const owedRows = (owed ?? []).filter((r) => r.state === "owed");
  const postings: MoreRow = {
    key: "postings-owed",
    read: "owed",
    source: sourceOf(reads.owed, "owed"),
    figures: owed ? [{ key: "postings", amounts: byToken(owedRows.map((r) => ({ token: r.tokenSlug, name: tokenName(r.tokenSlug), amount: r.units / 10 ** r.decimals }))), count: owedRows.length }] : [],
  };
  const memberWaiting = (redemptions?.redemptions ?? []).filter((r) => r.state === "requested");
  const redeem: MoreRow = {
    key: "redemptions",
    read: "redemptions",
    source: sourceOf(reads.redemptions, "redemptions"),
    figures: redemptions ? [{ key: "members", amounts: byToken(memberWaiting.map((r) => ({ token: r.token, name: r.tokenName ?? tokenName(r.token), amount: r.amount }))), count: memberWaiting.length }] : [],
  };
  const accountWaiting = orgRedemptions?.waiting ?? [];
  const redeemAccounts: MoreRow = {
    key: "redemptions",
    read: "orgRedemptions",
    source: sourceOf(reads.orgRedemptions, "orgRedemptions"),
    figures: orgRedemptions
      ? [
          // What there is to pay the account, in money after any fee, and the credits it holds against it: two units, two lines.
          { key: "accounts-money", amounts: byCurrency(accountWaiting.map((w) => ({ minor: w.netMinor ?? w.grossMinor, currency: w.currency }))), count: accountWaiting.length },
          { key: "accounts-credits", amounts: byToken(accountWaiting.map((w) => ({ token: w.token, name: w.tokenName ?? tokenName(w.token), amount: w.credits }))) },
        ]
      : [],
  };
  const open = (exits?.exits ?? []).filter((e) => e.status !== "resolved" && e.status !== "cancelled");
  const departures: MoreRow = {
    key: "departures",
    read: "exits",
    source: sourceOf(reads.exits, "exits"),
    // No read gives a departing member's balances as figures in one answer: each person's open state is read on
    // Departures, one at a time. So the row names who is leaving and in what state, and says where the balances are.
    figures: exits ? open.map((e) => ({ key: `exit:${e.id}`, label: e.userName, amounts: [], detail: e.status })) : [],
  };

  // ── Promised ──
  const next: MoreRow = {
    key: "next-settlement",
    read: "economy",
    source: sourceOf(reads.economy, "economy"),
    figures: economy ? [{ key: "settlement", amounts: byToken((economy.settlementPreview?.mints ?? []).filter((m) => m.units > 0).map((m) => ({ token: m.token, name: tokenName(m.token), amount: m.units / 10 ** m.decimals }))) }] : [],
  };
  const pending = (grants?.requests ?? []).filter((r) => r.status === "pending");
  const grantRow: MoreRow = {
    key: "grants",
    read: "grants",
    source: sourceOf(reads.grants, "grants"),
    figures: grants ? [{ key: "grants", amounts: byToken(pending.map((r) => ({ token: r.tokenSlug, name: r.tokenName ?? tokenName(r.tokenSlug), amount: r.amount }))), count: pending.length }] : [],
  };

  return { holds: [circleBudgets, roleAccounts], owes: [postings, redeem, redeemAccounts, departures], promised: [next, grantRow] };
}
