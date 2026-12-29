/**
 * THE OFFER BUILDER at /crowdpool/:slug/offer (crowdpool program, lane MEMBER, MEMBER-2 to MEMBER-7).
 *
 * The page loads the campaign and its role library, finds the offer this browser was building (a pointer kept per
 * campaign, research REC-19), and saves every change as the person pauses, through the role proposals' own
 * `useAutosave` (one save at a time, a failed save says so and is sent again). Send flushes the last change, asks the
 * server to submit, and opens the offer's status page, which is the receipt (REC-25).
 *
 * AN OFFER ALREADY SENT is changed by its own button, never as the person types (live QA, 23 Dec 2026). The stewards
 * read it as it stands, so a half-typed amount or a category pressed out of curiosity must not reach them, and "Send"
 * is a move the server allows once. What the person changes stays on this page until "Save my changes".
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
import { BTN_NOTICE, BTN_SECONDARY, CARD, EYEBROW, H1, H2, LEDE, LINK, LINK_DOOR, NOTE, WORLD } from "@/components/journey/look";
import { answered, crowdpoolApi, type CampaignRead, type CrowdpoolRole, type OfferDraft, type RouteCode } from "@/components/crowdpool/api";
import { routeCodeOf, routeWordsFor } from "@/components/crowdpool/words";
import Builder from "@/components/crowdpool/Builder";
import { CofounderGate } from "@/components/crowdpool/Cofounder";
import { heldSaves } from "@/components/crowdpool/heldSaves";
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

/**
 * What takes the form's place takes the reader with it: pressed at the foot of the long form, it stood above the
 * screen and left them at the footer (live QA, 25 Dec 2026). One function for the page's life, so it runs once.
 */
