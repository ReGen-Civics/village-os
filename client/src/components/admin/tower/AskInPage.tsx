/**
 * THE ASK IN THE PAGE (design/TOWER.md 2.5, C2): the one question before an act that stops or changes something, asked
 * in the row itself, never in a browser dialog. The question says what happens; the yes names the act; Keep it leaves
 * everything as it was. Escape is Keep it.
 */
import { useEffect, useRef } from "react";
import { BTN_DANGER, BTN_SECONDARY, TILE } from "@/components/journey/look";

export interface AskInPageProps {
  question: string;
  yes: string;
  no: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}

export default function AskInPage({ question, yes, no, busy = false, onYes, onNo }: AskInPageProps) {
  const keep = useRef<HTMLButtonElement>(null);
  // Focus lands on Keep it, so a stray Enter never stops anything.
  useEffect(() => keep.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label={question}
      className={`${TILE} space-y-3`}
      data-tower-ask=""
      onKeyDown={(e) => {
        if (e.key === "Escape") onNo();
      }}
    >
      <p className="text-sm font-semibold text-foreground">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={onYes} className={BTN_DANGER}>{yes}</button>
        <button ref={keep} type="button" disabled={busy} onClick={onNo} className={BTN_SECONDARY}>{no}</button>
      </div>
    </div>
  );
}
