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
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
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
  const reach: Record<string, string> = {
    preview: i18n._(msg({ message: "in preview", context: "module history, where a module was turned on" })),
    members: i18n._(msg({ message: "for members only", context: "module history, where a module was turned on" })),
    public: i18n._(msg({ message: "for visitors and members", context: "module history, where a module was turned on" })),
  };
  const reachWords = reach[e.to] ?? "";
  const what = e.to === "off"
    ? i18n._(msg({ message: "Turned off", context: "module history, a module was turned off" }))
    : e.from === "off"
      ? i18n._(msg({ message: `Turned on ${reachWords}`, context: "module history, a module was turned on, with where" })).trim()
      : i18n._(msg({ message: `Moved to ${to}`, context: "module history, a module moved to another setting" }));
  const by = e.by;
  return e.ballot
    ? i18n._(msg({ message: `${what}, by the village's vote`, context: "module history, who did it: a vote" }))
    : by ? i18n._(msg({ message: `${what} by ${by}`, context: "module history, who did it: a person" })) : what;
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
