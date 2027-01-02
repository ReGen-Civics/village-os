/**
 * YOUR OFFERS AND REPLIES, IN YOUR PROFILE (the lead, 8 Dec 2026, 59a: "yes and make a process in the profile for
 * tracking their offers and counters"). Every offer and counter-offer on your application: who offered what, when,
 * what is waiting on whom, and your own replies, newest first (shared/offerTrail.ts).
 *
 * Read from the applicant's own door, by the same proofs as their answers: signed in, the emailed link, or this
 * device's verified visit. The amounts in it are theirs, and nobody else's page draws this. You answer on your
 * application's page, where the changed terms are (pages/ApplicationStatus.tsx `ChangedTerms`).
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { EYEBROW, HINT, LABEL, LINK_DOOR, TILE } from "@/components/journey/look";
import type { OfferTrail as Trail, TrailItem, TrailLine } from "@shared/offerTrail";
import { editFetch } from "@/components/fireflyPath/editDoors";
import { useWhenWords } from "@/components/openProposal/ProposalVersions";

/** Where the trail is read: the emailed link's door, the signed-in one, or this device's verified visit. */
export function offersDoor(ref: string, token: string | null, signedIn: boolean): string {
  const r = encodeURIComponent(ref);
  if (token) return `/api/application-status/${r}/offers?token=${encodeURIComponent(token)}`;
  return signedIn ? `/api/governance/applications/${r}/offers` : `/api/application-status/${r}/offers`;
}

function trailOf(raw: unknown): Trail | null {
  const t = raw && typeof raw === "object" ? (raw as { trail?: unknown }).trail : null;
  if (!t || typeof t !== "object" || !Array.isArray((t as Trail).items)) return null;
  const o = t as Trail;
  return { ...o, onYou: Array.isArray(o.onYou) ? o.onYou : [], onUs: Array.isArray(o.onUs) ? o.onUs : [] };
}

/**
 * `answerHref`: your application's page, where you answer. Without one (the visitor profile), the line says where
 * that page is.
 */
export default function OfferTrail({ applicationRef, token = null, signedIn, answerHref }: { applicationRef: string; token?: string | null; signedIn: boolean; answerHref?: string }) {
  const { t } = useLingui();
  const [trail, setTrail] = useState<Trail | null>(null);
  useEffect(() => {
    let live = true;
    editFetch(offersDoor(applicationRef, token, signedIn), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setTrail(trailOf(d)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [applicationRef, token, signedIn]);
  const when = useWhenWords(trail?.items.map((i) => i.at) ?? []);
  if (!trail) return null;

  const choice = (c: TrailLine["choice"]) =>
    c === "accept" ? t({ message: "I accept", context: "offer trail: a choice on one setting" }) : t({ message: "Let's talk", context: "offer trail: a choice on one setting" });
  const heading = (i: TrailItem) =>
    i.kind === "offered"
      ? t({ message: "We offered", context: "offer trail: one entry, the village's counter-offer" })
      : i.kind === "answered"
        ? t({ message: "You answered", context: "offer trail: one entry, the applicant's reply" })
        : i.asNow
          ? t({ message: "You proposed, as your terms stand now", context: "offer trail: one entry, the applicant's proposal after they changed its terms" })
          : t({ message: "You proposed", context: "offer trail: one entry, the applicant's proposal" });
  const answerWhere = answerHref ? (
    <a href={answerHref} className={LINK_DOOR} data-offer-trail-answer="">
      {t({ message: "Answer on your application's page", context: "offer trail: link to the page where the applicant answers" })}
    </a>
  ) : (
    <span>{t({ message: "You answer on your application's page, linked in the email we sent you.", context: "offer trail: where the applicant answers, from the visitor profile" })}</span>
  );

  return (
    <details className={`${TILE} mt-4 min-w-0`} data-offer-trail={applicationRef}>
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 font-semibold text-foreground">
        {t({ message: "Offers and replies", context: "offer trail: the heading" })}
        {trail.onYou.length > 0 && <span className="text-sm font-normal text-notice">{t({ message: `${trail.onYou.length} waiting on you`, context: "offer trail: how many changed settings wait for the applicant's answer" })}</span>}
      </summary>
      <div className="mt-2 grid min-w-0 gap-2" data-offer-trail-waiting="">
        {!trail.open ? (
          <p className={HINT}>{t({ message: "This is decided, so its terms are closed.", context: "offer trail: the application is decided" })}</p>
        ) : !trail.countered ? (
          <p className={HINT}>{t({ message: "We have not offered different terms. Your proposal stands as you sent it.", context: "offer trail: no counter-offer yet" })}</p>
        ) : trail.agreed ? (
          <p className={HINT}>{t({ message: "Everything we changed is agreed.", context: "offer trail: every changed setting accepted" })}</p>
        ) : null}
        {trail.open && trail.onYou.length > 0 && (
          <p className="text-sm text-foreground" data-offer-trail-on-you="">
            {t({ message: `Waiting on you: ${trail.onYou.join(", ")}.`, context: "offer trail: the changed settings the applicant has not answered" })} {answerWhere}
          </p>
        )}
        {trail.open && trail.onUs.length > 0 && (
          <p className="text-sm text-foreground" data-offer-trail-on-us="">
            {t({ message: `Waiting on us: you asked to talk about ${trail.onUs.join(", ")}.`, context: "offer trail: the settings the applicant asked to talk about" })}
          </p>
        )}
      </div>
      <ol className="mt-3 grid grid-cols-[minmax(0,1fr)] divide-y divide-border">
        {trail.items.map((i, n) => (
          <li key={`${i.at}-${i.kind}-${n}`} className="min-w-0 py-3" data-offer-trail-item={i.kind} data-offer-trail-who={i.who}>
            <p className={EYEBROW}>{when(i.at)}</p>
            <p className={`mt-1 ${LABEL}`}>{heading(i)}</p>
            <ul className="mt-1 grid gap-1">
              {i.lines.map((l, k) => (
                <li key={`${l.label}-${k}`} className="min-w-0 break-words text-sm text-foreground">
                  <span className="font-semibold">{l.label}:</span>{" "}
                  {l.choice ? (
                    <>
                      {choice(l.choice)}
                      {l.note ? <span className="whitespace-pre-wrap text-muted-foreground">{`, "${l.note}"`}</span> : null}
                    </>
                  ) : l.to != null ? (
                    <span className="whitespace-pre-wrap">{l.to}</span>
                  ) : (
                    <span>{t({ message: "back to the role's own wording", context: "offer trail: a changed setting returned to the role's suggestion" })}</span>
                  )}
                  {i.kind === "offered" && l.from != null && (
                    <span className="block whitespace-pre-wrap text-muted-foreground">{t({ message: `Before: ${l.from}`, context: "offer trail: what a changed setting said before" })}</span>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </details>
  );
}
