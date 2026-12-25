/**
 * WHAT THE DAILY TERM WATCH KNOWS ABOUT VOTES TO SEAT SOMEBODY, read once for each sweep (the lead, 24 Dec 2026).
 *
 * Two things: how such a vote runs here (`SeatVoteRun`), read from the dials a real one is opened and stamped with, and
 * WHO ONLY A VOTE CAN CARRY ON.
 *
 *   - The steward's group, always: no admin and nobody else seats a steward (`stewardSeatRefusal`, server/lib/roleGrants.ts).
 *   - Any other group, once the village holds the power to seat people and nobody else holds it live. Until the village
 *     takes that power an admin seats people, and while somebody else holds it they do
 *     (`POST /api/admin/roles/:id/holders` in server/index.ts). Nobody seats THEMSELVES there but an account that is itself
 *     admin or founder, so somebody who is the only one left to hold that power needs the vote as well.
 *
 * Everybody else keeps the words they have always read.
 *
 * NULL when the village has its votes switched off: nothing may promise a vote that nobody can open.
 */
import type { Capability } from "../../shared/capabilities";
import type { LandingDeps } from "./applyDue";
import { openingRefusal } from "./governanceWindows";
import { stewardSeatRefusal } from "./roleGrants";
import type { SeatVoteRun } from "./seatVoteWarning";
import { roleVoteDays, seatVoteLandsAt } from "./seatTermLanding";

const SEATS_PEOPLE: Capability = "proposal.decide";

export interface SeatVoteWatch extends SeatVoteRun {
  /** Whether only a vote of the village can carry this place on. */
  onlyByVote(place: { roleId: string; userId: string }): boolean;
}

export interface SeatVoteWatchDeps {
  governanceOn(): boolean;
  landing: Pick<LandingDeps, "vetoHours" | "nextBoundaryAfter" | "consentNoticeHours">;
  timezone: string;
  roles(): ReadonlyArray<{ id: string; capabilities?: unknown }>;
  /** The powers the village holds now, and who holds one of them live. */
  villageHeld(): Promise<readonly string[]>;
  liveHoldersOf(capability: string): Promise<readonly string[]>;
  /** Whether this account is itself admin or founder, whatever groups it sits in. */
  isAdminAccount(userId: string): Promise<boolean>;
}

export async function seatVoteWatch(deps: SeatVoteWatchDeps): Promise<SeatVoteWatch | null> {
  if (!deps.governanceOn()) return null;
  const days = roleVoteDays();
  const deciders = (await deps.villageHeld()).includes(SEATS_PEOPLE) ? await deps.liveHoldersOf(SEATS_PEOPLE) : null;
  // The one person who holds it live and may not use it for themselves, if there is exactly one.
  const alone = deciders?.length === 1 && !(await deps.isAdminAccount(deciders[0])) ? deciders[0] : null;
  const stewards = new Set(deps.roles().filter((r) => stewardSeatRefusal(r)).map((r) => r.id));
  return {
    timezone: deps.timezone || "UTC",
    landsAt: (openedAt) => seatVoteLandsAt(deps.landing, days, openedAt),
    mayOpen: (at) => openingRefusal({ subjectType: "role_seat", durationDays: days, at }) === null,
    onlyByVote: (place) => stewards.has(place.roleId) || (deciders !== null && (deciders.length === 0 || place.userId === alone)),
  };
}
