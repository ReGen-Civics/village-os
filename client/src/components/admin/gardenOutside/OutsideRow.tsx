/**
 * A PLACE'S PAGES BESIDE ADMIN, AS A ROW (drawn by the garden's shell in its `afterRow` slot, after the place's tabs).
 *
 * The outside pages that open on their own (shared/gardenOutsidePages.ts `outsideRow`), each a link to its address
 * inside the garden; a door to a member's page links to that page itself. An entry whose module this village does not
 * run is left out. The page open now is marked. Loaded only by Admin, lazily.
 */
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import type { GardenPlaceKey } from "@shared/gardenArt";
import { outsideRow } from "@shared/gardenOutsidePages";
import { moduleIsOn, useModules } from "@/modules/ModuleProvider";
import { gardenAddressOf } from "./outsideAddress";

export default function OutsideRow({ place, current }: { place: GardenPlaceKey; current: string | null }) {
  const { t } = useLingui();
  const modules = useModules();
  const entries = outsideRow(place).filter((p) => !p.module || !modules.loaded || moduleIsOn(modules, p.module));
  if (entries.length === 0) return null;
  return (
    <nav aria-label={t({ message: "Pages beside Admin", context: "admin garden, a place's pages outside Admin" })} className="flex flex-wrap gap-2" data-garden-outside-row="">
      {entries.map((p) => {
        const here = p.path === current;
        return (
          <Link
            key={p.path}
            href={p.door ? p.href! : gardenAddressOf(p.href!)}
            aria-current={here ? "page" : undefined}
            data-garden-row={p.door ? "door" : "page"}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm font-medium ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
