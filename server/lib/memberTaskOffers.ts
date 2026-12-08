/**
 * THE OFFER RETURN SWEEP (drizzle/0461, shared/memberTasks.ts "Offers").
 *
 * A task offered to a member that they have not answered within
 * `memberTasks.offerReturnDays` (14 by default) leaves their board and goes
 * back to its role: it becomes one of that circle's agenda items, added by the
 * village, so a person in the circle's next meeting takes it up. It is NEVER
 * moved onto another person, and nothing here accepts, assigns or decides.
 *
 * One transaction per offer: the board row is marked returned and the agenda
 * item is written together, or neither is. The board row is guarded on still
 * being an open offer, so a member's Accept in the same moment wins, and the
 * agenda item's source key (kind `unclaimed_task`, the task's id) refuses a
 * second item for the same task, so a rerun adds nothing.
 *
 * An offer that names no role, or a role in no circle, goes on the agenda
 * items for no circle in particular.
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import { LIBRARY_LIMITS } from "../../shared/sessionLibrary";
import { originDayWords } from "../../shared/memberTasks";
import { offersMadeBefore, returnOffer, roleHomes, type DueOffer } from "../repos/memberTasks";
import * as library from "../repos/sessionLibrary";

/** The lead a returned task's agenda title opens with. */
export const UNCLAIMED_LEAD = "Needs an owner: ";

export interface RoleHome {
  name: string;
  circleId: string | null;
}

/** What one returned offer puts on the agenda items. Pure, so the words are tested without a database. */
export function agendaItemFor(offer: Pick<DueOffer, "title" | "quote" | "originDate">, role: RoleHome | null): { circleId: string | null; title: string; note: string | null; label: string } {
  const line = `${UNCLAIMED_LEAD}${offer.title.replace(/\s+/g, " ").trim()}`;
  const title = line.length <= LIBRARY_LIMITS.title ? line : `${line.slice(0, LIBRARY_LIMITS.title - 3).trimEnd()}...`;
  const parts: string[] = [];
  if (role) parts.push(`It belongs to ${role.name}.`);
  parts.push("It was offered and nobody took it up in time.");
  const day = originDayWords(offer.originDate);
  if (offer.quote) parts.push(day ? `Said on ${day}: "${offer.quote}"` : `Said: "${offer.quote}"`);
  const note = parts.join(" ").slice(0, LIBRARY_LIMITS.note);
  return { circleId: role?.circleId ?? null, title, note, label: role?.name.slice(0, 120) ?? "" };
}

/**
 * The agenda item's source key. An offer a whole role was given (a call's
 * task) is keyed on what it came from, so every holder's copy makes one item.
 */
export function agendaRef(offer: Pick<DueOffer, "id" | "source" | "externalId">): string {
  return offer.source === "call" && offer.externalId ? offer.externalId.slice(0, 64) : offer.id;
}

/** Add the item once: a source key already there means it was added before. Inside the caller's transaction. */
export async function putOnAgenda(conn: PoolConnection, ref: string, item: ReturnType<typeof agendaItemFor>, now: Date): Promise<boolean> {
  if ((await library.sourceByRef(conn, "unclaimed_task", ref, true)).length) return false;
  const libraryId = await library.insertItemRow(conn, { circleId: item.circleId, title: item.title, aim: null, note: item.note, broughtByNo: 0, now });
  await library.insertSource(conn, { libraryId, kind: "unclaimed_task", ref, label: item.label, now });
  return true;
}

/** Return every offer older than `days`. Answers a line for the scheduler's log. */
export async function returnUnclaimedOffers(pool: Pool, opts: { days: number; now?: Date }): Promise<string> {
  const now = opts.now ?? new Date();
  const days = Math.max(1, Math.floor(Number(opts.days) || 0));
  const due = await offersMadeBefore(pool, new Date(now.getTime() - days * 86_400_000));
  if (!due.length) return "no offers due back";
  const homes = await roleHomes(pool, Array.from(new Set(due.map((d) => d.roleId).filter((r): r is string => !!r))));
  let returned = 0;
  for (const offer of due) {
    const item = agendaItemFor(offer, offer.roleId ? homes.get(offer.roleId) ?? null : null);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (!(await returnOffer(conn, offer.userId, offer.id))) {
        await conn.rollback();
        continue;
      }
      // Sent already (a run that got this far before): the board row still goes back, with no second item.
      await putOnAgenda(conn, agendaRef(offer), item, now);
      await conn.commit();
      returned += 1;
    } catch (err) {
      await conn.rollback().catch(() => {});
      console.warn("[member-task-offers] could not return an offer", (err as Error)?.message);
    } finally {
      conn.release();
    }
  }
  return `${returned} of ${due.length} offer(s) back with their role`;
}
