/**
 * WHERE MY OFFER STANDS at /crowdpool/offer/:id, and by the private link at /crowdpool/status/:token (crowdpool
 * program, lane MEMBER, MEMBER-7 and MEMBER-8).
 *
 * The receipt after Send (research REC-25), the answer in words with a next step (REC-27, REC-28), the confirmation
 * with its deadline in the village's zone and the agreement's version (R12, Q20, REC-30), the one withdrawal rule
 * (REC-26), the name tick (R15), and each part's deliveries with their states (REC-34, REC-35).
 *
 * Figures and dates come from the contract: `confirmBy` (the deadline), `canEditCore` and `canMove` (which acts are
 * open), `deliveryState` (each delivery), and the summary's `partValue` and `checkOffer`.
 */
import { useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { canEditCore, canMove, confirmBy, deliveryState, partCounts, partValue, partWorkedRule, placeMinimumMinor, publishableName, shortlistCheck, type OfferPart, type OfferState } from "@shared/crowdpool";
import Layout from "@/components/Layout";
import LoadFailed from "@/components/LoadFailed";
import ModuleGate from "@/components/modules/ModuleGate";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { BTN_NOTICE, BTN_SECONDARY, CARD, CARD_FEATURED, EYEBROW, H1, H2, HINT, LABEL, LINK, LINK_DOOR, NOTE, QUIET, STATEMENT, TICK, WORLD } from "@/components/journey/look";
import { crowdpoolApi, type ApiResult, type DeliveryRecord, type MembershipRead, type OfferRead } from "@/components/crowdpool/api";
import { useShareNames } from "@/components/ContributionWord";
import { tokensNoun } from "@shared/contributionToken";
import { CofounderLine, DOOR_EDGED, DOOR_FILLED, DoorPair } from "@/components/crowdpool/Cofounder";
import { DISOWNED_HOLD, DisownedLine, NotMineDoor } from "@/components/crowdpool/NotMineDoor";
import { TestBanner } from "@/components/crowdpool/TestBanner";
import { LeftNote } from "@/components/crowdpool/Leaving";
import OfferSummary, { NameField, partTitle } from "@/components/crowdpool/OfferSummary";
import { moneyMinor, moneyNeeded, villageDay, villageMoment, villageToday, zonePlace } from "@/components/crowdpool/format";
import { asContractOffer, draftPointerKey } from "@/components/crowdpool/offerDraft";
import { confirmWaitOf, confirmWaitOfRefusal, confirmWaitWords, deliveryWord, leaseWords, offerStateWords, rankWord, refusalWords, routeCodeOf, routeWordsFor, type ConfirmWait } from "@/components/crowdpool/words";

/** The private link's token the submit handed back, kept for this tab (CrowdpoolOffer.tsx). */
function sessionToken(id: string): string | null {
  try {
    return window.sessionStorage.getItem(`crowdpool-status:${id}`);
  } catch {
    return null;
  }
}

/** Walk 3 W23: the states in which the person has a lot of their own to read at the top: from the accept on. */
const LOT_GIVEN_STATES: readonly OfferState[] = ["accepted", "confirmed", "delivering", "complete"];

/**
 * Walk 3 W26: the deliveries by part, in the offer's own order of parts (then any part the offer no longer lists), and
 * each part's by date.
 */
function deliveryGroups(deliveries: readonly DeliveryRecord[], parts: readonly OfferPart[]): Array<{ partId: string; part: OfferPart | null; rows: DeliveryRecord[] }> {
  const order = [...parts.map((p) => p.id), ...deliveries.map((d) => d.partId)].filter((id, n, all) => all.indexOf(id) === n);
  return order
    .map((partId) => ({ partId, part: parts.find((p) => p.id === partId) ?? null, rows: deliveries.filter((d) => d.partId === partId).sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0)) }))
    .filter((g) => g.rows.length > 0);
}

/** The states in which the membership signature is offered: with the confirmation, and after it while not signed. */
const MEMBERSHIP_STATES: readonly OfferState[] = ["accepted", "confirmed", "delivering", "complete"];
/** Walk 4 W31: the offer is confirmed, so the name tick no longer says "once I confirm". */
const CONFIRMED_STATES: readonly OfferState[] = ["confirmed", "delivering", "complete"];

