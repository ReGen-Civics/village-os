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
  review: "op-decide-panel",
  first_reply: "walk-act",
  score: "scorecards",
  shortlist: "walk-act",
  ask_references: "walk-act",
  follow_up: "walk-references",
  add_final: "walk-act",
  send_to_circle: "walk-act",
  decide: "op-decide-panel",
};

/** The act a stage's own act is, for the person whose move it is. The applicant's turn and a decided one are nobody's here. */
const ACT_OF_PRIMARY: Partial<Record<PrimaryAction, MyAct>> = {
  review: "review",
  first_reply: "first_reply",
  shortlist: "shortlist",
  conversation: "score",
  ask_references: "ask_references",
  follow_up: "follow_up",
  add_final: "add_final",
  final_conversation: "score",
  send_to_circle: "send_to_circle",
  decide: "decide",
};

/** Whether "Your next step" already says the stage's own act, so nothing beside it says it again. */
export const stepSays = (primary: PrimaryAction, acts: readonly MyAct[]): boolean => {
  const act = ACT_OF_PRIMARY[primary];
  return !!act && acts.includes(act);
};

/** Where the stage's own act is done, for a line that leads straight to it. */
export const anchorOfPrimary = (primary: PrimaryAction): (typeof MY_ACT_ANCHOR)[MyAct] => MY_ACT_ANCHOR[ACT_OF_PRIMARY[primary] ?? "review"];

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
