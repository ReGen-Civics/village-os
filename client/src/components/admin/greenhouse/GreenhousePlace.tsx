/**
 * THE GREENHOUSE, the garden's place for every game control (design GREENHOUSE.md).
 *
 * Drawn only in the garden. Admin renders it on two addresses that already exist, for a person in the garden only:
 *
 *   ?tab=modules              the shelf: what the village runs, in four rows, with the count line and the Next card
 *   ?tab=modules&module=<id>  one module's leaf: its switch, what each rung changes, its needs, dials, history, doors
 *   ?tab=variables            every dial in one list (`view="dials"`), and `&variable=<key>` opens that dial's card
 *
 * With the village's garden dial off this file is never fetched, and both addresses draw today's pages.
 */
import { useState } from "react";
import SaveBar from "@/components/SaveBar";
import type { NavGroup } from "@/components/admin/adminNavGroups";
import type { TabTable } from "@/components/admin/gardenMount/groundTabs";
import { EYEBROW, FIELD } from "@/components/journey/look";
import Shelf, { useShelfModules } from "./Shelf";
import ModuleLeaf from "./ModuleLeaf";
import DialsView, { DialCards, useDials } from "./DialsView";
import { dialAnchor } from "./DialCard";
import { goTo, paramOf, useGreenhouseSearch } from "./greenhouseNav";
import { useGreenhouseWords, type GreenhouseWords } from "./greenhouseWords";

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

/** The rail's finder: typing opens the Dials view with the words, and the cursor carries on there. */
function FindADial({ words, onOpenTab }: { words: GreenhouseWords; onOpenTab: (tab: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="gh-find-rail" className="text-sm font-semibold text-foreground">{words.dials.find}</label>
      {/* PASS-2: becomes the shared growing text box with voice */}
      <input
        id="gh-find-rail"
        type="search"
        placeholder={words.dials.placeholder}
        autoComplete="off"
        className={`${FIELD} text-base`}
        onChange={(e) => {
          const q = e.target.value;
          if (q.trim()) goTo(onOpenTab, "variables", { q });
        }}
      />
    </div>
  );
}

/** A module's own dials on its leaf: the same cards and the same save as the one list. */
function LeafDials({ password, moduleId, name, words, launched, openKey, setOpenKey }: { password: string; moduleId: string; name: string; words: GreenhouseWords; launched: boolean | null; openKey: string | null; setOpenKey: (k: string | null) => void }) {
  const state = useDials(password);
  const list = state.dials.filter((d) => d.modules?.includes(moduleId));
  return (
    <section aria-labelledby={`gh-leaf-dials-${moduleId}`} className="flex flex-col gap-2" data-greenhouse-leaf-dials="">
      <h3 id={`gh-leaf-dials-${moduleId}`} className={EYEBROW}>{words.leaf.dialsHeading}</h3>
      {state.answer && list.length === 0 ? <p className="text-sm text-muted-foreground">{words.leaf.noDials(name)}</p> : <DialCards list={list} state={state} words={words} launched={launched} openKey={openKey} setOpenKey={setOpenKey} />}
      {/* The bar: one per screen, and only this leaf's dials are on this screen. */}
      <LeafSaveBar state={state} words={words} />
    </section>
  );
}

function LeafSaveBar({ state, words }: { state: ReturnType<typeof useDials>; words: GreenhouseWords }) {
  return <SaveBar count={state.changed.length} onSave={state.save} onDiscard={state.discard} what={words.dials.what} />;
}

export default function GreenhousePlace({ password, tabs, groups, onOpenTab, view = "shelf" }: GreenhousePlaceProps) {
  const words = useGreenhouseWords();
  const search = useGreenhouseSearch();
  const shelf = useShelfModules();
  const [openDial, setOpenDial] = useState<string | null>(null);
  const launched = shelf.modules ? shelf.viewer.launched : null;

  if (view === "dials") {
    return (
      <div data-greenhouse="dials">
        <DialsView password={password} words={words} launched={launched} onOpenTab={onOpenTab} />
      </div>
    );
  }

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
              onOpenDial={(key) => {
                if (!key) return;
                setOpenDial(key);
                requestAnimationFrame(() => document.getElementById(dialAnchor(key))?.scrollIntoView?.({ block: "center" }));
              }}
              dials={<LeafDials password={password} moduleId={leafModule.id} name={leafModule.name} words={words} launched={launched} openKey={openDial} setOpenKey={setOpenDial} />}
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
      <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
        <FindADial words={words} onOpenTab={onOpenTab} />
      </aside>
      <div className="max-w-3xl">
        <Shelf words={words} state={shelf} hrefOf={moduleHref} onOpen={openModule} />
      </div>
    </div>
  );
}

/** The row of views and rooms, from this same chunk so the Greenhouse is one fetch. */
export { default as GreenhouseViews } from "./GreenhouseViews";
