/**
 * THE STORE'S READS: routes that already exist, read as the person (design/STORE.md 2.4), and nothing new on the
 * server. Each read keeps its status and the moment its answer arrived, so a refusal (401, 403) names its power and a
 * figure says when it was read. A failed read stays failed: the page says it could not be read, never zero.
 */
import { useEffect, useState } from "react";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import type { BudgetRead, CashQueueRead, LedgerRead, MoonQueueRead, PayBoardRead, PowerRowLike, Read, StoreReads, TokensRead } from "./picture";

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
        else setState({ phase: "failed", status: r.status, message: body ? refusal(body, "") || null : null, at: Date.now() });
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
