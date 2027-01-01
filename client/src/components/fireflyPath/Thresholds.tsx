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
import { gameFetch, useGameConfig } from "@/lib/gameApi";
import { ArrowRight, Check, MailOpen, PenLine, UserRound } from "lucide-react";
import Layout from "@/components/Layout";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, DOOR, EYEBROW, H1, HINT, LEDE, TILE, WORLD } from "@/components/journey/look";
import { Fireflies, Vesica } from "@/components/journey/nature";
import { BreathingLoader } from "@/components/natural";
import { NextForRoles } from "@/components/openProposal/RoleCardBridge";
import { i18n } from "@/i18n/i18n";
import { LOCALE_STORAGE_KEY, useLocale } from "@/i18n/LocaleProvider";
import { storedText } from "@/lib/safeStorage";
import { isApplicantLanguage, LINK_AGAIN_PATH, wordsIn } from "@shared/applicantWords";
import { OPEN_CONFIRM_HOURS, type StepAfterSubmit } from "@shared/openProposals";
import { confirmBy, inboxFor, replyByMoons } from "./stones";
import { ownStatusPath, stepsFrom } from "./sentNote";
export { confirmedFrom } from "./sentNote";
import { Notice, prefersStill } from "./Notice";
export { Notice, prefersStill };
import { applyWordT } from "./applyWordsT";
import { useOptionalAuth } from "@/contexts/AuthContext";

/** Where a person follows their proposal from their own profile: a member's profile, else the visitor's, at its list. */
export const VISITOR_APPLICATIONS_HREF = "/visitor#applications";

/**
 * "CHECK IT ANY TIME IN YOUR PROFILE" (ops, 7 Dec 2026: at the end, remind them they can check their status in their
 * profile, with a link). A member's profile shows the waiting application on its first tab; a visitor's lists every one of
 * theirs. Drawn only when the server says the profile this device opens shows this proposal (`inProfile`,
 * server/routes/openProposals.ts): to anybody else it asks for a code first, or holds nothing of it, so their way back is
 * the proposal's own page (23 Dec 2026). Before the address is confirmed no profile shows it, so those screens say nothing.
 */
