/**
 * The crowdpool list at /campaigns (lane CP): one card per linked campaign,
 * each wearing its own small gold ring. One village, several raisings. The
 * cards read from the game server's proxy cache; a campaign the hub has
 * stopped answering for shows its snapshot with the age named, and one that
 * has never synced says so plainly.
 */
import Layout from "@/components/Layout";
import LoadFailed from "@/components/LoadFailed";
import ModuleGate from "@/components/modules/ModuleGate";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { authToken, useGameConfig } from "@/lib/gameApi";
import { ExampleChip } from "@/components/ExamplesBanner";
import { MushroomNetwork } from "@/components/sacred/living";
import InfoTip from "@/components/InfoTip";
import { CrowdpoolStyles, MiniRing, phaseLabel, pledgedIsFloor, pooledLine, timeAgo } from "@/components/crowdpool/PoolPieces";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { useLingui, Trans } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import ComingSoonPanel from "@/components/ComingSoonPanel";
import { H1, LEDE, NOTE, WORLD } from "@/components/journey/look";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

interface CampaignCard {
  key: string;
  slug?: string;
  title?: string;
  projectName?: string | null;
  status?: string;
  currency?: string;
  totalValue?: number;
  pledgedTotal?: number;
  percentPledged?: number;
  percentDelivered?: number;
  daysRemaining?: number | null;
  contributorsCount?: number;
  imageUrl?: string | null;
  /**
   * The hub's seeded-campaign flag. `/api/crowdpool/campaigns` has served it
   * since the module shipped and this card neither typed it nor showed it, so
   * a demo raising's ring and backer count read as this village's own.
   */
  isDemo?: boolean;
  /**
   * The hub contract this card's numbers were read under. Below 2, or absent,
   * the pledged figure is a floor and the card says so (`pledgedIsFloor`).
   */
  hubContract?: { crowdpool?: number };
  reachable: boolean;
  stale?: boolean;
  lastSyncAt?: string | null;
}

export default function Crowdpool() {
  const { t } = useLingui();
  const modules = useModules();
  const crowdpool = useModule("crowdpool");
  const [cards, setCards] = useState<CampaignCard[] | null>(null);
  // A failed read is said as one (whole-app QA, 25 Nov 2026): it used to leave this page empty, blank or loading.
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => { setLoadFailed(false); setAttempt((n) => n + 1); };
  // A campaign that names no currency is shown in the village's own (readiness R154).
  const villageCurrency = String(useGameConfig()?.project?.fiatCurrency ?? "");
  const crowdpoolTip = t({ message: "A crowdpool gathers pledges of money, goods, tools and hands for one build. Nothing moves through this page; every claim finishes on the hub's own page.", context: "crowdpool page, what the word crowdpool means" });

  useEffect(() => {
    if (!crowdpool) return;
    let live = true;
    fetch("/api/crowdpool/campaigns", { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (live) setCards(d?.campaigns ?? []); })
      .catch(() => { if (live) setLoadFailed(true); });
    return () => { live = false; };
  }, [crowdpool?.id, attempt]);

  if (modules.loaded && !crowdpool) return <ModuleGate moduleId="crowdpool" name="Crowdpool" />;

  return (
    <Layout>
      <CrowdpoolStyles />
      {/* The night world (public launch QA, 24 Nov 2026): the sheet's look, same words. The rings were already night boards. */}
      <div className={WORLD}>
      <section className="py-8 md:py-12">
        <div className="container max-w-3xl text-center">
          <h1 className={`${H1} mb-3`}><Trans context="Crowdpool, h1">Crowd pooling</Trans></h1>
          {/* R47: the Trail line leads and the tooltip defines the word. The
              ring line is the Lore, last and quiet. */}
          <p className={`${LEDE} mx-auto`}>
            <Trans context="Crowdpool, lede">Open a ring to see what its <InfoTip tip={crowdpoolTip}>crowdpool</InfoTip> still needs.</Trans>
          </p>
          <p className={`${NOTE} mt-2 text-sm italic`}>
            <Trans context="Crowdpool, p">Each ring fills as the pool does, and the pool becomes walls.
          </Trans></p>
        </div>
      </section>
      <section className="pb-16 pt-2">
        <div className="container max-w-3xl space-y-4">
          {cards === null && loadFailed && <LoadFailed onRetry={retry} />}
          {cards === null && !loadFailed && (
            <div className="cp-board p-8 flex flex-col items-center gap-2">
              <BreathingLoader label={t({ message: "Reading the ledger", context: "Crowdpool, label" })} size={48} />
              <p className="cp-smallcaps text-sm"><Trans context="Crowdpool, p">Reading the ledger…</Trans></p>
            </div>
          )}
          {cards !== null && cards.length === 0 && (
            <div className="text-left">
              <ComingSoonPanel
                title={t({ message: "Crowd pooling", context: "coming soon: the crowdpool page" })}
                body={t({ message: "When the village opens its first raising, its ring appears here, and you can see what it still needs and add to it.", context: "coming soon: the crowdpool page" })}
              />
            </div>
          )}
          {(cards ?? []).map((c) =>
            c.reachable ? (
              <Link
                key={c.key}
                href={`/campaign/${encodeURIComponent(c.slug ?? c.key)}`}
                className="cp-board block p-5 hover:opacity-95 transition-opacity"
              >
                <div className="flex items-center gap-5">
                  <MiniRing percent={c.percentPledged ?? 0} floor={pledgedIsFloor(c.hubContract)} />
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-xl font-bold" style={{ color: "#f3e6c8" }}>
                      {c.title}
                      {c.isDemo && <ExampleChip className="ml-2 align-middle" />}
                    </h2>
                    <p className="text-xs mt-0.5 cp-smallcaps">{phaseLabel(c.status ?? "active", c.percentPledged ?? 0)}</p>
                    <p className="text-sm mt-1.5" style={{ color: "#e4d3ae" }}>
                      {/* The floor qualifier lives in `pooledLine` so this card
                          and the campaign page cannot drift apart on it. */}
                      {typeof c.daysRemaining === "number" && c.daysRemaining > 0
                        ? t({ message: `${pooledLine(c.pledgedTotal ?? 0, c.totalValue ?? 0, c.currency || villageCurrency, pledgedIsFloor(c.hubContract))} pooled, ${plural(c.daysRemaining, { one: "# day", other: "# days" })} left`, context: "crowdpool page, a campaign card, how much is pooled and the days left" })
                        : t({ message: `${pooledLine(c.pledgedTotal ?? 0, c.totalValue ?? 0, c.currency || villageCurrency, pledgedIsFloor(c.hubContract))} pooled`, context: "crowdpool page, a campaign card, how much is pooled" })}
                    </p>
                    <p className="text-xs mt-1 inline-flex items-center gap-1.5" style={{ color: "#c9a25e" }}>
                      <MushroomNetwork className="w-3.5 h-3.5" />
                      {(c.contributorsCount ?? 0) === 1 ? "1 backer" : `${c.contributorsCount ?? 0} backers`}
                      {c.stale ? ` · numbers from ${timeAgo(c.lastSyncAt ?? null)}` : ""}
                    </p>
                  </div>
                </div>
              </Link>
            ) : (
              <div key={c.key} className="cp-board p-5">
                <p className="cp-smallcaps text-sm mb-1">{c.key}</p>
                <p className="text-sm" style={{ color: "#e4d3ae" }}>
                  <Trans context="Crowdpool, p">This raising didn't load. Reload to try again.
                </Trans></p>
              </div>
            ),
          )}
        </div>
      </section>
      </div>
    </Layout>
  );
}
