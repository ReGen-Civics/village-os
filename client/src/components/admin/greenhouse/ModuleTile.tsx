/**
 * ONE MODULE ON THE GREENHOUSE SHELF: its art, its name, its state in words, and one line of what it is for.
 *
 * The tile is one link, with no button inside it. It opens the module's leaf in place; the address stays real, so a
 * middle click or a copied link still lands on the same leaf.
 */
import type { MouseEvent } from "react";
import ModuleArt from "@/components/modules/ModuleArt";
import type { CatalogModule } from "@/components/modules/ModuleCard";
import { shelfRowOf, type ShelfModule } from "./shelfRows";
import type { GreenhouseWords } from "./greenhouseWords";

export type TileModule = CatalogModule & ShelfModule;

/** The tile's state, in words. */
export function stateWords(m: TileModule, w: GreenhouseWords): string {
  if (m.core) return w.shelf.state.core;
  const row = shelfRowOf(m);
  if (row === "needs") return w.shelf.state.needs;
  const lc = m.lifecycle ?? (m.on ? "members" : "off");
  if (lc === "public") return w.shelf.state.public;
  if (lc === "members") return w.shelf.state.members;
  if (lc === "preview") return w.shelf.state.preview;
  return w.shelf.state.off;
}

export default function ModuleTile({ module: m, words, href, onOpen }: { module: TileModule; words: GreenhouseWords; href: string; onOpen?: (id: string) => void }) {
  const row = shelfRowOf(m);
  const tone = row === "running" ? "text-open" : row === "preview" || row === "needs" ? "text-notice" : "text-muted-foreground";
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onOpen(m.id);
  };
  return (
    <a
      href={href}
      onClick={open}
      data-greenhouse-tile={m.id}
      className="group flex min-h-[44px] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card break-words hover:border-notice focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="aspect-[8/5] w-full overflow-hidden bg-muted">
        <ModuleArt id={m.id} hue={m.card?.hue ?? 200} emblem={m.card?.emblem ?? "Circle" /* i18n-ok: an icon name, not words */} imageUrl={m.imageUrl} className="h-full w-full" />
      </div>
      <div className="flex flex-col gap-1 p-3 sm:p-4">
        <h4 className="font-semibold leading-snug text-foreground">{m.name}</h4>
        <p className={`text-xs font-semibold uppercase tracking-widest ${tone}`}>{stateWords(m, words)}</p>
        {m.card?.promise && <p className="text-sm leading-relaxed text-muted-foreground">{m.card.promise}</p>}
      </div>
    </a>
  );
}
