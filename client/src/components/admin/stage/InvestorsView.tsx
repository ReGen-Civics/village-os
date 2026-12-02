/**
 * THE STAGE'S INVESTORS, A BREADCRUMB NOW (the lead's rooms audit, 1 Dec 2026: "the investors should all have breadcrumbs
 * or be shown in the store (but for new investors they should be the gate, for stages that they are after let in should
 * be the store"; approved again 2 Dec).
 *
 * Two doors: someone new or interested is read and let in on the Gate's board, on its Investors tab; once let in, they
 * are kept in the Store's investors room, where a door can be closed. The acts themselves live in those two places
 * (store/InvestorsRoom.tsx reads stage/investorList.ts and stage/useInvestorGate.ts, which stay here). What stays the
 * Stage's own is how the investor page stands to a visitor: its gate, and whether the story pages hide it.
 */
import { BTN_SECONDARY, EYEBROW, HINT, TILE } from "@/components/journey/look";
import type { StageWords } from "./stageWords";

/** Someone new or interested: the Gate's board, on its Investors tab. */
export const INVESTORS_AT_GATE = "/admin?place=gate&view=board&type=investor-interest";
/** Everyone let in: the Store's investors room. */
export const INVESTORS_IN_STORE = "/admin?place=store&view=investors";

export interface InvestorsViewProps {
  words: StageWords;
  /** The investor page's gate, when known. */
  gate: boolean | null;
  /** Whether a visitor can reach the investor page at all now (the story switches). */
  pageServed: boolean | null;
}

/** Open a garden address through Admin's own back-and-forward handling, which asks first over unsaved edits. */
function go(address: string) {
  window.history.pushState({}, "", address);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function InvestorsView({ words, gate, pageServed }: InvestorsViewProps) {
  const w = words.investors;
  const doors = [
    { href: INVESTORS_AT_GATE, name: w.toGate, line: w.toGateLine, key: "gate" },
    { href: INVESTORS_IN_STORE, name: w.toStore, line: w.toStoreLine, key: "store" },
  ];
  return (
    <section className="space-y-4" data-stage-investors="crumbs">
      <p className={EYEBROW}>{w.eyebrow}</p>
      <h3 className="font-display text-2xl leading-tight text-foreground">{w.heading}</h3>
      <p className="text-base leading-relaxed text-muted-foreground">{w.lede}</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {doors.map((d) => (
          <li key={d.key} className={`${TILE} flex flex-col items-start gap-2`}>
            <a
              href={d.href}
              className={BTN_SECONDARY}
              data-stage-investors-door={d.key}
              onClick={(e) => {
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                go(d.href);
              }}
            >
              {d.name}
            </a>
            <p className={HINT}>{d.line}</p>
          </li>
        ))}
      </ul>
      {gate !== null ? <p className={HINT} data-stage-gate={gate ? "on" : "off"}>{gate ? w.gateOn : w.gateOff}</p> : null}
      {pageServed === false ? <p className="text-base text-foreground" data-stage-investor-unreachable="">{w.unreachable}</p> : null}
    </section>
  );
}
