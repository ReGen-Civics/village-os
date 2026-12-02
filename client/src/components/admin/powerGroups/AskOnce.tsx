/**
 * ONE PLAIN CONFIRM BEFORE A CHANGE TO WHO MAY DO WHAT (the lead, 1 Dec 2026): "Give Comms and joining the power to
 * run the village's email? Two people hold it."
 *
 * The safe answer has the focus and Escape is "Not yet", as on the Stage's ask: no key ever says yes. A refusal from
 * the server is shown inside the ask, in the server's own words, and nothing is half done behind it.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, HINT } from "@/components/journey/look";

export interface AskOnceProps {
  question: string;
  lines: ReactNode[];
  yes: string;
  no: string;
  busy: boolean;
  refused: string | null;
  onYes: () => void;
  onNo: () => void;
}

export default function AskOnce({ question, lines, yes, no, busy, refused, onYes, onNo }: AskOnceProps) {
  const noRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    noRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onNo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNo]);

  return (
    <div className="pg-ask-veil">
      <div role="dialog" aria-modal="true" aria-label={question} className={`pg-ask ${CARD}`} data-pg-ask="">
        <p className="pg-ask-question">{question}</p>
        {lines.map((line, i) => (
          <p key={i} className={HINT}>{line}</p>
        ))}
        {refused ? <p role="alert" className="pg-ask-refused">{refused}</p> : null}
        <div className="pg-ask-acts">
          <button ref={noRef} type="button" className={BTN_SECONDARY} disabled={busy} onClick={onNo}>{no}</button>
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={onYes} data-pg-yes="">{yes}</button>
        </div>
      </div>
    </div>
  );
}
