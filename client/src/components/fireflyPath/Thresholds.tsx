/**
 * THE THRESHOLDS of the application (game feel wave 2, lane 1 option B; the
 * founding register since Phase A, 11 Nov 2026):
 * "Check your email" after sending, and "Confirmed" from the email's link.
 * You and the village are two circles (the nature kit's Vesica): they touch
 * when you send, and meet when you confirm.
 *
 * PHONE AND DESKTOP. On a phone the drawing leads, one column, and the one act
 * rides within thumb reach above the tab bar. On a desk the page uses its
 * width: the threshold beside a panel of lit side paths to walk while you wait,
 * never a narrow column alone (verify B11, 542px at 1280).
 *
 * Kept apart from pages/ProposeARole.tsx so the form stays one reading
 * (scripts/check-file-lines.mjs); the page re-exports ConfirmProposal.
 */
import type { ComponentProps } from "react";
import { LazyStateNote } from "@/components/ComingSoonLazy";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { useGameConfig } from "@/lib/gameApi";
import { ArrowRight, MailOpen, PenLine, UserRound } from "lucide-react";
import Layout from "@/components/Layout";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, DOOR, EYEBROW, H1, HINT, LEDE, TILE, WORLD } from "@/components/journey/look";
import { Fireflies, Vesica } from "@/components/journey/nature";
import { BreathingLoader } from "@/components/natural";
import { NextForRoles } from "@/components/openProposal/RoleCardBridge";
import { i18n } from "@/i18n/i18n";
import { LOCALE_STORAGE_KEY, useLocale } from "@/i18n/LocaleProvider";
import { storedText } from "@/lib/safeStorage";
import { isApplicantLanguage } from "@shared/applicantWords";
import { OPEN_CONFIRM_HOURS, type StepAfterSubmit } from "@shared/openProposals";
import { confirmBy, inboxFor, replyByMoons } from "./stones";
import { AnotherRoleDoor } from "./RestoredNote";
import { applyWordT } from "./applyWordsT";
import { useOptionalAuth } from "@/contexts/AuthContext";

/** Where a person follows their proposal from their own profile: a member's profile, else the visitor's, at its list. */
export const VISITOR_APPLICATIONS_HREF = "/visitor#applications";

/**
 * "CHECK IT ANY TIME IN YOUR PROFILE" (ops, 7 Dec 2026: at the end, remind them they can check their status in their
 * profile, with a link). Every threshold after Send carries it, so the last screen of the journey names the place to
 * come back to. A member's profile shows the waiting application on its first tab; a visitor's lists every one of theirs.
 */
export function FollowInProfile() {
  const { t } = useLingui();
  const member = !!useOptionalAuth()?.user;
  return (
    <div className={`${TILE} flex flex-wrap items-center justify-between gap-3`} data-follow-in-profile="">
      <p className="min-w-0 flex-1 text-sm text-foreground">
        {t({ message: "You can check where your proposal is any time in your profile.", context: "after sending a proposal: where to follow it" })}
      </p>
      <a href={member ? "/profile" : VISITOR_APPLICATIONS_HREF} className={BTN_SECONDARY} data-profile-link="">
        <UserRound className="size-4" aria-hidden="true" />
        {t({ message: "Open your profile", context: "after sending a proposal: the link to the profile" })}
      </a>
    </div>
  );
}

// The other ways to build, shown only after a send: loaded then, so the application's first view does not carry them
// (scripts/route-first-view.json, /propose-a-role).
const ContributorRoutes = lazy(() => import("@/components/ContributorRoutes"));

const BUTTON = `${BTN_PRIMARY} py-3`;

