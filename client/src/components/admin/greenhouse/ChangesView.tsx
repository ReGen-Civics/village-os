/**
 * WHAT CHANGED (design GREENHOUSE.md, 2.9 "The record", step 8 of 5.3): every dial the village changed and every module
 * it switched, newest first, with who and when. Read only: no Put it back and no Undo here yet.
 *
 * It reads the records that already exist, as they are:
 *   GET /api/game/mechanics/history           every dial change (who, when, from, to, the proposal when a vote did it)
 *   GET /api/admin/modules/:id/events         each module's switches and settings changes (admins; D8)
 * Each row opens the dial's card or the module's page it concerns. Season changes are not recorded yet (Q11), and the
 * view says so.
 */
import { useEffect, useMemo, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { authHeaders } from "@/components/admin/adminApi";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { BTN_SECONDARY, EYEBROW, H2, HINT, LEDE } from "@/components/journey/look";
import { historySentence } from "./moduleHistory";
import { useCatalogRead } from "./moduleReads";
import { moduleInLanguage } from "./moduleNames";
import { goView } from "./greenhouseNav";

interface DialChange {
  id: string;
  key: string;
  label: string;
  from: string | null;
  to: string | null;
  withheld: boolean;
  by: string | null;
  at: string;
  proposal: { id: string; title: string; ballotId: string | null } | null;
}
interface ModuleEvent {
  kind: string;
  from: string | null;
  to: string | null;
  at: string;
  by: string | null;
}

/** One row of the record: a dial change or a module event, by time. */
export type ChangeRow =
  | { kind: "dial"; at: string; key: string; label: string; from: string | null; to: string | null; withheld: boolean; by: string | null; vote: string | null }
  | { kind: "module"; at: string; id: string; name: string; event: ModuleEvent };

/** The two records as one list, newest first. Pure. */
export function mergeChanges(dials: readonly DialChange[], modules: ReadonlyArray<{ id: string; name: string; events: readonly ModuleEvent[] }>): ChangeRow[] {
  const rows: ChangeRow[] = [
    ...dials.map((c) => ({ kind: "dial" as const, at: c.at, key: c.key, label: c.label, from: c.from, to: c.to, withheld: c.withheld, by: c.by, vote: c.proposal?.title ?? null })),
    ...modules.flatMap((m) => m.events.map((e) => ({ kind: "module" as const, at: e.at, id: m.id, name: m.name, event: e }))),
  ];
  return rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

export default function ChangesView({ token, onOpenView }: { token: string; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const { t, i18n } = useLingui();
  const catalog = useCatalogRead();
  const [dials, setDials] = useState<DialChange[] | null>(null);
  const [events, setEvents] = useState<Array<{ id: string; name: string; events: ModuleEvent[] }> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/game/mechanics/history?limit=500", { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => setDials(Array.isArray(d) ? d : []))
      .catch(() => setFailed(true));
  }, [token]);

  const modules = useMemo(() => (catalog.data?.modules ?? []).map((m) => moduleInLanguage(m, i18n)), [catalog.data, i18n]);
  useEffect(() => {
    if (!modules.length) return;
    let live = true;
    Promise.all(
      modules.map((m) =>
        fetch(`/api/admin/modules/${encodeURIComponent(m.id)}/events`, { headers: authHeaders(token) })
          .then((r) => (r.ok ? r.json() : { events: [] }))
          .then((d) => ({ id: m.id, name: m.name, events: Array.isArray(d?.events) ? (d.events as ModuleEvent[]) : [] }))
          .catch(() => ({ id: m.id, name: m.name, events: [] as ModuleEvent[] })),
      ),
    ).then((all) => live && setEvents(all));
    return () => {
      live = false;
    };
  }, [modules, token]);

  const rows = dials && events ? mergeChanges(dials, events) : null;
  const sayDial = (r: Extract<ChangeRow, { kind: "dial" }>) => {
    const from = r.withheld ? t({ message: "a private value", context: "greenhouse changes, a withheld value" }) : (r.from ?? "");
    const to = r.withheld ? t({ message: "a private value", context: "greenhouse changes, a withheld value" }) : (r.to ?? "");
    if (r.vote) return t({ message: `By the village's vote "${r.vote}": ${r.label} from ${from} to ${to}.`, context: "greenhouse changes, a dial changed by a vote" });
    const who = r.by ?? t({ message: "Someone", context: "greenhouse changes, an actor the record does not name" });
    return t({ message: `${who} set ${r.label} from ${from} to ${to}.`, context: "greenhouse changes, a dial changed" });
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6" data-greenhouse-changes="">
      <header className="flex flex-col gap-2">
        <h2 className={H2}>{t({ message: "What changed", context: "greenhouse changes heading" })}</h2>
        <p className={LEDE}>{t({ message: "Every dial and switch the village changed, newest first, with who and when.", context: "greenhouse changes lede" })}</p>
        <p className={HINT}>{t({ message: "Season changes are not recorded yet.", context: "greenhouse changes, seasons have no record" })}</p>
      </header>
      {failed ? (
        <p role="alert" className={HINT}>{t({ message: "The record of changes didn't load. Try again.", context: "greenhouse changes failed" })}</p>
      ) : !rows ? (
        <BreathingLoader label={t({ message: "Reading the record.", context: "greenhouse changes loading" })} />
      ) : rows.length === 0 ? (
        <p className={HINT}>{t({ message: "The Greenhouse is quiet. Nothing has been changed yet.", context: "greenhouse changes, none" })}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={`${r.kind}-${r.at}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-4 py-3" data-greenhouse-change={r.kind}>
              {/* On a phone the sentence has the row to itself and the day and the door share the line under it; from
                  640 wide the three sit on one line (mobile pass, 7 Dec 2026: the sentence went one word a line). */}
              <span className={`${EYEBROW} shrink-0`}>{day(r.at)}</span>
              <span className="order-first min-w-0 basis-full text-sm text-foreground sm:order-none sm:flex-1 sm:basis-auto">
                {r.kind === "dial" ? sayDial(r) : `${r.name}: ${r.event.kind === "lifecycle" && r.event.to ? historySentence({ from: r.event.from ?? "off", to: r.event.to, at: r.at, by: r.event.by, ballot: null }) : r.event.by ? t({ message: `Its settings changed, by ${r.event.by}`, context: "greenhouse leaf history, a config change" }) : t({ message: "Its settings changed", context: "greenhouse leaf history, a config change" })}`}
              </span>
              <button
                type="button"
                onClick={() => (r.kind === "dial" ? goView(onOpenView, "dials", { variable: r.key }) : goView(onOpenView, "module", { module: r.id }))}
                className={`${BTN_SECONDARY} ml-auto shrink-0 sm:ml-0`}
              >
                {r.kind === "dial" ? t({ message: "Open the dial", context: "greenhouse changes, a row's door" }) : t({ message: "Open the module", context: "greenhouse changes, a row's door" })}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
