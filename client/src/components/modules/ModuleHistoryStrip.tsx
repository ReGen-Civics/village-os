/**
 * A module's history, on its page: when it went on, paused or went off, who
 * did it, and which vote did it when a vote did. Signed-in readers only; the
 * server (`GET /api/modules/:id/history`) decides what each reader may see, so
 * a member never learns about a preview and a visitor sees no names at all.
 */
import { displayLocale } from "@/lib/displayLocale";
import { Link } from "wouter";
import { History } from "lucide-react";
import { lifecycleWords } from "@shared/moduleSwitch";
import type { HistoryEvent } from "./catalog";
import { Trans } from "@lingui/react/macro";
import { t } from "@lingui/core/macro";

const day = (iso: string) => new Date(iso).toLocaleDateString(displayLocale("en"), { year: "numeric", month: "long", day: "numeric" });

export function historySentence(e: HistoryEvent): string {
  const to = lifecycleWords(e.to).toLowerCase();
  const reach: Record<string, string> = {
    preview: t({ message: "in preview", context: "module history, where a module was turned on" }),
    members: t({ message: "for members only", context: "module history, where a module was turned on" }),
    public: t({ message: "for visitors and members", context: "module history, where a module was turned on" }),
  };
  const reachWords = reach[e.to] ?? "";
  const what = e.to === "off"
    ? t({ message: "Turned off", context: "module history, a module was turned off" })
    : e.from === "off"
      ? t({ message: `Turned on ${reachWords}`, context: "module history, a module was turned on, with where" }).trim()
      : t({ message: `Moved to ${to}`, context: "module history, a module moved to another setting" });
  const by = e.by;
  return e.ballot
    ? t({ message: `${what}, by the village's vote`, context: "module history, who did it: a vote" })
    : by ? t({ message: `${what} by ${by}`, context: "module history, who did it: a person" }) : what;
}

export default function ModuleHistoryStrip({ events }: { events: HistoryEvent[] }) {
  if (events.length === 0) return null;
  return (
    <section aria-labelledby="module-history" className="mt-8">
      <h2 id="module-history" className="flex items-center gap-2 font-semibold text-foreground mb-2">
        <Trans context="ModuleHistoryStrip, h2"><History className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
        Its history here
      </Trans></h2>
      <ol className="space-y-1.5 text-sm">
        {events.slice(0, 8).map((e, i) => (
          <li key={`${e.at}-${i}`} className="flex flex-wrap gap-x-2 text-muted-foreground">
            <span className="text-foreground">{day(e.at)}</span>
            <span>{historySentence(e)}</span>
            {e.ballot && (
              <Link href={`/governance/decisions/${e.ballot.id}`} className="text-teal-deep underline">
                <Trans context="ModuleHistoryStrip, Link">Read the vote
              </Trans></Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