/** What the server said when the proposal went: its words, the address, when, and the days to a first reply. */
export interface SentNote {
  message: string;
  to: string;
  at: Date;
  replyMoons: number | null;
  /** The roles applied for open after the founding team (Rye, 14 Nov 2026): the reply waits, and the page says so. */
  afterFounding?: boolean;
  /** The role applied for is coming soon (Rye, 16 Nov 2026): the confirmation repeats that interviews may take a while. */
  comingSoon?: boolean;
  /** The role applied for is a future venture: the confirmation repeats what holding one means and what the pitch covers. */
  futureVenture?: boolean;
  /** Kept although our confirmation email failed (server/lib/openProposalKept.ts): the application is in, the address not confirmed yet. */
  kept?: boolean;
  /** The applicant's own status page, shown once here when no email could carry it. Only an address of its own. */
  statusPath?: string | null;
  /**
   * Confirmed as it was sent (the lead's Q4, 7 Dec 2026): the address had already been proved at the entrance on this
   * device, so no link was emailed and the page goes straight to Confirmed, with its dated steps.
   */
  confirmed?: boolean;
  steps?: StepAfterSubmit[];
}

/** A status page address of its own, or null. */
const ownStatusPath = (v: unknown): string | null => (typeof v === "string" && v.startsWith("/application-status/") ? v : null);
/** The dated steps after submit the server carried, checked. */
const stepsFrom = (v: unknown): StepAfterSubmit[] => (Array.isArray(v) ? v.filter((x: any) => x && typeof x.name === "string" && typeof x.when === "string").slice(0, 8) : []);

/** The confirmed-at-send part of a send's answer, for a SentNote: nothing unless the server says it confirmed. */
export function confirmedFrom(data: any): Pick<SentNote, "confirmed" | "statusPath" | "steps"> {
  return data?.confirmed === true ? { confirmed: true, statusPath: ownStatusPath(data.statusPath), steps: stepsFrom(data.steps) } : {};
}

export function prefersStill(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}


export function Shell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <Layout>
      <div className={`${WORLD} py-10 sm:py-14`}>
        <div className={`container ${wide ? "max-w-6xl" : "max-w-2xl"}`}>{children}</div>
      </div>
    </Layout>
  );
}

export function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section aria-live="polite" className="rounded-2xl border border-border bg-card p-8 shadow-sm">
      <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold text-card-foreground outline-none">
        {title}
      </h1>
      <div className="mt-3 text-muted-foreground">{children}</div>
    </section>
  );
}

