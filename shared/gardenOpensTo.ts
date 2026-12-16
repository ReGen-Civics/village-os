/**
 * WHO A PLACE OPENS TO, BESIDE ITS POWERS (Rye, 28 Nov 2026, relayed: a person who is not an admin but holds a place's
 * power may open /admin and see only their places; the first case is the welcoming role's people working the Gate's
 * "Coming in", whose desk read is theirs since #1983).
 *
 * A place named here opens, for a person without an admin sign-in, to whoever holds one of its `powers` or is one of the
 * people of its `role`, and its door is `door`: the place's own view, drawn inside /admin. Every route that view reads
 * keeps its own gate: this table opens a door on the map, never a read.
 *
 * Pure: no I/O.
 */
import type { AdminPlace } from "./adminTabs";

export interface PlaceOpening {
  /** Powers whose holders the place opens to. */
  powers: readonly string[];
  /** A role whose people the place opens to: "onboarding" is the village's welcoming role (`org.onboarding_role`). */
  role?: "onboarding";
  /** Opens to every admitted member, power or none (never an agent account: `gardenFor` refuses those first). */
  everyone?: true;
  /** Where its door leads: the place's own view, inside /admin. */
  door: string;
}

export const PLACE_OPENS_TO: Partial<Record<AdminPlace, PlaceOpening>> = {
  gate: { powers: ["intake.moderate"], role: "onboarding", door: "/admin?place=gate&view=board" },
  // THE FIRE, for every member (the lead, 30 Nov 2026: "Anyone should be able to open the fire and the 'for you' would be
  // based on what powers they have and what's actually for them (which could be nothing). Then there could be a 'apply
  // for admin or other powers if you want more to do here'"). Its door is Today, read from the review list's one read,
  // which answers each person only the rows they may decide, which may be none; then Today offers the way to ask for a
  // power or a role. The six powers stay named for the record of Q12; `everyone` is what opens it.
  fire: { powers: ["org.seat", "power.assign", "operator.accounts", "intake.moderate", "org.decide", "operator.config"], everyone: true, door: "/admin?place=fire&view=today" },
  // THE STORE'S CROWDPOOL ROOM, for a steward who keeps the crowdpool and is not an admin (the crowdpool coordinator,
  // 13 Dec 2026, E2E phase 2: without this a `crowdpool.manage` holder saw "The Store, Closed to you" and the room never
  // drew for them). Its door is the room itself; every crowdpool route keeps its own gate.
  store: { powers: ["crowdpool.manage"], door: "/admin?place=store&view=crowdpool" },
};
