/**
 * THE STORE'S READS: routes that already exist, read as the person (design/STORE.md 2.4), and nothing new on the
 * server. Each read keeps its status and the moment its answer arrived, so a refusal (401, 403) names its power and a
 * figure says when it was read. A failed read stays failed: the page says it could not be read, never zero.
 */
import { useEffect, useState } from "react";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import type { EconomyRead, ExitsRead, MintRequestsRead, MoreReads, OrgAccountsRead, OrgRedemptionsRead, OwedRead, RedemptionsRead, ResourcesRead, TreasuriesRead } from "./pictureMore";
import type { BudgetRead, CashQueueRead, LedgerRead, MoonQueueRead, PayBoardRead, PowerRowLike, Read, StoreReads, TokensRead } from "./picture";

/** What a refusing answer says besides its words: its code, the module it names, where it points. PURE. */
export function answerFacts(body: unknown): { code: string | null; module: string | null; fixAt: string | null } {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const fixAt = str(b.fixAt);
  // Only a path inside this site is ever a door.
  return { code: str(b.error), module: str(b.module), fixAt: fixAt && fixAt.startsWith("/") && !fixAt.startsWith("//") ? fixAt : null };
}

export function useStoreRead<T>(path: string, token: string): Read<T> {
  const [state, setState] = useState<Read<T>>({ phase: "loading" });
  useEffect(() => {
    let live = true;
    setState({ phase: "loading" });
    fetch(`${API_BASE}${path}`, { headers: authHeaders(token) })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!live) return;
        if (r.ok && body && typeof body === "object") setState({ phase: "ready", body: body as T, at: Date.now() });
        else setState({ phase: "failed", status: r.status, message: body ? refusal(body, "") || null : null, at: Date.now(), ...answerFacts(body) });
      })
      .catch(() => {
        if (live) setState({ phase: "failed", status: 0, message: null, at: Date.now() });
      });
    return () => {
      live = false;
    };
  }, [path, token]);
  return state;
}

/** The routes the picture reads, in one place (design/STORE.md 2.4, the "From" column). */
export const STORE_ROUTES = {
  ledger: "/admin/ledger/reconciliation",
  tokens: "/admin/tokens",
  budget: "/budgets",
  cash: "/cash-owed/queue",
  moon: "/moon-review/queue",
  board: "/moon-review/pay-board",
} as const;

export function useStoreReads(token: string): StoreReads {
  return {
    ledger: useStoreRead<LedgerRead>(STORE_ROUTES.ledger, token),
    tokens: useStoreRead<TokensRead>(STORE_ROUTES.tokens, token),
    budget: useStoreRead<BudgetRead>(STORE_ROUTES.budget, token),
    cash: useStoreRead<CashQueueRead>(STORE_ROUTES.cash, token),
    moon: useStoreRead<MoonQueueRead>(STORE_ROUTES.moon, token),
    board: useStoreRead<PayBoardRead>(STORE_ROUTES.board, token),
  };
}

/** GET /api/village/powers: who holds a power, for a refusal's line (server/lib/villagePowers.ts). */
export function useVillagePowers(token: string): Read<{ powers?: PowerRowLike[] }> {
  return useStoreRead<{ powers?: PowerRowLike[] }>("/village/powers", token);
}

/** The rest of the picture's reads (design/STORE.md 2.4), each an existing route. */
export const MORE_ROUTES = {
  resources: "/admin/resources",
  treasuries: "/admin/resources/treasuries",
  accounts: "/admin/org-accounts",
  owed: "/admin/quest-claims/owed",
  redemptions: "/admin/redemptions",
  orgRedemptions: "/admin/org-redemptions",
  exits: "/admin/exits",
  economy: "/admin/economy",
  grants: "/admin/mint-requests",
} as const;

export function useMoreReads(token: string): MoreReads {
  return {
    resources: useStoreRead<ResourcesRead>(MORE_ROUTES.resources, token),
    treasuries: useStoreRead<TreasuriesRead>(MORE_ROUTES.treasuries, token),
    accounts: useStoreRead<OrgAccountsRead>(MORE_ROUTES.accounts, token),
    owed: useStoreRead<OwedRead>(MORE_ROUTES.owed, token),
    redemptions: useStoreRead<RedemptionsRead>(MORE_ROUTES.redemptions, token),
    orgRedemptions: useStoreRead<OrgRedemptionsRead>(MORE_ROUTES.orgRedemptions, token),
    exits: useStoreRead<ExitsRead>(MORE_ROUTES.exits, token),
    economy: useStoreRead<EconomyRead>(MORE_ROUTES.economy, token),
    grants: useStoreRead<MintRequestsRead>(MORE_ROUTES.grants, token),
  };
}
