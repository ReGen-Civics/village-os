/**
 * WHAT WAITS ON YOU, ON ONE APPLICATION (the steward for people and onboarding, 14 Dec 2026: "It's not clear for me
 * where this card is for me to do it. For each next step in the process for me make sure it's coming up on the top of
 * the card. and in addition ... another screen built that's showing all the next steps for me to do for all open
 * candidates").
 *
 * The acts the reader may take now, read from the same flags the application's page already uses for its buttons
 * (server/lib/applicantOnboarding.ts `walkthroughFor`), so a line here never offers what the button would refuse. It
 * names acts by key; each surface words them in its own language. PURE.
 *
 * Why it is not just the stage's own act: on the review-first track the conversation and the shortlist are both the
 * reader's, and the page's primary act names only the conversation, so the shortlist read as somebody else's.
 */
import type { PrimaryAction } from "./applicantOnboarding";

/** The acts that can wait on one reader, in the order they are done. */
export const MY_ACTS = ["review", "first_reply", "score", "shortlist", "ask_references", "follow_up", "add_final", "send_to_circle", "decide"] as const;
export type MyAct = (typeof MY_ACTS)[number];

/** Where on the application's page each act is done, by the element's id: the walkthrough's own act, the scorecard, the references, the decision. */
export const MY_ACT_ANCHOR: Record<MyAct, "walk-act" | "scorecards" | "walk-references" | "op-decide-panel"> = {
  review: "walk-act",
  first_reply: "walk-act",
  score: "scorecards",
  shortlist: "walk-act",
  ask_references: "walk-act",
  follow_up: "walk-references",
  add_final: "walk-act",
  send_to_circle: "walk-act",
  decide: "op-decide-panel",
};

export interface MyStepFacts {
  /** The stage's one act (`trackOf`). */
  primary: PrimaryAction;
  /** The reader holds the role of the conversation open now and may write its scorecard. */
  mayScore: boolean;
  /** A reference this reader claimed and has not followed up. */
  ownsOpenReference: boolean;
  you: {
    mayFirstReply?: boolean;
    mayShortlist: boolean;
    mayAskReferences: boolean;
    mayAddFinal: boolean;
    maySendToCircle?: boolean;
    holdsPower: boolean;
    isFinalCall: boolean;
  };
}

/** Every act waiting on this reader now, in order, or none. */
export function myStepsOf(f: MyStepFacts): MyAct[] {
  const out: MyAct[] = [];
  if (f.primary === "review" && f.you.holdsPower) out.push("review");
  if (f.you.mayFirstReply) out.push("first_reply");
  if (f.mayScore) out.push("score");
  if (f.you.mayShortlist) out.push("shortlist");
  if (f.you.mayAskReferences) out.push("ask_references");
  if (f.ownsOpenReference) out.push("follow_up");
  if (f.you.mayAddFinal) out.push("add_final");
  if (f.you.maySendToCircle) out.push("send_to_circle");
  if (f.primary === "decide" && (f.you.holdsPower || f.you.isFinalCall)) out.push("decide");
  return out;
}

/** One row of "My next steps": an open application and the acts waiting on the reader. No note, score or contact. */
export interface MyNextStepsRow {
  ref: string;
  firstName: string;
  roles: string[];
  stage: string;
  acts: MyAct[];
  /** The conversation the reader writes up, by role, when `score` is one of the acts. */
  scoreRole: string | null;
}
