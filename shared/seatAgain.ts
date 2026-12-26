/**
 * ASKING THE VILLAGE FOR SOMEBODY AGAIN: what the server says about it and the pages draw, and the door from the warning.
 */

/** A vote about somebody who sits there, or did until their place ended. Every day is the village's own, "YYYY-MM-DD". */
export interface SeatAgain {
  /** Who is asked for, by first name, and the role's name. */
  name: string;
  roleName: string;
  /** The day their place ends, while it runs; or the day it ended on. Always one of the two. */
  sitsUntil: string | null;
  endedOn: string | null;
  /** From which day the village would seat them, and until which. `until` is null while no end can be given. */
  from: string;
  until: string | null;
  /** Their place ends before the vote can take effect, so nobody holds it in between. */
  gap: boolean;
}

/** What the form asks before the vote is opened. */
export interface SeatAsked {
  /** Null for somebody who has no place there and never had one. */
  again: SeatAgain | null;
  /** The ballot about this very place that is open already, or that carried and waits to take effect. */
  underWay: string | null;
  /** Why the village cannot be asked now, whatever end is picked, as the door would refuse it; or null. */
  problem: { error: string; code?: string; values?: Record<string, unknown> } | null;
}

/**
 * THE DOOR FROM THE WARNING TO THE VOTE. The notice before a place ends (server/lib/stewardship.ts) opens the form with
 * the reader and that role picked. The address says "me" and never an id: a notice is mailed too, and the page knows who
 * reads it.
 */
export function seatAgainLink(roleId: string): string {
  return `/propose?type=role_seat&role=${encodeURIComponent(roleId)}&member=me`;
}

/** The role such an address asks for, or null for any other address. */
export function seatAgainRole(search: string): string | null {
  const q = new URLSearchParams(search);
  return q.get("type") === "role_seat" && q.get("member") === "me" ? q.get("role")?.trim() || null : null;
}
