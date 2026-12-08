/**
 * OFFERED TO YOU: tasks waiting for the member's answer before they join the
 * list (drizzle/0461, shared/memberTasks.ts "Offers").
 *
 * Three answers, and only one makes a task theirs:
 *   Accept    it joins the list
 *   Not mine  hand it to a role or a person (the existing redirect, with a reason)
 *   Ask me later  it stays offered, pushed down (the existing not-now press)
 *
 * Each offer says where it came from (the call or meeting, its day, the season
 * goal it serves) and the words said, so nobody is asked to take work on
 * without seeing why. An offer left unanswered goes back to its role and onto
 * that circle's agenda items; it never moves onto another person.
 */
import { useState } from "react";
import { Trans } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_QUIET, HINT, LABEL_CAPS } from "@/components/sessions/roomUi";
import ReasonSheet, { type ReasonPick } from "./ReasonSheet";
import type { ListTask } from "./yourListApi";

function OfferRow({ task, busy, onAccept, onLater, onNotMine }: {
  task: ListTask;
  busy: boolean;
  onAccept: () => void;
  onLater: () => void;
  onNotMine: (p: ReasonPick) => void;
}) {
  const [sheet, setSheet] = useState(false);
  const origin = task.origin ?? null;
  return (
    <li className="rounded-xl border border-border bg-muted px-3.5 py-3 text-foreground">
      <p className="break-words text-base">{task.title}</p>
      {origin?.line && <p className={`${HINT} mt-1`}>{origin.line}</p>}
      {origin?.quote && (
        <blockquote className={`${HINT} mt-1 border-l-2 border-border pl-2 italic`}>
          "{origin.quote}"
        </blockquote>
      )}
      {task.requestedBy && <p className={`${HINT} mt-1`}><Trans context="OfferedToYou, p">Asked by {task.requestedBy}</Trans></p>}
      {task.dueOn && <p className={`${HINT} mt-1`}><Trans context="OfferedToYou, p">Due {task.dueOn}</Trans></p>}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={onAccept}><Trans context="OfferedToYou, button">Accept</Trans></button>
        <button type="button" className={BTN_QUIET} disabled={busy} aria-expanded={sheet} onClick={() => setSheet((s) => !s)}><Trans context="OfferedToYou, button">Not mine</Trans></button>
        <button type="button" className={BTN_QUIET} disabled={busy} onClick={onLater}><Trans context="OfferedToYou, button">Ask me later</Trans></button>
      </div>
      {sheet && (
        <ReasonSheet
          mode="redirect"
          busy={busy}
          onCancel={() => setSheet(false)}
          onPick={(p) => {
            setSheet(false);
            onNotMine(p);
          }}
        />
      )}
    </li>
  );
}

export default function OfferedToYou({ offers, busy, onAccept, onLater, onNotMine }: {
  offers: ListTask[];
  busy: boolean;
  onAccept: (t: ListTask) => void;
  onLater: (t: ListTask) => void;
  onNotMine: (t: ListTask, p: ReasonPick) => void;
}) {
  if (!offers.length) return null;
  return (
    <div className="mt-5" aria-labelledby="offered-to-you-h">
      <h3 id="offered-to-you-h" className={LABEL_CAPS}><Trans context="OfferedToYou, h3">Offered to you ({offers.length})</Trans></h3>
      <p className={`${HINT} mt-1`}>
        <Trans context="OfferedToYou, p">These are yours only when you accept them. One you leave goes back to its role and onto that circle's agenda.</Trans>
      </p>
      <ul className="mt-2 space-y-2">
        {offers.map((t) => (
          <OfferRow
            key={t.id}
            task={t}
            busy={busy}
            onAccept={() => onAccept(t)}
            onLater={() => onLater(t)}
            onNotMine={(p) => onNotMine(t, p)}
          />
        ))}
      </ul>
    </div>
  );
}