export function FollowInProfile() {
  const { t } = useLingui();
  const member = !!useOptionalAuth()?.user;
  return (
    <div className={`${TILE} flex flex-col items-start gap-3 text-left sm:flex-row sm:items-center sm:justify-between`} data-follow-in-profile="">
      <p className="min-w-0 text-sm text-foreground sm:flex-1">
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
  /** False when the letter with the link to their page did not go, so the page never says it did. */
  emailed?: boolean;
  /** The profile this device opens shows the proposal. */
  inProfile?: boolean;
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


/** The status page's own words, in the language this site is read in: the names of a step's state, and "Send me my link again". */
const statusWords = () => wordsIn(isApplicantLanguage(i18n.locale) ? i18n.locale : null).status;

/** A day and time in the reader's own language and zone, for a dated step. */
function whenWords(d: Date, withTime: boolean): string {
  try {
    return new Intl.DateTimeFormat(i18n.locale || "en", withTime ? { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" } : { weekday: "long", day: "numeric", month: "long" }).format(d);
  } catch {
    return d.toDateString();
  }
}

/**
 * WHAT HAPPENS NEXT, on the sent page: open the link, then our review. Once the
 * address is confirmed, the confirmed page draws the applicant's whole list of
 * steps, which the confirm route carries (`steps`, from `stepsAfterSubmit` in
 * shared/openProposals.ts).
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

/** How long one press waits: long enough for a slow line, and then the page says what is true and offers to try again. */
const CONFIRM_WAIT_MS = 20_000;
/** A try that fails at once still shows as a try, so a press is never answered by nothing. */
const TRY_SHOWS_MS = 600;

/**
 * What the server answered to the link, or null when no answer came: the line dropped, or nothing came back in time. The
 * clock is raced and the request given up, because a refusal's words load on the way here (lib/serverWords/install.ts) and
 * a stall there would outlast the request.
 */
async function pressLink(token: string): Promise<{ status: number; data: any } | null> {
  const stop = new AbortController();
  let late = 0;
  const silence = new Promise<null>((r) => {
    late = window.setTimeout(() => {
      stop.abort();
      r(null);
    }, CONFIRM_WAIT_MS);
  });
  // With the sign-in when there is one, so the server can say whether this profile shows the proposal.
  const answer = gameFetch("/api/open-proposals/confirm", { method: "POST", body: JSON.stringify({ token }), signal: stop.signal })
    .then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }))
    .catch(() => null);
  const first = await Promise.race([answer, silence]);
  window.clearTimeout(late);
  return first;
}

type Confirmed = { statusPath: string | null; replyMoons: number | null; steps: StepAfterSubmit[]; emailed: boolean; inProfile: boolean; already: boolean };
/**
 * `unread`: nothing was learned, so nothing is claimed. `over`: the proposal was withdrawn or cleared. `here`: the link ran
 * out, and the proposal is with us all the same (server/routes/openProposals.ts `nothingLeftToConfirm`).
 */
type Pressed = { kind: "asking" } | { kind: "unread"; crowded: boolean; offline: boolean } | { kind: "gone"; what: "link" | "over" | "here"; message: string } | ({ kind: "confirmed" } & Confirmed);

/**
 * The link in the confirmation email: a threshold, where you and the village meet.
 *
 * ON A WEAK CONNECTION (23 Dec 2026). Somebody who wrote for twenty five minutes is told their link is gone only when the
 * server says so. Anything else (the line dropped, no answer in time, a busy server, a fault of ours) says that their
 * proposal is safe, and offers to try again; the page also tries by itself when the connection returns. Pressing twice is
 * safe: the server confirms once and answers the second press with what is true.
 */
export function ConfirmProposal() {
  const { t } = useLingui();
  const locale = useLocale();
  const gone = t({ message: `That link has run out or was already used. If you opened it before, your proposal is already with us, and the email we sent then has the link to its page. If not, send your proposal again and open the new link within ${OPEN_CONFIRM_HOURS} hours.`, context: "founding application confirm" });
  const [said, setSaid] = useState<Pressed>({ kind: "asking" });
  const [trying, setTrying] = useState(false);
  const [met, setMet] = useState(false);
  const waiting = useRef(false);

  const press = async (again: boolean) => {
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    // No token, nothing to confirm: say so here and send nothing, so opening the bare address never writes.
    if (!token) return setSaid({ kind: "gone", what: "link", message: gone });
    if (waiting.current) return;
    waiting.current = true;
    setTrying(again);
    const began = Date.now();
    const got = await pressLink(token);
    const data = got?.data;
    if (got?.status === 200 && data?.confirmed === true) {
      // The page speaks the language they proposed in, unless this browser has already chosen one.
      if (isApplicantLanguage(data.locale) && data.locale !== i18n.locale && !storedText("local", LOCALE_STORAGE_KEY) && locale.supported.includes(data.locale)) locale.setLocale(data.locale);
      // Their own page (role journey L5), only an address of its own; the steps after submit, in their language.
      setSaid({ kind: "confirmed", statusPath: ownStatusPath(data.statusPath), replyMoons: typeof data.replyMoons === "number" ? data.replyMoons : null, steps: stepsFrom(data.steps), emailed: data.emailed !== false, inProfile: data.inProfile === true, already: data.already === true });
    } else if (got?.status === 410) {
      const over = data?.code === "apply.confirmWithdrawn" || data?.code === "apply.confirmCleared";
      setSaid({ kind: "gone", what: over ? "over" : data?.code === "apply.confirmLate" ? "here" : "link", message: typeof data?.error === "string" ? applyWordT(data.error) : gone });
    } else {
      if (again) await new Promise((r) => window.setTimeout(r, TRY_SHOWS_MS - (Date.now() - began)));
      setSaid({ kind: "unread", crowded: got?.status === 429, offline: navigator.onLine === false });
    }
    waiting.current = false;
    setTrying(false);
  };
  useEffect(() => {
    void press(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The connection came back while we had no answer: one try, by itself.
  useEffect(() => {
    if (said.kind !== "unread") return;
    const back = () => void press(true);
    // It came back in the moment before this page listens: the event has gone by, and the page has said it tries by itself.
    if (said.offline && navigator.onLine) return back();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said.kind]);
  // The two circles meet once the page is up, so the meeting is seen.
  useEffect(() => {
    if (said.kind !== "confirmed") return;
    const id = window.setTimeout(() => setMet(true), prefersStill() ? 0 : 250);
    return () => window.clearTimeout(id);
  }, [said.kind]);

  if (said.kind === "asking") {
    return (
      <Shell>
        <BreathingLoader label={t({ message: "Confirming your proposal", context: "founding application confirm" })} showLabel />
      </Shell>
    );
  }
  if (said.kind === "unread") {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return (
      <Shell>
        <Notice key="unread" title={said.crowded ? t({ message: "Please try again a little later", context: "the confirmation link: too many links opened from this connection" }) : t({ message: "We couldn't reach the village just now", context: "the confirmation link: no answer came" })}>
          <p data-confirm-unread={said.crowded ? "crowded" : "no-answer"}>
            {said.crowded
              ? t({ message: `Your proposal is safe. Many links were opened from your connection in the last hour, so try again in about an hour. The link works for ${OPEN_CONFIRM_HOURS} hours after you sent your proposal.`, context: "the confirmation link: too many links opened from this connection" })
              : t({ message: `Your proposal is safe. Try again in a moment. The link works for ${OPEN_CONFIRM_HOURS} hours after you sent your proposal.`, context: "the confirmation link: no answer came" })}
          </p>
          {offline && <p className="mt-3">{t({ message: "You are offline just now. Keep this page open, and it tries again by itself when your connection is back.", context: "the confirmation link: no answer came" })}</p>}
          <button type="button" aria-disabled={trying} className={`${BUTTON} mt-6 aria-disabled:opacity-50`} onClick={() => void press(true)} data-try-again="">
            {trying ? t({ message: "Trying again...", context: "the confirmation link: no answer came, a try under way" }) : t({ message: "Try again", context: "the confirmation link: no answer came" })}
          </button>
        </Notice>
      </Shell>
    );
  }
  if (said.kind === "gone") {
    return (
      <Shell>
        <Notice key="gone" title={said.what === "over" ? t({ message: "There is nothing to confirm", context: "the confirmation link of a proposal that was withdrawn or cleared" }) : said.what === "here" ? t({ message: "Your proposal is with us", context: "the confirmation link ran out, and the proposal is here all the same" }) : t`That link didn't work`}>
          <p>{said.message}</p>
          <div className="mt-6 flex flex-wrap gap-3" data-link-gone={said.what}>
            {said.what !== "here" && (
              <a href="/propose-a-role" className={BUTTON}>
                {t({ message: "Make a proposal again", context: "founding application confirm" })}
              </a>
            )}
            {/* They may have used it already, before links remembered: their page's link goes to their own address again. */}
            {said.what !== "over" && (
              <a href={LINK_AGAIN_PATH} className={BTN_SECONDARY} data-link-again-door="">
                {statusWords().linkAgain.button}
              </a>
            )}
          </div>
        </Notice>
      </Shell>
    );
  }
  return <ConfirmedBody met={met} {...said} />;
}

/** Where they stand on the confirmed page: the proposal is here, and our review is now. */
const STANDS: Partial<Record<string, "done" | "now">> = { received: "done", review: "now" };

/**
 * THE CONFIRMED PAGE: the circles met, the way to their own page, where they stand on the path, and the profile when it
 * shows this proposal. The emailed link opens it (ConfirmProposal), and so does a send from an address already proved at
 * the entrance (SentThreshold). `already`: the link had done its work before, perhaps days ago, so the page leads to the
 * proposal and claims nothing about the step it is at. `children` go last: the other roles, after a send.
 */
function ConfirmedBody({ met, replyMoons, steps, statusPath, emailed, inProfile, already, children }: { met: boolean; children?: React.ReactNode } & Confirmed) {
  const { t } = useLingui();
  const stand = statusWords();
  return (
    <Shell wide>
      <div data-hides-fab-phone="" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start" data-threshold="confirmed">
        <section aria-live="polite" className={`${CARD} grid gap-5 text-center lg:text-left`}>
          <div className="flex justify-center lg:justify-start">
            <Vesica met={met} size="lg" label={t({ message: "You and the village, met", context: "open proposal confirmed drawing" })} names={[t({ message: "You", context: "open proposal confirmed drawing" }), t({ message: "The village", context: "open proposal confirmed drawing" })]} />
          </div>
          <ConfirmedHeading title={t({ message: "Confirmed", context: "open proposal confirm" })} />
          <p className={`${LEDE} mx-auto lg:mx-0`}>
            {already
              ? t({ message: "Your proposal is already with us, so this link has done its work. Its own page shows where it is and what comes next.", context: "the confirmation link, pressed again after it worked" })
              : t({ message: "Your proposal is with us now. We read every word, and we write to you by email.", context: "founding application confirm" })}
          </p>
          <ReplyPromise moons={replyMoons} />
          {/* The one act, where it is needed: under when we reply and above the path, on top of no words (23 Dec 2026). */}
          {statusPath && (
            <div className="grid justify-items-center gap-4 lg:justify-items-start">
              <Fireflies block>
                <a href={statusPath} className={`${BUTTON} w-full sm:w-auto`} data-status-link="">
                  {t({ message: "Follow your proposal", context: "founding application confirm" })}
                  <ArrowRight className="size-5" aria-hidden="true" />
                </a>
              </Fireflies>
              {!already && (
                <p className={HINT} data-emailed={emailed ? "" : "no"}>
                  {emailed
                    ? t`We emailed you this link too. Keep it to yourself: it is how we know it is you.`
                    : t({ message: "Keep this link: we couldn't email it to you. Keep it to yourself too: it is how we know it is you.", context: "open proposal kept" })}
                </p>
              )}
            </div>
          )}
          {/* The path, drawn as their own page draws it one press from here: walked, here, and ahead. */}
          {steps.length > 0 && (
            <ol className="jw-trail-v text-left" style={{ ["--jw-at" as string]: "23px" }} data-dated-steps="">
              {steps.map((step, i) => {
                const at = STANDS[step.key] ?? "later";
                return (
                  <li key={step.key || step.name} className="flex items-start gap-3 py-2" data-step-after={step.key} data-path-state={at} aria-current={at === "now" ? "step" : undefined} style={{ ["--jw-delay" as string]: `${i * 80}ms` }}>
                    <span className="jw-stone flex w-11 shrink-0 justify-center" data-state={at === "now" ? "here" : at === "done" ? "done" : "ahead"} aria-hidden="true">
                      <span className="jw-stone-face !m-0">{at === "done" ? <Check className="size-4" /> : null}</span>
                    </span>
                    <span className="grid min-w-0 gap-0.5 pt-0.5">
                      <span className={at === "later" ? "text-muted-foreground" : at === "now" ? "font-bold text-foreground" : "font-medium text-foreground"}>{step.name}</span>
                      <span className="text-sm text-muted-foreground">{step.when}</span>
                    </span>
                    <span className="sr-only">{at === "done" ? stand.stateDone : at === "now" ? stand.stateNow : stand.stateLater}</span>
                  </li>
                );
              })}
            </ol>
          )}
          {inProfile && <FollowInProfile />}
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
          <p className={`${LEDE} break-words`}>{sent.message}</p>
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
  const [met, setMet] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setMet(true), prefersStill() ? 0 : 250);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <ConfirmedBody met={met} replyMoons={sent.replyMoons} steps={sent.steps ?? []} statusPath={sent.statusPath ?? null} emailed={sent.emailed !== false} inProfile={!!sent.inProfile} already={false}>
      <div className="grid gap-2 text-left">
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
          {/* The address stands here and on the button below: both break anywhere, however long it is. */}
          <p className={`${LEDE} break-words`}>{sent.message}</p>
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
              className={`${BTN_SECONDARY} max-w-full`}
              data-fix-address=""
              onClick={onFixAddress}
            >
              <PenLine className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{t({ message: `Not ${sentTo}? Fix the address`, context: "open proposal sent" })}</span>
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
          <p className={HINT}>{t({ message: "No email after a few minutes? Look in spam or promotions, or fix the address and send again. A proposal nobody confirms is deleted on its own.", context: "founding application sent" })}</p>
        </section>
        <aside className="grid gap-4">
          <WhileYouWait />
        </aside>
      </div>
    </Shell>
  );
}

/** On the sent screen: apply for another role, starting from what they just wrote. */
function AnotherRoleDoor({ onChoose }: { onChoose: () => void }) {
  const { t } = useLingui();
  return (
    <div className="grid gap-1" data-another-role="">
      <button type="button" className={`${BTN_SECONDARY} justify-self-start`} onClick={onChoose}>
        {t({ message: "Make a proposal for another role too", context: "open proposal sent" })}
        <ArrowRight className="size-4" aria-hidden="true" />
      </button>
      <p className="text-sm text-muted-foreground">{t({ message: "Your name, contact and what you wrote about yourself come with you, so you only add what is new for that role.", context: "open proposal sent" })}</p>
    </div>
  );
}
