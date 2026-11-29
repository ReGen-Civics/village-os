/**
 * THE ASK BEFORE SOMETHING BECOMES PUBLIC: the Stage's central act (design STAGE.md 2.5, the overseer's section 7).
 * It lists exactly what will appear and for whom, read from the shared rule (whatWouldShow.ts), before the press.
 *
 * PASS-2: becomes the shared consequence panel ("What this does" and "Who is told", in full). Until the frame lane's
 * second push lands it is drawn plainly here, a dialog in the night look, with the two answers and nothing else.
 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { BTN_PRIMARY, BTN_SECONDARY, HINT } from "@/components/journey/look";

export interface ShowAskProps {
  /** The question, in the Ledger kind ("Show the story pages to everyone?"). */
  title: string;
  /** The sentence before the list ("Anyone on the internet can then open:"). */
  lead?: string;
  /** What will appear, and for whom: one line each. */
  lines: ReactNode[];
  /** A closing line said under the list, when there is one. */
  after?: ReactNode;
  yes: string;
  no: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}

// PASS-2: becomes the shared consequence panel
export default function ShowAsk({ title, lead, lines, after, yes, no, busy = false, onYes, onNo }: ShowAskProps) {
  const titleId = useId();
  const notYet = useRef<HTMLButtonElement>(null);
  // The safe answer has the focus, and Escape is "Not yet": no key ever says yes.
  useEffect(() => {
    notYet.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onNo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNo]);
  // Above the frame's side panel and the phone's foot (both z-50), so nothing of the frame stands over the ask.
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-background/80 p-4 sm:items-center" data-stage-ask="">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-screen w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-2xl border-2 border-notice/60 bg-card p-5 text-foreground shadow-sm sm:p-6">
        <h3 id={titleId} className="font-display text-2xl leading-tight text-foreground">{title}</h3>
        {lead ? <p className="text-base text-foreground">{lead}</p> : null}
        <ul className="flex list-disc flex-col gap-1 pl-5 text-base leading-relaxed text-foreground" data-stage-ask-list="">
          {lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
        {after ? <div className={HINT}>{after}</div> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button ref={notYet} type="button" className={BTN_SECONDARY} onClick={onNo} disabled={busy}>{no}</button>
          <button type="button" className={BTN_PRIMARY} onClick={onYes} disabled={busy}>{yes}</button>
        </div>
      </div>
    </div>
  );
}
