/**
 * THE VILLAGE'S OWN CAMPAIGN at /crowdpool/:slug (crowdpool program, lane MEMBER, MEMBER-1).
 *
 * A co-founder reads the ask, the public tallies, the lots and the cash line, and opens the offer builder. The page
 * stands behind the village's visitor gate like every page inside (R29 item 6: "No keep the visitor gate");
 * strangers read the ask on the hub, through the share switch, and the hub's join button opens this page.
 *
 * Opening crowdpooling shows the co-founder notice first (R28, R29 item 8); the same words stay on the page, and the
 * investor door is the same size as the co-founder door everywhere it appears.
 *
 * The village's campaigns read from the hub (the bridge) stay at /campaigns and /campaign/:slug, untouched.
 */
import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import LoadFailed from "@/components/LoadFailed";
import ModuleGate from "@/components/modules/ModuleGate";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { CHIP_SOFT, EYEBROW, H1, HINT, LEDE, LINK, LINK_DOOR, NOTE, QUIET, WORLD } from "@/components/journey/look";
import { crowdpoolApi, type CampaignRead } from "@/components/crowdpool/api";
import { CofounderGate, CofounderLine } from "@/components/crowdpool/Cofounder";
import { AgreementFold } from "@/components/crowdpool/AgreementFold";
import NamedOffers from "@/components/crowdpool/NamedOffers";
import { TestBanner } from "@/components/crowdpool/TestBanner";
import { AskPanel, CashLine, LotTable, NeedsList, TallyPanel } from "@/components/crowdpool/CampaignPieces";
import { campaignStatusWord } from "@/components/crowdpool/words";
import { villageMoment, zonePlace } from "@/components/crowdpool/format";

/**
 * The reader's own live offer here, if any (ENGINE's /mine), so they can find it again (research REC-19). Drawn inside
 * the gate, so the read is made only for a reader the gate has let in: one nobody is signed in as never asks for it.
 */
function MyOffer({ slug }: { slug: string }) {
  const { t } = useLingui();
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    crowdpoolApi
      .mine(slug)
      .then((list) => {
        const own = list.find((r) => r.ok && !["withdrawn", "declined", "lapsed"].includes(r.data.state));
        if (live && own && own.ok) setMine(own.data.id);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug]);
  if (!mine) return null;
  return (
    <p className={`${QUIET} ${NOTE}`} data-my-offer="">
      {t({ message: "You have an offer in this campaign.", context: "crowdpool campaign: the visitor's own offer" })}{" "}
      <Link href={`/crowdpool/offer/${encodeURIComponent(mine)}`} className={LINK}>
        {t({ message: "See where it stands", context: "crowdpool builder: link to the status page" })}
      </Link>
    </p>
  );
}

export default function CrowdpoolVillage() {
  const { t, i18n } = useLingui();
  const [, params] = useRoute("/crowdpool/:slug");
  const slug = params?.slug ?? "";
  const modules = useModules();
  const crowdpool = useModule("crowdpool");
  const [read, setRead] = useState<CampaignRead | null>(null);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!crowdpool || !slug) return;
    let live = true;
    setFailed(null);
    crowdpoolApi
      .campaign(slug)
      .then((r) => {
        if (!live) return;
        if (r.ok) setRead(r.data);
        else setFailed(r.status === 404 ? "missing" : "error");
      })
      .catch(() => live && setFailed("error"));
    return () => {
      live = false;
    };
  }, [crowdpool?.id, slug, attempt]);

  if (modules.loaded && !crowdpool) return <ModuleGate moduleId="crowdpool" name="Crowdpool" />;

  return (
    <Layout>
      <div className={WORLD}>
        <div className="container flex max-w-3xl flex-col gap-6 py-8 sm:py-12">
          {read && <TestBanner test={read.campaign.test} />}
          <Link href="/crowdpool" className={`${LINK_DOOR} gap-2 self-start`}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t({ message: "All campaigns", context: "crowdpool campaign: back to the list" })}
          </Link>

          {read === null && failed === null && (
            <div className="flex flex-col items-center gap-2 py-12">
              <BreathingLoader label={t({ message: "Reading the campaign", context: "crowdpool campaign: loading" })} size={48} />
            </div>
          )}
          {failed === "error" && <LoadFailed onRetry={() => setAttempt((n) => n + 1)} />}
          {failed === "missing" && (
            <p className={NOTE} data-campaign-missing="">
              {t({ message: "We could not find this campaign. It may have closed, or the link may be wrong.", context: "crowdpool campaign: not found" })}
            </p>
          )}

          {read && (
            <CofounderGate slug={read.campaign.slug} disclaimer={read.campaign.disclaimer} above={<NamedOffers read={read} confirmedOnly />} pageHeading>
              <header className="flex flex-col gap-3">
                <p className={EYEBROW}>{t({ message: "Crowdpooling", context: "crowdpool campaign: eyebrow" })}</p>
                <h1 className={H1}>{read.campaign.title}</h1>
                <span className={`${CHIP_SOFT} self-start`} data-campaign-status={read.campaign.status}>
                  {campaignStatusWord(i18n, read.campaign.status)}
                </span>
              </header>

              <MyOffer slug={read.campaign.slug} />
              {/* REC-17: the offers others made that name the reader, with their own part and its yes. Nothing when none.
                  K66: while the gate stands, the confirmed ones are above it instead, so none is drawn twice. */}
              <NamedOffers read={read} />
              {/* The ask first on a phone's first screen (research REC-04); the co-founder line right under it, and in the pop-up. */}
              <AskPanel read={read} href={`/crowdpool/${encodeURIComponent(read.campaign.slug)}/offer`} />
              <CofounderLine text={read.campaign.disclaimer.text} investorUrl={read.campaign.disclaimer.investorUrl} />
              {/* The agreement a confirmation accepts, to read before anything is sent. */}
              <AgreementFold slug={read.campaign.slug} />
              {read.campaign.story && <p className={LEDE}>{read.campaign.story}</p>}
              <CashLine settings={read.settings} cash={read.cash} />
              <TallyPanel read={read} />
              <LotTable read={read} />
              <NeedsList needs={read.needs} basis={read.cash.basis} currency={read.settings.currency} />

              {read.campaign.lastUpdateAt && (
                <p className={HINT} data-last-update="">
                  {t({ message: `Last update from the stewards: ${villageMoment(read.campaign.lastUpdateAt, read.campaign.timezone) ?? ""}, ${zonePlace(read.campaign.timezone)} time.`, context: "crowdpool campaign: when the stewards last posted an update, research REC-37" })}
                </p>
              )}
            </CofounderGate>
          )}
        </div>
      </div>
    </Layout>
  );
}
