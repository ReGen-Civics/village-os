/**
 * A MODULE'S HISTORY, IN THE GREENHOUSE: the library's own sentence for each switch (components/modules/ModuleHistoryStrip.tsx,
 * `historySentence`), drawn on the garden's night.
 *
 * WHY A COPY: importing the library's strip from the Greenhouse moved it into a file every member fetches (smallui, part
 * of a 4 KB block, measured 29 Nov). moduleHistory.test.ts holds `historySentence` here equal to the library's on every
 * kind of event, so the two never word a switch differently.
 */
import { lifecycleWords } from "@shared/moduleSwitch";
import { useLingui } from "@lingui/react/macro";
import { EYEBROW, LINK } from "@/components/journey/look";

export interface HistoryEvent {
  from: string;
  to: string;
  at: string;
  by: string | null;
  ballot: { id: string; title: string | null } | null;
}

export function historySentence(e: HistoryEvent): string {
  const to = lifecycleWords(e.to).toLowerCase();
  const reach: Record<string, string> = { preview: "in preview", members: "for members only", public: "for visitors and members" };
  const what = e.to === "off" ? "Turned off" : e.from === "off" ? `Turned on ${reach[e.to] ?? ""}`.trim() : `Moved to ${to}`;
  return e.ballot ? `${what}, by the village's vote` : e.by ? `${what} by ${e.by}` : what;
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

/** The module's switches, newest first, the last eight, with the vote's door where a vote made one. */
export default function ModuleHistory({ events, id }: { events: HistoryEvent[]; id: string }) {
  const { t } = useLingui();
  if (events.length === 0) return null;
  return (
    <section aria-labelledby={`gh-history-strip-${id}`} className="flex flex-col gap-2">
      <h3 id={`gh-history-strip-${id}`} className={EYEBROW}>{t({ message: "Its history here", context: "greenhouse leaf heading" })}</h3>
      <ol className="flex flex-col gap-1 text-sm">
        {events.slice(0, 8).map((e, i) => (
          <li key={`${e.at}-${i}`} className="flex flex-wrap gap-x-2 text-muted-foreground">
            <span className="text-foreground">{day(e.at)}</span>
            <span>{historySentence(e)}</span>
            {e.ballot && (
              <a href={`/governance/decisions/${e.ballot.id}`} className={LINK}>
                {t({ message: "Read the vote", context: "greenhouse leaf history, the vote's door" })}
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
