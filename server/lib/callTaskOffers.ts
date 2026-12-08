/**
 * A CALL'S TASK BECOMES AN OFFER (build 3 of the call-to-board plan).
 *
 * When a person accepts a task a call's write-up suggested (the call-task
 * accept route, server/index.ts), the task is offered to every live holder
 * of the role it names. It lands under "Offered to you" on each holder's
 * board with where it came from: the call, its day and the words said. Only a
 * holder's own Accept makes it theirs, and the first holder to accept takes
 * it for the role: the other copies close as taken (server/routes/memberTasks.ts).
 *
 * NOTHING IS ASSIGNED. A role with nobody holding it, or a task that names no
 * role, gets no offer: it goes straight onto the circle's agenda items (or
 * the agenda for no circle in particular), added by the village, for a person
 * to take up there. Unanswered offers go the same way after the return window
 * (server/lib/memberTaskOffers.ts), as one item per call task.
 *
 * Idempotent: a holder's copy is unique on (user, source 'call', call task
 * id), and the agenda item on its source key, so accepting twice adds nothing.
 */
import type { Pool } from "mysql2/promise";
import { villageDayKey } from "../../shared/companionItems";
import { TITLE_MAX, ORIGIN_QUOTE_MAX } from "../../shared/memberTasks";
import { callTaskForOffer } from "../repos/callTaskOffers";
import { insertOffer, roleHomes } from "../repos/memberTasks";
import { liveHoldings } from "../repos/roleTensions";
import { agendaItemFor, putOnAgenda } from "./memberTaskOffers";

export interface CallTaskOfferResult {
  /** Holders it was offered to (new copies only). */
  offered: number;
  /** True when it went to the agenda items because nobody holds the role, or it names none. */
  toAgenda: boolean;
}

export async function offerCallTask(pool: Pool, callTaskId: string, opts: { timeZone: string; now?: Date }): Promise<CallTaskOfferResult> {
  const now = opts.now ?? new Date();
  const task = await callTaskForOffer(pool, callTaskId);
  if (!task || task.status !== "accepted") return { offered: 0, toAgenda: false };
  const title = task.description.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX) || "A task from a call";
  const quote = task.quote.replace(/\s+/g, " ").trim().slice(0, ORIGIN_QUOTE_MAX) || null;
  const date = task.recordedAt ? villageDayKey(task.recordedAt, opts.timeZone) : null;
  const holders = task.roleId ? Array.from(new Set((await liveHoldings(pool, { roleIds: [task.roleId] })).map((h) => h.userId))) : [];

  if (!holders.length) {
    const home = task.roleId ? (await roleHomes(pool, [task.roleId])).get(task.roleId) ?? null : null;
    const item = agendaItemFor({ title, quote, originDate: date }, home);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const added = await putOnAgenda(conn, task.id.slice(0, 64), item, now);
      await conn.commit();
      return { offered: 0, toAgenda: added };
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
  }

  let offered = 0;
  for (const userId of holders) {
    const id = await insertOffer(pool, userId, {
      title,
      tier: "priority",
      source: "call",
      externalId: task.id,
      origin: { kind: "call", ref: task.recordingId, quote, date, seasonGoalId: null },
      roleId: task.roleId,
      createdOn: villageDayKey(now, opts.timeZone),
    });
    if (id) offered += 1;
  }
  return { offered, toAgenda: false };
}
