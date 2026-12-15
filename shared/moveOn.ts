/**
 * MOVE AN APPLICATION ON TO A LATER STEP (the steward for people and onboarding, 14 Dec 2026: "can we change it that I
 * can move cards to any step of the process (my role can) whenever I want"; their choice, "Done offline, send letter").
 *
 * The step's own acts are done for them, as a person would have pressed them, and the new step's letter goes:
 *   - every conversation jumped over is marked done offline: no scorecard, its notes kept;
 *   - a shortlist not yet answered is answered yes;
 *   - References and proposal: the references are asked for, so that stage's letter goes with the next booking link;
 *   - Final conversation: the final conversation opens, and its letter goes with its booking link.
 * Agreement keeps its own move (`/move-offline`, which sends nothing and can be undone). This one sends a letter, so it
 * is not undone by a press: the letter cannot be taken back. PURE: what the server does, decided here.
 */
import { TRACK, trackStates, type TrackFacts, type TrackStage } from "./applicantOnboarding";

export const MOVE_ON_TARGETS = ["references", "final_interview"] as const satisfies readonly TrackStage[];
export type MoveOnTarget = (typeof MOVE_ON_TARGETS)[number];
export const isMoveOnTarget = (v: unknown): v is MoveOnTarget => (MOVE_ON_TARGETS as readonly unknown[]).includes(v);

export const MOVE_ON_REFUSALS = ["decided", "not_shortlisted", "review_first", "already", "no_final_role"] as const;
export type MoveOnRefusal = (typeof MOVE_ON_REFUSALS)[number];

export const MOVE_ON_WORDS: Record<MoveOnRefusal, string> & { to: string; moved: string } = {
  decided: "This proposal has been decided.",
  not_shortlisted: "It was not shortlisted, or not invited. Decide it on its page.",
  review_first: "Our review comes first: invite the applicant to the conversations, then move it on.",
  already: "It is already at that step or further on.",
  no_final_role: "No role is named for the final call. A founder names it in the village's settings.",
  to: "Say which step: References and proposal, or Final conversation.",
  moved: "Moved on. The steps before are marked done offline, and the new step's letter goes to the applicant.",
};

export interface MoveOnInterview {
  id: number;
  position: number;
  state: string;
  final: boolean;
}

export interface MoveOnPlan {
  from: TrackStage;
  to: MoveOnTarget;
  /** The conversations marked done offline: no scorecard, notes kept. */
  skip: MoveOnInterview[];
  /** The shortlist is answered yes for them. */
  shortlist: boolean;
  /** The references are asked for, which sends References and proposal's letter. */
  askReferences: boolean;
  /** The final conversation: opened from waiting, added for the final-call role, or nothing. */
  openFinal: "open" | "insert" | null;
}

/**
 * What moving to `to` does, or why it may not. `facts` is the track as stored; `interviews` the same conversations with
 * their ids; `finalRole` whether the village names a role for the final call.
 */
export function moveOnPlan(facts: TrackFacts, interviews: readonly MoveOnInterview[], to: MoveOnTarget, finalRole: boolean): MoveOnPlan | { refused: MoveOnRefusal } {
  if (facts.decided) return { refused: "decided" };
  if (facts.shortlist === "no" || facts.reviewStage === "not_invited") return { refused: "not_shortlisted" };
  if (facts.reviewStage === "review") return { refused: "review_first" };
  const { now } = trackStates(facts);
  if (TRACK.indexOf(now) >= TRACK.indexOf(to)) return { refused: "already" };
  const talks = interviews.filter((i) => !i.final);
  if (to === "references") {
    return { from: now, to, skip: talks.filter((i) => i.state === "open"), shortlist: facts.shortlist === null, askReferences: !facts.refsAsked, openFinal: null };
  }
  const final = interviews.find((i) => i.final);
  if (!final && !finalRole) return { refused: "no_final_role" };
  if (final && final.state !== "waiting") return { refused: "already" };
  return { from: now, to, skip: talks.filter((i) => i.state === "open" || i.state === "waiting"), shortlist: facts.shortlist === null, askReferences: false, openFinal: final ? "open" : "insert" };
}
