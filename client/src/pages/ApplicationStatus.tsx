/**
 * `/application-status/:ref?token=`: THE APPLICANT'S PAGE (role journey L5).
 * The step they are on, who acts next (a role, never a person) and by when.
 * It shows steps only: no score, no note and no name ever reaches it
 * (server/routes/applicationReview.ts, shared/applicationReview.ts `statusFor`).
 * A visitor reaches it by the link in their email; a member by their profile.
 *
 * THE SEED OF LIFE (the Root, game feel wave 2). The proposal's own steps are
 * drawn as one circle each, closed as they are walked; at adoption the seed is
 * whole and opens its petals once. "While you wait" is a set of open doors, and
 * the one the path names as the next step wears the fireflies.
 *
 * Phone and desktop: a phone reads the seed, whose move it is, the steps and
 * the doors in one column; a desktop keeps the seed and whose move it is
 * standing on the left while the rest is read on the right.
 *
 * WHEN IT CANNOT BE READ (23 Dec 2026). Only the server's own answer says a link matches nothing, is closed, or needs a
 * sign-in. A dropped connection, a silence, a busy server or a fault of ours says only that we could not open it just now,
 * that the proposal is safe, and offers to try again; it tries by itself when the connection returns.
 */
import { withBackupLine } from "@shared/backupRetention";
import { lazy, Suspense, useEffect, useState } from "react";
import { useParams } from "wouter";
import Layout from "@/components/Layout";
// Asking for social links, then a headshot, on an application sent before the form asked (the lead, 8 Dec 2026).
const FacesAsk = lazy(() => import("@/components/openProposal/FacesAsk"));
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, CARD_FEATURED, DOOR, EYEBROW, FIELD, H1, H2, HINT, LABEL, LINK, NOTE, STATEMENT, TILE, WORLD } from "@/components/journey/look";
import { ArrowRight, Check } from "lucide-react";
import { SeedOfLife } from "@/components/journey/nature";
import NextAct from "@/components/path/NextAct";
import { useModuleOn } from "@/modules/ModuleProvider";
import { outsidePathAll, sayPath, tokenFacts } from "@shared/yourPath";
import { BreathingLoader, useReducedMotion } from "@/components/natural";
import { authToken, gameFetch } from "@/lib/gameApi";
import OwnChanges from "@/components/openProposal/OwnChanges";
import { editPath } from "@/components/fireflyPath/editDoors";
import RoleArtBeside from "@/components/roleCard/RoleArtBeside";
import { DECLINED_PAGE_WORDS } from "@shared/openProposalDecide";
import { chooseApplicantLanguage } from "@shared/applicantLanguage";
import { applicantSteps, LINK_AGAIN_PATH, nameCircle, statusView, wordsIn, type ApplicantLanguage, type StatusServedForView } from "@shared/applicantWords";
import { rolePath } from "@shared/roleSlug";
import RefineProposal from "@/components/openProposal/RefineProposal";
import WithdrawApplication from "@/components/openProposal/WithdrawApplication";
import LinkAgain from "@/components/openProposal/LinkAgain";
import BookedIt from "@/components/openProposal/BookedIt";
import SendToCircle from "@/components/openProposal/SendToCircle";
import { useLingui } from "@lingui/react/macro";
import { TERM_NOTE_MAX } from "@shared/termsWords";
import GrowingField from "@/components/form/GrowingField";
import { STEP_WORDS } from "@shared/applicationReview";

/** How long one read waits: long enough for a slow line, and then the page says what is true and offers to try again. */
const READ_WAIT_MS = 20_000;
/** A try that fails at once still shows as a try, so a press is never answered by nothing. */
const TRY_SHOWS_MS = 600;
/** The eye goes to what the page says, and so does the focus. One function, so it runs once, as the words arrive. */
const focusOnArrival = (el: HTMLElement | null) => el?.focus();

interface Served {
  step: string;
  stepWords: string;
  actsNext: string;
  by: string | null;
  roles: string[];
  /** The roles' ids, for each role's own painting beside its name (QA round 3). Absent on an older server. */
  roleIds?: string[];
  path: Array<{ label: string; state: "done" | "now" | "later" }>;
  booking: string | null;
  mode: "block" | "split";
  /** The conversation open now and how to book it: the interviewer's own link, else the role's (16 Nov 2026). */
  bookNow?: { role: string; label?: string; url: string | null; links?: Array<{ who: string | null; url: string }>; booked?: string | null; zone?: string } | null;
  outcome?: "adopted" | "declined" | "withdrawn" | null;
  replyMoons?: number | null;
  /** Until the first reply, the roles open after the founding team (Rye, 14 Nov 2026). */
  afterFounding?: boolean;
  /** A count only: how many references the applicant gave (shared/proposalAbout.ts). */
  referencesGiven?: number | null;
  /** The applicant's language, and a decider's note for them (server/lib/applicationReview.ts statusOf). */
  locale?: string;
  note?: string | null;
  /** The terms we changed for this proposal, beside what the applicant answered (joining lane PR 4). Never the log. */
  offer?: ServedOffer | null;
  /** What the circle raised in its consent round, naming nobody: for the applicant and the circle only. */
  objections?: string[];
  /** Declined at our review: when the roles open again (ruling 12). */
  nextSeason?: { name: string | null; startsOn: string } | null;
  /** Made from an account here: adopted, they sign in to their roles (QA pass 1: no invitation is coming). */
  hasAccount?: boolean;
  /** Our review comes before the conversations on this application (Phase A). */
  reviewFirst?: boolean;
  /** Our review ended it with the not-invited letter. */
  notInvited?: boolean;
  /** The village's own way to stay close, named in the not-invited answer. */
  stayClose?: { name: string; href: string } | null;
  /** Closed because nobody answered it in time (server/lib/applicantFollowups.ts). */
  closed?: boolean;
  /** An adopted applicant's invitation: "expired" offers the door to ask for a new one, "asked" thanks them. */
  invitation?: "none" | "expired" | "asked";
  /** References asked of a shortlisted applicant (shared/applicantOnboarding.ts): the form while it waits, a count once given. */
  referencesAsked?: { given: number | null; mayAdd: boolean; mayEdit?: boolean; reached?: boolean[] } | null;
  /** The roles' application deadline (0445): review happens 1 to 2 weeks after it. */
  reviewAfter?: string | null;
  /** The six stages (the lead, 27 Nov 2026): stage keys and states, and the refine form's state. Never a note. */
  sixStages?: StatusServedForView["sixStages"];
}

