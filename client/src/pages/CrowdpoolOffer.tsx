/**
 * THE OFFER BUILDER at /crowdpool/:slug/offer (crowdpool program, lane MEMBER, MEMBER-2 to MEMBER-7).
 *
 * The page loads the campaign and its role library, finds the offer this browser was building (a pointer kept per
 * campaign, research REC-19), and saves every change as the person pauses, through the role proposals' own
 * `useAutosave` (one save at a time, a failed save says so and is sent again). Send flushes the last change, asks the
 * server to submit, and opens the offer's status page, which is the receipt (REC-25).
 *
 * The builder itself is `components/crowdpool/Builder.tsx`; this page only loads, saves and sends.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { canEditCore, publishableName, type OfferCheck, type RefusalCode } from "@shared/crowdpool";
import Layout from "@/components/Layout";
import LoadFailed from "@/components/LoadFailed";
import ModuleGate from "@/components/modules/ModuleGate";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAutosave, type SaveResult } from "@/components/roleProposal/useAutosave";
import { useSeason } from "@/lib/gameApi";
import { EYEBROW, H1, LEDE, LINK, LINK_DOOR, NOTE, WORLD } from "@/components/journey/look";
import { crowdpoolApi, type CampaignRead, type CrowdpoolRole, type OfferDraft, type RouteCode } from "@/components/crowdpool/api";
import { routeCodeOf, routeWordsFor } from "@/components/crowdpool/words";
import Builder from "@/components/crowdpool/Builder";
import { CofounderGate } from "@/components/crowdpool/Cofounder";
import { TestBanner } from "@/components/crowdpool/TestBanner";
import { ASKED_CATEGORY_PARAM, askedCategory, chooseCategory, draftPointerKey, emptyDraft, withConfirmations } from "@/components/crowdpool/offerDraft";

function readPointer(slug: string): string | null {
  try {
    return window.localStorage.getItem(draftPointerKey(slug));
  } catch {
    return null;
  }
}

function writePointer(slug: string, id: string | null) {
  try {
    if (id) window.localStorage.setItem(draftPointerKey(slug), id);
    else window.localStorage.removeItem(draftPointerKey(slug));
  } catch {
    /* private mode: the offer is still saved on the server, and its email link finds it */
  }
}

