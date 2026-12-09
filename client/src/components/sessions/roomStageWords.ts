/**
 * THE ROOM'S STAGES, ITS DISCARD DOOR, FILLING IN FOR SOMEBODY AND THE AGENDA VOTE, IN THE READER'S LANGUAGE
 * (the lead, 8 Dec 2026: "finish the Spanish in the Live Sessions room: stage names, 'Add to the agenda', form
 * words, and dates in the page's language rather than the browser's").
 *
 * shared/sessions.ts (STAGE_DEFS, SESSION_DISCARD_COPY), shared/sessionOnBehalf.ts (ON_BEHALF_COPY) and
 * shared/sessionVotes.ts (VOTE_COPY) keep their English for the server and the tests that read it. The room draws
 * these mirrors instead. roomStageWords.test.ts holds every English line here equal to the shared tables.
 *
 * A stage's cues are a list, which a `WordMirror` passes through untranslated, so the stages have a mirror of their
 * own shape: `stageDefs()` outside a component and `useStageDefs()` inside one.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it.
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useMemo } from "react";
import { SESSION_STAGES, STAGE_DEFS as SHARED_STAGES, type SESSION_DISCARD_COPY, type SessionStage, type StageDef } from "@shared/sessions";
import type { ON_BEHALF_COPY } from "@shared/sessionOnBehalf";
import type { VOTE_COPY } from "@shared/sessionVotes";
import { useLingui } from "@/i18n/runtime";
import { drawWords, useWords, type Drawn, type WordMirror } from "@/i18n/wordTable";

interface StageMsg {
  title: MessageDescriptor;
  short: MessageDescriptor;
  lede: MessageDescriptor;
  cues: MessageDescriptor[];
}

export const STAGE_MSG: Record<SessionStage, StageMsg> = {
  dropin: {
    title: msg({ message: "Drop in", context: "live session room: the Drop in stage's title" }),
    short: msg({ message: "Drop in", context: "live session room: the Drop in stage's short name" }),
    lede: msg({ message: "Arrive where you are. Feel the ground under you and breathe together before we begin.", context: "live session room: the Drop in stage's lede" }),
    cues: [
      msg({ message: "Read the place line out loud, or ask someone to.", context: "live session room: a cue for the facilitator, Drop in" }),
      msg({ message: "Start the breath. Let the quiet sit when it ends.", context: "live session room: a cue for the facilitator, Drop in" }),
      msg({ message: "Name who is here and who sent word they could not come.", context: "live session room: a cue for the facilitator, Drop in" }),
    ],
  },
  arrival: {
    title: msg({ message: "How are you arriving?", context: "live session room: the Arrival stage's title" }),
    short: msg({ message: "Arrival", context: "live session room: the Arrival stage's short name" }),
    lede: msg({ message: "Give one number from 1 to 11 for how you are arriving, and, if you like, what would make it an 11+. Nobody fixes anybody's answer.", context: "live session room: the Arrival stage's lede" }),
    cues: [
      msg({ message: "Go first to set the tone.", context: "live session room: a cue for the facilitator, Arrival" }),
      msg({ message: "Call two names at a time so the next person can get ready.", context: "live session room: a cue for the facilitator, Arrival" }),
      msg({ message: "If the room is low, offer to lighten the agenda and ask for consent.", context: "live session room: a cue for the facilitator, Arrival" }),
    ],
  },
  agenda: {
    title: msg({ message: "Build the agenda", context: "live session room: the Agenda stage's title" }),
    short: msg({ message: "Agenda", context: "live session room: the Agenda stage's short name" }),
    lede: msg({ message: "Anyone can add an item. Each one gets an aim and some minutes, and then we consent to the agenda together.", context: "live session room: the Agenda stage's lede" }),
    cues: [
      msg({ message: "Start with the action check from last time, if there is one.", context: "live session room: a cue for the facilitator, Agenda" }),
      msg({ message: "Read the agenda back with its timings, then ask for objections.", context: "live session room: a cue for the facilitator, Agenda" }),
      msg({ message: "More than the time allows? Park an item for next session.", context: "live session room: a cue for the facilitator, Agenda" }),
    ],
  },
  items: {
    title: msg({ message: "The work", context: "live session room: the Items stage's title" }),
    short: msg({ message: "Items", context: "live session room: the Items stage's short name" }),
    lede: msg({ message: "One item at a time, each with its own clock and its own page. Notes, ideas and actions land on the item they belong to.", context: "live session room: the Items stage's lede" }),
    cues: [
      msg({ message: "Start the item's clock and say its aim out loud.", context: "live session room: a cue for the facilitator, Items" }),
      msg({ message: "Catch every action as it comes, with a name or a role on it.", context: "live session room: a cue for the facilitator, Items" }),
      msg({ message: "Close each item with what we learned, in one sentence for the record.", context: "live session room: a cue for the facilitator, Items" }),
    ],
  },
  actions: {
    title: msg({ message: "Who does what", context: "live session room: the Actions stage's title" }),
    short: msg({ message: "Actions", context: "live session room: the Actions stage's short name" }),
    lede: msg({ message: "Every action leaves with a person or a role on it, claimed here and now. Anything nobody can hold goes to the backlog.", context: "live session room: the Actions stage's lede" }),
    cues: [
      msg({ message: "Read each action out, then wait for a claim.", context: "live session room: a cue for the facilitator, Actions" }),
      msg({ message: "No action leaves without an owner. Park it if nobody can hold it.", context: "live session room: a cue for the facilitator, Actions" }),
    ],
  },
  close: {
    title: msg({ message: "Close", context: "live session room: the Close stage's title" }),
    short: msg({ message: "Close", context: "live session room: the Close stage's short name" }),
    lede: msg({ message: "Gratitude, one word each, and how this session could flow better next time.", context: "live session room: the Close stage's lede" }), // village-ok: mirrors STAGE_DEFS word for word; the shared table is the source
    cues: [
      msg({ message: "Open a gratitude round.", context: "live session room: a cue for the facilitator, Close" }), // village-ok: mirrors STAGE_DEFS word for word; the shared table is the source
      msg({ message: "Ask for feedback on the facilitation and on this tool.", context: "live session room: a cue for the facilitator, Close" }),
      msg({ message: "Close the session to keep the record and send it to the admins.", context: "live session room: a cue for the facilitator, Close" }),
    ],
  },
};

/** STAGE_DEFS with the same keys and glyphs, every word in `i18n`'s language. */
export function stageDefs(i18n: I18n = appI18n): Record<SessionStage, StageDef> {
  const say = (d: MessageDescriptor) => i18n._(d);
  return Object.fromEntries(
    SESSION_STAGES.map((s) => {
      const m = STAGE_MSG[s];
      return [s, { title: say(m.title), short: say(m.short), lede: say(m.lede), cues: m.cues.map(say), glyph: SHARED_STAGES[s].glyph }];
    }),
  ) as Record<SessionStage, StageDef>;
}

