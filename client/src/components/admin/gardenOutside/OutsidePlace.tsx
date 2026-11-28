/**
 * AN ADMIN PAGE FROM OUTSIDE /admin, DRAWN INSIDE ITS GARDEN PLACE (the Admin Garden, the outside pages).
 *
 * Loaded only by `inGarden` (client/src/lib/inGarden.tsx), for a person who may open Admin on a device that last
 * saw the village's garden dial on. It asks the dial again, and draws the page bare, exactly as today, when the
 * answer is now off or the person chose the old admin.
 *
 * WHAT IT DRAWS, the same pieces a tab's place draws on /admin (gardenMount/AdminGardenShell.tsx):
 *   - the band, with the way to the old admin dashboard
 *   - a way back to the grounds, the place's name and what it holds
 *   - the place's row of pages: its Admin tabs and its pages beside Admin, this one marked
 *   - the page itself, the same component with the same props. Its own site menus give way to the place's
 *     (gardenOutside.css); nothing inside its <main> is touched.
 *
 * THE VILLAGE BOARD is a story page. While the village does not serve it the place says so in one plain line and
 * offers the switches here, so the Stage never opens a not-found page.
 *
 * It decides nothing about access. A tab in the row opens Admin, which keeps its own gate, and every page keeps
 * its own route and its own refusal.
 */
import { useId, useState, type ComponentType } from "react";
import { Link, useLocation } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { Garden, GardenFrame, GARDEN_PLACES, SeeOldAdmin, StatusBand, usePlaceNames, type GardenPlaceKey } from "@/components/admin/garden";
import { useAuth } from "@/contexts/AuthContext";
import { useGameConfig } from "@/lib/gameApi";
import { storyPageShown } from "@/lib/brochure";
import { writeStored } from "@/lib/safeStorage";
import { useModules, moduleIsOn } from "@/modules/ModuleProvider";
import { tabModules } from "@/lib/adminNav";
import { useGardenDial } from "@/components/admin/gardenMount/useGardenDial";
import { TAB_TABLE } from "@/components/admin/gardenMount/tabTable";
import { groundOf } from "@/components/admin/gardenMount/groundTabs";
import { BrochureSwitch, PageSwitch, useBrochureSwitches } from "@/components/admin/pages/PageSwitches";
import { outsidePageAt, outsideRow, type OutsidePage } from "@shared/gardenOutsidePages";
import { KEPT_OLD_ADMIN } from "@/lib/inGarden";
import "./gardenOutside.css";

export interface OutsidePlaceProps {
  page: ComponentType<object>;
  pageProps: object;
}

export default function OutsidePlace({ page: Page, pageProps }: OutsidePlaceProps) {
  const { user, token } = useAuth();
  const dial = useGardenDial(token);
  const [location] = useLocation();
  const [old, setOld] = useState(false);
  const at = outsidePageAt(location);
  // The answer is now off, the person chose the old admin, or the address is no outside page: today's page.
  if (!dial || old || !at) return <Page {...pageProps} />;
  const ground = groundOf(at.place);
  return (
    <Garden personKey={String(user?.id ?? "")}>
      <Placed
        ground={ground}
        here={at.page}
        token={token ?? ""}
        onOld={() => {
          writeStored("local", KEPT_OLD_ADMIN, "1");
          setOld(true);
        }}
      >
        <Page {...pageProps} />
      </Placed>
    </Garden>
  );
}

interface PlacedProps {
  ground: GardenPlaceKey;
  here: OutsidePage;
  token: string;
  onOld: () => void;
  children: React.ReactNode;
}

/** One entry of a place's row: an Admin tab or a page beside Admin. */
interface RowEntry {
  key: string;
  label: string;
  href: string;
}

function Placed({ ground, here, token, onOld, children }: PlacedProps) {
  const { t, i18n } = useLingui();
  const names = usePlaceNames();
  const config = useGameConfig();
  const modules = useModules();
  const nameId = useId();
  const placeName = names.nameOf(ground);

  // The place's Admin tabs, as the tab table places them, without a tab whose module this village does not run.
  const tabs: RowEntry[] = TAB_TABLE.filter((tab) => !tab.sameAs && groundOf(tab.place) === ground)
    .filter((tab) => {
      const ids = tabModules(tab.key);
      return ids.length === 0 || !modules.loaded || ids.some((id) => moduleIsOn(modules, id));
    })
    .map((tab) => ({ key: `tab:${tab.key}`, label: tab.name, href: `/admin?tab=${encodeURIComponent(tab.key)}` }));
  const pages: RowEntry[] = outsideRow(ground)
    .filter((p) => !p.module || !modules.loaded || moduleIsOn(modules, p.module))
    .map((p) => ({ key: `page:${p.path}`, label: p.label, href: p.href! }));
  const row = [...pages, ...tabs];

  const unserved = !!here.brochure && !!config && !(config.brochurePages === true && storyPageShown(config, here.brochure));

  const band = (
    <StatusBand
      label={config?.project?.name || t({ message: "Admin", context: "admin garden, the band when the village has no name" })}
      exit={<SeeOldAdmin onPress={onOld} />}
    />
  );

  return (
    <div className="min-h-screen" data-admin-garden="" data-garden-outside="">
      <GardenFrame band={band}>
        <section aria-labelledby={`${nameId}-name`} className="flex flex-col gap-4 p-4 sm:p-6" data-garden-place={ground}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href="/admin" className="inline-flex min-h-[44px] items-center rounded-lg border border-border px-3 text-sm font-medium text-foreground" data-garden-home-door="">
              <Trans context="admin garden, back to home">The grounds</Trans>
            </Link>
            <div className="min-w-0">
              <h2 id={`${nameId}-name`} className="font-display text-2xl leading-tight text-foreground">{placeName}</h2>
              <p className="text-sm text-muted-foreground">{i18n._(GARDEN_PLACES[ground].holds)}</p>
            </div>
          </div>
          {row.length > 0 && (
            <nav aria-label={t({ message: `Pages in ${placeName}`, context: "admin garden, a place's pages" })} className="flex flex-wrap gap-2">
              {row.map((entry) => {
                const current = entry.key === `page:${here.path}`;
                return (
                  <Link
                    key={entry.key}
                    href={entry.href}
                    aria-current={current ? "page" : undefined}
                    data-garden-row={entry.key}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm font-medium ${current ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`}
                  >
                    {entry.label}
                  </Link>
                );
              })}
            </nav>
          )}
          <div className="rounded-2xl" data-garden-pages="" data-garden-outside-page="">
            {unserved ? <BoardOff token={token} path={here.brochure!} /> : children}
          </div>
        </section>
      </GardenFrame>
    </div>
  );
}

/** The Village board while the village's story pages do not serve it: one plain line, and the switches. */
function BoardOff({ token, path }: { token: string; path: string }) {
  const switches = useBrochureSwitches(token);
  const served = !!switches.state && switches.state.enabled && !switches.state.hidden.includes(path);
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-6" data-garden-board-off="">
      <p className="text-base text-foreground">
        <Trans context="admin garden, the Stage while the story pages are off">The Village board is a story page, and your story pages are hidden. Show them to open the board here.</Trans>
      </p>
      <BrochureSwitch switches={switches} />
      <PageSwitch path={path} switches={switches} />
      {served && (
        <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-[44px] w-fit items-center rounded-lg border border-notice px-3 text-sm font-medium text-foreground">
          <Trans context="admin garden, open the board once its page is served">Open the Village board</Trans>
        </button>
      )}
    </div>
  );
}
