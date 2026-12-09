/**
 * THE NEUTRAL AI NOTE ON A GATE CARD, in the Gate's own classes (gate.css). It is drawn inside the card's comments
 * (CardComments.tsx, the lead, 9 Dec 2026): pressing Comment opens the note and the reviewers' notes in one place. The
 * note itself is openProposal/FactualNote.tsx, shared with the one-proposal page.
 */
import "./gate.css";
import FactualNote, { type FactualNoteClasses } from "@/components/openProposal/FactualNote";

const GATE: FactualNoteClasses = {
  box: "gate-note-body gate-note-box",
  head: "gate-note-title",
  ai: "gate-chip gate-chip-quiet",
  line: "gate-card-line",
  section: "gate-note-head",
  facts: "gate-note-facts",
  fact: "gate-note-fact",
  status: "gate-chip gate-chip-quiet",
  words: "gate-note-words",
  list: "gate-note-list",
  tableWrap: "gate-note-table-wrap",
  table: "gate-note-table",
  alert: "gate-note",
};

export default function CardNote({ cardRef, roleId }: { cardRef: string; roleId: string }) {
  return <FactualNote cardRef={cardRef} roleId={roleId} cls={GATE} />;
}
