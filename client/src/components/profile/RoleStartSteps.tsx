/**
 * THE STEPS BEFORE YOUR ROLE STARTS, ON YOUR PROFILE (role journey L7).
 *
 * A new holder signs up and lands on their profile. When a role of theirs was
 * adopted and waits on agreements, this card is the first thing above the
 * tabs: "Before you start", every step with its door (and the role terms
 * that wait on the holder, so there is one card and no second "Your move"). The
 * confidentiality agreement is aligned with right here; the membership letter
 * opens on its own page, which is always open to somebody signed in; a paid
 * role's terms open on the application. The role starts within the hour after
 * the last one, and this card goes once nothing waits.
 *
 * Nothing waiting, nothing drawn. The words are the notice's own
 * (shared/roleStartWords.ts), so the bell and the profile say the same thing.
 *
 * THE ANSWER STAYS WHERE THE BUTTON STOOD (23 Dec 2026). The card goes with
 * its last step, and took "You aligned on ..." with it: whoever pressed Align
 * read nothing near the button. One line says what was done, takes the focus
 * the button had, and stands until they leave the page.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { ArrowRight, Check, Hourglass } from "lucide-react";
import { START_WORDS, type StartStep } from "@shared/roleStartWords";
import { SEAT_OPENS_WORDS } from "@shared/openProposalDecide";
import ConfidentialityCard from "@/components/alignment/ConfidentialityCard";
import { arriveAt } from "@/lib/confirmTrip";
import { authToken } from "@/lib/gameApi";
import { call, fetchMyAlignments } from "@/components/alignment/alignmentsApi";
import { waitingOnYou } from "./YourMoveCard";

type Waiting = { applicationId: string; roles: string[]; steps: Array<{ step: StartStep; href: string }>; waitsForSeat?: boolean };

/**
 * `embedded`: drawn inside the profile's "Your path" card (the Root), which
 * already frames it and says the next step, so this is the list of agreements
 * and their doors with a small heading and no frame of its own.
 */
