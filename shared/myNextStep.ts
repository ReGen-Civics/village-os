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
 *
 * TWO LISTS, ONE ORDER (23 Dec 2026). `myStepsOf` is what the reader does next on the page, some of it only once
 * somebody else has moved: a call is written up after it is booked and held. `waitingOf` is the part that is due NOW,
 * and it alone makes an application "your move" on the Gate's board. Counting every act the reader may take called
 * nearly every card theirs, so the board showed nobody which ones waited on them.
 */
import type { PrimaryAction, TalkTurn, WaitsOn } from "./applicantOnboarding";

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
export const stepSays = (primary: PrimaryAction, acts: readonly string[]): boolean => {
  const act = ACT_OF_PRIMARY[primary];
  return !!act && acts.includes(act);
};

/** Where the stage's own act is done, for a line that leads straight to it. */
export const anchorOfPrimary = (primary: PrimaryAction): (typeof MY_ACT_ANCHOR)[MyAct] => MY_ACT_ANCHOR[ACT_OF_PRIMARY[primary] ?? "review"];

/**
 * WHAT CAN BE DUE FROM ONE READER NOW, in the order it is done: the acts above, but never "send it to the circle" (the
 * applicant's to press; the team only may), and four the page's own list has no line for: writing with times for a
 * conversation nobody can book, a conversation whose role nobody holds, a reference nobody has taken on, and the
 * circle's question.
 */
export const WAITING_ACTS = ["review", "first_reply", "write_times", "fill_role", "score", "shortlist", "ask_references", "claim", "follow_up", "add_final", "consent", "decide"] as const;
export type WaitingAct = (typeof WAITING_ACTS)[number];

/** Where on the application's page each is done. */
export const WAITING_ACT_ANCHOR: Record<WaitingAct, string> = {
  ...MY_ACT_ANCHOR,
  write_times: "walk-act",
  fill_role: "walk-act",
  claim: "walk-references",
  consent: "op-round",
};

export interface MyStepFacts {
  /** The stage's one act (`trackOf`). */
  primary: PrimaryAction;
  /** Whose turn the conversation in play is (`trackOf`), or null when none is, or it is not known. */
  turn?: TalkTurn | null;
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

/** Whether the stage's own act is a conversation. */
const talking = (primary: PrimaryAction): boolean => primary === "conversation" || primary === "final_conversation";

/**
 * What this reader does next here, in order, or none. A conversation with no time agreed yet has nothing to write up,
 * and the shortlist waits for the conversation before it, so it is listed early only for the person who writes both.
 */
export function myStepsOf(f: MyStepFacts): MyAct[] {
  const out: MyAct[] = [];
  const mayWriteUp = f.mayScore && f.turn !== "writes" && f.turn !== "unheld";
  if (f.primary === "review" && f.you.holdsPower) out.push("review");
  if (f.you.mayFirstReply) out.push("first_reply");
  if (mayWriteUp) out.push("score");
  if (f.you.mayShortlist && (!talking(f.primary) || mayWriteUp)) out.push("shortlist");
  if (f.you.mayAskReferences) out.push("ask_references");
  if (f.ownsOpenReference) out.push("follow_up");
  if (f.you.mayAddFinal) out.push("add_final");
  if (f.you.maySendToCircle) out.push("send_to_circle");
  if (f.primary === "decide" && (f.you.holdsPower || f.you.isFinalCall)) out.push("decide");
  return out;
}

export interface WaitingFacts extends MyStepFacts {
  turn: TalkTurn | null;
  /** Who the stage's act waits on (`trackOf`). */
  waits: WaitsOn;
  /** The circle asks this reader, and they have not answered while its window is open. */
  asked: boolean;
  /** A reference nobody has taken on yet, and this reader is who it waits for. */
  claims: boolean;
}

/** What waits on this reader NOW, in order, or none: the board's "your move", and the first part of "My next steps". */
export function waitingOf(f: WaitingFacts): WaitingAct[] {
  const steps = myStepsOf(f);
  // Before the role's review opens the reader may act early, and nothing is late or due (`trackOf`).
  const begun = f.waits !== "day";
  // The call has been held as far as anybody said: its time has passed, or nothing says whose turn it is.
  const writesUp = f.mayScore && (f.turn === "held" || (f.turn === null && talking(f.primary)));
  const due: Record<WaitingAct, boolean> = {
    review: steps.includes("review") && begun,
    first_reply: steps.includes("first_reply") && begun,
    write_times: f.mayScore && f.turn === "writes",
    fill_role: f.you.holdsPower && f.turn === "unheld",
    score: writesUp,
    shortlist: f.you.mayShortlist && ((f.primary === "shortlist" && begun) || writesUp),
    ask_references: f.you.mayAskReferences && f.primary === "ask_references",
    claim: f.claims,
    follow_up: f.ownsOpenReference,
    add_final: f.you.mayAddFinal,
    consent: f.asked,
    // While the circle reads, or the applicant answers a counter-offer, the decision is not due.
    decide: steps.includes("decide") && f.waits === "team",
  };
  return WAITING_ACTS.filter((a) => due[a]);
}

/** One row of "My next steps": an open application and what the reader does next on it. No note, score or contact. */
export interface MyNextStepsRow {
  ref: string;
  firstName: string;
  roles: string[];
  stage: string;
  /** What the reader does next here, some of it only once somebody else has moved (`myStepsOf`). */
  acts: MyAct[];
  /** The part that is due now (`waitingOf`). Empty: somebody else moves first. */
  waiting: WaitingAct[];
  /** Who the application waits on, and whose turn its conversation is, so a row with nothing due says who moves first. */
  waits: WaitsOn;
  turn: TalkTurn | null;
  /** The conversation the reader writes up, by role, when it is one of theirs. */
  scoreRole: string | null;
}
