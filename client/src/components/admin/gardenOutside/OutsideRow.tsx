/**
 * A PLACE'S PAGES BESIDE ADMIN, AS A ROW (drawn by the garden's shell in its `afterRow` slot, after the place's tabs).
 *
 * The outside pages that open on their own (shared/gardenOutsidePages.ts `outsideRow`), each a link to its address
 * inside the garden; a door to a member's page links to that page itself. An entry whose module this village does not
 * run is left out. The page open now is marked. Loaded only by Admin, lazily.
 *
 * Then the place's breadcrumbs (breadcrumbs.ts): one line for each room that moved out of this place to where it
 * belongs, opening it there. A breadcrumb is drawn only when `canOpen` says this person may open its room.
 *
 * `part`: the Hall draws the two apart, its breadcrumbs under the room (the lead, 26 Dec 2026: four of them pushed
 * the people down). Left out, both.
 */
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import type { GardenPlaceKey } from "@shared/gardenArt";
import { moduleIsOn, useModules } from "@/modules/ModuleProvider";
import { outsidePagesIn } from "./outsidePagesIn";
import { outsideName } from "./outsideWords";
import { breadcrumbsIn } from "./breadcrumbs";

export default function OutsideRow({
  place,
  current,
  onOpenTab,
  canOpen = () => false,
  part,
}: {
  place: GardenPlaceKey;
  current: string | null;
  /** Opens an old tab where it lives now. Without it, no breadcrumb is drawn. */
  onOpenTab?: (tab: string) => void;
  /** Whether this person may open an old tab (the menu's own rows, as the rail filters them). */
  canOpen?: (tab: string) => boolean;
  part?: "pages" | "moved";
}) {
  const { t, i18n } = useLingui();
  const modules = useModules();
  // A tab breadcrumb needs a person who may open the tab; a door breadcrumb needs its module on, as the door does.
  const crumbs = onOpenTab && part !== "pages"
    ? breadcrumbsIn(place).filter((b) => (b.tab ? canOpen(b.tab) : !!b.href && (!b.module || !modules.loaded || moduleIsOn(modules, b.module))))
    : [];
  // A page the place draws as one of its own views is already in the place's row: it is not listed twice.
  const entries = part === "moved" ? [] : outsidePagesIn(place, (m) => !modules.loaded || moduleIsOn(modules, m));
  if (entries.length === 0 && crumbs.length === 0) return null;
  return (
    <>
    {entries.length > 0 && (
    <nav aria-label={t({ message: "Pages beside Admin", context: "admin garden, a place's pages outside Admin" })} className="flex flex-wrap gap-2" data-garden-outside-row="">
      {entries.map(({ page: p, href }) => {
        const here = p.path === current;
        return (
          <Link
            key={p.path}
            href={href}
            aria-current={here ? "page" : undefined}
            data-garden-row={p.door ? "door" : "page"}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm font-medium ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`}
          >
            {outsideName(p)}
          </Link>
        );
      })}
    </nav>
    )}
    {crumbs.length > 0 && (
      <nav aria-label={t({ message: "Rooms that moved to another place", context: "admin garden, a place's breadcrumbs" })} className="flex flex-wrap gap-2" data-garden-breadcrumbs="">
        {crumbs.map((b) => {
          const cls = "inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-dashed border-border px-3 text-sm font-medium text-muted-foreground hover:text-foreground";
          const words = <>{i18n._(b.label)}<span aria-hidden="true">→</span></>;
          return b.tab ? (
            <button key={b.tab} type="button" data-garden-breadcrumb={b.tab} onClick={() => onOpenTab!(b.tab!)} className={cls}>{words}</button>
          ) : (
            <Link key={b.href} href={b.href!} data-garden-breadcrumb={b.href} className={cls}>{words}</Link>
          );
        })}
      </nav>
    )}
    </>
  );
}