export default function RoleStartSteps({ className = "", onShown, embedded = false, skipHref }: { className?: string; onShown?: (shown: boolean) => void; embedded?: boolean; skipHref?: string | null } = {}) {
  const [waiting, setWaiting] = useState<Waiting[] | null>(null);
  /** Role terms that wait on this reader and are not one of the steps above: they are listed here too, so "Your move" has no second card (audit M8). */
  const [extra, setExtra] = useState<Array<{ key: string; title: string; href: string }>>([]);

  const { t } = useLingui();
  const line = useRef<HTMLParagraphElement>(null);
  /** What their press here did: every role started, all agreed and the start still to come, or this one agreed. */
  const [done, setDone] = useState<{ is: "started" | "soon" | "aligned"; roles: number } | null>(null);

  /** What waits now, or null when it could not be read: then what is in hand stays. */
  const load = useCallback(
    () =>
      call<{ waiting: Waiting[] }>("/api/profile/role-start-steps").then((a) => {
        const now = a.ok ? (a.data.waiting ?? []) : null;
        setWaiting((was) => now ?? was ?? []);
        return now;
      }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const aligned = () => {
    const roles = (waiting ?? []).reduce((n, w) => n + w.roles.length, 0);
    void load().then((now) => {
      const agreed = !!now && now.every((w) => w.steps.length === 0);
      setDone({ is: agreed && !now.length ? "started" : agreed && !now.some((w) => w.waitsForSeat) ? "soon" : "aligned", roles });
    });
  };
  useEffect(() => (done ? arriveAt(() => line.current) : undefined), [done]);
  const count = done?.roles ?? 1;
  const answer = done && (
    <p ref={line} tabIndex={-1} data-aligned-here={done.is} className="flex scroll-mt-28 items-start gap-2 text-base font-semibold text-foreground focus:outline-none">
      <Check className="mt-1 size-4 shrink-0 text-notice" aria-hidden="true" />
      {done.is === "started"
        ? t({ message: `${plural(count, { one: "Aligned. Your role starts now.", other: "Aligned. Your roles start now." })}`, context: "before you start, right after the last agreement was aligned with" })
        : done.is === "soon"
          ? t({ message: `${plural(count, { one: "Aligned. Your role starts within the hour.", other: "Aligned. Your roles start within the hour." })}`, context: "before you start, right after the last agreement was aligned with" })
          : t({ message: "Aligned.", context: "before you start, right after an agreement was aligned with and others wait" })}
    </p>
  );
  // Every step any waiting role still asks, once each, in the order they are met.
  const allSteps = Array.from(new Map((waiting ?? []).flatMap((w) => w.steps).map((s) => [s.step, s])).values());
  // D-09: inside the path card, the step the card's own act already opens is not drawn a second time.
  const steps = skipHref ? allSteps.filter((s) => s.href !== skipHref) : allSteps;
  const shown = !!waiting && waiting.length > 0;
  const hasTermsStep = allSteps.some((s) => s.step === "terms");
  useEffect(() => {
    onShown?.(shown);
  }, [shown, onShown]);
  useEffect(() => {
    if (!shown || !authToken()) return;
    let alive = true;
    void fetchMyAlignments().then((r) => {
      if (!alive || !r.ok) return;
      setExtra(
        waitingOnYou(r.data?.alignments)
          .filter((a) => (a.kind ?? "seat_terms") === "seat_terms" && !hasTermsStep)
          .map((a) => ({ key: `${a.textId ?? a.title}-${a.version}`, title: a.title, href: a.href ?? "/season#aligned" })),
      );
    });
    return () => {
      alive = false;
    };
  }, [shown, hasTermsStep]);

  if (!shown || !waiting) return answer;
  const extraLeft = skipHref ? extra.filter((x) => x.href !== skipHref) : extra;
  const roles = waiting.flatMap((w) => w.roles);
  // Every seat taken (audit B3): the honest line, never "within the hour".
  const full = waiting.filter((w) => w.waitsForSeat).flatMap((w) => w.roles);
  // Nothing left to say once the card's own act is taken out: no second box.
  if (embedded && steps.length === 0 && extraLeft.length === 0 && full.length === 0) return answer;
  return (
    <section
      id="before-you-start"
      aria-labelledby="role-start-h"
      data-role-start-steps=""
      className={`scroll-mt-28 ${embedded ? "rounded-xl border border-border bg-muted p-4 text-card-foreground" : "rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-sm"} ${className}`}
    >
      <h2 id="role-start-h" className={`flex items-center gap-2 font-display font-bold text-foreground ${embedded ? "text-lg" : "text-xl"}`}>
        <Hourglass className="size-5 shrink-0 text-notice" aria-hidden="true" />
        {steps.length === 0 && extraLeft.length === 0 && full.length ? SEAT_OPENS_WORDS.heldTitle : START_WORDS.cardTitle}
      </h2>
      {roles.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{roles.join(", ")}</p>}
      {answer && <div className="mt-3">{answer}</div>}
      <ol className="mt-4 grid gap-3">
        {steps.map((s) => (
          <li key={s.step} data-step={s.step} className="text-sm text-foreground">
            {s.step === "confidentiality" ? (
              // The card names the step in its own heading, so it reads once, and it sits inside this card without a second frame.
              <ConfidentialityCard onAligned={aligned} embedded />
            ) : (
              <Link href={s.href} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
                {START_WORDS.step[s.step]}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
          </li>
        ))}
        {extraLeft.map((x) => (
          <li key={x.key} data-step="terms-waiting" className="text-sm text-foreground">
            <Link href={x.href} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
              {START_WORDS.alignWith(x.title)}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
      {/* Inside the path card the day the role starts is said once, above, by the path itself: only the full-role line stays (STATE_MAP C2). */}
      {(!embedded || full.length > 0) && (
        <p className="mt-4 text-xs text-muted-foreground" data-start-after={full.length ? "seat" : "hour"}>
          {full.length ? (steps.length || extraLeft.length ? SEAT_OPENS_WORDS.after(full) : SEAT_OPENS_WORDS.held(full)) : START_WORDS.after}
        </p>
      )}
    </section>
  );
}