export { ReferenceForm } from "@/components/openProposal/ReferenceForm";
import { ReferenceForm } from "@/components/openProposal/ReferenceForm";

/**
 * THE NEW-INVITATION DOOR: the invitation expired unused. Pressing it tells the
 * team that sends invitations, once; it never makes a new invitation by itself.
 * Needs the emailed link, which is what proves who asks.
 */
function NewInvitationDoor({ state, askUrl, words, onAsked }: { state: "expired" | "asked"; askUrl: string; words: { heading: string; line: string; ask: string; asked: string; failed: string }; onAsked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ask = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const res = await gameFetch(askUrl, { method: "POST" });
      if (res.ok) onAsked();
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label={words.heading} className={CARD} data-new-invitation={state}>
      <h2 className={H2}>{words.heading}</h2>
      {state === "asked" ? (
        <p className="mt-1 text-foreground" role="status" data-new-invitation-asked="">{words.asked}</p>
      ) : (
        <>
          <p className="mt-1 text-foreground">{words.line}</p>
          <button type="button" className={`mt-3 ${BTN_SECONDARY}`} disabled={busy} onClick={() => void ask()} data-ask-new-invitation="">
            {words.ask}
          </button>
          {failed && <p className="mt-2 text-sm text-destructive" role="alert">{words.failed}</p>}
        </>
      )}
    </section>
  );
}

interface ServedOffer {
  revision: number;
  open: number;
  mayAnswer: boolean;
  rows: Array<{
    key: string;
    label: string;
    ours: string;
    theirs: { choice: "accept" | "talk"; note: string } | null;
    theirCommitment: number | null;
    /** A role's price they proposed, in words (the lead, 18 Nov 2026: each role's price can be countered). */
    theirsText?: string;
    state: "accept" | "talk" | "waiting";
    reply: { choice: "accept" | "talk"; note: string } | null;
  }>;
}

type Pick = { choice: "accept" | "talk"; note: string };

/** The terms we changed: each one beside the applicant's own answer, with "I accept" and "Let's talk" again. */
export function ChangedTerms({ offer, answerUrl, onSaved, lang = "en" }: { offer: ServedOffer; answerUrl: string; onSaved: (o: ServedOffer | null) => void; lang?: ApplicantLanguage }) {
  // In the application's own language, like the rest of the page (QA round 5: English on a Spanish page).
  const tw = wordsIn(lang).status.terms;
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const now = (r: ServedOffer["rows"][number]): Pick | null => picks[r.key] ?? r.reply;
  const send = async () => {
    setBusy(true);
    setSaid(null);
    try {
      const res = await gameFetch(answerUrl, { method: "POST", body: JSON.stringify({ replies: picks }), cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) setSaid({ ok: false, text: String(data?.message ?? data?.error ?? tw.failed) });
      else {
        setPicks({});
        setSaid({ ok: true, text: tw.saved });
        onSaved(data?.offer ?? null);
      }
    } catch {
      setSaid({ ok: false, text: tw.failed });
    } finally {
      setBusy(false);
    }
  };
  const choice = (c: "accept" | "talk") => (c === "accept" ? tw.accept : tw.talk);
  return (
    // Gold-edged while it waits on them; once every change is answered it is only there to change an answer.
    <section aria-labelledby="changed-terms" className={`rounded-2xl ${offer.open > 0 ? "border-2 border-notice/60" : "border border-border"} bg-card p-5 shadow-sm sm:p-6`} data-changed-terms="">
      <p className="text-xs font-semibold uppercase tracking-widest text-notice">{tw.eyebrow}</p>
      <h2 id="changed-terms" className="font-display text-2xl font-bold text-card-foreground">{tw.heading}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{tw.line}</p>
      <ul className="mt-4 grid gap-3">
        {offer.rows.map((r) => (
          <li key={r.key} className="rounded-xl border border-border bg-muted p-4" data-changed-term={r.key}>
            <h3 className="font-semibold text-foreground">{r.key === "commitment" ? tw.commitment : r.label}</h3>
            <p className="mt-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{tw.ours}</p>
            <p className="whitespace-pre-wrap break-words text-foreground">{r.ours}</p>
            <p className="mt-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{tw.yours}</p>
            <p className="whitespace-pre-wrap break-words text-foreground">
              {/* Their latest answer to this change first (QA pass 1: "You did not answer this one" stayed after sending). */}
              {r.reply ? `${choice(r.reply.choice)}${r.reply.note ? `: ${r.reply.note}` : ""}` : r.theirsText ? r.theirsText : r.theirCommitment != null ? `${r.theirCommitment}%` : r.theirs ? `${choice(r.theirs.choice)}${r.theirs.note ? `: ${r.theirs.note}` : ""}` : tw.notAnswered}
            </p>
            {offer.mayAnswer && (
              <fieldset className="mt-3">
                <legend className="sr-only">{r.label}</legend>
                <div className="flex flex-wrap gap-2">
                  {(["accept", "talk"] as const).map((c) => {
                    const on = now(r)?.choice === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPicks((p) => ({ ...p, [r.key]: { choice: c, note: p[r.key]?.note ?? r.reply?.note ?? "" } }))}
                        className={`inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? "border-notice bg-notice text-background" : "border-border text-foreground hover:bg-card"}`}
                      >
                        {choice(c)}
                      </button>
                    );
                  })}
                </div>
                {now(r)?.choice === "talk" && (
                  <div className="mt-2">
                    <label htmlFor={`changed-term-note-${r.key}`} className="text-sm font-semibold text-foreground">{tw.talkAbout}</label>
                    <GrowingField
                      id={`changed-term-note-${r.key}`}
                      minRows={2}
                      limit={TERM_NOTE_MAX}
                      value={now(r)?.note ?? ""}
                      onChange={(note) => setPicks((p) => ({ ...p, [r.key]: { choice: "talk", note } }))}
                      className="mt-1 rounded-lg border border-border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                  </div>
                )}
                {r.state === "waiting" && !picks[r.key] && <p className="mt-2 text-sm text-muted-foreground">{tw.waiting}</p>}
              </fieldset>
            )}
          </li>
        ))}
      </ul>
      {offer.mayAnswer && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy || Object.keys(picks).length === 0}
            onClick={() => void send()}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-notice px-5 py-2 font-semibold text-background hover:bg-notice/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {tw.send}
          </button>
          {said && <p role="status" className={said.ok ? "text-sm text-foreground" : "text-sm text-destructive"}>{said.text}</p>}
        </div>
      )}
    </section>
  );
}

