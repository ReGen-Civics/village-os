/**
 * THE STORE'S MONEY IN AND OUT, THIS MOON (Rye, 30 Nov 2026, to the Store's question 5: "yes"). One read, and it moves
 * nothing:
 *
 *   GET /api/admin/store/moon-flow   { moon, in, returned, out }
 *
 *   in        payments the platform took this moon (`fiat_charges` still `paid`), per currency
 *   returned  payments taken this moon and since reversed, per currency, so "in" is never quietly smaller
 *   out       cash the village marked paid to its members this moon (`cash_owed` `paid`), per currency
 *
 * WHY IT EXISTS. The payments read and the cash-paid list each stop at 100 rows, so a moon's total added up from
 * either could come out short with no sign. This adds up inside the database between the moon's first and last
 * instant, so the figure is whole. Two currencies are never added together: each row is one currency.
 *
 * WHO MAY READ IT: an admin, or a holder of `cash.pay` (Rye's yes, in the words above). An agent account, an agent
 * token and the connector are refused: this is the village's money, read by a person.
 *
 * The moon is the open cycle under the clock the village keeps (`currentCycle`), the same moon every money page
 * names.
 */
import type { Express, Request } from "express";
import { cashPaidInWindow, chargesInWindow } from "../repos/storeMoonFlow";
import type { AppDeps } from "../lib/appDeps";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { isAgentAccount } from "../repos/agentAccounts";
import { currentCycle } from "../lib/gratitude-cycles";
import { STORE_MOON_FLOW_ROUTE, flowRows, type MoonFlow } from "../../shared/storeMoonFlow";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "isAdmin" | "mayAct" | "overLimit"> & {
  /** The open moon. Left out everywhere but a test. */
  moon?: () => { id: string; startsAt: string; endsAt: string };
  /** Whether an account is an agent's. Left out everywhere but a test. */
  isAgent?: (userId: string) => Promise<boolean>;
};

/** Reads a person may make in the window before they are asked to wait. */
const READS_PER_WINDOW = 60;
const WINDOW_MS = 5 * 60 * 1000;

/** A timestamp as MySQL compares it, in UTC. */
const sqlTime = (iso: string) => new Date(iso).toISOString().slice(0, 19).replace("T", " ");

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, isAdmin, mayAct, overLimit } = deps;
  const moonNow = deps.moon ?? (() => {
    const c = currentCycle();
    return { id: c.id, startsAt: c.startsAt, endsAt: c.endsAt };
  });
  const isAgent = deps.isAgent ?? ((id: string) => isAgentAccount(getPool(), id));

  async function mayRead(req: Request): Promise<{ ok: true; userId: string } | { ok: false; status: number; body: Record<string, string> }> {
    const user = await authedUser(req);
    if (!user) return { ok: false, status: 401, body: { error: "auth_required" } };
    if (cameThroughAnAgent(req) || (await isAgent(String(user.id)).catch(() => true))) {
      return { ok: false, status: 403, body: { error: "people_only", message: "The village's money in and out is read by a person, never an agent." } };
    }
    if (await isAdmin(req)) return { ok: true, userId: String(user.id) };
    const verdict = await mayAct(req, "cash.pay");
    if (verdict.ok) return { ok: true, userId: String(user.id) };
    return { ok: false, status: 403, body: { error: "cash_pay_required", message: "The money in and out is read by an admin or by whoever holds the power to pay cash." } };
  }

  app.get(STORE_MOON_FLOW_ROUTE, async (req, res) => {
    const may = await mayRead(req);
    if (!may.ok) return res.status(may.status).json(may.body);
    if (await overLimit(`store-moon-flow:${may.userId}`, READS_PER_WINDOW, WINDOW_MS)) {
      return res.status(429).json({ error: "too_many", message: "That is a lot of reads in a few minutes. Wait a little and try again." });
    }
    const moon = moonNow();
    const from = sqlTime(moon.startsAt);
    const to = sqlTime(moon.endsAt);
    try {
      const pool = getPool();
      const charges = await chargesInWindow(pool, from, to);
      const paid = await cashPaidInWindow(pool, from, to);
      const body: MoonFlow = {
        moon,
        in: flowRows(charges.filter((r) => r.status === "paid")),
        returned: flowRows(charges.filter((r) => r.status === "reversed")),
        out: flowRows(paid),
        readAt: new Date().toISOString(),
      };
      res.json(body);
    } catch {
      res.status(500).json({ error: "read_failed", message: "The money in and out could not be read just now." });
    }
  });
}
