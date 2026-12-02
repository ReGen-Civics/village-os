/**
 * A PLACE'S PAGES BESIDE ADMIN, AS A ROW (drawn by the garden's shell in its `afterRow` slot, after the place's tabs).
 *
 * The outside pages that open on their own (shared/gardenOutsidePages.ts `outsideRow`), each a link to its address
 * inside the garden; a door to a member's page links to that page itself. An entry whose module this village does not
 * run is left out. The page open now is marked. Loaded only by Admin, lazily.
 *
 * Then the place's breadcrumbs (breadcrumbs.ts): one line for each room that moved out of this place to where it
 * belongs, opening it there. A breadcrumb is drawn only when `canOpen` says this person may open its room.
 */
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import type { GardenPlaceKey } from "@shared/gardenArt";
import { outsideRow } from "@shared/gardenOutsidePages";
import { moduleIsOn, useModules } from "@/modules/ModuleProvider";
import { hasView, viewAddress } from "@/components/admin/gardenMount/placeKit";
import { gardenAddressOf } from "./outsideAddress";
import { breadcrumbsIn } from "./breadcrumbs";

/** Where a page's link goes inside the garden: its place's own `page` view where the place has one, else the old address. */
function insideAddress(place: GardenPlaceKey, href: string, view?: string): string {
  if (view && hasView(place, view)) return viewAddress(place, view);
  if (!hasView(place, "page")) return gardenAddressOf(href);
  const at = href.indexOf("#");
  return `${viewAddress(place, "page", { page: at < 0 ? href : href.slice(0, at) })}${at < 0 ? "" : href.slice(at)}`;
}

export default function OutsideRow({
  place,
  current,
  onOpenTab,
  canOpen = () => false,
}: {
  place: GardenPlaceKey;
  current: string | null;
  /** Opens an old tab where it lives now. Without it, no breadcrumb is drawn. */
  onOpenTab?: (tab: string) => void;
  /** Whether this person may open an old tab (the menu's own rows, as the rail filters them). */
  canOpen?: (tab: string) => boolean;
}) {
  const { t, i18n } = useLingui();
  const crumbs = onOpenTab ? breadcrumbsIn(place).filter((b) => canOpen(b.tab)) : [];
  const modules = useModules();
  // A page the place draws as one of its own views is already in the place's row: it is not listed twice.
  const entries = outsideRow(place).filter((p) => (!p.module || !modules.loaded || moduleIsOn(modules, p.module)) && !(p.view && hasView(place, p.view)));
  if (entries.length === 0 && crumbs.length === 0) return null;
  return (
    <>
    {entries.length > 0 && (
    <nav aria-label={t({ message: "Pages beside Admin", context: "admin garden, a place's pages outside Admin" })} className="flex flex-wrap gap-2" data-garden-outside-row="">
      {entries.map((p) => {
        const here = p.path === current;
        return (
          <Link
            key={p.path}
            href={p.door ? p.href! : insideAddress(place, p.href!, p.view)}
            aria-current={here ? "page" : undefined}
            data-garden-row={p.door ? "door" : "page"}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm font-medium ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
    )}
    {crumbs.length > 0 && (
      <nav aria-label={t({ message: "Rooms that moved to another place", context: "admin garden, a place's breadcrumbs" })} className="flex flex-wrap gap-2" data-garden-breadcrumbs="">
        {crumbs.map((b) => (
          <button
            key={b.tab}
            type="button"
            data-garden-breadcrumb={b.tab}
            onClick={() => onOpenTab!(b.tab)}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-dashed border-border px-3 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {i18n._(b.label)}
            <span aria-hidden="true">→</span>
          </button>
        ))}
      </nav>
    )}
    </>
  );
}