export default function CrowdpoolOfferStatus() {
  const { t, i18n } = useLingui();
  const [byId, idParams] = useRoute("/crowdpool/offer/:id");
  const [, tokenParams] = useRoute("/crowdpool/status/:token");
  const [, navigate] = useLocation();
  const modules = useModules();
  const crowdpool = useModule("crowdpool");
  const [read, setRead] = useState<OfferRead | null>(null);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [askWithdraw, setAskWithdraw] = useState(false);
  const [actError, setActError] = useState<string | null>(null);
  // K41 d: the not-mine door's answer, said in the delivery plan: the re-read takes the door away with its record.
  const [notMineSaid, setNotMineSaid] = useState<string | null>(null);
  // K36 a: the check a refused confirm named, said until the next press when the offer read again does not show it.
  const [serverWait, setServerWait] = useState<ConfirmWait | null>(null);
  // Walk 3 W24: the agreement version the person ticked as read; a new version unticks it.
  const [readAgreement, setReadAgreement] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [signToo, setSignToo] = useState(false);
  // The membership signature (X4): "signed", the unsigned read, or null while ECON's route does not answer.
  const [membership, setMembership] = useState<"signed" | MembershipRead | null>(null);
  // What the last signing attempt said: the letter changed under the page, it went through, or it failed.
  const [membershipNote, setMembershipNote] = useState<"changed" | "signed" | "failed" | null>(null);
  const tokens = tokensNoun(useShareNames().equity);
  const justSent = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("sent") === "1";
  // A change to a sent offer, saved from the builder (live QA, 23 Dec 2026).
  const justChanged = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("changed") === "1";
  const key = byId ? `id:${idParams?.id ?? ""}` : `token:${tokenParams?.token ?? ""}`;
  // The private link from the receipt reads signed out too (REC-25): ENGINE's status read takes the token as its key,
  // and a members-only module is left out of a signed-out visitor's manifest (listed in `signInToSee`).
  const open = !!crowdpool || (!byId && modules.signInToSee.includes("crowdpool"));

  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(null);
    const load: Promise<ApiResult<OfferRead>> = byId ? crowdpoolApi.offer(idParams?.id ?? "") : crowdpoolApi.offerByToken(tokenParams?.token ?? "");
    load
      .then((r) => {
        if (!live) return;
        if (r.ok) setRead(r.data);
        else setFailed(r.status === 404 ? "missing" : "error");
      })
      .catch(() => live && setFailed("error"));
    return () => {
      live = false;
    };
  }, [open, key, attempt]);

  // The membership signature is offered with the confirmation, and asked for again after it while it is not signed
  // (a letter that changed under the page, or a person who left the tick blank).
  const membershipAsked = read !== null && MEMBERSHIP_STATES.includes(read.offer.state);
  useEffect(() => {
    if (!membershipAsked) return;
    let live = true;
    crowdpoolApi
      .membership()
      .then((r) => live && setMembership(r.ok ? (r.data.signed ? "signed" : r.data) : null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [membershipAsked, attempt]);

  /** Signs the letter at `version`. A letter that changed (ECON's 409 `letter_changed`) is redrawn and asked again. */
  const signMembership = async (version: string) => {
    const r = await crowdpoolApi.signMembership(version).catch(() => null);
    if (r && r.ok) {
      setMembership(r.data.signed ? "signed" : r.data);
      setMembershipNote(r.data.signed ? "signed" : "failed");
    } else if (r && !r.ok && r.refusal?.error === "letter_changed") {
      const agreement = r.refusal.agreement ?? null;
      setMembership(agreement ? { signed: false, agreement } : null);
      setMembershipNote(agreement ? "changed" : null);
    } else {
      setMembershipNote("failed");
    }
  };

  // The role library names each role; until it answers, a role reads by its kind.
  const [roleTitles, setRoleTitles] = useState<Record<string, string>>({});
  const slug = read?.campaign.slug ?? "";
  useEffect(() => {
    if (!slug) return;
    let live = true;
    crowdpoolApi
      .roles(slug, i18n.locale)
      .then((r) => live && r.ok && setRoleTitles(Object.fromEntries(r.data.roles.map((x) => [x.roleId, x.name]))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug, i18n.locale]);

  if (modules.loaded && !open) return <ModuleGate moduleId="crowdpool" name="Crowdpool" />;

  const act = async (run: () => Promise<ApiResult<unknown>>) => {
    setBusy(true);
    setActError(null);
    setNotMineSaid(null);
    setServerWait(null);
    try {
      const r = await run();
      if (r.ok) setAttempt((n) => n + 1);
      else if (confirmWaitOfRefusal(r.refusal) !== null) {
        // K36 a: the offer as it stands fails its own checks. Read it again, so the page shows why and the button waits.
        setServerWait(confirmWaitOfRefusal(r.refusal));
        setAttempt((n) => n + 1);
      } else {
        const code = routeCodeOf(r.refusal?.error);
        const field = r.refusal?.field ?? null;
        setActError(code ? routeWordsFor(i18n, code, field) : t({ message: "That did not go through. Try again in a moment.", context: "crowdpool status: an act failed" }));
        // K35 a: a steward changed a value since this page read the offer, or the read carried no version. Read it
        // again, so the person sees the values as they stand and the next confirm carries their version; the sentence
        // stays until the next press. The same when the press is not open from the offer's state any more: an earlier press
        // landed and its answer was lost, or a steward moved the offer.
        if (code === "OFFER_CHANGED" || code === "NOT_A_MOVE" || (code === "BAD_BODY" && field === "valueVersion")) setAttempt((n) => n + 1);
      }
    } finally {
      setBusy(false);
      setAskWithdraw(false);
    }
  };

  const body = (() => {
    if (!read) return null;
    const { offer, settings, campaign } = read;
    // K19: before the stewards can shortlist or place an offer, a steward values each part still at the person's own
    // figure (`shortlistCheck`'s VALUE_NOT_AGREED). ENGINE serves no verdict, so the contract's own check reads it here.
    // Who still has to confirm (its HOLDER_UNVERIFIED) is said by the list of the people on the offer below.
    const contractOffer = asContractOffer({ ...offer, holderVerified: read.draft.holderVerified });
    const shortlist = offer.state === "submitted" || offer.state === "waitlisted" ? shortlistCheck(contractOffer, settings, read.table) : null;
    const valuationWait = shortlist && !shortlist.ok && shortlist.code === "VALUE_NOT_AGREED" ? refusalWords("VALUE_NOT_AGREED", { mode: settings.mode, gap: "", minimum: "", minCash: "", cashGap: "", maxYears: settings.maxYears, minRoleYears: settings.minRoleYears, roleMin: null }) : null;
    const zone = zonePlace(campaign.timezone);
    const state = offerStateWords(i18n, offer.state);
    const deadline = read.acceptedAt ? confirmBy(new Date(read.acceptedAt), settings.confirmWindowDays) : null;
    const canWithdraw = canMove(offer.state, "withdrawn", "person").ok;
    const canConfirm = canMove(offer.state, "confirmed", "person").ok && read.agreement !== null;
    const agreementRead = read.agreement !== null && readAgreement === read.agreement.version;
    // K36 a: the yes answers the contract's `shortlistCheck` on the offer as it stands, and the read serves that same
    // verdict (`confirmCheck`, ENGINE 9546d8fe), so the button waits while it fails and the page says why. Before ENGINE
    // serves one, the contract's own check reads the offer here. A refusal the read does not show (`serverWait`) is
    // said, and the button stays open.
    const confirmCheck = offer.state === "accepted" ? (read.confirmCheck ?? shortlistCheck(contractOffer, settings, read.table)) : null;
    const confirmWaits = confirmCheck !== null && !confirmCheck.ok;
    const wait = confirmCheck === null ? null : (confirmWaitOf(confirmCheck) ?? serverWait);
    const placeMinimum = placeMinimumMinor(offer.place, settings);
    const waitWords = wait ? confirmWaitWords(i18n, wait, settings.mode, placeMinimum === null ? null : moneyNeeded(placeMinimum, settings.currency)) : null;
    const today = villageToday(campaign.timezone);
    // Withdrawn, declined or lapsed: the offer has ended, so the page offers nothing that changes it.
    const ended = offer.state === "withdrawn" || offer.state === "declined" || offer.state === "lapsed";
    // K63: a delivery exists only once the person confirmed, so on a withdrawn offer they left after confirming.
    const offerLeft = offer.state === "withdrawn";
    // K65: once they left, what was confirmed is shown, and no date or figure for years that will not come.
    const deliveries = read.left ? read.deliveries.filter((d) => d.confirmed) : read.deliveries;
    /** K65: a part by its name, and whose it is on an offer that names somebody else for it. */
    const aboutPart = (id: string): string => {
      const p = offer.parts.find((x) => x.id === id);
      const whose = p?.holderRef && p.holderRef !== "self" ? read.draft.holderLabels[p.holderRef] : "";
      return p ? `${partTitle(i18n, p, roleTitles)}${whose ? ` (${whose})` : ""}` : id;
    };
    const heldLot = offer.place.kind === "lot" && offer.place.assignedLotId ? settings.lots.find((l) => l.id === (offer.place.kind === "lot" ? offer.place.assignedLotId : "")) ?? null : null;
    const token = read.statusToken ?? sessionToken(offer.id);
    const statusUrl = token ? `${window.location.origin}/crowdpool/status/${encodeURIComponent(token)}` : null;
    /** One delivery: its date, state and amount, both its dates once issued, and the acts open on it. */
    const deliveryRow = (d: DeliveryRecord) => {
                // `held` is FLOW's reading of the money-in record (R35): only then is the village's switch for cash off.
                const st = deliveryState({ ...d, issueHeld: d.held, offerLeft }, today, settings.behindAfterDays);
                const arrived = villageDay(d.receivedOn ?? null);
                const issued = d.issuedAt && !Number.isNaN(Date.parse(d.issuedAt)) ? villageDay(villageToday(campaign.timezone, new Date(d.issuedAt))) : null;
                return (
                  <li key={d.id} className={`${QUIET} flex flex-wrap items-center justify-between gap-2`} data-delivery={d.id} data-delivery-state={st}>
                    <span>
                      <span className={`${HINT} block`} data-delivery-line="">
                        {villageDay(d.dueOn) ?? d.dueOn} · {deliveryWord(i18n, st, d)} · {moneyMinor(d.valueMinor, settings.currency)}
                      </span>
                      {/* K8: both dates, the day it arrived and the day its units issued. */}
                      {arrived && issued && (
                        <span className={`${HINT} block`} data-delivery-dates="">
                          {t({ message: `Arrived ${arrived}, issued ${issued}`, context: "crowdpool status: a delivery's two dates, K8" })}
                        </span>
                      )}
                      {/* R35: said only while the village's switch for cash is off, read from the delivery itself. */}
                      {d.held && (
                        <span className={`${HINT} block`} data-delivery-held="">
                          {arrived
                            ? t({ message: `Arrived ${arrived}. Its ${tokens} and the Voice it earns wait until the village switches cash on.`, context: "crowdpool status: cash held by the village's legal switch, R35" })
                            : t({ message: `It arrived. Its ${tokens} and the Voice it earns wait until the village switches cash on.`, context: "crowdpool status: cash held by the village's legal switch, no arrival day, R35" })}
                        </span>
                      )}
                      {d.moneyIn?.awaitingYes && (
                        <span className="mt-2 grid gap-2" data-money-in-yes="">
                          <span className={NOTE}>
                            {arrived
                              ? t({ message: `The stewards recorded ${moneyMinor(d.valueMinor, settings.currency)}, arriving ${arrived}. If that is your payment, say so.`, context: "crowdpool status: the person's yes to a money-in record, E1" })
                              : t({ message: `The stewards recorded ${moneyMinor(d.valueMinor, settings.currency)}. If that is your payment, say so.`, context: "crowdpool status: the person's yes to a money-in record with no arrival day, E1" })}
                          </span>
                          {/* The record's own code stays on the page for the person who wants it, out of the sentence. */}
                          <details className={HINT} data-money-in-code="">
                            <summary className="min-h-11 cursor-pointer py-2">{t({ message: "The record's code", context: "crowdpool status: opens the code of the money-in record a yes answers, E1" })}</summary>
                            <span className="block break-all">{d.moneyIn.fingerprint}</span>
                          </details>
                          <button type="button" className={`${BTN_NOTICE} justify-self-start`} disabled={busy} onClick={() => void act(() => crowdpoolApi.deliveryYes(d.id, d.moneyIn!.fingerprint))} data-money-in-yes-button="">
                            {t({ message: "Yes, that is my payment", context: "crowdpool status: the person's yes, E1" })}
                          </button>
                          {/* K41 d: the other answer, by the same fingerprint; its sentence shows below the plan. */}
                          <NotMineDoor
                            fingerprint={d.moneyIn.fingerprint}
                            disabled={busy}
                            onAnswer={(a) => {
                              setActError(null);
                              setNotMineSaid(a.said);
                              if (a.reread) setAttempt((n) => n + 1);
                            }}
                          />
                        </span>
                      )}
                      <DisownedLine holds={d.holds} />
                    </span>
                    {(st === "due" || st === "behind") && (
                      <button type="button" className={BTN_NOTICE} disabled={busy} onClick={() => void act(() => crowdpoolApi.saidDelivered(d.id))}>
                        {t({ message: "I've delivered this", context: "crowdpool status: the person says a part is delivered, research REC-34" })}
                      </button>
                    )}
                  </li>
                );
    };
    return (
      <>
        {justChanged && (
          <p className={`${QUIET} text-foreground`} role="status" data-changes-saved="">
            {t({ message: "Your changes are saved. The stewards now see your offer as it reads below.", context: "crowdpool status: after changing an offer already sent" })}
          </p>
        )}
        {/* Only while it waits: the page's address keeps "sent" on a reload, after the stewards answered (walk, 25 Dec 2026). */}
        {justSent && offer.state === "submitted" && (
          <section className={CARD_FEATURED} data-receipt="">
            <p className={EYEBROW}>{t({ message: "Sent", context: "crowdpool status: the receipt's eyebrow" })}</p>
            <p className={`${STATEMENT} mt-2`}>{t({ message: "Your offer is with the stewards.", context: "crowdpool status: the receipt, research REC-25" })}</p>
            <p className={`${NOTE} mt-2`}>{t({ message: "We have emailed you a receipt with a private link to this page.", context: "crowdpool status: the receipt email" })}</p>
          </section>
        )}

        <section className={CARD} data-offer-state={offer.state}>
          <p className={EYEBROW}>{campaign.title}</p>
          <h2 className={`${H2} mt-1`}>{read.left ? t({ message: "You left", context: "crowdpool offer state: the person left after confirming, K65" }) : state.title}</h2>
          {offer.state === "shortlisted" && heldLot && (
            <p className={`${NOTE} mt-2`} data-held-lot="">
              {read.preferenceRank !== null
                ? t({ message: `Held for ${heldLot.label}, your ${rankWord(i18n, read.preferenceRank).toLowerCase()}.`, context: "crowdpool status: which preference the person got, research REC-28" })
                : t({ message: `Held for ${heldLot.label}.`, context: "crowdpool status: the lot held for the person" })}
            </p>
          )}
          {/* Walk 3 W23: the lot the stewards gave, said at the top from the accept on. */}
          {LOT_GIVEN_STATES.includes(offer.state) && heldLot && (
            <p className={`${STATEMENT} mt-2`} data-your-lot={heldLot.id}>
              {read.preferenceRank !== null
                ? t({ message: `Your lot: ${heldLot.label}, your ${rankWord(i18n, read.preferenceRank).toLowerCase()}.`, context: "crowdpool status: the lot the person was given, and which choice it was, walk W23" })
                : t({ message: `Your lot: ${heldLot.label}.`, context: "crowdpool status: the lot the person was given, walk W23" })}
            </p>
          )}
          {/* The lot lease (R19): FLOW writes each attempt to the offer's history; the latest one says where it stands. */}
          {read.lease && !offerLeft && (
            <p className={`${NOTE} mt-2`} data-lease={read.lease.kind === "recorded" ? (read.lease.locked ? "locked" : "recorded") : read.lease.code}>
              {leaseWords(i18n, read.lease, tokens)}
            </p>
          )}
          {offer.state === "waitlisted" && read.waitlistPosition !== null && (
            <p className={`${NOTE} mt-2`} data-waitlist-position={read.waitlistPosition}>
              {t({ message: `You are number ${read.waitlistPosition} on the waitlist.`, context: "crowdpool status: the person's place on the waitlist" })}
            </p>
          )}
          {read.left && <LeftNote left={read.left} currency={settings.currency} about={aboutPart} />}
          {read.reason && (offer.state === "waitlisted" || offer.state === "declined" || offerLeft) && (
            <p className={`${NOTE} mt-2`} data-reason="">
              {t({ message: `The stewards' reason: ${read.reason}`, context: "crowdpool status: the reason for a waitlist or a decline" })}
            </p>
          )}
          {read.alternative && offer.state === "declined" && (
            <p className={`${NOTE} mt-2`} data-alternative="">
              {t({ message: `Another way in: ${read.alternative}`, context: "crowdpool status: the stewards' one real alternative with a decline, research REC-27" })}
            </p>
          )}
          <p className={`${NOTE} mt-2`}>{state.next}</p>

          {/* After the confirmation, the membership signature is asked for while it is not signed (II.18, X4). */}
          {offer.state !== "accepted" && membershipAsked && (membershipNote === "signed" || (membership !== null && membership !== "signed" && membership.agreement)) && (
            <div className={`${QUIET} mt-4 grid gap-2`} data-membership-after={membership === "signed" ? "signed" : "unsigned"}>
              {membership === "signed" ? (
                <p className="text-foreground">{t({ message: "You have signed the village's membership agreement.", context: "crowdpool status: the membership agreement signed, X4" })}</p>
              ) : (
                membership !== null &&
                membership.agreement && (
                  <>
                    <p className={HINT}>{t({ message: "Your Voice in the village waits until you sign its membership agreement.", context: "crowdpool status: Voice waits for the membership signature, X4" })}</p>
                    {membershipNote === "changed" && (
                      <p className="text-foreground" role="alert" data-membership-note="changed">
                        {t({ message: "The membership agreement changed since this page opened. Read the new version, then sign it.", context: "crowdpool status: the membership letter changed, ECON's letter_changed" })}
                      </p>
                    )}
                    {membershipNote === "failed" && (
                      <p className="text-foreground" role="alert" data-membership-note="failed">{t({ message: "That did not go through. Try again in a moment.", context: "crowdpool status: an act failed" })}</p>
                    )}
                    <p className={HINT}>
                      {t({ message: `The membership agreement, version ${membership.agreement.version}.`, context: "crowdpool status: the membership letter's version, X4" })}{" "}
                      {membership.agreement.url && (
                        <a href={membership.agreement.url} className={LINK}>
                          {t({ message: "Read the membership agreement", context: "crowdpool status: open the membership letter, X4" })}
                        </a>
                      )}
                    </p>
                    <button type="button" className={`${BTN_NOTICE} justify-self-start`} disabled={busy} onClick={() => void signMembership(membership.agreement!.version)} data-membership-sign="">
                      {t({ message: "Sign the membership agreement", context: "crowdpool status: sign the membership letter after confirming, X4" })}
                    </button>
                  </>
                )
              )}
            </div>
          )}
          {offer.state === "accepted" && deadline && (
            <div className={`${QUIET} mt-4 grid gap-3`} data-confirm="">
              <p className="text-foreground" data-confirm-by="">
                {t({ message: `Please confirm by ${villageMoment(deadline, campaign.timezone) ?? ""}, ${zone} time.`, context: "crowdpool status: the confirmation deadline in the village's zone, R12" })}
              </p>
              {read.agreement && (
                <p className={HINT} data-agreement-version={read.agreement.version}>
                  {t({ message: `Confirming means you accept the co-founder agreement, version ${read.agreement.version}.`, context: "crowdpool status: what confirming means, clarify Q20" })}{" "}
                  {read.agreement.url && (
                    <a href={read.agreement.url} className={LINK}>
                      {t({ message: "Read the agreement", context: "crowdpool status: open the agreement" })}
                    </a>
                  )}
                </p>
              )}
              {/* K63: before the yes, what a role period they do not finish counts for on their place. */}
              {offer.parts.some((p) => p.kind === "role" && partCounts(p)) && (
                <p className={HINT} data-part-worked={partWorkedRule(offer.place, settings)}>
                  {partWorkedRule(offer.place, settings) === "kept"
                    ? t({ message: `If you leave partway through a role period, the days you worked in it still count toward your ${tokens}.`, context: "crowdpool status: before confirming, an unfinished role period is kept, K63" })
                    : t({ message: "If you leave partway through a role period, that unfinished period counts for nothing. The periods you finished before it keep what they earned.", context: "crowdpool status: before confirming, an unfinished role period is lost, K63" })}
                </p>
              )}
              {/* Walk 3 W24: the agreement's own words, read here, as text, before the tick that opens Confirm. */}
              {read.agreement && read.agreement.body.trim() !== "" && (
                <section className={`${QUIET} max-h-64 overflow-y-auto`} tabIndex={0} aria-labelledby="cp-agreement-title" data-agreement-text="">
                  <h3 id="cp-agreement-title" className={LABEL}>
                    {read.agreement.title}
                  </h3>
                  <p className="mt-2 whitespace-pre-line text-foreground">{read.agreement.body}</p>
                </section>
              )}
              {read.agreement && (
                <label className="flex min-h-11 cursor-pointer items-start gap-3" data-agreement-read="">
                  <input type="checkbox" className={`${TICK} mt-0.5`} checked={agreementRead} onChange={(e) => setReadAgreement(e.target.checked ? read.agreement!.version : null)} aria-labelledby="cp-status-read-agreement" />
                  <span id="cp-status-read-agreement" className={NOTE}>
                    {t({ message: `I have read the co-founder agreement, version ${read.agreement.version}.`, context: "crowdpool status: the tick that opens Confirm, walk W24" })}
                  </span>
                </label>
              )}
              {/* II.18 and X4: Voice goes to members who signed the membership agreement; the confirm step offers it. */}
              {membership !== "signed" && (
                <div className="grid gap-2" data-membership={membership === null ? "unknown" : "unsigned"}>
                  <p className={HINT}>{t({ message: "Your Voice in the village waits until you sign its membership agreement.", context: "crowdpool status: Voice waits for the membership signature, X4" })}</p>
                  {membership !== null && membership.agreement && (
                    <label className="flex min-h-11 cursor-pointer items-start gap-3" data-membership-tick="">
                      <input type="checkbox" className={`${TICK} mt-0.5`} checked={signToo} onChange={(e) => setSignToo(e.target.checked)} aria-labelledby="cp-status-sign-too" />
                      <span id="cp-status-sign-too" className={NOTE}>{t({ message: `Sign the membership agreement too, version ${membership.agreement.version}.`, context: "crowdpool status: sign membership with the confirmation, X4" })}</span>
                    </label>
                  )}
                </div>
              )}
              {wait && waitWords && (
                <div id="cp-confirm-waits" className="grid gap-1" role="status" data-confirm-waits={wait.code}>
                  <p className="text-foreground">{waitWords.says}</p>
                  {/* The parts or people the check names, by the names the rest of this page gives them. */}
                  {wait.ids.length > 0 && (
                    <ul className={`${HINT} list-disc pl-5`}>
                      {wait.ids.map((id) => {
                        const part = wait.code === "HOLDER_UNVERIFIED" ? undefined : offer.parts.find((p) => p.id === id);
                        const name =
                          wait.code === "HOLDER_UNVERIFIED"
                            ? id === "self"
                              ? t({ message: "You", context: "crowdpool status: the maker, among the people the confirm waits on, K36 a" })
                              : (read.draft.holderLabels[id] ?? "").trim() !== ""
                                ? (read.draft.holderLabels[id] as string)
                                : id
                            : part !== undefined
                              ? partTitle(i18n, part, roleTitles)
                              : id;
                        return (
                          <li key={id} data-confirm-waits-on={id}>
                            {name}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className={HINT}>{waitWords.next}</p>
                </div>
              )}
              {canConfirm && read.agreement && (
                <button
                  type="button"
                  className={DOOR_FILLED}
                  disabled={busy || confirmWaits || !agreementRead}
                  aria-describedby={wait ? "cp-confirm-waits" : !agreementRead ? "cp-status-read-agreement" : undefined}
                  onClick={() =>
                    void act(async () => {
                      // K35 a: the values the person was shown, by the version this read carried.
                      const r = await crowdpoolApi.confirmOffer(offer.id, read.agreement!, read.valueVersion);
                      if (r.ok && signToo && membership !== null && membership !== "signed" && membership.agreement) await signMembership(membership.agreement.version);
                      return r;
                    })
                  }
                  data-confirm-button=""
                  data-value-version={read.valueVersion ?? ""}
                >
                  {t({ message: "Confirm my place", context: "crowdpool status: confirm, research section 13" })}
                </button>
              )}
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {canEditCore(offer.state) && (
              <button
                type="button"
                className={BTN_NOTICE}
                onClick={() => {
                  try {
                    window.localStorage.setItem(draftPointerKey(campaign.slug), offer.id);
                  } catch {
                    /* the builder starts fresh; nothing is lost on the server */
                  }
                  navigate(`/crowdpool/${encodeURIComponent(campaign.slug)}/offer`);
                }}
                data-edit-offer=""
              >
                {t({ message: "Change my offer", context: "crowdpool status: edit until shortlisted, research REC-18" })}
              </button>
            )}
            {canWithdraw && !askWithdraw && (
              <button type="button" className={BTN_SECONDARY} onClick={() => setAskWithdraw(true)} data-withdraw="">
                {t({ message: "Withdraw my offer", context: "crowdpool status: withdraw, research REC-26" })}
              </button>
            )}
          </div>
          {askWithdraw && (
            <div className={`${QUIET} mt-3 grid gap-3`} data-withdraw-ask="">
              <p className="text-foreground">{t({ message: "Withdraw this offer? It cannot be sent again, and you can make a new one.", context: "crowdpool status: asked twice before withdrawing" })}</p>
              <DoorPair>
                <button type="button" className={DOOR_EDGED} disabled={busy} onClick={() => void act(() => crowdpoolApi.withdrawOffer(offer.id))} data-withdraw-yes="">
                  {t({ message: "Yes, withdraw it", context: "crowdpool status: confirm the withdrawal" })}
                </button>
                <button type="button" className={DOOR_FILLED} onClick={() => setAskWithdraw(false)}>
                  {t({ message: "Keep my offer", context: "crowdpool status: keep the offer" })}
                </button>
              </DoorPair>
            </div>
          )}
          {actError && (
            <p className={`${NOTE} mt-3`} role="alert">
              {actError}
            </p>
          )}
        </section>

        {deliveries.length > 0 && (
          <section className={CARD} data-deliveries="">
            <h2 className={H2}>{read.left ? t({ message: "What was confirmed", context: "crowdpool status: the deliveries' heading once the person left, K65" }) : t({ message: "Your delivery plan", context: "crowdpool status: the deliveries' heading" })}</h2>
            <ul className="mt-4 grid gap-4">
              {deliveryGroups(deliveries, offer.parts).map((g) => {
                const stateOf = (d: DeliveryRecord) => deliveryState({ ...d, issueHeld: d.held, offerLeft }, today, settings.behindAfterDays);
                const value = g.part !== null ? partValue(g.part, settings, read.table).valueMinor : null;
                // Walk 3 W26: the rows waiting on the person stay open; the rest fold under the part's one line.
                // K41 d: a record the person disowned stays open too, saying so, until a steward records it again.
                const waiting = g.rows.filter((d) => stateOf(d) === "due" || stateOf(d) === "behind" || d.moneyIn?.awaitingYes === true || d.holds.includes(DISOWNED_HOLD));
                const folded = g.rows.filter((d) => !waiting.includes(d));
                const count = g.rows.length;
                const from = villageDay(g.rows[0].dueOn) ?? g.rows[0].dueOn;
                const to = villageDay(g.rows[count - 1].dueOn) ?? g.rows[count - 1].dueOn;
                const ahead = g.rows.find((d) => stateOf(d) === "upcoming" || stateOf(d) === "due" || stateOf(d) === "behind");
                const next = ahead === undefined ? null : (villageDay(ahead.dueOn) ?? ahead.dueOn);
                return (
                  <li key={g.partId} className="grid gap-2" data-delivery-part={g.partId}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium text-foreground">{g.part !== null ? partTitle(i18n, g.part, roleTitles) : g.partId}</span>
                      {value !== null && !read.left && (
                        <span className="text-foreground" data-delivery-part-value={value}>
                          {moneyMinor(value, settings.currency)}
                        </span>
                      )}
                    </div>
                    {count > 1 && !read.left && (
                      <p className={HINT} data-delivery-span="">
                        {g.part !== null && g.part.kind === "role"
                          ? t({ message: `${plural(count, { one: "# moon", other: "# moons" })}, from ${from} to ${to}.`, context: "crowdpool status: a role's deliveries in one line, walk W26" })
                          : t({ message: `${plural(count, { one: "# delivery", other: "# deliveries" })}, from ${from} to ${to}.`, context: "crowdpool status: a part's deliveries in one line, walk W26" })}
                        {next !== null && ` ${t({ message: `Next: ${next}.`, context: "crowdpool status: a part's next delivery date, walk W26" })}`}
                      </p>
                    )}
                    {waiting.length > 0 && <ul className="grid gap-2">{waiting.map(deliveryRow)}</ul>}
                    {folded.length > 0 && count === 1 && <ul className="grid gap-2">{folded.map(deliveryRow)}</ul>}
                    {folded.length > 0 && count > 1 && (
                      <details data-delivery-fold="">
                        <summary className={`${LINK} cursor-pointer`}>{t({ message: "Each date and how it stands", context: "crowdpool status: open a part's folded deliveries, walk W26" })}</summary>
                        <ul className="mt-2 grid gap-2">{folded.map(deliveryRow)}</ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
            {notMineSaid && (
              <p className={`${NOTE} mt-3`} role="alert" data-not-mine-said="">
                {notMineSaid}
              </p>
            )}
            {!offerLeft && <p className={`${HINT} mt-3`}>{t({ message: "If a part runs late, a steward gets in touch to talk it through. Nothing about your place changes before that talk.", context: "crowdpool status: what behind means, research REC-35" })}</p>}
          </section>
        )}

        {!read.left && <section className={CARD} data-status-summary="">
          <h2 className={H2}>{t({ message: "Your offer", context: "crowdpool status: the summary's heading" })}</h2>
          <div className="mt-4">
            <OfferSummary draft={{ ...offer, holderLabels: read.draft.holderLabels, holderVerified: read.draft.holderVerified }} settings={settings} table={read.table} roleTitles={roleTitles} showRule={!ended} asOf={campaign.today ?? villageToday(campaign.timezone)} />
          </div>
          {valuationWait && (
            <div className={`${QUIET} mt-4 grid gap-1`} data-shortlist-waits="VALUE_NOT_AGREED">
              <p className="text-foreground">{i18n._(valuationWait.says)}</p>
              <p className={HINT}>{i18n._(valuationWait.next)}</p>
            </div>
          )}
          {/* K16: everyone named beside the maker confirms their address before the stewards can move the offer. */}
          {Object.keys(read.draft.holderVerified ?? {}).length > 0 && (
            <div className="mt-4 grid gap-1" data-holders-status="">
              <p className={LABEL}>{t({ message: "The people on this offer", context: "crowdpool builder: household or organisation members" })}</p>
              <ul className="grid gap-1">
                {Object.entries(read.draft.holderVerified ?? {}).map(([ref, ok]) => (
                  <li key={ref} className={HINT} data-holder-status={ok ? "confirmed" : "waiting"}>
                    {ok
                      ? t({ message: `${read.draft.holderLabels[ref] || ref}: confirmed their address`, context: "crowdpool status: a member confirmed, K16" })
                      : t({ message: `${read.draft.holderLabels[ref] || ref}: waiting for them to confirm from their email`, context: "crowdpool status: a member not yet confirmed, K16" })}
                  </li>
                ))}
              </ul>
              {/* An accepted offer says it where the confirm waits (K36 a): it is past shortlisting. */}
              {confirmCheck === null && Object.values(read.draft.holderVerified ?? {}).some((ok) => !ok) && (
                <p className={HINT}>{t({ message: "The stewards can shortlist your offer once everyone named on it has confirmed.", context: "crowdpool status: steward moves wait for every confirmation, K16" })}</p>
              )}
            </div>
          )}
          {/* An offer that has ended is on no public list and can no longer be changed, so it asks for no name. */}
          {!ended && (
          <>
          <NameField id="cp-status-name" className="mt-4" value={name ?? read.draft.displayName} onChange={setName} />
          <label className="mt-2 flex min-h-11 cursor-pointer items-start gap-3" data-show-name="">
            <input
              type="checkbox"
              className={`${TICK} mt-0.5`}
              aria-labelledby="cp-status-show-name"
              checked={read.draft.showName}
              disabled={busy || (!read.draft.showName && publishableName(name ?? read.draft.displayName) === null)}
              onChange={(e) => void act(() => crowdpoolApi.showName(offer.id, e.target.checked, publishableName(name ?? read.draft.displayName) ?? (name ?? read.draft.displayName).trim()))}
            />
            <span id="cp-status-show-name" className={NOTE} data-show-name-words={CONFIRMED_STATES.includes(offer.state) ? "confirmed" : "before"}>
              {CONFIRMED_STATES.includes(offer.state)
                ? t({ message: "Show my name on the public list of co-founders. Amounts are never shown beside a name.", context: "crowdpool status: the name tick once the offer is confirmed, walk W31" })
                : t({ message: "Show my name on the public list of co-founders once I confirm. Amounts are never shown beside a name.", context: "crowdpool builder: the name tick, R15, starts unticked" })}
            </span>
          </label>
          </>
          )}
          {statusUrl && (
            <p className={`${HINT} mt-4 break-all`} data-status-link="">
              {t({ message: "Your private link to this page:", context: "crowdpool status: the private status link" })} <a href={statusUrl} className={LINK}>{statusUrl}</a>
            </p>
          )}
        </section>}

        <CofounderLine text={campaign.disclaimer.text} investorUrl={campaign.disclaimer.investorUrl} />
      </>
    );
  })();

  return (
    <Layout>
      <div className={WORLD}>
        <div className="container flex max-w-3xl flex-col gap-6 py-8 sm:py-12">
          {read && <TestBanner test={read.campaign.test} />}
          <Link href={read ? `/crowdpool/${encodeURIComponent(read.campaign.slug)}` : "/crowdpool"} className={`${LINK_DOOR} gap-2 self-start`}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t({ message: "Back to the campaign", context: "crowdpool builder: back link" })}
          </Link>
          <h1 className={H1}>{t({ message: "Your offer", context: "crowdpool status: heading" })}</h1>
          {read === null && failed === null && (
            <div className="flex flex-col items-center gap-2 py-12">
              <BreathingLoader label={t({ message: "Reading your offer", context: "crowdpool status: loading" })} size={48} />
            </div>
          )}
          {failed === "error" && <LoadFailed onRetry={() => setAttempt((n) => n + 1)} />}
          {failed === "missing" && <p className={NOTE}>{t({ message: "We could not find this offer. The link may be wrong or out of date.", context: "crowdpool status: not found" })}</p>}
          {body}
        </div>
      </div>
    </Layout>
  );
}