/** A day and time in the reader's own language and zone, for a dated step. */
function whenWords(d: Date, withTime: boolean): string {
  try {
    return new Intl.DateTimeFormat(i18n.locale || "en", withTime ? { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" } : { weekday: "long", day: "numeric", month: "long" }).format(d);
  } catch {
    return d.toDateString();
  }
}

/**
 * WHAT HAPPENS NEXT, after an application is sent and after it is confirmed:
 * the one place these words live on this side (Phase A coordination note).
 * Lane A2 owns the applicant's list of steps after submit (received, our
 * review, invitation, conversations, decision, first cycle). The confirmed
 * page draws that list whenever the confirm route carries it (`steps`, from
 * `stepsAfterSubmit` in shared/openProposals.ts, A2's one list); these
 * two short lines are the fallback, and the sent page's own two.
 */
export function useWhatComesNext(): (at: { confirmBy?: string; replyBy?: string }) => string[] {
  const { t } = useLingui();
  return (at) => {
    const steps: string[] = [];
    if (at.confirmBy !== undefined) {
      const until = at.confirmBy;
      steps.push(t({ message: `Open the link in that email by ${until}. Until you do, nothing reaches us, and after that we delete what you sent.`, context: "founding application next" }));
    }
    const by = at.replyBy;
    steps.push(
      by
        ? t({ message: `Our review: we read every proposal, and write to you by ${by}, with an invitation to the conversations or with our thanks.`, context: "founding application next" })
        : t({ message: "Our review: we read every proposal, and write to you with an invitation to the conversations or with our thanks.", context: "founding application next" }),
    );
    return steps;
  };
}

/**
 * THE DOORS TO WALK WHILE YOU WAIT: pages every village has, open to a
 * visitor. Beside the threshold on a desk, and under it on a phone. The
 * founding register: no game words here (Phase A brief).
 */
function WhileYouWait() {
  const { t } = useLingui();
  const doors: Array<[string, string, string]> = [
    ["/roles", t({ message: "Meet the other roles", context: "while you wait" }), t({ message: "Who you would work beside", context: "while you wait" })],
    ["/love-letter", t({ message: "Read the Love Letter slowly", context: "while you wait" }), t({ message: "How we live together", context: "while you wait" })],
  ];
  return (
    <nav aria-labelledby="wait-doors-h" className={`${CARD} grid gap-3`} data-wait-doors="">
      <h2 id="wait-doors-h" className={EYEBROW}>
        {t({ message: "While you wait", context: "founding application wait" })}
      </h2>
      <ul className="grid gap-2">
        {doors.map(([href, title, line]) => (
          <li key={href}>
            <Link href={href} className={`jw-btn min-h-14 ${DOOR}`}>
              <span className="grid min-w-0 flex-1">
                <span>{title}</span>
                <span className="text-xs font-normal text-muted-foreground">{line}</span>
              </span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      {/* The other three ways to build, in the same panel (QA, 23 Nov 2026: one "While you wait", never two). No second
          reply promise: the page already says when we reply, from the same village number (ReplyPromise). */}
      <div className="mt-2 border-t border-border pt-4" data-wait-routes="">
        <Suspense fallback={null}><ContributorRoutes variant="links" register="founding" except={["team"]} heading={t({ message: "You can also", context: "after an application: the other ways to build, under While you wait" })} headingAs="h3" /></Suspense>
      </div>
    </nav>
  );
}

/**
 * The same words as the four ways' `useReplyPromise` (components/ContributorRoutes.tsx), said here without importing
 * that module, which this page loads lazily to keep the application's first view small.
 */
function useThresholdReplyPromise(): string {
  const { t } = useLingui();
  const n = useGameConfig()?.replyWindowMoons;
  const moons = typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 6 ? n : 1;
  return moons === 1
    ? t({ message: "You'll hear from us within one moon cycle.", context: "after sending a proposal: when you hear back" })
    : t({ message: `You'll hear from us within ${moons} moon cycles.`, context: "after sending a proposal: when you hear back, more than one moon" });
}

/**
 * WHEN WE REPLY, ONCE THEY HAVE SENT (the lead, 24 Nov 2026: "for all proposals they'll hear within 1 moon cycle"):
 * the village's own window in moon cycles, `org.reply_window_moons` (useReplyPromise). Nothing when the server sent
 * no days: a role after the founding team says its own wait.
 */
export function ReplyPromise({ moons }: { moons: number | null }) {
  const promise = useThresholdReplyPromise();
  if (!moons) return null;
  return (
    <p className="font-semibold text-foreground" data-reply-promise="">
      {promise}
    </p>
  );
}

/** The link in the confirmation email: a threshold, where you and the village meet. */
export function ConfirmProposal() {
  const { t } = useLingui();
  const locale = useLocale();
  const gone = t({ message: `That link has run out or was already used. If you opened it before, your proposal is already with us, and the email we sent then has the link to its page. If not, send your proposal again and open the new link within ${OPEN_CONFIRM_HOURS} hours.`, context: "founding application confirm" });
  const [said, setSaid] = useState<{ ok: boolean; message: string; statusPath?: string | null; replyMoons?: number | null; steps?: StepAfterSubmit[] } | null>(null);
  const [met, setMet] = useState(false);
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    // No token, nothing to confirm: say so here and send nothing, so opening the bare address never writes.
    if (!token) {
      setSaid({ ok: false, message: gone });
      return;
    }
    fetch("/api/open-proposals/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        // The applicant's own page (role journey L5): shown once here as well as mailed, and only an address of its own.
        const statusPath = ownStatusPath(data?.statusPath);
        // The page speaks the language they proposed in, unless this browser has already chosen one.
        if (r.ok && isApplicantLanguage(data?.locale) && data.locale !== i18n.locale && !storedText("local", LOCALE_STORAGE_KEY) && locale.supported.includes(data.locale)) locale.setLocale(data.locale);
        const replyMoons = typeof data?.replyMoons === "number" ? data.replyMoons : null;
        // The steps after submit, in their language, when the server carries them (the slot in shared/openProposals.ts).
        const steps = stepsFrom(data?.steps);
        setSaid({ ok: r.ok, message: typeof data?.message === "string" ? data.message : typeof data?.error === "string" ? data.error : gone, statusPath, replyMoons, steps });
      })
      .catch(() => setSaid({ ok: false, message: gone }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The two circles meet once the page is up, so the meeting is seen.
  useEffect(() => {
    if (!said?.ok) return;
    const id = window.setTimeout(() => setMet(true), prefersStill() ? 0 : 250);
    return () => window.clearTimeout(id);
  }, [said?.ok]);

  if (!said) {
    return (
      <Shell>
        <BreathingLoader label={t({ message: "Confirming your proposal", context: "founding application confirm" })} showLabel />
      </Shell>
    );
  }
  if (!said.ok) {
    return (
      <Shell>
        <Notice title={t`That link didn't work`}>
          <p>{applyWordT(said.message)}</p>
          <a href="/propose-a-role" className={`${BUTTON} mt-6`}>
            {t({ message: "Make a proposal again", context: "founding application confirm" })}
          </a>
        </Notice>
      </Shell>
    );
  }
  return <ConfirmedBody met={met} replyMoons={said.replyMoons ?? null} steps={said.steps} statusPath={said.statusPath ?? null} />;
}

/**
 * THE CONFIRMED PAGE: the circles met, the dated steps, the status link and the profile. The emailed link opens it
 * (ConfirmProposal), and so does a send from an address already proved at the entrance (SentThreshold). `children`
 * go under the profile line: the other roles, after a send.
 */
function ConfirmedBody({ met, replyMoons, steps, statusPath, children }: { met: boolean; replyMoons: number | null; steps?: StepAfterSubmit[]; statusPath: string | null; children?: React.ReactNode }) {
  const { t } = useLingui();
  const whatComesNext = useWhatComesNext();
  const said = { replyMoons, steps, statusPath };
  const by = said.replyMoons ? replyByMoons(new Date(), said.replyMoons) : null;
  const byWords = by ? whenWords(by, false) : "";
  return (
    <Shell wide>
      <div data-hides-fab-phone="" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start" data-threshold="confirmed">
        <section aria-live="polite" className={`${CARD} grid gap-5 text-center lg:text-left`}>
          <div className="flex justify-center lg:justify-start">
            <Vesica met={met} size="lg" label={t({ message: "You and the village, met", context: "open proposal confirmed drawing" })} names={[t({ message: "You", context: "open proposal confirmed drawing" }), t({ message: "The village", context: "open proposal confirmed drawing" })]} />
          </div>
          <ConfirmedHeading title={t({ message: "Confirmed", context: "open proposal confirm" })} />
          <p className={`${LEDE} mx-auto lg:mx-0`}>{t({ message: "Your proposal is with us now. We read every word, and we write to you by email.", context: "founding application confirm" })}</p>
          <ReplyPromise moons={said.replyMoons ?? null} />
          <ol className="grid gap-2 text-left text-sm text-foreground" data-dated-steps="">
            {said.steps?.length
              ? said.steps.map((step) => (
                  <li key={step.key || step.name} className={TILE} data-step-after={step.key}>
                    <span className="font-semibold">{step.name}</span> <span className="text-muted-foreground">{step.when}</span>
                  </li>
                ))
              : whatComesNext(by ? { replyBy: byWords } : {}).map((line) => (
                  <li key={line} className={TILE}>
                    {line}
                  </li>
                ))}
          </ol>
          {said.statusPath && (
            <div className="sticky bottom-[calc(var(--tabbar-h)+0.75rem)] z-10 grid justify-items-center gap-2 lg:static lg:justify-items-start">
              <Fireflies block>
                <a href={said.statusPath} className={`${BUTTON} w-full sm:w-auto`} data-status-link="">
                  {t({ message: "Follow your proposal", context: "founding application confirm" })}
                  <ArrowRight className="size-5" aria-hidden="true" />
                </a>
              </Fireflies>
            </div>
          )}
          {said.statusPath && <p className={HINT}>{t`We emailed you this link too. Keep it to yourself: it is how we know it is you.`}</p>}
          <FollowInProfile />
          {children}
        </section>
        <aside className="grid gap-4">
          <WhileYouWait />
        </aside>
      </div>
    </Shell>
  );
}

export function ConfirmedHeading({ title }: { title: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <h1 ref={heading} tabIndex={-1} className={`${H1} outline-none`}>
      {title}
    </h1>
  );
}


/**
 * THE SENT THRESHOLD: two circles that touch and have not met yet. The inbox
 * when we know the provider, a way to fix the address, the next steps with
 * their dates, and paths to walk while you wait. No resend: the server has no
 * route for it, so "fix the address" sends a fresh proposal, and one nobody
 * confirms is deleted on its own.
 */
/**
 * KEPT, THOUGH OUR EMAIL FAILED (Rye, 14 Nov 2026: "we still get the
 * application even if the email is broken"). No inbox to open and nothing to
 * confirm yet: the application is in, we say so, and the status page is
 * offered here because no email could carry it.
 */
function KeptThreshold({ sent, roles, onAnother }: { sent: SentNote; roles: ComponentProps<typeof NextForRoles>["roles"]; onAnother?: () => void }) {
  const { t } = useLingui();
  return (
    <Shell wide>
      <div data-hides-fab-phone="" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start" data-threshold="kept">
        <section aria-live="polite" className={`${CARD} grid gap-5`}>
          <div className="flex justify-center lg:justify-start">
            <Vesica met={false} size="lg" label={t({ message: "You and the village, about to meet", context: "open proposal sent drawing" })} names={[t({ message: "You", context: "open proposal sent drawing" }), t({ message: "The village", context: "open proposal sent drawing" })]} />
          </div>
          <ConfirmedHeading title={t({ message: "We have your proposal", context: "open proposal kept" })} />
          <p className={LEDE}>{sent.message}</p>
          <ReplyPromise moons={sent.replyMoons} />
          <LazyStateNote role={sent} />
          {sent.statusPath && (
            <div className="sticky bottom-[calc(var(--tabbar-h)+0.75rem)] z-10 flex flex-wrap items-center gap-3 lg:static">
              <Fireflies block className="w-full sm:w-auto">
                <a href={sent.statusPath} className={`${BUTTON} w-full sm:w-auto`} data-status-link="">
                  {t({ message: "Follow your proposal", context: "founding application confirm" })}
                  <ArrowRight className="size-5" aria-hidden="true" />
                </a>
              </Fireflies>
            </div>
          )}
          {sent.statusPath && <p className={HINT}>{t({ message: "Keep this link: we couldn't email it to you. Keep it to yourself too: it is how we know it is you.", context: "open proposal kept" })}</p>}
          <FollowInProfile />
          <div className="grid gap-2">
            <h2 className={EYEBROW}>{t({ message: "What comes next", context: "open proposal sent" })}</h2>
            <NextForRoles roles={roles} />
            {onAnother && <AnotherRoleDoor onChoose={onAnother} />}
          </div>
        </section>
        <aside className="grid gap-4">
          <WhileYouWait />
        </aside>
      </div>
    </Shell>
  );
}

/** `onAnother`, when the village offers more than one role: a door to apply for another, which starts from what they wrote (fireflyPath/applyCarry.ts). */
export function SentThreshold({ sent, roles, onFixAddress, onAnother }: { sent: SentNote; roles: ComponentProps<typeof NextForRoles>["roles"]; onFixAddress: () => void; onAnother?: () => void }) {
  if (sent.confirmed) return <SentConfirmedThreshold sent={sent} roles={roles} onAnother={onAnother} />;
  if (sent.kept) return <KeptThreshold sent={sent} roles={roles} onAnother={onAnother} />;
  return <CheckEmailThreshold sent={sent} roles={roles} onFixAddress={onFixAddress} onAnother={onAnother} />;
}

/** Confirmed as it was sent: the confirmed page at once, with the steps for the roles picked and the door to another. */
function SentConfirmedThreshold({ sent, roles, onAnother }: { sent: SentNote; roles: ComponentProps<typeof NextForRoles>["roles"]; onAnother?: () => void }) {
  const { t } = useLingui();
  const [met, setMet] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setMet(true), prefersStill() ? 0 : 250);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <ConfirmedBody met={met} replyMoons={sent.replyMoons} steps={sent.steps} statusPath={sent.statusPath ?? null}>
      <div className="grid gap-2 text-left">
        <h2 className={EYEBROW}>{t({ message: "For the roles you picked", context: "open proposal confirmed at send" })}</h2>
        <NextForRoles roles={roles} />
        {onAnother && <AnotherRoleDoor onChoose={onAnother} />}
      </div>
    </ConfirmedBody>
  );
}

function CheckEmailThreshold({ sent, roles, onFixAddress, onAnother }: { sent: SentNote; roles: ComponentProps<typeof NextForRoles>["roles"]; onFixAddress: () => void; onAnother?: () => void }) {
  const { t } = useLingui();
  const whatComesNext = useWhatComesNext();
  const inbox = inboxFor(sent.to);
  const until = confirmBy(sent.at, OPEN_CONFIRM_HOURS);
  const reply = sent.replyMoons ? replyByMoons(until, sent.replyMoons) : null;
  const inboxName = inbox?.name ?? "";
  const untilWords = whenWords(until, true);
  const replyWords = reply ? whenWords(reply, false) : "";
  const sentTo = sent.to;
  return (
    <Shell wide>
      <div data-hides-fab-phone="" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start" data-threshold="sent">
        <section aria-live="polite" className={`${CARD} grid gap-5`}>
          <div className="flex justify-center lg:justify-start">
            <Vesica met={false} size="lg" label={t({ message: "You and the village, about to meet", context: "open proposal sent drawing" })} names={[t({ message: "You", context: "open proposal sent drawing" }), t({ message: "The village", context: "open proposal sent drawing" })]} />
          </div>
          <ConfirmedHeading title={t({ message: "Check your email", context: "open proposal sent" })} />
          <p className={LEDE}>{sent.message}</p>
          <ReplyPromise moons={sent.replyMoons} />
          <LazyStateNote role={sent} />
          {sent.afterFounding && !sent.comingSoon && !sent.futureVenture && (
            <p className="text-sm text-foreground" data-after-founding="">
              {t({ message: "We're filling our founding team first, so it may be a while before we reply. We'll write to you as soon as we're ready to talk.", context: "open proposal sent, later role" })}
            </p>
          )}
          <div className="sticky bottom-[calc(var(--tabbar-h)+0.75rem)] z-10 flex flex-wrap items-center gap-3 lg:static">
            {inbox && (
              <Fireflies block className="w-full sm:w-auto">
                <a href={inbox.href} target="_blank" rel="noopener noreferrer" className={`${BUTTON} w-full sm:w-auto`} data-inbox-link="">
                  <MailOpen className="size-5" aria-hidden="true" />
                  {t({ message: `Open ${inboxName}`, context: "open proposal sent" })}
                </a>
              </Fireflies>
            )}
            <button
              type="button"
              className={BTN_SECONDARY}
              data-fix-address=""
              onClick={onFixAddress}
            >
              <PenLine className="size-4" aria-hidden="true" />
              {t({ message: `Not ${sentTo}? Fix the address`, context: "open proposal sent" })}
            </button>
          </div>
          <div className="grid gap-2">
            <h2 className={EYEBROW}>{t({ message: "What comes next", context: "open proposal sent" })}</h2>
            <ol className="grid gap-2 text-sm text-foreground" data-dated-steps="">
              {whatComesNext(reply ? { confirmBy: untilWords, replyBy: replyWords } : { confirmBy: untilWords }).map((line) => (
                <li key={line} className={TILE}>
                  {line}
                </li>
              ))}
            </ol>
            {/* The steps after confirming, for the roles picked (Rye's answer 7): conversations in order, the booking link. */}
            <NextForRoles roles={roles} />
            {onAnother && <AnotherRoleDoor onChoose={onAnother} />}
          </div>
          <FollowInProfile />
          <p className={HINT}>{t({ message: "No email after a few minutes? Look in spam or promotions, or fix the address and send again. A proposal nobody confirms is deleted on its own.", context: "founding application sent" })}</p>
        </section>
        <aside className="grid gap-4">
          <WhileYouWait />
        </aside>
      </div>
    </Shell>
  );
}
