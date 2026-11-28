/**
 * THE SHELF: what the village runs, in four rows, with the count line and the Next card (design GREENHOUSE.md, 2.3
 * and step 3 of 5.3).
 *
 * It reads what the library already reads: the catalog (`GET /api/modules/catalog`, whose `viewer` the server decides)
 * and, for the readiness of each module, the steward's rows (`GET /api/admin/modules`). It writes nothing.
 */
import { useMemo } from "react";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { useLingui } from "@lingui/react/macro";
import { useAdminRows, useCatalogRead, viewerOf } from "./moduleReads";
import { moduleInLanguage } from "./moduleNames";
import type { LibraryViewer } from "@shared/moduleSwitch";
import Fireflies from "@/components/admin/garden/Fireflies";
import { gardenSpriteUrl } from "@shared/gardenArt";
import { BTN_PRIMARY, BTN_SECONDARY, CARD_FEATURED, EYEBROW, H2, HINT, LEDE } from "@/components/journey/look";
import ModuleTile, { type TileModule } from "./ModuleTile";
import { nextAct, SHELF_ROWS, shelfCounts, shelfRows } from "./shelfRows";
import type { GreenhouseWords } from "./greenhouseWords";

/** The catalog's rows with each module's readiness from the steward's rows. */
export function useShelfModules(): { modules: TileModule[] | null; all: Record<string, unknown>[] | null; failed: boolean; reload: () => void; viewer: LibraryViewer } {
  const { i18n } = useLingui();
  const { data, failed, reload } = useCatalogRead();
  const { all, reload: reloadRows } = useAdminRows();
  const modules = useMemo(() => {
    if (!data) return null;
    const ready = new Map((all ?? []).map((r) => [String(r.id), r.ready]));
    // Each module's name, description and promise in the reader's language: the library's own messages (moduleNames.ts).
    return data.modules.map((m) => ({ ...moduleInLanguage(m, i18n), ready: (ready.get(m.id) as TileModule["ready"]) ?? null })) as TileModule[];
  }, [data, all, i18n, i18n.locale]);
  return { modules, all, failed, reload: () => { reload(); reloadRows(); }, viewer: viewerOf(data) };
}

export default function Shelf({ words, state, hrefOf, onOpen }: { words: GreenhouseWords; state: ReturnType<typeof useShelfModules>; hrefOf: (id: string) => string; onOpen?: (id: string) => void }) {
  const { modules, failed, reload } = state;
  const w = words.shelf;

  if (failed && !modules) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className={HINT}>{w.failed}</p>
        <button type="button" onClick={reload} className={BTN_SECONDARY}>{w.retry}</button>
      </div>
    );
  }
  if (!modules) return <BreathingLoader label={w.loading} />;

  const rows = shelfRows(modules);
  const next = nextAct(modules);
  const scaffold = gardenSpriteUrl("greenhouse", true);

  return (
    <div className="flex flex-col gap-8" data-greenhouse-shelf="">
      <header className="flex flex-col gap-2">
        <h2 className={H2}>{w.heading}</h2>
        <p className={LEDE}>{w.lede}</p>
        <p className="text-sm font-medium text-foreground" data-greenhouse-count="">{w.count(shelfCounts(modules))}</p>
      </header>

      {next && (
        <section className={CARD_FEATURED} data-greenhouse-next={next.kind}>
          <p className="text-base leading-relaxed text-foreground">
            {next.kind === "go-live" ? w.nextGoLive(next.module.name) : w.nextAnswer(next.module.name, next.need)}
          </p>
          <div className="mt-4">
            <Fireflies>
              <a
                href={hrefOf(next.module.id)}
                onClick={(e) => {
                  if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  onOpen(next.module.id);
                }}
                className={BTN_PRIMARY}
              >
                {w.open(next.module.name)}
              </a>
            </Fireflies>
          </div>
        </section>
      )}

      {rows.running.length === 0 && <p className={HINT}>{w.nothingOn}</p>}

      {SHELF_ROWS.map((row) =>
        rows[row].length === 0 ? null : (
          <section key={row} aria-labelledby={`gh-row-${row}`} data-greenhouse-shelf-row={row} className="flex flex-col gap-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 id={`gh-row-${row}`} className={EYEBROW}>{w.rows[row].name}</h3>
                <p className={HINT}>{w.rows[row].line}</p>
              </div>
              {/* The Greenhouse's own scaffold, once, beside the heading of the row under scaffolding: never behind words. */}
              {row === "needs" && <img src={scaffold} alt="" aria-hidden="true" className="h-12 w-auto shrink-0 opacity-80" loading="lazy" />}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {rows[row].map((m) => (
                <ModuleTile key={m.id} module={m} words={words} href={hrefOf(m.id)} onOpen={onOpen} />
              ))}
            </div>
          </section>
        ),
      )}
    </div>
  );
}