const inItsPlace = (el: HTMLElement | null) => {
  el?.focus({ preventScroll: true });
  el?.scrollIntoView?.({ block: "center" });
};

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
  // The offer here is sent and can still be changed (`submitted`): it is saved by its button, and `unsaved` says so.
  const [sent, setSent] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const [serverRefusals, setServerRefusals] = useState<RefusalCode[]>([]);
  const [serverRoute, setServerRoute] = useState<RouteCode | null>(null);
  const [serverField, setServerField] = useState<string | null>(null);
  /** The last press of the button at the end got no answer, or one without a reason. */
  const [sendFailed, setSendFailed] = useState(false);
  const [serverCheck, setServerCheck] = useState<OfferCheck | null>(null);
  // K47: the campaign or the offer was removed while a press waited (ENGINE 6957d758). Nothing was written, there is
  // no offer to build any more, and the pointer to it goes.
  const [gone, setGone] = useState<GoneCode | null>(null);
  // This page held an older copy: another window or device saved the offer since. Nothing here is saved over it.
  const [older, setOlder] = useState(false);
  const idRef = useRef<string | null>(null);
  const markRef = useRef<string | null>(null);
  const [saves] = useState(heldSaves);
  /** A Send whose answer never came: the offer may be with the stewards already. */
  const sendUnanswered = useRef(false);
  const draftRef = useRef<OfferDraft | null>(null);
  /** A money field on the page does not read as a number, so the draft holds nothing in its place. */
  const unreadableRef = useRef(false);
  /** The rule a draft's save was refused by, for the line that says it is not saved. */
  const [saveRefusal, setSaveRefusal] = useState<RefusalCode | null>(null);

  useEffect(() => {
    if (!crowdpool || !slug) return;
    let live = true;
    setFailed(null);
    (async () => {
      const [c, r] = await Promise.all([crowdpoolApi.campaign(slug), crowdpoolApi.roles(slug, i18n.locale)]);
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
        // No answer about the offer this browser holds: never an empty builder, whose first save would make a second offer.
        if (!answered(o)) return setFailed("error");
        if (o.ok && canEditCore(o.data.offer.state)) {
          idRef.current = pointer;
          markRef.current = o.data.bodyMark;
          setSent(o.data.offer.state !== "draft");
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
          const { id: _id, state, bodyMark, ...d } = own.data;
          markRef.current = bodyMark;
          setSent(state !== "draft");
          start = d;
        }
      }
      draftRef.current = start;
      setDraft(start);
      setOlder(false);
      setUnsaved(false);
    })().catch(() => live && setFailed("error"));
    return () => {
      live = false;
    };
  }, [crowdpool?.id, slug, attempt]);

  // The roles alone are read again when the reader's language changes (or arrives after the page did): reading the
  // offer again would drop what is typed and not saved.
  const rolesIn = useRef(i18n.locale);
  useEffect(() => {
    if (!read || rolesIn.current === i18n.locale) return;
    rolesIn.current = i18n.locale;
    let live = true;
    crowdpoolApi
      .roles(slug, i18n.locale)
      .then((r) => live && r.ok && setRoles(r.data.roles))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [read, slug, i18n.locale]);

  /** K47: no offer to build any more; this browser forgets its pointer and its words, so nothing makes it again on the way out and a return starts afresh. */
  const forget = useCallback(
    (code: GoneCode) => {
      idRef.current = null;
      draftRef.current = null;
      writePointer(slug, null);
      setGone(code);
    },
    [slug],
  );

  const send = useCallback(async (): Promise<SaveResult> => {
    const d = draftRef.current;
    if (!d) return { ok: true };
    // The change waits, marked unsaved, until the amount reads again: saving now would write 0 over the figure saved before.
    if (unreadableRef.current) return { ok: false, error: "" };
    const { r, latest } = await saves.save(slug, idRef.current, d, markRef.current);
    // A newer save of this page went meanwhile: its answer is the one that counts.
    if (!latest) return r.ok ? { ok: true } : { ok: false, error: "" };
    if (!r.ok) {
      const code = routeCodeOf(r.refusal?.error);
      if (isGone(code)) {
        forget(code);
        return { ok: false, error: routeWordsFor(i18n, code) };
      }
      if (code === "OFFER_CHANGED") setOlder(true);
      const rule = code === "OFFER_REFUSED" ? (r.refusal?.codes?.[0] ?? null) : null;
      setSaveRefusal(rule);
      return { ok: false, error: code && !rule ? routeWordsFor(i18n, code, r.refusal?.field) : "" };
    }
    if (!idRef.current) {
      idRef.current = r.data.id;
      writePointer(slug, r.data.id);
    }
    markRef.current = r.data.bodyMark;
    setSaveRefusal(null);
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
  }, [slug, i18n, forget, saves]);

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
    setSendFailed(false);
    if (sent) setUnsaved(true);
    else autosave.touch("settings");
  };

  /** "Save my changes" on a sent offer: one save, the server's own reason when it refuses, then the offer's page. */
  const onSaveSent = async () => {
    const d = draftRef.current;
    const id = idRef.current;
    if (!d || !id) return;
    setSending(true);
    setServerRefusals([]);
    setServerRoute(null);
    setServerField(null);
    setSendFailed(false);
    try {
      const { r } = await saves.save(slug, id, d, markRef.current);
      if (r.ok) {
        setUnsaved(false);
        navigate(`/crowdpool/offer/${encodeURIComponent(id)}?changed=1`);
        return;
      }
      const code = routeCodeOf(r.refusal?.error);
      if (isGone(code)) return forget(code);
      if (code === "OFFER_CHANGED") return setOlder(true);
      setServerRefusals(r.refusal?.codes ?? []);
      setServerRoute(code);
      setServerField(r.refusal?.field ?? null);
      setSendFailed(code === null);
    } finally {
      setSending(false);
    }
  };

  // Changes to a sent offer live on this page alone until they are saved, so closing it asks first.
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);

  const onSend = async () => {
    setSending(true);
    setServerRefusals([]);
    setSendFailed(false);
    try {
      autosave.touch("settings");
      const saved = await autosave.flush();
      // The line above the form says why a save was refused; here, beside the button, that nothing was sent.
      if (!saved || !idRef.current) return setSendFailed(true);
      const again = sendUnanswered.current;
      sendUnanswered.current = true;
      const r = await crowdpoolApi.submitOffer(idRef.current);
      let arrived = r.ok ? { id: r.data.id, statusToken: r.data.statusToken } : null;
      // An earlier Send landed and its answer was lost: the offer is with the stewards, so the page goes on as if it had come.
      if (!r.ok && again && r.refusal?.error === "NOT_A_MOVE") {
        const held = await crowdpoolApi.offer(idRef.current);
        if (held.ok && held.data.offer.state === "submitted") arrived = { id: idRef.current, statusToken: null };
      }
      if (answered(r)) sendUnanswered.current = false;
      if (arrived) {
        const d = draftRef.current;
        // The name tick is its own act on the server (R15): sent once the offer is, with the name to show.
        // The name as the contract's rule publishes it (v1.2.5); a name it refuses is not sent, and its field said why.
        const clean = d ? publishableName(d.displayName) : null;
        // The offer is sent whether or not this lands, so the page goes on; the offer's own page shows the tick as it stands.
        if (d && d.showName && clean) await crowdpoolApi.showName(arrived.id, true, clean);
        // The private link's token is handed back once: kept for this tab so the receipt can show it (REC-25).
        try {
          if (arrived.statusToken) window.sessionStorage.setItem(`crowdpool-status:${arrived.id}`, arrived.statusToken);
        } catch {
          /* the receipt email carries the link all the same */
        }
        navigate(`/crowdpool/offer/${encodeURIComponent(arrived.id)}?sent=1`);
        return;
      }
      if (r.ok) return;
      const code = routeCodeOf(r.refusal?.error);
      if (isGone(code)) return forget(code);
      setServerRefusals(r.refusal?.codes ?? []);
      setServerRoute(code);
      setServerField(r.refusal?.field ?? null);
      setSendFailed(code === null);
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
            <h1 className={H1}>
              {sent ? t({ message: "Change your offer", context: "crowdpool builder: heading, an offer already sent" }) : t({ message: "Build your offer", context: "crowdpool builder: heading" })}
            </h1>
            <p className={LEDE} data-builder-lede={sent ? "sent" : "draft"}>
              {sent
                ? t({ message: "Your offer is sent. Change what you need, then save your changes at the end. Until you do, the stewards see your offer as it was. A move to a category with a higher minimum starts your place in line again.", context: "crowdpool builder: lede, an offer already sent" })
                : t({ message: "Start with your place, then the role you take, then anything else you bring. Your offer saves itself as you go.", context: "crowdpool builder: lede" })}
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
            <div className="flex flex-col gap-2" role="alert" tabIndex={-1} ref={inItsPlace} data-offer-gone={gone}>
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
          {older && !gone && (
            <div className="flex flex-col gap-3" role="alert" tabIndex={-1} ref={inItsPlace} data-offer-older="">
              <p className={NOTE}>{routeWordsFor(i18n, "OFFER_CHANGED", "basedOn")}</p>
              <button
                type="button"
                className={`${BTN_NOTICE} self-start`}
                onClick={() => {
                  autosave.reset();
                  setDraft(null);
                  setAttempt((n) => n + 1);
                }}
                data-offer-newest=""
              >
                {t({ message: "Open the newest version", context: "crowdpool builder: read the offer again after another window changed it" })}
              </button>
            </div>
          )}
          {read && draft && !sentAlready && !gone && !older && (
            <CofounderGate slug={read.campaign.slug} disclaimer={read.campaign.disclaimer}>
            <AskedCategory settings={read.settings} draft={draft} sent={sent} onChange={onChange} />
            <Builder
              read={read}
              roles={roles}
              draft={draft}
              onChange={onChange}
              saveState={autosave.status}
              saveError={autosave.error}
              saveRefusal={saveRefusal}
              onUnreadable={(any) => {
                unreadableRef.current = any;
              }}
              onRetrySave={() => void autosave.flush()}
              onSend={() => void (sent ? onSaveSent() : onSend())}
              sent={sent}
              unsaved={unsaved}
              sending={sending}
              serverRefusals={serverRefusals}
              serverRoute={serverRoute}
              serverField={serverField}
              sendFailed={sendFailed}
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
 *
 * IT ASKS FIRST WHEN THE PRESS WOULD UNDO SOMETHING (live QA, 23 Dec 2026): an offer already sent, or one whose lots are
 * ranked. A category card is also how a person looks around, and the press used to clear their lots and move a sent
 * offer without a word. A draft with nothing to lose takes the category at once, as before.
 */
function AskedCategory({ settings, draft, sent, onChange }: { settings: CampaignRead["settings"]; draft: OfferDraft; sent: boolean; onChange: (d: OfferDraft) => void }) {
  const { t } = useLingui();
  const done = useRef(false);
  const [asking, setAsking] = useState<string | null>(null);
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
    if (next === draft) return;
    if (sent || (draft.place.kind === "lot" && draft.place.preferredLotIds.length > 0)) setAsking(asked);
    else onChange(next);
  }, [settings, draft, sent, onChange]);

  const label = (id: string) => settings.categories.find((c) => c.id === id)?.label ?? id;
  if (asking === null) return null;
  const to = label(asking);
  const from = draft.place.kind === "lot" && draft.place.categoryId !== "" ? label(draft.place.categoryId) : null;
  return (
    <section className={`${CARD} grid gap-3`} aria-labelledby="cp-asked-h" data-asked-category={asking}>
      <h2 id="cp-asked-h" className={H2}>{t({ message: `Change your offer to ${to}?`, context: "crowdpool builder: a category pressed on the campaign page while an offer stands in another" })}</h2>
      <p className={NOTE}>
        {from === null
          ? t({ message: "Your offer takes no lot now.", context: "crowdpool builder: a partner's offer, asked before a category is applied" })
          : t({ message: `Your offer is for ${from}. Changing it clears the lots you chose there.`, context: "crowdpool builder: asked before a category is applied" })}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={BTN_NOTICE}
          onClick={() => {
            setAsking(null);
            onChange(chooseCategory(draft, asking));
          }}
          data-asked-yes=""
        >
          {t({ message: `Change to ${to}`, context: "crowdpool builder: take the category pressed on the campaign page" })}
        </button>
        <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(null)} data-asked-no="">
          {from === null
            ? t({ message: "Keep my offer", context: "crowdpool status: keep the offer" })
            : t({ message: `Keep ${from}`, context: "crowdpool builder: keep the offer's own category" })}
        </button>
      </div>
    </section>
  );
}

/** K47: ENGINE's two answers for a write whose campaign or offer was removed while the press waited. */
type GoneCode = "CAMPAIGN_GONE" | "OFFER_GONE";
function isGone(code: RouteCode | null): code is GoneCode {
  return code === "CAMPAIGN_GONE" || code === "OFFER_GONE";
}
