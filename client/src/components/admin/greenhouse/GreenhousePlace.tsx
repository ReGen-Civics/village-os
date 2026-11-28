/**
 * THE GREENHOUSE, the garden's place for every game control (design GREENHOUSE.md).
 *
 * Drawn only in the garden. Admin renders it on an address that already exists, for a person in the garden only:
 *
 *   ?tab=modules              the shelf: what the village runs, in four rows, with the count line and the Next card
 *   ?tab=modules&module=<id>  one module's leaf: its switch, what each rung changes, its needs, history, doors
 *
 * With the village's garden dial off this file is never fetched, and the address draws today's page.
 */
import type { NavGroup } from "@/components/admin/adminNavGroups";
import type { TabTable } from "@/components/admin/gardenMount/groundTabs";
import Shelf, { useShelfModules } from "./Shelf";
import ModuleLeaf from "./ModuleLeaf";
import { goTo, paramOf, useGreenhouseSearch } from "./greenhouseNav";
import { useGreenhouseWords } from "./greenhouseWords";

export interface GreenhousePlaceProps {
  /** Admin's session token, for the admin reads and writes it already makes. */
  password: string;
  tabs: TabTable;
  groups: readonly NavGroup[];
  onOpenTab: (tab: string) => void;
  /** Which view Admin's tab opens: the shelf (and leaves) on the Module Library's tab, the dials on Game Mechanics'. */
  view?: "shelf" | "dials";
}

const moduleHref = (id: string) => `/admin?tab=modules&module=${encodeURIComponent(id)}`;

export default function GreenhousePlace({ tabs, groups, onOpenTab }: GreenhousePlaceProps) {
  const words = useGreenhouseWords();
  const search = useGreenhouseSearch();
  const shelf = useShelfModules();

  const moduleId = paramOf(search, "module");
  const openModule = (id: string) => goTo(onOpenTab, "modules", { module: id });
  const leafModule = moduleId ? shelf.modules?.find((m) => m.id === moduleId) : undefined;

  if (moduleId) {
    return (
      <div data-greenhouse="leaf" className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label={words.shelf.shelfList} className="hidden lg:block">
          <button type="button" onClick={() => goTo(onOpenTab, "modules", { view: "shelf" })} className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-notice underline underline-offset-2">
            {words.leaf.back}
          </button>
          <ul className="sticky top-4 flex max-h-[80vh] flex-col gap-1 overflow-y-auto">
            {(shelf.modules ?? []).map((m) => (
              <li key={m.id}>
                <a
                  href={moduleHref(m.id)}
                  aria-current={m.id === moduleId ? "page" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    openModule(m.id);
                  }}
                  className={`flex min-h-[44px] items-center rounded-lg border px-3 text-sm ${m.id === moduleId ? "border-notice text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                >
                  {m.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex max-w-3xl flex-col gap-4">
          <button type="button" onClick={() => goTo(onOpenTab, "modules", { view: "shelf" })} className="inline-flex min-h-[44px] items-center self-start text-sm font-medium text-notice underline underline-offset-2 lg:hidden">
            {words.leaf.back}
          </button>
          {!shelf.modules ? null : leafModule ? (
            <ModuleLeaf
              key={leafModule.id}
              module={leafModule}
              row={(shelf.all ?? []).find((r) => r.id === leafModule.id) ?? null}
              all={shelf.all ?? []}
              viewer={shelf.viewer}
              words={words}
              tabs={tabs}
              groups={groups}
              onOpenTab={onOpenTab}
              onChanged={shelf.reload}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{words.leaf.unknown}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div data-greenhouse="shelf" className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <div className="max-w-3xl lg:col-start-2">
        <Shelf words={words} state={shelf} hrefOf={moduleHref} onOpen={openModule} />
      </div>
    </div>
  );
}

/** The row of views and rooms, from this same chunk so the Greenhouse is one fetch. */
export { default as GreenhouseViews } from "./GreenhouseViews";
