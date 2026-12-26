/**
 * THE PROGRESSION READ, once for the profile: the stage a member stands in, the powers they hold, and the groups that
 * opened them (`GET /api/game/progression`). A role that starts while the page is open moves all three, so it reads
 * again when a write is announced (lib/useProfileRead.ts).
 *
 * Null until it lands, and null means UNKNOWN: Maturity and Powers stay away until there is something true to draw, and
 * never render a zero standing in for an answer that has not arrived.
 */
import { useCallback, useState } from "react";
import { authToken, gameFetch, type ProgressionCapability } from "@/lib/gameApi";
import { useProfileRead } from "@/lib/useProfileRead";
import type { MembershipSigning } from "@shared/membershipSigning";

export interface Progression {
  stageIndex: number;
  consentedQuests: number;
  /** Mandatory-module progress, absent on a server that predates the field. */
  training?: { done: number; required: number };
  capabilityCatalogue: ProgressionCapability[];
  /** This member's signed letter and the village's answer (shared/membershipSigning.ts). */
  signing?: MembershipSigning | null;
  /** The roles this member holds (`rolesFor`), named "Role (FirstName)" in the hero. */
  roles?: Array<{ id: string; name: string }>;
}

/** `failed`: the read failed with nothing in hand. The Quests door then says the general words, and My work keeps its link. */
export function useProgression(): { prog: Progression | null; failed: boolean } {
  const [prog, setProg] = useState<Progression | null>(null);
  const [failed, setFailed] = useState(false);
  useProfileRead(
    useCallback((current) => {
      // Signed out there is no progression to read and the route answers 401, which every browser logs as a failure on
      // the page itself. `authToken` reads a blocked store as no session, so it cannot throw here.
      if (!authToken()) return;
      gameFetch("/api/game/progression")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!current()) return;
          if (d) setProg(d);
          else setFailed(true);
        })
        .catch(() => current() && setFailed(true));
    }, []),
  );
  return { prog, failed: failed && !prog };
}