/** The stages in the reader's language, drawn again when the language changes. */
export function useStageDefs(): Record<SessionStage, StageDef> {
  const { i18n } = useLingui();
  const locale = i18n.locale;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the locale is what changes the words
  return useMemo(() => stageDefs(i18n), [i18n, locale]);
}

export const DISCARD_MIRROR: WordMirror<typeof SESSION_DISCARD_COPY> = {
  discardButton: msg({ message: "Discard this session", context: "live session room: discard" }),
  discardTitle: msg({ message: "Discard this session?", context: "live session room: discard, the question" }),
  discardBody: msg({ message: "Everything in it is removed for everyone, and no record is kept. Use this for a session opened by mistake or as a test.", context: "live session room: discard" }),
  keep: msg({ message: "Keep it", context: "live session room: discard, keep the session" }),
  discard: msg({ message: "Discard", context: "live session room: discard, the yes" }),
  discarding: msg({ message: "Discarding...", context: "live session room: discard" }),
  discarded: msg({ message: "This session was discarded.", context: "live session room: discard" }),
  deleteButton: msg({ message: "Delete this record", context: "live session room: delete a closed record" }),
  deleteTitle: msg({ message: "Delete this record?", context: "live session room: delete a closed record, the question" }),
  deleteBody: msg({ message: "Its minutes, decisions and the tasks it left are removed for everyone. This cannot be undone.", context: "live session room: delete a closed record" }),
  keepRecord: msg({ message: "Keep it", context: "live session room: delete a closed record, keep it" }),
  delete: msg({ message: "Delete", context: "live session room: delete a closed record, the yes" }),
  deleting: msg({ message: "Deleting...", context: "live session room: delete a closed record" }),
  deleted: msg({ message: "This record was deleted.", context: "live session room: delete a closed record" }),
  failed: msg({ message: "That did not go through. Try again in a moment.", context: "live session room: discard or delete" }),
};

