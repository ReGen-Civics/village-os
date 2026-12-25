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
  /**
   * Opens to every person seated in a live role while the village lets them read it (the lead, 14 Dec 2026; the server's
   * one rule, server/lib/gateSeatReaders.ts, answers it and it is OFF until a village turns it on).
   */
  seated?: true;
  /** Opens to every admitted member, power or none (never an agent account: `gardenFor` refuses those first). */
  everyone?: true;
  /** Where its door leads: the place's own view, inside /admin. */
  door: string;
  /**
   * The place's own views this opening reaches, for a person without an admin sign-in. Left out: every view the place
   * declares. Named when one of its views is an admin's alone, so it stays out of their row and its address draws the
   * door instead.
   */
  views?: readonly string[];
}

export const PLACE_OPENS_TO: Partial<Record<AdminPlace, PlaceOpening>> = {
  gate: { powers: ["intake.moderate"], role: "onboarding", seated: true, door: "/admin?place=gate&view=board" },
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
  // THE TOWER, for a member who runs the village's mail and is not an admin (the lead, 17 Dec 2026: "So Via just got the
  // comms and onboarding powergroup but the comms tower isn't open to her, what's going on here?"). Every Tower act was
  // an Admin tab, so nothing opened it. Its door is the desk. Four of its five views read and write only routes that
  // take `comms.manage`; Connection is left out, because it holds the mail provider's key, its domain and the delivery
  // reports' signing secret, which are an admin's to set.
  tower: { powers: ["comms.manage"], door: "/admin?place=tower&view=desk", views: ["desk", "week", "automatic", "record"] },
};

/**
 * Whether a person without an admin sign-in may open this view of a place that is open to them: every view, unless the
 * place's opening names the views it reaches. An admin is never asked this.
 */
export function memberMayOpenView(place: AdminPlace, view: string): boolean {
  const views = PLACE_OPENS_TO[place]?.views;
  return !views || views.includes(view);
}
