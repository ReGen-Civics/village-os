/**
 * WHETHER TO ASK A MEMBERS-ONLY READ (rehearsal village, finding 14; the lead, 14 Dec 2026: "Also fix the adopted
 * applicant profile's failed requests").
 *
 * A person adopted for a role who is not a member yet opens their profile, and the components drawn there asked reads
 * the server refuses to anyone it has not admitted: the companions (x10, across the corner, the fixes panel and the
 * welcome), the circle's consent asks, the tensions they raised, what waits on them and the village's beyond-the-role
 * prompts. Each refusal was right; asking was the fault. This is the one signal those components read.
 *
 * It answers false ONLY when it knows: a signed-in account, read from a mounted auth context, that the server's own
 * rule does not admit (`isAdmitted`, server/lib/admission.ts: a membership granted, or a stage granted at the member
 * rung or above, on the code's own ladder `GAME_CONFIG.stages`), and that is not an admin or a founder. Everything else
 * answers true, so a component keeps the behaviour it had: no auth context mounted (a shared card, a test that mocks
 * it), or nobody signed in (each read already handles that). It asks the server nothing itself.
 *
 * It decides what the page asks and nothing else. Every route keeps its own gate, unchanged.
 */
import * as Auth from "@/contexts/AuthContext";
import { GAME_CONFIG } from "@shared/gameConfig";

/** The rung whose rule is being admitted (ADMISSION_RUNG, server/lib/admission.ts). */
const ADMISSION_RUNG = "member";

export interface MemberReadsView {
  role?: string | null;
  membershipGranted?: unknown;
  stageGranted?: unknown;
}

/** The server's admission rule, as the client can read it, with an admin or a founder always in. */
export function mayAskMemberReads(user: MemberReadsView | null | undefined, stages: readonly { id: string }[] = GAME_CONFIG.stages): boolean {
  if (!user) return true;
  if (user.role === "admin" || user.role === "founder") return true;
  if (user.membershipGranted === true || user.membershipGranted === 1) return true;
  const door = stages.findIndex((s) => s.id === ADMISSION_RUNG);
  if (door < 0) return true;
  const granted = String(user.stageGranted ?? "");
  return !!granted && stages.findIndex((s) => s.id === granted) >= door;
}

/**
 * The auth context's hook when the module provides it: a test that mocks the module without it reads as no
 * context, which keeps every component's old behaviour. Read once, so a component calls the same hooks every render.
 */
export const optionalAuth: () => { user?: unknown } | undefined = (() => {
  try {
    return typeof Auth.useOptionalAuth === "function" ? Auth.useOptionalAuth : () => undefined;
  } catch {
    return () => undefined;
  }
})();

/** True unless the signed-in account is known not to be a member yet. */
export function useMemberReads(): boolean {
  const auth = optionalAuth();
  return mayAskMemberReads((auth?.user as MemberReadsView | null | undefined) ?? null);
}
