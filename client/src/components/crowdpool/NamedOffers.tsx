/**
 * REC-17, THE PARTNER'S VIEW (lane MEMBER): the offers somebody else made that name the reader (a household partner,
 * an organisation's person), with only the reader's own parts, those parts' deliveries and the reader's own yes to a
 * money-in record (E1). ENGINE's GET /api/crowdpool/village/:slug/named (`holderViewOf`, 87698c7e).
 *
 * It sits on the campaign page, where a named person arrives: an offer's status page is its maker's and answers
 * NOT_YOURS to anyone else. A reader named nowhere, or signed out, sees nothing here. The yes goes to FLOW's
 * POST /deliveries/:id/yes with the fingerprint shown, the same door and words as the maker's own status page.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { deliveryState, needsValuation, partValue } from "@shared/crowdpool";
import { BTN_NOTICE, CARD, H2, HINT, NOTE, QUIET } from "@/components/journey/look";
import { crowdpoolApi, type CampaignRead, type HolderView } from "./api";
import { moneyMinor, villageDay, villageToday } from "./format";
import { LeftNote } from "./Leaving";
import { DisownedLine, NotMineDoor } from "./NotMineDoor";
import { partTitle } from "./OfferSummary";
import { deliveryWord, offerStateWords } from "./words";

export default function NamedOffers({ read }: { read: CampaignRead }) {
  const { t, i18n } = useLingui();
  const slug = read.campaign.slug;
  const [views, setViews] = useState<HolderView[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // K41 d: what the not-mine door's answer says, kept here: the re-read takes the door away with its record.
  const [notMineSaid, setNotMineSaid] = useState<string | null>(null);
  const [roleTitles, setRoleTitles] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    crowdpoolApi
      .named(slug)
      .then((r) => live && setViews(r.ok ? r.data.offers : []))
      .catch(() => live && setViews([]));
    return () => {
      live = false;
    };
  }, [slug, attempt]);

  // A role named under the reader reads by the role's own name, from the library, once there is one to name.
  const hasRole = (views ?? []).some((v) => v.parts.some((p) => p.kind === "role"));
  useEffect(() => {
    if (!hasRole) return;
    let live = true;
    crowdpoolApi
      .roles(slug)
      .then((r) => live && r.ok && setRoleTitles(Object.fromEntries(r.data.roles.map((x) => [x.roleId, x.name]))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug, hasRole]);

  if (!views || views.length === 0) return null;

  const { settings, table } = read;
  const today = read.campaign.today ?? villageToday(read.campaign.timezone);
  const yes = async (deliveryId: string, fingerprint: string) => {
    setBusy(true);
    setFailed(false);
    setNotMineSaid(null);
    try {
      const r = await crowdpoolApi.deliveryYes(deliveryId, fingerprint);
      if (r.ok) setAttempt((n) => n + 1);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={CARD} aria-labelledby="cp-named-h" data-named-offers="">
      <h2 id="cp-named-h" className={H2}>{t({ message: "Offers you are named on", context: "crowdpool campaign: offers others made that name the reader, REC-17" })}</h2>
      <ul className="mt-4 grid gap-4">
        {views.map((v) => {
          const awaiting = new Set(needsValuation(v, settings, table));
          return (
            <li key={v.offer.id} className={`${QUIET} grid gap-2`} data-named-offer={v.offer.id}>
              <p className="text-foreground">
                {v.namedBy?.trim()
                  ? t({ message: `${v.namedBy.trim()} named you on their offer.`, context: "crowdpool campaign: who named the reader on an offer, REC-17" })
                  : t({ message: "Someone named you on their offer.", context: "crowdpool campaign: the reader named on an offer, the maker's name not given, REC-17" })}
              </p>
              {!v.left && <p className={HINT} data-named-state={v.offer.state}>{offerStateWords(i18n, v.offer.state).title}</p>}
              {v.left && <LeftNote left={v.left} currency={settings.currency} about={(id) => v.parts.filter((p) => p.id === id).map((p) => partTitle(i18n, p, roleTitles)).join("")} />}
              {v.holders.some((h) => !h.verified) && (
                <p className={HINT} data-named-confirm="">
                  {t({ message: "Confirm your address from the email we sent you. The stewards can consider the offer once everyone named on it has confirmed.", context: "crowdpool campaign: the reader has not confirmed their address yet, K16" })}
                </p>
              )}
              {v.parts.length === 0 ? (
                <p className={HINT} data-named-no-parts="">{t({ message: "Nothing on this offer is under your name yet.", context: "crowdpool campaign: the reader named on an offer with no part of their own, REC-17" })}</p>
              ) : (
                <ul className="grid gap-2">
                  {v.parts.map((p) => {
                    const value = partValue(p, settings, table);
                    return (
                      <li key={p.id} className="grid gap-1" data-named-part={p.id}>
                        <span className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium text-foreground">{partTitle(i18n, p, roleTitles)}</span>
                          {/* K65: once they left, no figure for years that will not come: only what was confirmed. */}
                          {value.valueMinor !== null && !v.left && <span className="text-foreground">{moneyMinor(value.valueMinor, settings.currency)}</span>}
                        </span>
                        {awaiting.has(p.id) && (
                          <span className={HINT} data-named-awaiting="">{t({ message: "Awaiting a steward's valuation", context: "crowdpool summary: a part with no figure until a steward values it, K19" })}</span>
                        )}
                        {v.deliveries
                          .filter((d) => d.partId === p.id && (d.confirmed || !v.left))
                          .map((d) => {
                            const st = deliveryState({ ...d, issueHeld: d.held, offerLeft: v.offer.state === "withdrawn" }, today, settings.behindAfterDays);
                            const arrived = villageDay(d.receivedOn ?? null);
                            return (
                              <span key={d.id} className="grid gap-2" data-named-delivery={d.id} data-delivery-state={st}>
                                <span className={HINT}>
                                  {villageDay(d.dueOn) ?? d.dueOn} · {deliveryWord(i18n, st, d)}
                                </span>
                                {d.moneyIn?.awaitingYes && (
                                  <span className="grid gap-2" data-money-in-yes="">
                                    <span className={NOTE}>
                                      {arrived
                                        ? t({ message: `The stewards recorded ${moneyMinor(d.valueMinor, settings.currency)}, arriving ${arrived}. If that is your payment, say so.`, context: "crowdpool status: the person's yes to a money-in record, E1" })
                                        : t({ message: `The stewards recorded ${moneyMinor(d.valueMinor, settings.currency)}. If that is your payment, say so.`, context: "crowdpool status: the person's yes to a money-in record with no arrival day, E1" })}
                                    </span>
                                    <button type="button" className={`${BTN_NOTICE} justify-self-start`} disabled={busy} onClick={() => void yes(d.id, d.moneyIn!.fingerprint)} data-money-in-yes-button="">
                                      {t({ message: "Yes, that is my payment", context: "crowdpool status: the person's yes, E1" })}
                                    </button>
                                    {/* The record's own code stays on the page for the person who wants it, out of the sentence. */}
                                    <details className={HINT} data-money-in-code="">
                                      <summary className="min-h-11 cursor-pointer py-2">{t({ message: "The record's code", context: "crowdpool status: opens the code of the money-in record a yes answers, E1" })}</summary>
                                      <span className="block break-all">{d.moneyIn.fingerprint}</span>
                                    </details>
                                    {/* K41 d: the other answer, by the same fingerprint (the partner's own record). */}
                                    <NotMineDoor
                                      fingerprint={d.moneyIn.fingerprint}
                                      disabled={busy}
                                      onAnswer={(a) => {
                                        setFailed(false);
                                        setNotMineSaid(a.said);
                                        if (a.reread) setAttempt((n) => n + 1);
                                      }}
                                    />
                                  </span>
                                )}
                                <DisownedLine holds={d.holds} />
                              </span>
                            );
                          })}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {notMineSaid && (
        <p className={`${QUIET} mt-4 text-foreground`} role="alert" data-named-not-mine-said="">
          {notMineSaid}
        </p>
      )}
      {failed && (
        <p className={`${QUIET} mt-4 text-foreground`} role="alert" data-named-failed="">
          {t({ message: "That did not go through. Try again in a moment.", context: "crowdpool status: an act failed" })}
        </p>
      )}
    </section>
  );
}
