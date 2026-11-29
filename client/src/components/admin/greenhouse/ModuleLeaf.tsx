/**
 * ONE MODULE: THE LEAF (design GREENHOUSE.md, 2.4 and step 4 of 5.3).
 *
 * Top to bottom: what it is, the switch, what each rung changes for members (said before any press), who may switch
 * it, what it still needs, its history, and its doors elsewhere. Its dials join it in step 5.
 *
 * The switch is the steward panel's own (useModuleSwitch.ts, moved out of ModuleStewardPanel.tsx with no change), so
 * every move, the menu step, the consent card and every refusal are today's. Only the rungs are drawn here: the turn
 * on door and the go live card write the same lifecycle, so the leaf has one switch (U2). After launch, a reader
 * without the power gets today's proposal form (TurnOnAction).
 */
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import ConsentCard from "@/components/modules/ConsentCard";
import SetupNeeded from "@/components/modules/SetupNeeded";
import TurnOnAction from "@/components/modules/TurnOnAction";
import ModuleHistoryStrip, { historySentence } from "@/components/modules/ModuleHistoryStrip";
import { useHistoryRead } from "./moduleReads";
import type { CatalogModule } from "@/components/modules/ModuleCard";
import { authToken } from "@/lib/gameApi";
import type { NavGroup } from "@/components/admin/adminNavGroups";
import type { TabTable } from "@/components/admin/gardenMount/groundTabs";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, DOOR, EYEBROW, H2, HINT, LINK } from "@/components/journey/look";
import { LIFECYCLE_ORDER, type LibraryViewer } from "@shared/moduleSwitch";
import type { ModuleLifecycle } from "@shared/modules";
import { rungBarred, useModuleSwitch } from "@/components/modules/useModuleSwitch";
import { MODULE_PAGE, MODULE_PLACE, roomsOf, rowsOnPlace, STORE_VALUE_TOOLS } from "./leafDoors";
import type { GreenhouseWords } from "./greenhouseWords";

// The name and place each new menu entry takes, in its own chunk with the menu's rules (as the steward panel loads it).
const MenuPlaceStep = lazy(() => import("@/components/admin/MenuPlaceStep"));

interface AdminEvent {
  kind: string;
  from: string | null;
  to: string | null;
  at: string;
  by: string | null;
}