export const ON_BEHALF_MIRROR: WordMirror<typeof ON_BEHALF_COPY> = {
  filledInBy: (role) => (role === undefined ? msg({ message: "Filled in by the Facilitator", context: "live session room: filled in for somebody" }) : msg({ message: `Filled in by ${role}`, context: "live session room: filled in for somebody, {role} is a role" })),
  changedBy: (role) => (role === undefined ? msg({ message: "Changed by the Facilitator", context: "live session room: filled in for somebody" }) : msg({ message: `Changed by ${role}`, context: "live session room: filled in for somebody, {role} is a role" })),
  undo: msg({ message: "Undo", context: "live session room: filled in for somebody" }),
  undoing: msg({ message: "Undoing...", context: "live session room: filled in for somebody" }),
  undone: msg({ message: "Undone. It is back the way it was.", context: "live session room: filled in for somebody" }),
  fillingForLabel: msg({ message: "Filling in for", context: "live session room: the facilitator fills in for somebody" }),
  fillingForNobody: msg({ message: "Myself", context: "live session room: the facilitator fills in for nobody else" }),
  fillingForLine: (name) => msg({ message: `What you add now goes in as ${name}'s, and they are told.`, context: "live session room: the facilitator fills in for somebody" }),
  handActionTo: msg({ message: "Hand it to", context: "live session room: hand an action to somebody" }),
  handActionNobody: msg({ message: "Choose someone", context: "live session room: hand an action to somebody" }),
};

export const VOTE_MIRROR: WordMirror<typeof VOTE_COPY> = {
  voteUp: (title) => msg({ message: `Vote up: ${title}`, context: "live session room: the agenda vote" }),
  voteDown: (title) => msg({ message: `Vote down: ${title}`, context: "live session room: the agenda vote" }),
  tally: (up, down) => msg({ message: `${up} up, ${down} down`, context: "live session room: the agenda vote" }),
  open: msg({ message: "The room is voting. Vote items up or down and the agenda sorts itself by the score.", context: "live session room: the agenda vote" }),
  set: msg({ message: "The facilitator set the order. The vote is closed.", context: "live session room: the agenda vote" }),
  setOrder: msg({ message: "Set the order", context: "live session room: the agenda vote" }),
  reopen: msg({ message: "Open the vote again", context: "live session room: the agenda vote" }),
};

export type DiscardWords = Drawn<typeof SESSION_DISCARD_COPY>;
export type OnBehalfWords = Drawn<typeof ON_BEHALF_COPY>;
export type VoteWords = Drawn<typeof VOTE_COPY>;

/** The discard and delete words in `i18n`'s language, for a helper outside a component. */
export const discardWords = (i18n: I18n = appI18n): DiscardWords => drawWords(DISCARD_MIRROR, i18n);
export const useDiscardWords = (): DiscardWords => useWords(DISCARD_MIRROR);
export const useOnBehalfWords = (): OnBehalfWords => useWords(ON_BEHALF_MIRROR);
export const useVoteWords = (): VoteWords => useWords(VOTE_MIRROR);
