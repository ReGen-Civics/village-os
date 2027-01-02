/**
 * THE GREENHOUSE, the garden's place for every game control (design GREENHOUSE.md). The body of the place's own views
 * (panel.tsx hands it to the shell):
 *
 *   ?place=greenhouse&view=shelf               what the village runs, in four rows, with the count line and the Next card
 *   ?place=greenhouse&view=shelf&module=<id>   one module's leaf: its switch, what each rung changes, needs, dials, history, doors
 *   ?place=greenhouse&view=dials               every dial in one list; `&variable=<key>` opens that dial's card
 *
 * The old addresses (`?tab=modules`, `?tab=variables`, with their words) land here in the garden through the shell's own
 * `serves` (place.ts). With the village's garden dial off this file is never fetched, and they draw today's pages.
 */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import SaveBar from "@/components/SaveBar";
import { navGroups } from "@/components/admin/adminNavGroups";
import { TAB_TABLE } from "@/components/admin/gardenMount/tabTable";
import { EYEBROW } from "@/components/journey/look";
import { KitTextBox } from "@/components/kit/textBox";
import { useNarrow } from "./useNarrow";
import { GreenhouseFrame } from "./frame";
// Edit words' list, in its own lazy chunk: this file only mounts it (docs/EDIT_WORDS_SPEC.md 2.4).
const WordsWaiting = lazy(() => import("@/components/words/WordsWaiting"));
import ChangesView from "./ChangesView";
import SeasonView from "./SeasonView";
import Shelf, { useShelfModules } from "./Shelf";
import ModuleLeaf from "./ModuleLeaf";
import DialsView, { DialCards, useDials } from "./DialsView";
import { dialAnchor } from "./DialCard";
import { goTab, goView, paramOf, useGreenhouseSearch, viewSearch } from "./greenhouseNav";
import { useGreenhouseWords, type GreenhouseWords } from "./greenhouseWords";

export interface GreenhousePlaceProps {
  /** The view the shell opened. */
  view: string;
  /** Admin's session token, for the admin reads and writes it already makes. */
  token: string;
  onOpenTab: (tab: string) => void;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
}

/** A module's leaf, by an address that can be shared. */
const moduleHref = (id: string) => `/admin${viewSearch("module", { module: id })}`;

/**
 * The shelf's rail (RELEASE-1's `Rail`): Find a dial. Typing opens the Dials view with the words, and the cursor
 * carries on there.
 */
export function FindADial({ words, onOpenView }: { words: GreenhouseWords; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const narrow = useNarrow();
  return (
    <div className="gh-rail-sticky flex flex-col gap-1">
      <label htmlFor="gh-find-rail" className="text-sm font-semibold text-foreground">{words.dials.find}</label>
      {/* PASS-2: becomes the shared growing text box with voice (KitTextBox already; the swap is the kit's one file) */}
      <KitTextBox
        id="gh-find-rail"
        rows={1}
        placeholder={narrow ? words.dials.placeholderNarrow : words.dials.placeholder}
        autoComplete="off"
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        onChange={(e) => {
          const q = e.target.value;
          if (q.trim()) goView(onOpenView, "dials", { q });
        }}
      />
    </div>
  );
}

/** A module's own dials on its leaf: the same cards and the same save as the one list. */
function LeafDials({ password, moduleId, name, words, launched, openKey, setOpenKey }: { password: string; moduleId: string; name: string; words: GreenhouseWords; launched: boolean | null; openKey: string | null; setOpenKey: (k: string | null) => void }) {
  const state = useDials(password);
  const list = state.dials.filter((d) => d.modules?.includes(moduleId));
  // A link to one of its dials (`&setting=<key>`): opened and brought into view once, when the dials are drawn.
  const asked = paramOf(useGreenhouseSearch(), "setting");
  const landed = useRef<string | null>(null);
  const there = !!asked && list.some((d) => d.key === asked);
  useEffect(() => {
    if (!there || landed.current === asked) return;
    landed.current = asked;
    setOpenKey(asked);
    requestAnimationFrame(() => document.getElementById(dialAnchor(asked!))?.scrollIntoView?.({ block: "center" }));
  }, [there, asked, setOpenKey]);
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

export default function GreenhousePlace({ view, token: password, onOpenTab: openTabRaw, onOpenView }: GreenhousePlaceProps) {
  // Every page the person may open, as the menu holds them (unfiltered: a room whose module is off still says so on
  // its own page, and the leaf shows a module's rooms only while the module is on).
  const tabs = TAB_TABLE;
  const groups = navGroups(true);
  const onOpenTab = (tab: string) => goTab(openTabRaw, tab);
  const words = useGreenhouseWords();
  const search = useGreenhouseSearch();
  const shelf = useShelfModules();
  const [openDial, setOpenDial] = useState<string | null>(null);
  const launched = shelf.modules ? shelf.viewer.launched : null;

  if (view === "changes") {
    return (
      <GreenhouseFrame>
        <ChangesView token={password} onOpenView={onOpenView} />
      </GreenhouseFrame>
    );
  }

  if (view === "words") {
    return (
      <GreenhouseFrame>
        <Suspense fallback={null}>
          <WordsWaiting variant="view" />
        </Suspense>
      </GreenhouseFrame>
    );
  }

  if (view === "seasons") {
    return (
      <GreenhouseFrame>
        <SeasonView token={password} onOpenTab={onOpenTab} />
      </GreenhouseFrame>
    );
  }

  if (view === "dials") {
    return (
      <GreenhouseFrame>
        <div data-greenhouse="dials">
          <DialsView password={password} words={words} launched={launched} onOpenView={onOpenView} />
        </div>
      </GreenhouseFrame>
    );
  }

  const moduleId = paramOf(search, "module");
  const openModule = (id: string) => goView(onOpenView, "module", { module: id });
  const leafModule = moduleId ? shelf.modules?.find((m) => m.id === moduleId) : undefined;
  const backToShelf = () => goView(onOpenView, "shelf");

  if (moduleId) {
    const names = (
      <nav aria-label={words.shelf.shelfList} className="gh-rail-sticky hidden lg:block">
        <button type="button" onClick={backToShelf} className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-notice underline underline-offset-2">
          {words.leaf.back}
        </button>
        <ul className="flex max-h-[80vh] flex-col gap-1 overflow-y-auto">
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
    );
    return (
      <GreenhouseFrame rail={names}>
        <div data-greenhouse="leaf" className="flex max-w-3xl flex-col gap-4">
          <button type="button" onClick={backToShelf} className="inline-flex min-h-[44px] items-center self-start text-sm font-medium text-notice underline underline-offset-2 lg:hidden">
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
      </GreenhouseFrame>
    );
  }

  return (
    <GreenhouseFrame rail={<FindADial words={words} onOpenView={onOpenView} />}>
      <div data-greenhouse="shelf" className="max-w-3xl">
        <Shelf words={words} state={shelf} hrefOf={moduleHref} onOpen={openModule} />
      </div>
    </GreenhouseFrame>
  );
}