export default function CrowdpoolOffer() {
  const { t, i18n } = useLingui();
  const [, params] = useRoute("/crowdpool/:slug/offer");
  const slug = params?.slug ?? "";
  const [, navigate] = useLocation();
  const modules = useModules();
  const crowdpool = useModule("crowdpool");
  const season = useSeason();
  const [read, setRead] = useState<CampaignRead | null>(null);
  const [roles, setRoles] = useState<CrowdpoolRole[]>([]);
  const [draft, setDraft] = useState<OfferDraft | null>(null);
  const [sentAlready, setSentAlready] = useState<string | null>(null);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const [serverRefusals, setServerRefusals] = useState<RefusalCode[]>([]);
  const [serverRoute, setServerRoute] = useState<RouteCode | null>(null);
  const [serverField, setServerField] = useState<string | null>(null);
  const [serverCheck, setServerCheck] = useState<OfferCheck | null>(null);
  // K47: the campaign or the offer was removed while a press waited (ENGINE 6957d758). Nothing was written, there is
  // no offer to build any more, and the pointer to it goes.
  const [gone, setGone] = useState<GoneCode | null>(null);
  const idRef = useRef<string | null>(null);
  const draftRef = useRef<OfferDraft | null>(null);

  useEffect(() => {
    if (!crowdpool || !slug) return;
    let live = true;
    setFailed(null);
    (async () => {
      const [c, r] = await Promise.all([crowdpoolApi.campaign(slug), crowdpoolApi.roles(slug)]);
      if (!live) return;
      if (!c.ok) {
        setFailed(c.status === 404 ? "missing" : "error");
        return;
      }
      setRead(c.data);
      setRoles(r.ok ? r.data.roles : []);
      const pointer = readPointer(slug);
      let start = emptyDraft(c.data.settings);
      if (pointer) {
        const o = await crowdpoolApi.offer(pointer);
        if (!live) return;
        if (o.ok && canEditCore(o.data.offer.state)) {
          idRef.current = pointer;
          const { seatKind, holders, place, parts } = o.data.offer;
          start = { seatKind, holders, place, parts, ...o.data.draft };
        } else if (o.ok) {
          setSentAlready(pointer);
        } else if (o.status === 404) {
          writePointer(slug, null);
        }
      } else {
        // No pointer in this browser: the server knows the reader's own offers here (ENGINE's /mine).
        const own = (await crowdpoolApi.mine(slug)).find((r) => r.ok && canEditCore(r.data.state));
        if (!live) return;
        if (own && own.ok) {
          idRef.current = own.data.id;
          writePointer(slug, own.data.id);
          const { id: _id, state: _state, ...d } = own.data;
          start = d;
        }
      }
      draftRef.current = start;
      setDraft(start);
    })().catch(() => live && setFailed("error"));
    return () => {
      live = false;
    };
  }, [crowdpool?.id, slug, attempt]);

  /** K47: no offer to build any more; this browser forgets its pointer, so a return starts afresh. */
  const forget = useCallback(
    (code: GoneCode) => {
      idRef.current = null;
      writePointer(slug, null);
      setGone(code);
    },
    [slug],
  );

  const send = useCallback(async (): Promise<SaveResult> => {
    const d = draftRef.current;
    if (!d) return { ok: true };
    const r = idRef.current ? await crowdpoolApi.saveOffer(idRef.current, d) : await crowdpoolApi.createOffer(slug, d);
    if (!r.ok) {
      const code = routeCodeOf(r.refusal?.error);
      if (isGone(code)) {
        forget(code);
        return { ok: false, error: routeWordsFor(i18n, code) };
      }
      return { ok: false, error: code ? routeWordsFor(i18n, code, r.refusal?.field) : "" };
    }
    if (!idRef.current) {
      idRef.current = r.data.id;
      writePointer(slug, r.data.id);
    }
    setServerCheck(r.data.check);
    // What the people on the offer already hold is the server's snapshot (R25), and who has confirmed their address
    // is the server's word (K16): both taken back, never sent, no new save.
    const heldUnits = r.data.heldUnits;
    const before = draftRef.current;
    if (before) {
      let next = withConfirmations(before, r.data.holderVerified);
      if (JSON.stringify(before.heldUnits ?? []) !== JSON.stringify(heldUnits)) next = { ...next, heldUnits };
      if (next !== before) {
        draftRef.current = next;
        setDraft(next);
      }
    }
    return { ok: true };
  }, [slug, i18n, forget]);

  // One group: the whole offer is saved together. `useAutosave` keeps the role proposals' four groups; this page
  // borrows one of their names and sends the whole draft whichever it is.
  const autosave = useAutosave(send);

  // K16: the people named confirm from their own email, elsewhere; the person asks the server again here.
  const checkHolders = useCallback(async () => {
    if (!idRef.current) return;
    const r = await crowdpoolApi.offer(idRef.current).catch(() => null);
    const before = draftRef.current;
    if (!r?.ok || !before) return;
    const next = withConfirmations(before, r.data.draft.holderVerified ?? {});
    if (next !== before) {
      draftRef.current = next;
      setDraft(next);
    }
  }, []);

  const onChange = (d: OfferDraft) => {
    draftRef.current = d;
    setDraft(d);
    setServerRefusals([]);
    setServerRoute(null);
    setServerField(null);
    autosave.touch("settings");
  };

  const onSend = async () => {
    setSending(true);
    setServerRefusals([]);
    try {
      autosave.touch("settings");
      const saved = await autosave.flush();
      if (!saved || !idRef.current) return;
      const r = await crowdpoolApi.submitOffer(idRef.current);
      if (r.ok) {
        const d = draftRef.current;
        // The name tick is its own act on the server (R15): sent once the offer is, with the name to show.
        // The name as the contract's rule publishes it (v1.2.5); a name it refuses is not sent, and its field said why.
        const clean = d ? publishableName(d.displayName) : null;
        if (d && d.showName && clean) await crowdpoolApi.showName(r.data.id, true, clean);
        // The private link's token is handed back once: kept for this tab so the receipt can show it (REC-25).
        try {
          if (r.data.statusToken) window.sessionStorage.setItem(`crowdpool-status:${r.data.id}`, r.data.statusToken);
        } catch {
          /* the receipt email carries the link all the same */
        }
        navigate(`/crowdpool/offer/${encodeURIComponent(r.data.id)}?sent=1`);
        return;
      }
      const code = routeCodeOf(r.refusal?.error);
      if (isGone(code)) return forget(code);
      setServerRefusals(r.refusal?.codes ?? []);
      setServerRoute(code);
      setServerField(r.refusal?.field ?? null);
    } finally {
      setSending(false);
    }
  };

  if (modules.loaded && !crowdpool) return <ModuleGate moduleId="crowdpool" name="Crowdpool" />;

  return (
    <Layout>
      <div className={WORLD}>
        <div className="container flex max-w-3xl flex-col gap-6 py-8 sm:py-12">
          {read && <TestBanner test={read.campaign.test} />}
          <Link href={`/crowdpool/${encodeURIComponent(slug)}`} className={`${LINK_DOOR} gap-2 self-start`}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t({ message: "Back to the campaign", context: "crowdpool builder: back link" })}
          </Link>
          <header className="flex flex-col gap-2">
            <p className={EYEBROW}>{read?.campaign.title ?? t({ message: "Crowdpooling", context: "crowdpool campaign: eyebrow" })}</p>
            <h1 className={H1}>{t({ message: "Build your offer", context: "crowdpool builder: heading" })}</h1>
            <p className={LEDE}>
              {t({ message: "Start with your place, then the role you take, then anything else you bring. Your offer saves itself as you go.", context: "crowdpool builder: lede" })}
            </p>
          </header>

          {(read === null || draft === null) && failed === null && sentAlready === null && (
            <div className="flex flex-col items-center gap-2 py-12">
              <BreathingLoader label={t({ message: "Opening your offer", context: "crowdpool builder: loading" })} size={48} />
            </div>
          )}
          {failed === "error" && <LoadFailed onRetry={() => setAttempt((n) => n + 1)} />}
          {failed === "missing" && (
            <p className={NOTE}>{t({ message: "We could not find this campaign. It may have closed, or the link may be wrong.", context: "crowdpool campaign: not found" })}</p>
          )}
          {sentAlready && (
            <p className={NOTE} data-sent-already="">
              {t({ message: "You already have an offer in this campaign, and it can no longer be changed here.", context: "crowdpool builder: the offer moved past editing" })}{" "}
              <Link href={`/crowdpool/offer/${encodeURIComponent(sentAlready)}`} className={LINK}>
                {t({ message: "See where it stands", context: "crowdpool builder: link to the status page" })}
              </Link>
            </p>
          )}
          {gone && (
            <div className="flex flex-col gap-2" role="alert" data-offer-gone={gone}>
              <p className={NOTE}>{routeWordsFor(i18n, gone)}</p>
              {gone === "CAMPAIGN_GONE" ? (
                <Link href="/crowdpool" className={`${LINK_DOOR} self-start`} data-offer-gone-next="">
                  {t({ message: "See the campaigns", context: "crowdpool builder: after the campaign was removed, K47" })}
                </Link>
              ) : (
                <Link href={`/crowdpool/${encodeURIComponent(slug)}`} className={`${LINK_DOOR} self-start`} data-offer-gone-next="">
                  {t({ message: "Back to the campaign", context: "crowdpool builder: back link" })}
                </Link>
              )}
            </div>
          )}
          {read && draft && !sentAlready && !gone && (
            <CofounderGate slug={read.campaign.slug} disclaimer={read.campaign.disclaimer}>
            <AskedCategory settings={read.settings} draft={draft} onChange={onChange} />
            <Builder
              read={read}
              roles={roles}
              draft={draft}
              onChange={onChange}
              saveState={autosave.status}
              onRetrySave={() => void autosave.flush()}
              onSend={() => void onSend()}
              sending={sending}
              serverRefusals={serverRefusals}
              serverRoute={serverRoute}
              serverField={serverField}
              seasons={season?.seasons ?? []}
              serverCheck={serverCheck}
              onCheckHolders={checkHolders}
              today={season?.today ?? null}
            />
            </CofounderGate>
          )}
        </div>
      </div>
    </Layout>
  );
}

