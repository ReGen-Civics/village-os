/**
 * YOUR AGENT ASKS TO MOVE AN APPLICATION ON (the lead, 15 Dec 2026; shared/moveOnAsk.ts), one card per application.
 *
 * The card says in words what the move does and which letter goes to whom. Your Yes waits ten seconds, with Undo, the
 * same wait as the board's own move; then your own session moves it and sends the letter. Your agent never does: it
 * only asked. No sends nothing and leaves the application as it is.
 */
import { useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { toast } from "sonner";
import { BTN_PRIMARY, BTN_SECONDARY, HINT } from "@/components/journey/look";
import type { AgentConfirmation } from "@shared/agentWriteConfirm";

/** How long a Yes waits for Undo before anything moves: the board's own wait (components/admin/adminUndo.ts). */
export const MOVE_ON_HOLD_MS = 10_000;

type Move = NonNullable<NonNullable<AgentConfirmation["detail"]>["move"]>;

export default function MoveOnAskCard({ ask, move, headers, onNo, onDone, busy }: {
  ask: AgentConfirmation;
  move: Move;
  headers: () => Record<string, string>;
  onNo: () => void;
  onDone: () => void;
  busy: boolean;
}) {
  const { t } = useLingui();
  const [held, setHeld] = useState(false);
  const [moving, setMoving] = useState(false);
  const timer = useRef<number | null>(null);
  const first = move.first ?? t({ message: "the applicant", context: "your work: agent asks to move an application, no first name" });

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  async function run() {
    timer.current = null;
    setHeld(false);
    setMoving(true);
    try {
      const r = await fetch(`/api/governance/applications/${encodeURIComponent(move.ref)}/move-on`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ to: move.to, confirmation: ask.id }),
      });
      const body = (await r.json().catch(() => ({}))) as { message?: string };
      if (r.ok) toast.success(t({ message: `Moved. The letter went to ${first}.`, context: "your work: agent asks to move an application, after the move" }));
      else toast.error(body.message ?? t({ message: "It was not moved. Reload and look again.", context: "your work: agent asks to move an application, refused" }));
    } finally {
      setMoving(false);
      onDone();
    }
  }

  function yes() {
    setHeld(true);
    timer.current = window.setTimeout(() => void run(), MOVE_ON_HOLD_MS);
  }

  function undo() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setHeld(false);
  }

  return (
    <div className="space-y-2" data-testid="agent-confirmation-move-on">
      <p className="text-base font-semibold text-foreground">{ask.summary}</p>
      <p className={HINT}>{move.says}</p>
      {held ? (
        <div className="flex flex-wrap items-center gap-2 pt-1" data-testid="agent-confirmation-move-on-held">
          <p className={HINT}>
            <Trans context="your work: agent asks to move an application, the wait before it moves">Moving {first} in ten seconds. Undo stops it, and nothing goes.</Trans>
          </p>
          <button type="button" className={BTN_SECONDARY} onClick={undo}>
            <Trans context="your work: agent asks to move an application, the Undo button">Undo</Trans>
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" className={BTN_PRIMARY} disabled={busy || moving} onClick={yes}>
            <Trans context="your work: agent asks to move an application, the Yes button">Yes, move {first} and send the letter</Trans>
          </button>
          <button type="button" className={BTN_SECONDARY} disabled={busy || moving} onClick={onNo}>
            <Trans context="your work: agent's yes, the No button">No</Trans>
          </button>
        </div>
      )}
    </div>
  );
}
