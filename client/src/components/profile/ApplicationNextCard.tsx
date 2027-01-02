/**
 * YOUR APPLICATION'S NEXT STEP, on your own profile (the lead, 27 Nov 2026: "show them clearly their next step in
 * their profile"). The same stage, next step, role and booking button as your application's own page
 * (pages/ApplicationStatus.tsx), drawn from the same words (shared/applicantWords.ts `statusView`), so the two never
 * disagree. The booking button names the role only ("Book with Ops").
 *
 * It reads `/api/me/application-next`: your newest application still waiting, and only one this account is trusted to
 * be. None waiting, or not signed in: it draws nothing, and the profile reads as before.
 *
 * Before it, a proposal begun in this browser and not sent, with the way back to it (UnfinishedProposals.tsx).
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { authToken, gameFetch } from "@/lib/gameApi";
import { BTN_NOTICE, BTN_PRIMARY, CARD_FEATURED, DOOR, EYEBROW } from "@/components/journey/look";
import { chooseApplicantLanguage } from "@shared/applicantLanguage";
import { sayOnProfile, statusView, type StatusServedForView } from "@shared/applicantWords";
import { keepsAny } from "@/components/fireflyPath/draftKeyStart";
import { editPath } from "@/components/fireflyPath/editDoors";
import BookedIt from "@/components/openProposal/BookedIt";
import OfferTrail from "@/components/openProposal/OfferTrail";
// Asking for social links, then a headshot, on an application sent before the form asked (the lead, 8 Dec 2026).
const FacesAsk = lazy(() => import("@/components/openProposal/FacesAsk"));
const UnfinishedProposals = lazy(() => import("@/components/fireflyPath/UnfinishedProposals")); // fetched only where this browser keeps one

type Next = { ref: string; status: StatusServedForView & { locale?: string } };

export default function ApplicationNextCard() {
  const [unsent] = useState(keepsAny);
  return (
    <>
      {unsent && <Suspense fallback={null}><UnfinishedProposals /></Suspense>}
      <NextStep />
    </>
  );
}

function NextStep() {
  const { t, i18n } = useLingui();
  const [next, setNext] = useState<Next | null>(null);
  useEffect(() => {
    if (!authToken()) return;
    let alive = true;
    void (async () => {
      try {
        const res = await gameFetch("/api/me/application-next", { cache: "no-store" });
        const data = res.ok ? await res.json().catch(() => null) : null;
        if (alive && data?.next?.ref && data.next.status) setNext(data.next as Next);
      } catch {
        /* Nothing to show: the profile reads as before. */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  if (!next) return null;
  const lang = chooseApplicantLanguage({ chosenOnSite: i18n.locale, profile: next.status.locale ?? null }).language;
  const view = statusView(lang, next.status);
  const page = `/application-status/${encodeURIComponent(next.ref)}`;
  const book = view.booking?.book && "links" in view.booking.book ? view.booking.book.links.filter((l) => /^https:\/\//.test(l.url)) : [];
  // The card draws the act's own button: its line then points nowhere else (QA pass 1).
  const ownButton = book.length > 0 || !!view.tasks?.some((task) => task.external && task.href);
  // "I've booked it" beside the booking (the lead, 27 Nov 2026), signed in as the applicant.
  const b = next.status.bookNow;
  const bookedIt = view.booking && b && !!b.links?.length && next.status.outcome == null ? (
    <BookedIt
      booked={b.booked ?? null}
      zone={b.zone ?? ""}
      lang={lang}
      url={`/api/governance/applications/${encodeURIComponent(next.ref)}/booked`}
      onSaved={(at) => setNext((cur) => (cur && cur.status.bookNow ? { ...cur, status: { ...cur.status, bookNow: { ...cur.status.bookNow, booked: at } } } : cur))}
    />
  ) : null;
  return (
    <section aria-labelledby="application-next-heading" className={CARD_FEATURED} data-application-next={next.ref}>
      <p className={EYEBROW}>{t({ message: "Your proposal", context: "profile: the applicant's next-step card, kicker" })}</p>
      <h2 id="application-next-heading" className="mt-1 font-display text-2xl font-bold text-foreground">
        {view.stepWords}
      </h2>
      {/* The page's line points "below"; here it points to the application's page, where the form is. */}
      <p className="mt-1 text-lg text-foreground" data-application-next-move="">{sayOnProfile(lang, view.move, ownButton)}</p>
      {view.average && <p className="mt-1 text-sm text-muted-foreground" data-application-next-average="">{view.average}</p>}
      {/* With the stage's buttons below, the same acts are drawn once, there. */}
      {!view.tasks?.length && (view.primary || book.length > 0) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {view.primary && (
            <a href={`${page}${view.primary.href}`} className={BTN_PRIMARY} data-application-next-primary="">
              {view.primary.label}
            </a>
          )}
          {book.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={view.bookGold ? BTN_PRIMARY : BTN_NOTICE} data-application-next-book="">
              {l.label}
            </a>
          ))}
        </div>
      )}
      {!view.tasks?.length && bookedIt && <div className="mt-2">{bookedIt}</div>}
      {/* The stage's buttons, the same as on the application's page (the lead, 27 Nov 2026). */}
      {view.tasks && view.tasks.length > 0 && (
        <ul className="mt-4 grid gap-2" data-application-next-tasks="">
          {view.tasks.map((task) => (
            <li key={task.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3" data-application-next-task={task.key}>
              <span className="min-w-0">
                <span className="block font-semibold text-foreground">{task.label}</span>
                <span className={`block text-sm ${task.done ? "text-open" : "text-muted-foreground"}`}>{task.state}</span>
              </span>
              {task.action && task.href && (
                <a href={task.external ? task.href : task.key === "proposal" ? editPath(next.ref) : `${page}${task.href}`} className={BTN_NOTICE} {...(task.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                  {task.action}
                </a>
              )}
              {task.key === "conversation" && bookedIt && <div className="basis-full">{bookedIt}</div>}
            </li>
          ))}
        </ul>
      )}
      {/* Asking for social links, then a headshot (the lead, 8 Dec 2026): a tile like the stage's own rows, above the doors. */}
      {next.ref.startsWith("op-") ? (
        <div className="mt-4">
          <Suspense fallback={null}>
            <FacesAsk applicationRef={next.ref} token="" inCard />
          </Suspense>
        </div>
      ) : null}
      {/* Anything on it can still change, in place on its own form (the lead, 8 Dec 2026), until it goes to the anchor circle. */}
      {next.status.sixStages?.refine.open && next.status.outcome == null && !view.tasks?.some((task) => task.key === "proposal" && !!task.action) && (
        <a href={editPath(next.ref)} className={`mt-4 ${DOOR}`} data-application-next-change="">
          {t({ message: "Change your application", context: "profile: the applicant's next-step card, change the application in place" })}
          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </a>
      )}
      {/* Every offer and counter-offer, and what waits on whom (the lead, 8 Dec 2026, 59a). An open proposal's only. */}
      {next.ref.startsWith("op-") && <OfferTrail applicationRef={next.ref} signedIn answerHref={page} />}
      <a href={page} className={`mt-4 ${DOOR}`} data-application-next-open="">
        {t({ message: "Open your proposal", context: "profile: the applicant's next-step card, link to the status page" })}
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </a>
    </section>
  );
}
