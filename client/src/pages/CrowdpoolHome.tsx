/**
 * THE VILLAGE'S CROWDPOOLING at /crowdpool (crowdpool program, lane MEMBER, MEMBER-9).
 *
 * Where the Portal's "Founding Seeder" and "A home here" reasons, and the /roles seeder tile, lead while the module
 * is on (Q25, R27; research REC-02). With one campaign it opens that campaign; with several it lists them; with none
 * it says so and points to the raisings read from the hub (the bridge at /campaigns), which stays as it was.
 */
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowRight } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import LoadFailed from "@/components/LoadFailed";
import ModuleGate from "@/components/modules/ModuleGate";
import BreathingLoader from "@/components/natural/BreathingLoader";
import ComingSoonPanel from "@/components/ComingSoonPanel";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { CHIP_SOFT, DOOR, EYEBROW, H1, LEDE, LINK, NOTE, WORLD } from "@/components/journey/look";
import { crowdpoolApi, type CampaignListItem } from "@/components/crowdpool/api";
import { campaignStatusWord } from "@/components/crowdpool/words";

export default function CrowdpoolHome() {
  const { t, i18n } = useLingui();
  const [, navigate] = useLocation();
  const modules = useModules();
  const crowdpool = useModule("crowdpool");
  const [list, setList] = useState<CampaignListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!crowdpool) return;
    let live = true;
    setFailed(false);
    crowdpoolApi
      .campaigns()
      .then((r) => {
        if (!live) return;
        if (!r.ok) return setFailed(true);
        const open = r.data.campaigns.filter((c) => c.status !== "closed");
        // One campaign taking offers: go straight to it, replacing this page in the history so Back still works.
        if (open.length === 1) navigate(`/crowdpool/${encodeURIComponent(open[0].slug)}`, { replace: true });
        else setList(r.data.campaigns);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [crowdpool?.id, attempt]);

  if (modules.loaded && !crowdpool) return <ModuleGate moduleId="crowdpool" name="Crowdpool" />;

  return (
    <Layout>
      <div className={WORLD}>
        <div className="container flex max-w-3xl flex-col gap-6 py-8 sm:py-12">
          <header className="flex flex-col gap-2">
            <p className={EYEBROW}>{t({ message: "Crowdpooling", context: "crowdpool campaign: eyebrow" })}</p>
            <h1 className={H1}>{t({ message: "Co-found the village", context: "crowdpool list: heading" })}</h1>
            <p className={LEDE}>{t({ message: "Each campaign pools what the village needs from the people who will build it: roles, cash, tools, land and know-how.", context: "crowdpool list: lede" })}</p>
          </header>
          {list === null && !failed && (
            <div className="flex flex-col items-center gap-2 py-12">
              <BreathingLoader label={t({ message: "Reading the campaigns", context: "crowdpool list: loading" })} size={48} />
            </div>
          )}
          {failed && <LoadFailed onRetry={() => setAttempt((n) => n + 1)} />}
          {list !== null && list.length === 0 && (
            <>
              <ComingSoonPanel
                title={t({ message: "No campaign is open yet", context: "crowdpool list: none open" })}
                body={t({ message: "When the village opens its crowdpooling, the campaign appears here and you can build your offer.", context: "crowdpool list: none open" })}
              />
              <p className={NOTE}>
                <Link href="/campaigns" className={LINK}>
                  {t({ message: "See the raisings the village shares from the hub", context: "crowdpool list: link to the bridge's campaigns" })}
                </Link>
              </p>
            </>
          )}
          {list !== null && list.length > 0 && (
            <ul className="grid gap-2" data-campaign-list="">
              {list.map((c) => (
                <li key={c.slug}>
                  <Link href={`/crowdpool/${encodeURIComponent(c.slug)}`} className={DOOR} data-campaign-link={c.slug}>
                    <span>
                      <span className="block">{c.title}</span>
                      <span className="text-sm font-normal text-muted-foreground">{campaignStatusWord(i18n, c.status)}</span>
                      {/* K46: a TEST campaign is marked where it is listed, so nobody takes it for a real one. */}
                      {c.test === true && (
                        <span className={`${CHIP_SOFT} ml-2`} data-campaign-test="">
                          {t({ message: "TEST", context: "crowdpool list: the mark beside a TEST campaign, K46" })}
                        </span>
                      )}
                    </span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Layout>
  );
}