/**
 * R51: a category card on the campaign page opens the builder with that category chosen (`?category=`). Rendered inside
 * the co-founder gate, so it applies only once the gate is passed, and through the builder's own change, so it saves as
 * a choice made here would. It applies once and takes the parameter off the address, so a reload keeps whatever the
 * person chose after it. A category the campaign does not list, or a campaign by places, changes nothing.
 */
function AskedCategory({ settings, draft, onChange }: { settings: CampaignRead["settings"]; draft: OfferDraft; onChange: (d: OfferDraft) => void }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const url = new URL(window.location.href);
    if (!url.searchParams.has(ASKED_CATEGORY_PARAM)) return;
    const asked = askedCategory(url.search, settings);
    url.searchParams.delete(ASKED_CATEGORY_PARAM);
    try {
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* the choice still applies; a reload would ask for it again */
    }
    if (asked === null) return;
    const next = chooseCategory(draft, asked);
    if (next !== draft) onChange(next);
  }, [settings, draft, onChange]);
  return null;
}

/** K47: ENGINE's two answers for a write whose campaign or offer was removed while the press waited. */
type GoneCode = "CAMPAIGN_GONE" | "OFFER_GONE";
function isGone(code: RouteCode | null): code is GoneCode {
  return code === "CAMPAIGN_GONE" || code === "OFFER_GONE";
}
