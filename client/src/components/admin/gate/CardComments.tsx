/**
 * The Gate card's team notes (4b): the shared box (openProposal/TeamNotes.tsx) in the Gate's own classes (gate.css).
 */
import "./gate.css";
import TeamNotes, { type TeamNotesProps } from "@/components/openProposal/TeamNotes";

const GATE: TeamNotesProps["cls"] = {
  details: "gate-comments",
  summary: "gate-open",
  body: "gate-comments-body",
  list: "gate-comment-list",
  item: "gate-comment",
  line: "gate-card-line",
  text: "gate-comment-body",
  field: "gate-comment-field",
  button: "gate-retry",
  alert: "gate-note",
  live: "gate-live",
  long: { stack: "gate-long", row: "gate-long-row", over: "gate-long-over", alert: "gate-long-over", gold: "gate-retry gate-go" },
};

export default function CardComments(props: Omit<TeamNotesProps, "cls">) {
  return <TeamNotes {...props} cls={GATE} />;
}