/** The full record of a module's switch and settings, for a steward (`GET /api/admin/modules/:id/events`, D8). */
function useModuleEvents(id: string): AdminEvent[] | null {
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const load = useCallback(() => {
    const token = authToken();
    if (!token) return;
    fetch(`/api/admin/modules/${encodeURIComponent(id)}/events`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setEvents(Array.isArray(d?.events) ? d.events : null))
      .catch(() => setEvents(null));
  }, [id]);
  useEffect(() => {
    load();
    window.addEventListener("modules:changed", load);
    return () => window.removeEventListener("modules:changed", load);
  }, [load]);
  return events;
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

export interface ModuleLeafProps {
  /** The module's row in the catalog. */
  module: CatalogModule;
  /** Its row from /api/admin/modules, which the switch reads; null until it arrives. */
  row: Record<string, unknown> | null;
  /** Every row from /api/admin/modules, for what a module needs turned on with it. */
  all: Record<string, unknown>[];
  viewer: LibraryViewer;
  words: GreenhouseWords;
  tabs: TabTable;
  groups: readonly NavGroup[];
  onOpenTab: (tab: string) => void;
  onChanged: () => void;
  /** Opens a setup answer's dial card in place, where the leaf draws its dials. */
  onOpenDial?: (key: string | null) => void;
  /** The module's own dials, drawn after its needs (step 5). */
  dials?: ReactNode;
}

export default function ModuleLeaf(props: ModuleLeafProps) {
  const { module: c, words, viewer } = props;
  const w = words.leaf;
  const history = useHistoryRead(c.id);
  const events = useModuleEvents(c.id);
  const [everyOpen, setEveryOpen] = useState(false);
  // The switch reads the steward's row; the catalog's row stands in until it arrives, so nothing is pressed on a guess.
  const m = props.row ?? { ...c, lifecycle: c.lifecycle ?? "off" };
  const sw = useModuleSwitch(m, props.all.length ? props.all : [m], props.onChanged);

  const rooms = roomsOf(c.id).filter((tab) => props.groups.some((g) => g.items.some((i) => i.key === tab)));
  const roomLabel = (tab: string) => props.tabs.find((t) => t.key === tab)?.name ?? tab;
  const place = MODULE_PLACE[c.id];
  const placeFirst = place ? rowsOnPlace(props.tabs, place, props.groups)[0]?.key : undefined;
  const page = MODULE_PAGE[c.id];

  return (
    <article className="flex flex-col gap-6" data-greenhouse-leaf={c.id}>
      <header className="flex flex-col gap-2">
        <h2 className={H2}>{c.name}</h2>
        {c.card?.promise && <p className="text-base leading-relaxed text-foreground">{c.card.promise}</p>}
        {c.description && (
          <div>
            <h3 className={EYEBROW}>{w.whatItDoes}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{c.description}</p>
          </div>
        )}
      </header>

      <section className={CARD} aria-labelledby={`gh-switch-${c.id}`} data-greenhouse-switch="">
        <h3 id={`gh-switch-${c.id}`} className={EYEBROW}>{w.switchHeading}</h3>
        {c.core ? (
          <p className="mt-2 text-base text-foreground">{w.core}</p>
        ) : (
          <>
            <div role="group" aria-labelledby={`gh-switch-${c.id}`} className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {LIFECYCLE_ORDER.map((lc) => {
                const barred = !props.row || rungBarred(m, sw.lifecycle, lc, viewer);
                const here = sw.lifecycle === lc;
                return (
                  <button
                    key={lc}
                    type="button"
                    data-greenhouse-rung={lc}
                    disabled={sw.busy || barred}
                    aria-pressed={here}
                    onClick={() => sw.press(lc)}
                    className={`min-h-[44px] rounded-lg border px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${here ? "border-notice bg-notice text-background" : "border-border text-foreground hover:bg-muted"}`}
                  >
                    {w.rung[lc]}
                  </button>
                );
              })}
            </div>
            <h4 className="mt-4 text-sm font-semibold text-foreground">{w.changesHeading}</h4>
            <ul className="mt-1 flex flex-col gap-1" data-greenhouse-rung-lines="">
              {LIFECYCLE_ORDER.map((lc: ModuleLifecycle) => (
                <li key={lc} className={`text-sm leading-relaxed ${sw.lifecycle === lc ? "text-foreground" : "text-muted-foreground"}`}>
                  {w.rungLine[lc]}
                  {sw.lifecycle === lc && <span className="ml-2 text-xs font-semibold uppercase tracking-widest text-notice">{w.now}</span>}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-col gap-1 text-sm text-muted-foreground">
              {viewer.canSwitch && <p>{w.youMay}</p>}
              {!viewer.launched && viewer.canSwitch && <p>{w.beforeLaunch}</p>}
              {viewer.launched && !viewer.canSwitch && <p>{w.afterLaunch}</p>}
              {viewer.launched && <p>{w.told}</p>}
            </div>
            {sw.placing && (
              <div className="mt-3 flex flex-col gap-3" data-testid="turn-on-menu-step">
                <Suspense fallback={null}>
                  <MenuPlaceStep ids={sw.arriving(sw.placing)} onChoices={sw.onMenuChoices} />
                </Suspense>
                {!sw.pending && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={sw.busy || !sw.menuAllowed} onClick={() => sw.consentOr(sw.placing!)} className={BTN_PRIMARY}>{w.turnOn}</button>
                    <button type="button" onClick={() => sw.setPlacing(null)} className={BTN_SECONDARY}>{w.notNow}</button>
                  </div>
                )}
              </div>
            )}
            {sw.pending && (
              <div className="mt-3">
                <ConsentCard
                  names={[c.name]}
                  action="Turn on"
                  busy={sw.busy || !sw.menuAllowed}
                  onConfirm={() => (sw.menuAllowed && sw.pending ? sw.move(sw.pending) : undefined)}
                  onCancel={() => {
                    sw.setPending(null);
                    sw.setPlacing(null);
                  }}
                />
              </div>
            )}
            {viewer.launched && !viewer.canSwitch && sw.lifecycle === "off" && (
              <div className="mt-3">
                <TurnOnAction ids={[c.id]} all={sw.planRows} viewer={viewer} onDone={props.onChanged} />
              </div>
            )}
          </>
        )}
      </section>

      {props.row && (
        <SetupNeeded
          moduleId={c.id}
          setup={(props.row.setup as "none" | "optional" | "required") ?? "none"}
          ready={props.row.ready as never}
          lifecycle={String(props.row.served ?? props.row.lifecycle ?? "off")}
          onOpen={props.onOpenDial ? ({ settingKey }) => props.onOpenDial?.(settingKey) : undefined}
        />
      )}

      {props.dials}

      <section aria-labelledby={`gh-history-${c.id}`} className="flex flex-col gap-2">
        {history && history.length > 0 ? (
          <ModuleHistoryStrip events={history} />
        ) : (
          <>
            <h3 id={`gh-history-${c.id}`} className={EYEBROW}>{w.historyHeading}</h3>
            <p className={HINT}>{w.noHistory}</p>
          </>
        )}
        {events && events.length > 0 && (
          <div>
            <button type="button" aria-expanded={everyOpen} onClick={() => setEveryOpen((o) => !o)} className={BTN_SECONDARY}>
              {w.everyChange}
            </button>
            {everyOpen && (
              <ol className="mt-2 flex flex-col gap-1 text-sm" data-greenhouse-events="">
                {events.map((e, i) => (
                  <li key={`${e.at}-${i}`} className="flex flex-wrap gap-x-2 text-muted-foreground">
                    <span className="text-foreground">{day(e.at)}</span>
                    <span>{e.kind === "lifecycle" && e.to ? historySentence({ from: e.from ?? "off", to: e.to, at: e.at, by: e.by, ballot: null }) : w.settingsChanged(e.by)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby={`gh-doors-${c.id}`} className="flex flex-col gap-2">
        <h3 id={`gh-doors-${c.id}`} className={EYEBROW}>{w.doorsHeading}</h3>
        {STORE_VALUE_TOOLS.includes(c.id) && <p className={HINT}>{w.storeLine[c.id]}</p>}
        <div className="flex flex-col gap-2">
          {rooms.map((tab) => (
            <button key={tab} type="button" data-admin-tab={tab} onClick={() => props.onOpenTab(tab)} className={DOOR}>
              {w.openTab(roomLabel(tab))}
            </button>
          ))}
          {place && placeFirst && (
            <button type="button" data-greenhouse-place-door={place} onClick={() => props.onOpenTab(placeFirst)} className={DOOR}>
              {w.openIn(w.placeName[place] ?? place)}
            </button>
          )}
          {page && (
            <a href={page.href} className={DOOR}>
              {w[page.page]}
            </a>
          )}
          {!c.core && (
            <a href={`/modules/${encodeURIComponent(c.id)}`} className={DOOR} data-greenhouse-steward-door="">
              {w.stewardTools}
            </a>
          )}
          <a href={`/modules/${encodeURIComponent(c.id)}`} className={`${LINK} inline-flex min-h-[44px] items-center text-sm`}>
            {w.asMembers}
          </a>
        </div>
      </section>
    </article>
  );
}