/**
 * What happens at each step still ahead, and roughly when, set under its stone (D-07). The path's
 * labels are the page's own words for each step; a conversation's line shows on the first one only.
 */
export function stepHints(
  labels: readonly string[],
  said: { received: string; review: string; invitation: string; decision: string; consent: string; firstCycle: string; conversationWith: (role: string, minutes: number) => string },
  steps: ReadonlyArray<{ key: string; when: string }>,
): Array<{ key: string; when: string } | null> {
  const byLabel: Record<string, string> = { [said.received]: "received", [said.review]: "review", [said.invitation]: "invitation", [said.decision]: "decision", [said.consent]: "decision", [said.firstCycle]: "first_cycle" };
  const talk = said.conversationWith("\u0000", 0).split("\u0000")[0];
  let talked = false;
  return labels.map((label) => {
    let key = byLabel[label] ?? null;
    if (!key && talk && label.startsWith(talk)) {
      if (talked) return null;
      talked = true;
      key = "conversations";
    }
    const step = key ? steps.find((x) => x.key === key) : undefined;
    return step ? { key: step.key, when: step.when } : null;
  });
}

export default function ApplicationStatus() {
  const { t, i18n } = useLingui();
  const params = useParams<{ ref: string }>();
  const ref = String(params.ref ?? "");
  /** They came to ask for their link again: no proposal is named, so there is nothing to read. */
  const asksAgain = `/application-status/${ref}` === LINK_AGAIN_PATH;
  const [s, setS] = useState<Served | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "closed" | "locked" | "unread">("loading");
  const [tries, setTries] = useState(0);
  // The references form opened again to replace the list (the lead, 27 Nov 2026: "offer them a chance to edit").
  const [editRefs, setEditRefs] = useState(false);
  // QA pass 1: the page ran 3,600 to 7,000 px on a phone. The refine form and the reference rows fold behind one button each.
  const [refsShown, setRefsShown] = useState(() => typeof window !== "undefined" && window.location.hash === "#reference-form");
  const token = typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("token") ?? "");

  // The words this page owns follow the language the person is reading the site in, else the one kept on their proposal.
  // The application's own language first (QA pass 1): the page speaks as its letters do, then the site's.
  const lang = chooseApplicantLanguage({ chosenOnSite: s?.locale ?? i18n.locale, profile: i18n.locale }).language;
  const w = wordsIn(lang);
  const view = s ? statusView(lang, s) : null;
  // The review window, 1 to 2 weeks after the role's deadline (a week after it, as the server counts): not yet open.
  const windowAhead = !!s?.reviewAfter && Date.now() < Date.parse(`${s.reviewAfter}T00:00:00Z`) + 7 * 86_400_000;
  // One Book button (QA pass 1 saw two): the stage's task row carries it when the task list is drawn.
  const taskBooks = !!view?.tasks?.some((task) => task.key === "conversation" && !!task.href);
  const promiseShown = !!s && s.outcome == null && (windowAhead || (!view?.applicantActs && (!!s.afterFounding || typeof s.replyMoons === "number")));

  useEffect(() => {
    if (asksAgain) return setState("locked");
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    const url = token ? `/api/application-status/${encodeURIComponent(ref)}?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/status`;
    let live = true;
    const began = Date.now();
    const stop = new AbortController();
    const late = window.setTimeout(() => stop.abort(), READ_WAIT_MS);
    void (async () => {
      const res = await gameFetch(url, { cache: "no-store", signal: stop.signal }).catch(() => null);
      const data = await res?.json().catch(() => null);
      window.clearTimeout(late);
      const said = res?.ok && data?.status ? "ready" : res?.status === 404 ? "missing" : res?.status === 410 ? "closed" : res?.status === 401 ? "locked" : "unread";
      if (said === "unread" && tries > 0) await new Promise((r) => window.setTimeout(r, TRY_SHOWS_MS - (Date.now() - began)));
      if (!live) return;
      if (said === "ready") setS(data.status as Served);
      setState(said);
    })();
    return () => {
      live = false;
      window.clearTimeout(late);
      stop.abort();
    };
  }, [ref, asksAgain, tries]);

  const readAgain = () => {
    setState("loading");
    setTries((n) => n + 1);
  };
  // The connection came back while the page could not be read: one try, by itself.
  useEffect(() => {
    if (state !== "unread") return;
    window.addEventListener("online", readAgain);
    return () => window.removeEventListener("online", readAgain);
  }, [state]);

  /** The roles on this proposal, each by its id, which opens its own page whatever its name became (shared/roleSlug.ts). */
  const roles = (s?.roles ?? []).map((name, i) => ({ name, id: s?.roleIds?.[i] ?? null, href: s?.roleIds?.[i] ? rolePath({ id: s.roleIds[i] }) : "/roles" }));

  const still = useReducedMotion();
  const byDay = s?.by && !s.outcome ? w.day(new Date(s.by).toISOString().slice(0, 10)) : null;
  const mapOn = useModuleOn("map");
  const eventsOn = useModuleOn("events");

  /*
   * THE SEED OF LIFE (the Root): one circle per step of this proposal's own
   * path, closed as each is walked, with firefly light on the one being walked
   * now. At adoption every circle is closed and the seed opens its petals,
   * once. Circles only: nothing here is a count of the person, and the words
   * beside it are the honest ones the page already said.
   */
  const total = view ? Math.max(1, view.path.length) : 1;
  const walked = !view ? 0 : s?.outcome === "adopted" ? total : view.path.filter((p) => p.state === "done").length;
  const nowAt = view ? view.path.findIndex((p) => p.state === "now") : -1;
  const seedLabel = t({ message: `Your proposal's path: ${walked} of ${total} steps walked`, context: "applicant's application status, the seed drawing" });

  /*
   * THE ONE NEXT STEP, from the same conductor every other surface reads
   * (shared/yourPath.ts), so this page and the strip cannot disagree. An
   * adoption keeps the page's own words: the invitation lives in the email,
   * and this page cannot tell which way the person comes in.
   */
  const path =
    s && s.outcome !== "adopted"
      ? outsidePathAll(
          tokenFacts(new Date(), "UTC", {
            ref,
            statusHref: `/application-status/${encodeURIComponent(ref)}${token ? `?token=${encodeURIComponent(token)}` : ""}`,
            status: s.outcome === "declined" ? "declined" : s.outcome === "withdrawn" ? "withdrawn" : "confirmed",
            // Our review is the village's first reply: the same "we write to you" step on every other surface.
            step: s.outcome ? null : s.step === "review" ? "first_reply" : s.step === "first_reply" || s.step === "interview" || s.step === "consent" ? s.step : null,
            by: s.by && !s.outcome ? new Date(s.by).toISOString().slice(0, 10) : null,
            withRole: /^(.+) talks with you for \d+ minutes/.exec(s.actsNext)?.[1] ?? null,
            // The changed terms are answered on this very page, in the panel below, so they are never a step that leads away.
            termsToAnswer: false,
            invite: null,
            ownAccountAtAdoption: false,
            nextSeason: null,
          }),
        )[0]
      : null;
  const pathSaid = path ? sayPath(path, lang) : null;
  const termsWait = !!s?.offer && s.offer.mayAnswer && s.offer.open > 0;
  /** A founding application: our review comes before the conversations (Phase A). Its page is the quiet register. */
  const founding = !!s?.reviewFirst;
  // The six stages carry their own line; the older steps' hints would add a second and third promise (QA pass 1).
  const hints = founding && s?.outcome == null && view && !view.six ? stepHints(view.path.map((p) => p.label), w.status, applicantSteps(lang, s?.afterFounding ? null : typeof s?.replyMoons === "number" ? s.replyMoons : 1)).map((h, i) => (view.path[i].state === "done" ? null : h)) : null;

  /** The path as stepping stones, drawn once: first in the right column on the six-stage page, where it stood before otherwise. */
  const trail = view ? (
            <>
            {/* The path as stepping stones: the line fills down to where you stand, one stone after another, and the
                stone you are on answers with a ring on the water. Reduce motion: the filled path, at once. */}
            {/* Phone: the guide button rides the right edge, so the steps keep a gutter clear of it (verify item 7). */}
            {/* A founding application's steps carry what happens at each, and roughly when (D-07): one list, never two. */}
            <ol className="jw-trail-v pr-16 md:pr-0" data-motion={still ? "still" : "live"} data-what-happens-next={hints ? "" : undefined}>
              {view.path.map((p, i) => (
                <li
                  key={i}
                  className={`sel-rise flex min-h-[52px] gap-3 py-1 ${hints?.[i] ? "items-start" : "items-center"}`}
                  data-path-state={p.state}
                  aria-current={p.state === "now" ? "step" : undefined}
                  style={{ animationDelay: `${i * 80}ms`, ["--jw-delay" as string]: `${i * 80}ms` }}
                >
                  <span className="jw-stone flex w-11 shrink-0 justify-center" data-state={p.state === "done" ? "done" : p.state === "now" ? "here" : "ahead"} aria-hidden="true">
                    {/* The gold fill says "you are here"; no number on it (QA round 5: dark on gold read at 2.35:1). */}
                    <span className="jw-stone-face !m-0">{p.state === "done" ? <Check className="size-4" /> : ""}</span>
                  </span>
                  <span className={`grid gap-0.5 ${hints?.[i] ? "pt-2.5" : ""}`}>
                    <span className={p.state === "later" ? "text-muted-foreground" : p.state === "now" ? "font-bold text-foreground" : "font-medium text-foreground"}>{p.label}</span>
                    {hints?.[i] && (
                      <span className="text-sm text-muted-foreground" data-applicant-step={hints[i]!.key}>
                        {hints[i]!.when}
                      </span>
                    )}
                  </span>
                  <span className="sr-only">{p.state === "done" ? w.status.stateDone : p.state === "now" ? w.status.stateNow : w.status.stateLater}</span>
                </li>
              ))}
            </ol>
            </>
  ) : null;

  return (
    <Layout>
      <div className={`${WORLD} py-4 sm:py-10`}>
      <div className="container max-w-5xl px-4 py-8">
        {state === "loading" && (
          <div className="flex justify-center py-16">
            <BreathingLoader label={w.status.heading} />
          </div>
        )}
        {state === "missing" && (
          <div className="sel-rise mx-auto max-w-2xl rounded-2xl border-2 border-dashed border-border bg-card p-6 text-foreground" data-missing-link="">
            <p>{w.status.missing}</p>
            <LinkAgain words={w.status.linkAgain} />
          </div>
        )}
        {state === "unread" && (
          <div className="sel-rise mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 text-foreground" data-unread="">
            <h1 ref={focusOnArrival} tabIndex={-1} className={`${STATEMENT} outline-none`}>{w.status.unread.heading}</h1>
            <p className={`mt-2 ${NOTE}`}>{w.status.unread.line}</p>
            <button type="button" className={`mt-4 ${BTN_PRIMARY}`} onClick={readAgain} data-read-again="">
              {w.status.unread.again}
            </button>
          </div>
        )}
        {state === "locked" && (
          <div className="sel-rise mx-auto max-w-2xl rounded-2xl border-2 border-dashed border-border bg-card p-6 text-foreground" data-locked="">
            <h1 className={STATEMENT}>{w.status.heading}</h1>
            <p className="mt-2">{w.status.locked.line}</p>
            {!(asksAgain && authToken()) && (
              <a className={`mt-3 ${BTN_SECONDARY}`} href={`/login?next=${encodeURIComponent(asksAgain ? "/profile" : window.location.pathname)}`} data-locked-sign-in="">
                {w.status.locked.signIn}
              </a>
            )}
            <LinkAgain words={w.status.linkAgain} />
          </div>
        )}
        {/* A link to an application since closed and cleared says so (QA round 5), and offers the roles again. */}
        {state === "closed" && (
          <div className="sel-rise mx-auto max-w-2xl rounded-2xl border-2 border-dashed border-border bg-card p-6 text-foreground" data-closed-link="">
            <p>{w.status.closedLink}</p>
            <a className={`mt-3 ${DOOR}`} href="/roles">{w.status.notInvited.roles}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>
            <LinkAgain words={w.status.linkAgain} />
          </div>
        )}
        {state === "ready" && s && view && (
          <article className="space-y-6" data-application-step={s.step}>
            <header>
              {/* A kicker over the heading, like every page in the night world (QA round 4). */}
              <p className={EYEBROW}>{w.status.kicker}</p>
              <h1 className={`mt-1 ${H1}`}>{view.heading}</h1>
              {/* Each role, its painting and its name, opens that role's own page. */}
              {roles.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-2" data-status-role="">
                  {roles.map((r) => (
                    <li key={r.id ?? r.name}>
                      <a href={r.href} className={`inline-flex min-h-11 items-center gap-3 ${LINK}`}>
                        <RoleArtBeside roleId={r.id} />
                        <span className="min-w-0">{r.name}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </header>
            {/* Phone: the seed across the top, then one thing at a time. Desktop: the seed and whose move it is
                stand on the left while the steps and the doors are read on the right. */}
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start lg:gap-10">
              <div className="flex flex-col gap-6 lg:sticky lg:top-28">
                <div className="flex justify-center" data-status-seed="" data-seed-walked={walked} data-seed-total={total}>
                  <SeedOfLife
                    size="lg"
                    total={total}
                    walked={walked}
                    current={nowAt >= 0 ? nowAt : undefined}
                    label={seedLabel}
                    labels={view.path.map((p) => p.label)}
                    bloom={s.outcome === "adopted"}
                    glowCurrent={s.outcome == null}
                  />
                </div>
                {/* The six stages (QA round 1): the stage card and its one act sit above the art, on the phone's first screen. */}
                <section aria-label={w.status.nextLabel} className={`sel-rise ${CARD_FEATURED} ${view.six ? "order-first lg:order-none" : ""}`} data-stage-card="">
                  <p className={EYEBROW}>{view.stepWords}</p>
                  {!(founding && s.outcome === "adopted") && <p className="mt-1 text-lg text-foreground">{view.move}</p>}
                  {/* The village's real average for this step, once enough have passed it (the lead, 27 Nov 2026). */}
                  {view.average && <p className="mt-1 text-sm text-muted-foreground" data-stage-average="">{view.average}</p>}
                  {/* ONE PROMISE (QA pass 1 saw three): the reply promise or the review window when either shows, else the day. */}
                  {byDay && !view.applicantActs && !promiseShown && <p className="mt-1 text-foreground">{w.status.by(byDay)}</p>}
                  {/* "We'll reply" is said only while the next move is ours, never beside the applicant's own act. */}
                  {s.outcome == null && !view.applicantActs && !windowAhead && (s.afterFounding || typeof s.replyMoons === "number") && <p className="mt-1 text-foreground" data-reply-promise="">{s.reviewAfter ? w.reviewWindow(w.day(s.reviewAfter)) : w.replyPromise(s.afterFounding ? null : (s.replyMoons as number))}</p>}
                  {/* Ruling 17: until the review window opens, the line stays, whatever else the card offers (QA pass 1 saw it hide). */}
                  {s.outcome == null && windowAhead && s.reviewAfter && <p className="mt-1 text-foreground" data-review-window="">{w.reviewWindow(w.day(s.reviewAfter))}</p>}
                  {/* The stage's own gold act (QA round 2): "Add your references" while they wait, the booking gold-edged beside it. */}
                  {view.six && (view.primary || (view.booking?.book && "links" in view.booking.book && !taskBooks)) && (
                    <div className="mt-4 flex flex-wrap gap-2" data-stage-book="">
                      {view.primary && (
                        <a href={view.primary.href} className={BTN_PRIMARY} data-stage-primary="">
                          {view.primary.label}
                        </a>
                      )}
                      {view.booking?.book && "links" in view.booking.book && !taskBooks && view.booking.book.links
                        .filter((l) => /^https:\/\//.test(l.url))
                        .map((l) => (
                          <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={view.bookGold ? BTN_PRIMARY : BTN_NOTICE} data-book-now="" data-book-gold={view.bookGold ? "" : undefined}>
                            {l.label}
                          </a>
                        ))}
                    </div>
                  )}
                  {view.six && view.booking?.book && "text" in view.booking.book && <p className="mt-2 text-sm text-muted-foreground" data-book-write="">{view.booking.book.text}</p>}
                  {/* "I've booked it" beside the booking (the lead, 27 Nov 2026): optional, the date they picked. */}
                  {view.six && view.booking && s.bookNow && !!s.bookNow.links?.length && s.outcome == null && (
                    <div className="mt-2">
                      <BookedIt
                        booked={s.bookNow.booked ?? null}
                        zone={s.bookNow.zone ?? ""}
                        lang={lang}
                        url={token ? `/api/application-status/${encodeURIComponent(ref)}/booked?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/booked`}
                        onSaved={(at) => setS((cur) => (cur && cur.bookNow ? { ...cur, bookNow: { ...cur.bookNow, booked: at } } : cur))}
                      />
                    </div>
                  )}
                  {s.outcome === "adopted" && (
                    <p className="mt-2 font-medium text-notice" data-adopted-line="">
                      {nameCircle(lang, s.hasAccount ? w.status.adoptedLine.account : founding ? w.status.adoptedLine.invite : w.status.adoptedLine.plain, s.sixStages?.anchorCircle)}
                    </p>
                  )}
                  {s.outcome === "adopted" && s.hasAccount && (
                    <a className={`mt-2 ${DOOR}`} href="/profile" data-adopted-sign-in="">
                      {w.status.adoptedLine.signIn}
                      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                    </a>
                  )}
                </section>
              </div>
              <div className="space-y-6">
            {view.six && trail}
            {ref.startsWith("op-") && (
              <Suspense fallback={null}>
                <FacesAsk applicationRef={ref} token={token} />
              </Suspense>
            )}
            {/* One button per action, each saying done or to do (the lead, 27 Nov 2026: "easy to see and click
                buttons so each stage for them is really easy to track and participate in"). */}
            {view.tasks && (
              <section aria-labelledby="stage-tasks" className={CARD} data-stage-tasks="">
                <h2 id="stage-tasks" className={H2}>{w.status.six.tasks.heading}</h2>
                <ul className="mt-3 grid gap-3">
                  {view.tasks.map((task) => (
                    <li key={task.key} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/40 p-3" data-stage-task={task.key} data-task-done={task.done ? "" : undefined}>
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{task.label}</p>
                        <p className={`flex items-center gap-1 text-sm ${task.done ? "text-open" : "text-muted-foreground"}`}>
                          {task.done && <Check className="size-4 shrink-0" aria-hidden="true" />}
                          {task.state}
                        </p>
                      </div>
                      {task.key === "send" ? (
                        // Ruling 7: refine, then send it to the anchor circle; it asks once, the proposal is fixed after.
                        <SendToCircle
                          url={token ? `/api/application-status/${encodeURIComponent(ref)}/to-circle?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/to-circle`}
                          words={{
                            button: w.status.six.tasks.sendLabel(s.sixStages?.anchorCircle ?? null),
                            ask: w.status.six.tasks.sendAsk(s.sixStages?.anchorCircle ?? null),
                            yes: w.status.six.tasks.sendYes,
                            keep: w.status.six.tasks.sendKeep,
                            failed: w.status.six.tasks.sendFailed,
                          }}
                          onDone={() => window.location.reload()}
                        />
                      ) : task.action && task.key === "references" && !s.referencesAsked?.mayAdd ? (
                        <button
                          type="button"
                          className={BTN_NOTICE}
                          onClick={() => {
                            setEditRefs(true);
                            window.setTimeout(() => document.getElementById("reference-form")?.scrollIntoView({ block: "start" }), 0);
                          }}
                          data-task-action={task.key}
                        >
                          {task.action}
                        </button>
                      ) : task.action && task.key === "proposal" ? (
                        // The one door to change it: its own form, every answer, every change noted (the lead, 9 Dec 2026, Q78).
                        <a href={editPath(ref, token || null)} className={BTN_NOTICE} data-task-action={task.key}>
                          {task.action}
                        </a>
                      ) : task.action && task.key === "references" && !task.external ? (
                        <button
                          type="button"
                          className={BTN_NOTICE}
                          onClick={() => {
                            setRefsShown(true);
                            window.setTimeout(() => document.getElementById("reference-form")?.scrollIntoView({ block: "start" }), 0);
                          }}
                          data-task-action={task.key}
                        >
                          {task.action}
                        </button>
                      ) : task.action && task.href ? (
                        <a href={task.href} className={BTN_NOTICE} data-task-action={task.key} {...(task.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                          {task.action}
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {s.note && (
              <section aria-label={w.page.noteHeading} className="rounded-xl border border-border bg-card p-4" data-applicant-note="">
                <h2 className="font-display text-xl font-bold text-foreground">{w.page.noteHeading}</h2>
                <p className="mt-1 whitespace-pre-line text-foreground">{s.note}</p>
              </section>
            )}
            {view.notInvited && (
              <section aria-label={w.status.notInvited.heading} className={CARD} data-not-invited="">
                <h2 className={H2}>{w.status.notInvited.heading}</h2>
                <p className="mt-1 text-foreground">{w.status.notInvited.line}</p>
                {s.nextSeason && <p className="mt-2 text-foreground" data-next-season="">{w.status.notInvited.nextSeason(s.nextSeason.name, w.day(s.nextSeason.startsOn))}</p>}
                <div className="mt-3 grid gap-2">
                  {s.stayClose && (
                    <a className={DOOR} href={s.stayClose.href} data-stay-close="">{w.status.notInvited.program(s.stayClose.name)}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>
                  )}
                  {/* Ruling 12: the roles and the next season, beside the quest. */}
                  <a className={DOOR} href="/roles" data-not-invited-roles="">{w.status.notInvited.roles}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>
                  <a className={DOOR} href="/quests">{w.status.notInvited.quests}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>
                  {eventsOn && <a className={DOOR} href="/events">{w.status.notInvited.events}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>}
                </div>
              </section>
            )}
            {token && (s.invitation === "expired" || s.invitation === "asked") && (
              <NewInvitationDoor
                state={s.invitation}
                askUrl={`/api/application-status/${encodeURIComponent(ref)}/new-invitation?token=${encodeURIComponent(token)}`}
                words={w.status.newInvitation}
                onAsked={() => setS((cur) => (cur ? { ...cur, invitation: "asked" } : cur))}
              />
            )}
            {view.closed && (
              <section aria-label={w.status.closed.heading} className={CARD} data-application-closed="">
                <h2 className={H2}>{w.status.closed.heading}</h2>
                <p className="mt-1 text-foreground">{w.status.closed.line}</p>
                <div className="mt-3 grid gap-2">
                  <a className={DOOR} href="/quests">{w.status.closed.quests}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>
                  <a className={DOOR} href="/roles">{w.status.closed.roles}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>
                </div>
              </section>
            )}
            {s.outcome === "declined" && !view.notInvited && (
              <section aria-label={w.page.declinedHeading} className="rounded-xl border border-border bg-card p-4" data-declined="">
                <h2 className="font-display text-xl font-bold text-foreground">{w.page.declinedHeading}</h2>
                <p className="mt-1 text-foreground">{w.page.declinedLine}</p>
                {/* Ruling 12, in every mode (QA round 5): when the roles open again. */}
                {s.nextSeason && <p className="mt-2 text-foreground" data-next-season="">{w.status.notInvited.nextSeason(s.nextSeason.name, w.day(s.nextSeason.startsOn))}</p>}
                <ul className="mt-2 list-disc space-y-1 pl-5 text-foreground">
                  <li><a className="font-semibold underline" href={DECLINED_PAGE_WORDS.quests.href}>{w.page.quests}</a></li>
                  <li><a className="font-semibold underline" href={DECLINED_PAGE_WORDS.roles.href}>{w.page.roles}</a></li>
                  <li>{w.page.again}</li>
                </ul>
              </section>
            )}
            {s.referencesAsked?.mayAdd && !refsShown && !editRefs && !view.tasks?.some((task) => task.key === "references" && !!task.action) && (
              <div id="reference-form" className={`scroll-mt-24 ${TILE}`} data-references-folded="">
                <button type="button" className={BTN_PRIMARY} onClick={() => setRefsShown(true)} data-references-open="">
                  {w.status.six.tasks.add}
                </button>
              </div>
            )}
            {((s.referencesAsked?.mayAdd && (refsShown || editRefs)) || (editRefs && s.referencesAsked?.mayEdit)) && (
              <ReferenceForm
                postUrl={token ? `/api/application-status/${encodeURIComponent(ref)}/references?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/references`}
                words={w.status.referenceForm}
                editing={!s.referencesAsked?.mayAdd}
                onGiven={(n) => {
                  setEditRefs(false);
                  setS((cur) => (cur ? { ...cur, referencesAsked: { given: n, mayAdd: false, mayEdit: cur.referencesAsked?.mayEdit ?? false }, path: cur.path.map((p) => (p.label === STEP_WORDS.refs_asked ? { ...p, state: "done" } : p)) } : cur));
                }}
              />
            )}
            {s.referencesAsked && typeof s.referencesAsked.given === "number" && (
              <div role="status" className={`${TILE} text-foreground`} data-references-given-onboarding="">
                <p>{w.status.referenceForm.given(s.referencesAsked.given)}</p>
                {/* Each one reached or not, by its place: never a name, a contact or a note (the lead, 27 Nov 2026). */}
                {s.referencesAsked.reached && s.referencesAsked.reached.length > 0 && (
                  <ul className="mt-2 grid gap-1 text-sm" data-references-reached="">
                    {s.referencesAsked.reached.map((done, i) => (
                      <li key={i} className={`flex items-center gap-1 ${done ? "text-open" : "text-muted-foreground"}`} data-reference-reached={done ? "yes" : "no"}>
                        {done && <Check className="size-4 shrink-0" aria-hidden="true" />}
                        {w.status.referenceForm.reached(i + 1, done)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {s.objections && s.objections.length > 0 && (
              <section aria-labelledby="circle-objections" className={CARD} data-circle-objections="">
                <h2 id="circle-objections" className={H2}>{w.status.objections.heading}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{w.status.objections.line}</p>
                <ul className="mt-2 grid gap-2">
                  {s.objections.map((reason, i) => (
                    <li key={i} className="whitespace-pre-line rounded-xl border border-border bg-background/40 p-3 text-foreground">{reason}</li>
                  ))}
                </ul>
              </section>
            )}
            {s.offer && s.offer.rows.length > 0 && (
              <ChangedTerms
                lang={lang}
                offer={s.offer}
                answerUrl={token ? `/api/application-status/${encodeURIComponent(ref)}/terms?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/terms`}
                onSaved={(o) => setS((cur) => (cur ? { ...cur, offer: o } : cur))}
              />
            )}
            {!view.six && trail}
            {/* The quiet way out, while the application is still open (the lead, 27 Nov 2026). */}
            {s.outcome == null && view.six && (
              <WithdrawApplication
                url={token ? `/api/application-status/${encodeURIComponent(ref)}/withdraw?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/withdraw`}
                words={w.status.withdraw}
                onDone={() => setS((cur) => (cur ? { ...cur, outcome: "withdrawn" } : cur))}
              />
            )}
            {/* Erasing their details, at any stage, asked once (the lead, 30 Nov 2026). After it the link reads as closed and cleared. */}
            <WithdrawApplication
              act="erase"
              url={token ? `/api/application-status/${encodeURIComponent(ref)}/erase?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/erase`}
              // The erasure promise names how long backups keep an earlier copy, once that number is set (shared/backupRetention.ts).
              words={{ ...w.status.erase, ask: withBackupLine(w.status.erase.ask, w.status.erase.backups) }}
              onDone={() => setState("closed")}
            />
            {view.references && (
              <p className="text-sm text-muted-foreground" data-references-given="">{view.references}</p>
            )}
            {view.booking && !view.six && (
              <section aria-label={w.status.booking.label} className={TILE}>
                {/* One story whatever the role's conversationMode holds: the applicant books each conversation at times they choose, in order. */}
                {view.booking.text ? <p className="text-foreground">{view.booking.text}</p> : null}
                {view.booking.book && "links" in view.booking.book && view.booking.book.links.length > 1 && (
                  <p className="mt-3 font-semibold text-foreground" data-book-heading="">{view.booking.book.label}</p>
                )}
                {view.booking.book && "links" in view.booking.book && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {view.booking.book.links
                      .filter((l) => /^https:\/\//.test(l.url))
                      .map((l) => (
                        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={DOOR} data-book-now="">
                          {l.label}
                        </a>
                      ))}
                  </div>
                )}
                {view.booking.book && "text" in view.booking.book && <p className="mt-2 text-sm text-muted-foreground" data-book-write="">{view.booking.book.text}</p>}
              </section>
            )}
            {/* Fixed once it is with the circle: said here. While it may change, "Change your application" is the one door (Q78). */}
            {view.refine && !view.refine.open && (
              <RefineProposal
                refine={view.refine}
                words={{ ...w.status.six.refine, line: nameCircle(lang, w.status.six.refine.line, s.sixStages?.anchorCircle), frozen: nameCircle(lang, w.status.six.refine.frozen, s.sixStages?.anchorCircle) }}
                url={token ? `/api/application-status/${encodeURIComponent(ref)}/proposal?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/proposal`}
                onSaved={(versions) => setS((cur) => (cur?.sixStages ? { ...cur, sixStages: { ...cur.sixStages, refine: { ...cur.sixStages.refine, versions } } } : cur))}
              />
            )}
            {/* Change anything on it, in place on its own form, and read back what you changed (the lead, 8 Dec 2026). */}
            {view.refine && <OwnChanges applicationRef={ref} token={token} open={view.refine.open} door={!view.tasks?.some((task) => task.key === "proposal" && !!task.action)} />}
            {s.outcome == null && !view.applicantActs && (
              <section aria-labelledby="while-you-wait" className={CARD} data-while-you-wait="">
                <h2 id="while-you-wait" className={H2}>{w.status.wait.heading}</h2>
                <p className="mt-1 text-foreground">
                  {/* Doors to meet us are named only when one is drawn: with no events on, a founding application has the role alone. */}
                  {founding && !eventsOn
                    ? t({ message: `There is nothing you need to do now.`, context: "applicant's application status, while you wait" })
                    : t({ message: `None of this is required. These are open doors to meet us.`, context: "applicant's application status, while you wait" })}
                </p>
                {/* The one next act wears the fireflies; while changed terms wait above, that panel is the act and these are plain doors.
                    A founding application is quiet while it waits (D-07): no gold act, the role to read again, and the events. */}
                {founding ? (
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3" data-founding-wait="">
                    {roles.map(({ name: role, id, href }) => (
                      <a key={id ?? role} className={BTN_SECONDARY} href={href} data-read-role="">
                        {roles.length > 1 ? t({ message: `Read ${role} again`, context: "applicant's application status, while you wait: one of several roles, by name" }) : t({ message: `Read the role again`, context: "applicant's application status, while you wait" })}
                      </a>
                    ))}
                    {eventsOn && <a className={`${LINK} inline-flex min-h-11 items-center text-sm`} href="/events">{w.status.wait.events}</a>}
                  </div>
                ) : (
                <div className="mt-3 grid gap-2">
                  {path && pathSaid && !termsWait && !view.six ? (
                    <div data-path-step={path.state}>
                      <p className="mb-2 font-medium text-foreground">{pathSaid.step}</p>
                      <NextAct state={path.state} href={path.step.href} block className="sm:w-auto" />
                    </div>
                  ) : (
                    <a className={DOOR} href="/quests">{w.status.wait.quests}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>
                  )}
                  {/* A door to a part of the village that is switched off leads to a gate, so it is not offered (STATE_MAP C17). */}
                  {mapOn && <a className={DOOR} href="/map">{w.status.wait.map}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>}
                  {eventsOn && <a className={DOOR} href="/events">{w.status.wait.events}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>}
                  <a className={DOOR} href="/roles">{t({ message: `Read the roles again`, context: "applicant's application status, while you wait" })}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></a>
                </div>
                )}
              </section>
            )}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{w.status.private}</p>
          </article>
        )}
      </div>
      </div>
    </Layout>
  );
}
