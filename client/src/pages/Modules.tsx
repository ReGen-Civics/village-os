/**
 * The Module Library (L1): the platform's own "what a village can be" page.
 *
 * Five shelves, a card per module with art, promise and state, and the last
 * card on the last shelf is the builders' invitation: build one, get paid in
 * $ReGen. Copy arrives rendered from the server (`/api/modules/catalog`), so
 * this page holds layout and no sentences that check-voice cannot see in
 * shared/.
 *
 * State keys are viewer-scoped by the server: signed-in members see "On in
 * this village", stewards also see "Preview" and "Not on yet", and an
 * anonymous reader sees neither, so what a village is trying out never leaks.
 *
 * ONE PAGE (Rye, 2026-10-09). The admin Module Library tab is retired into
 * this page and each module's own page. What moved here: the filters (state,
 * tier, domain, price, search) and the steward's state pills. Two things are
 * new: starter sets, and the founder's planning basket before launch. How
 * this reader sees the page is the catalog's `viewer`, decided by the server,
 * never `user.role`.
 */
import InfoTip from "@/components/InfoTip";
import { Trans, useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import { H1, LINK, WORLD } from "@/components/journey/look";
import ModuleCard from "@/components/modules/ModuleCard";
import ModuleShelf from "@/components/modules/ModuleShelf";
import PoolStatement from "@/components/modules/PoolStatement";
import BuilderJourney, { BUILDER_JOURNEY_ID } from "@/components/modules/BuilderJourney";
import PlanBasketPanel from "@/components/modules/PlanBasketPanel";
import StarterSets from "@/components/modules/StarterSets";
import { useAdminModules, useCatalog, viewerOf } from "@/components/modules/catalog";
import { filterChoices, filterShelf, isFiltered, NO_FILTERS, type ShelfFilters } from "@/components/modules/shelfFilter";
import { TIER_PILL } from "@shared/moduleCatalog";
import type { ModuleTier } from "@shared/modules";
import { useCatalyst } from "@/lib/gameApi";
import { TendingHands } from "@/components/sacred/living";
import { useMemo, useState } from "react";
import MicInput from "@/components/form/MicInput";

function BuilderCard({ guideUrl, poolUrl }: { guideUrl: string; poolUrl: string }) {
  const { t } = useLingui();
  return (
    <div className="rounded-xl border border-dashed border-notice/50 bg-notice/10 p-4 flex flex-col min-w-0 break-words">
      <div className="flex items-center gap-2 mb-2">
        <TendingHands className="w-5 h-5 text-notice" aria-hidden="true" />
        <h3 className="font-semibold text-foreground">
          <Trans context="module library, builder card heading, before the token name">Build one, get paid in</Trans>{" "}
          <InfoTip tip={t({ message: "$ReGen is the network's own token. The builders' pool pays module builders in it, each lunar cycle, sized by how many members open their module.", context: "module library, builder card, tip on the token name" })}><Trans context="Modules, InfoTip">$ReGen</Trans></InfoTip>
        </h3>
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">
        <Trans context="Modules, p">Anyone can build a module for this platform. Every free module earns a share of the
        builders' pool each lunar cycle, sized by how many members open it. Nothing has been paid out
        yet.
      </Trans></p>
      <div className="mt-3 flex flex-col gap-1.5">
        <a
          href={guideUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`${LINK} text-sm min-h-[44px] inline-flex items-center`}
        >
          <Trans context="Modules, a">Read the builder guide ↗
        </Trans></a>
        <a
          href={poolUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`${LINK} text-sm min-h-[44px] inline-flex items-center`}
        >
          <Trans context="Modules, a">See the builders' pool ↗
        </Trans></a>
        <a
          href={`#${BUILDER_JOURNEY_ID}`}
          className={`${LINK} text-sm min-h-[44px] inline-flex items-center`}
        >
          <Trans context="module library, builder card link to the builder section">The five steps, and what to hand your agent ↓</Trans>
        </a>
      </div>
    </div>
  );
}

/*
 * 16px text and a 44px target on a phone, so Safari does not zoom on focus and
 * a thumb does not miss; two filters per row within thumb reach.
 */
const SELECT =
  "text-base min-h-[44px] flex-1 min-w-[45%] sm:flex-none sm:min-w-0 sm:text-sm border border-border rounded-lg px-2.5 py-1.5 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40";

export function ShelfToolbar({
  f,
  set,
  choices,
  showState,
  count,
  total,
}: {
  f: ShelfFilters;
  set: (next: Partial<ShelfFilters>) => void;
  choices: ReturnType<typeof filterChoices>;
  showState: boolean;
  count: number;
  total: number;
}) {
  const { t } = useLingui();
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      <MicInput
        type="search"
        value={f.query}
        onChange={(e) => set({ query: e.target.value })}
        placeholder={t({ message: "Search the library", context: "Modules, placeholder" })}
        aria-label={t({ message: "Search the library", context: "Modules, aria-label" })}
        className="w-full sm:flex-1 sm:w-auto sm:min-w-[200px] px-3 py-2 text-base min-h-[44px] border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
      />
      {showState && (
        <select value={f.state} onChange={(e) => set({ state: e.target.value as ShelfFilters["state"] })} className={SELECT} aria-label={t({ message: "Show", context: "Modules, aria-label" })}>
          <option value="all">{t({ message: "Every module", context: "module library, shelf filter, state menu" })}</option>
          <option value="on">{t({ message: "On here", context: "module library, shelf filter, state menu" })}</option>
          <option value="off">{t({ message: "Not on yet", context: "module library, shelf filter, state menu" })}</option>
        </select>
      )}
      {choices.tiers.length > 1 && (
        <select value={f.tier} onChange={(e) => set({ tier: e.target.value })} className={SELECT} aria-label={t({ message: "Filter by tier", context: "Modules, aria-label" })}>
          <option value="all">{t({ message: "Any tier", context: "module library, shelf filter, tier menu" })}</option>
          {choices.tiers.map((tierId) => (
            <option key={tierId} value={tierId}>{TIER_PILL[tierId as ModuleTier] ?? tierId}</option>
          ))}
        </select>
      )}
      {choices.domains.length > 1 && (
        <select value={f.domain} onChange={(e) => set({ domain: e.target.value })} className={SELECT} aria-label={t({ message: "Filter by domain", context: "Modules, aria-label" })}>
          <option value="all">{t({ message: "Any domain", context: "module library, shelf filter, domain menu" })}</option>
          {choices.domains.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      )}
      {choices.prices.length > 1 && (
        <select value={f.price} onChange={(e) => set({ price: e.target.value as ShelfFilters["price"] })} className={SELECT} aria-label={t({ message: "Filter by price", context: "Modules, aria-label" })}>
          <option value="all">{t({ message: "Any price", context: "module library, shelf filter, price menu" })}</option>
          <option value="free">{t({ message: "No extra charge", context: "module library, shelf filter, price menu" })}</option>
          <option value="paid">{t({ message: "Paid", context: "module library, shelf filter, price menu" })}</option>
        </select>
      )}
      {isFiltered(f) && (
        <>
          <span className="text-sm text-muted-foreground"><Trans context="Modules, span">{count} of {total}</Trans></span>
          <button onClick={() => set(NO_FILTERS)} className={`${LINK} text-sm min-h-[44px] px-2`}>
            <Trans context="Modules, button">Clear
          </Trans></button>
        </>
      )}
    </div>
  );
}

/**
 * THE LIBRARY'S BODY, without the site's Layout around it. The page below draws it inside the Layout, as it always
 * has. The garden's Greenhouse (components/admin/greenhouse) draws the same body inside Admin's frame, so a steward in
 * the garden reads the shelf without leaving it. Nothing in it changed in the split.
 */
export function ModuleLibraryBody() {
  const { t } = useLingui();
  const catalyst = useCatalyst();
  const catalystName = catalyst.aNameCap;
  const connectedPill = TIER_PILL.connected;
  const managedPill = TIER_PILL.managed;
  const { data, failed } = useCatalog();
  const viewer = viewerOf(data);
  const steward = viewer.mode === "steward";
  const { all: adminRows } = useAdminModules(steward && !viewer.launched);
  const [f, setF] = useState<ShelfFilters>(NO_FILTERS);
  const set = (next: Partial<ShelfFilters>) => setF((cur) => ({ ...cur, ...next }));
  const modules = useMemo(() => data?.modules ?? [], [data]);
  const visible = useMemo(() => filterShelf(modules, f), [modules, f]);
  const choices = useMemo(() => filterChoices(modules), [modules]);
  // The basket reads prices from the steward's full rows, and the catalog's
  // own lifecycle stays the one it plans from.
  const basketRows = useMemo(
    () => modules.map((m) => ({ ...(adminRows?.find((a: any) => a.id === m.id) ?? {}), ...m })),
    [modules, adminRows],
  );

  return (
      <div className={WORLD}>
      {/* Inherited by every heading, card and term below: a long word a village gives a shelf or a module wraps instead of widening the page. */}
      <div className="container max-w-5xl py-8 sm:py-12 [overflow-wrap:anywhere]">
        <header className="mb-6">
          <h1 className={H1}><Trans context="Modules, h1">Module Library</Trans></h1>
          {/* The cards themselves are single links, so the pill mechanics
              live up here where a tooltip trigger is legal HTML. */}
          {/* R49 (the founder's pick, 28 Nov 2026, docs/COPY_STYLE_KEY.md): what the page holds, then what to do
              there. The page is public, so a visitor and a member read it too, and neither can turn anything on. The
              first sentence is for every reader. The second is drawn only where the catalog says this reader may turn
              a module on with one press (`viewer.canSwitch`, the answer that also draws the page's own Turn on). */}
          <p className="text-muted-foreground mt-2 max-w-2xl leading-relaxed">
            <Trans context="module library lede: what the page holds">Every tool this platform has.</Trans>{" "}
            {viewer.canSwitch && (
              <>
                <Trans context="module library lede: said to a reader who can turn a module on">Turn on the ones your village wants.</Trans>{" "}
              </>
            )}
            {/* Rye, 28 Nov 2026: for a reader who can turn modules on, the lede is his two sentences and nothing after them. */}
            {!viewer.canSwitch && (
              <>
                <Trans context="module library lede: what a village does with the shelf">A village{" "}
                <InfoTip tip={t({ message: `Every module ships off. ${catalystName} turns one on for members or for everyone, and the four core modules are always there.`, context: "module library lede, tip on turns on" })}>turns on</InfoTip>{" "}
                what it needs and leaves the rest on the shelf, and every card{" "}
                <InfoTip tip={t({ message: `On a card, "${connectedPill}" means the module talks to a service that runs somewhere else, and "${managedPill}" means a vendor runs it for you. A card with neither pill runs entirely here.`, context: "module library lede, tip on the pills" })}>wears its pills</InfoTip>{" "}
                so you can read it at a glance.</Trans>
              </>
            )}
          </p>
          {steward && !viewer.launched && (
            <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
              <Trans context="Modules, p">Before launch you turn modules on yourself. Open a module to switch it, set it up, or add it to your plan.
            </Trans></p>
          )}
        </header>

        {/* Always-present polite region, same shape as Circles.tsx. */}
        <div role="status">
          {failed && (
            <p className="text-sm text-muted-foreground py-12 text-center">
              <Trans context="Modules, p">The library could not load just now. Try again in a moment.
            </Trans></p>
          )}
          {!data && !failed && <p className="text-sm text-muted-foreground py-12 text-center"><Trans context="Modules, p">Loading the shelves…</Trans></p>}
        </div>

        {data && (
          <>
            <PlanBasketPanel all={basketRows} viewer={viewer} />
            <StarterSets all={modules} viewer={viewer} />
            <ShelfToolbar
              f={f}
              set={set}
              choices={choices}
              showState={viewer.mode !== "visitor"}
              count={visible.length}
              total={modules.length}
            />
            {visible.length === 0 && (
              <p className="text-sm text-muted-foreground py-8 text-center">
                <Trans context="Modules, p">Nothing in the library matches that. Clear the filters to see all {modules.length}.
              </Trans></p>
            )}
            {data.groups.map((g, gi) => {
              const shelf = visible.filter((m) => m.group === g.id);
              const last = gi === data.groups.length - 1;
              // A module with a group the shelves do not know still deserves a
              // card; it rides the last shelf instead of vanishing.
              const strays = last ? visible.filter((m) => !data.groups.some((x) => x.id === m.group)) : [];
              const builder = last && !isFiltered(f);
              if (shelf.length + strays.length === 0 && !builder) return null;
              return (
                <ModuleShelf key={g.id} label={g.label} gloss={g.gloss}>
                  {[...shelf, ...strays].map((m) => (
                    <ModuleCard key={m.id} module={m} steward={steward} />
                  ))}
                  {builder && <BuilderCard guideUrl={data.builder.guideUrl} poolUrl={data.builder.poolUrl} />}
                </ModuleShelf>
              );
            })}
            {!isFiltered(f) && <BuilderJourney />}
            <PoolStatement />
          </>
        )}
      </div>
      </div>
  );
}

export default function Modules() {
  return (
    <Layout>
      {/* The night world (public launch QA, 24 Nov 2026): the sheet's look, same words. */}
      <ModuleLibraryBody />
    </Layout>
  );
}
