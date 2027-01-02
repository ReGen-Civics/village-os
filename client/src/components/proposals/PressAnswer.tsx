/**
 * WHAT BECAME OF A PRESS, SAID WHERE IT WAS PRESSED (23 Dec 2026). On a phone a reviewer accepted a batch and read nothing: "3
 * accepted" stood at the head of the desk, 689 px above the screen, while the card with the button under their thumb had gone.
 *
 * A batch can land in part, and that is the case this is drawn for: each change that did not land comes first, by name, with
 * its reason and, while its card is on the page, a way to it. The desk says where this stands and gives it the focus, so how
 * many and why are read out once (pages/ProposedChanges.tsx).
 */
import { useId, type Ref } from "react";
import { Plural, Trans } from "@lingui/react/macro";
import { HINT } from "@/components/journey/look";
import { CLEAR } from "./ChangeCard";

export interface Answer {
  batchId: string;
  /** The one change that was pressed, or null when it was the whole batch. */
  changeId: string | null;
  /** Where the batch stood in the list, and the change in its batch: this one's place once they have gone. */
  batchAt: number;
  changeAt: number;
  /** `trouble`: the press did not go through, so nothing is known of any change. */
  kind: "accepted" | "discarded" | "trouble";
  /** The first line: how many were accepted, or put aside, and how many were not. */
  said: string;
  landed: string[];
  failed: Array<{ id: string; summary: string; why: string }>;
  /** Accepted over something newer, named so the person can look at the page. */
  older: Array<{ summary: string; by: string }>;
  /** How many of the batch's changes stayed out, because each waits on a choice of its own. */
  left: number;
}

interface Props {
  answer: Answer;
  /** Whether a change has its card on the page. */
  drawn: (id: string) => boolean;
  ref: Ref<HTMLDivElement>;
}

export default function PressAnswer({ answer: a, drawn, ref }: Props) {
  const why = useId();
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={a.said}
      aria-describedby={a.failed.length ? why : undefined}
      style={CLEAR}
      className={`space-y-3 rounded-xl border bg-card p-4 ${a.kind === "trouble" ? "border-destructive" : "border-notice/60"}`}
      data-testid={a.kind === "accepted" ? "accept-outcome" : "press-answer"}
    >
      <p className="font-display text-xl font-bold text-card-foreground">{a.said}</p>
      {a.failed.length > 0 && (
        <ul id={why} className="space-y-2 text-sm" data-testid="press-failed">
          {a.failed.map((f) => (
            <li key={f.id} className="rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2 text-destructive">
              {/* On its own card the name is already above. Elsewhere it is the way there, unless that card has gone: somebody else decided it. */}
              {!drawn(f.id) ? (
                <p className="font-semibold">{f.summary}</p>
              ) : f.id === a.changeId ? null : (
                <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2" href={`#proposal-${f.id}`}>
                  {f.summary}
                </a>
              )}
              {f.why ? <p>{f.why}</p> : null}
            </li>
          ))}
        </ul>
      )}
      {a.landed.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-foreground marker:text-notice">
          {a.landed.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      )}
      {a.older.map((o, i) => {
        const summary = o.summary;
        const other = o.by;
        return (
          <p key={`older-${i}`} className="text-sm text-foreground" data-testid="accept-older">
            <Trans context="proposed changes: conflict">“{summary}” was drafted before “{other}” was accepted. Look at its page to check the words.</Trans>
          </p>
        );
      })}
      {a.left > 0 && (
        <p className={HINT} data-testid="accept-left">
          <Plural context="proposed changes: confirm a batch" value={a.left} one="One of these waits on your choice on its own card, so it stays out of Accept all." other="# of these wait on your choice on their own cards, so they stay out of Accept all." />
        </p>
      )}
    </div>
  );
}
