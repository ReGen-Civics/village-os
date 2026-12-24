/**
 * THE ASK BEFORE SOMETHING BECOMES PUBLIC: the Stage's central act (design STAGE.md 2.5, the overseer's section 7).
 * It lists exactly what will appear and for whom, read from the shared rule (whatWouldShow.ts), before the press.
 *
 * The consequence panel is the kit's (KitAct, kind "lets-in"): showing pages to everyone opens them to the world, so
 * "What this does" and "Who is told" stand in full above the press, and the kind has no one-line form. The dialog
 * around it is the Stage's: the panel is a piece, and an ask before a public act is a moment of its own.
 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_PRIMARY, BTN_SECONDARY, HINT } from "@/components/journey/look";

export interface ShowAskProps {
  /** The question, in the Ledger kind ("Show the story pages to everyone?"). */
  title: string;
  /** The sentence before the list ("Anyone on the internet can then open:"). */
  lead?: string;
  /** What will appear, and for whom: one line each. */
  lines: ReactNode[];
  /** What is said under the list, when there is something. */
  after?: ReactNode;
  /** Who is told, one line each. */
  told: string[];
  yes: string;
  no: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}

export default function ShowAsk({ title, lead, lines, after, told, yes, no, busy = false, onYes, onNo }: ShowAskProps) {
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
  // Above the frame's foot (z-40 to 50), so nothing of the frame stands over the ask.
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-background/80 p-4 sm:items-center" data-stage-ask="">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} data-scene="" className="garden flex max-h-screen w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-2xl border-2 border-notice/60 bg-card p-5 text-foreground shadow-sm sm:p-6">
        <h3 id={titleId} className="font-display text-2xl leading-tight text-foreground">{title}</h3>
        <KitAct
          kind="lets-in"
          does={
            <div className="flex flex-col gap-2">
              {lead ? <p className="text-base text-foreground">{lead}</p> : null}
              <ul className="flex list-disc flex-col gap-1 pl-5 text-base leading-relaxed text-foreground" data-stage-ask-list="">
                {lines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              {after ? <div className={HINT}>{after}</div> : null}
            </div>
          }
          told={told}
        >
          <div className="flex flex-wrap justify-end gap-2">
            <button ref={notYet} type="button" className={BTN_SECONDARY} onClick={onNo} disabled={busy}>{no}</button>
            <button type="button" className={BTN_PRIMARY} onClick={onYes} disabled={busy}>{yes}</button>
          </div>
        </KitAct>
      </div>
    </div>
  );
}
