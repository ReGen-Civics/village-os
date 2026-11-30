/**
 * ONE PROPOSAL SENT FOR CONSENT, live (docs/CIRCLE_CONSENT_DESIGN.md).
 *
 * In the order people ask: what is proposed, where it stands (the clock, who
 * said yes, and the silence apart from them), what I do (my answer), who else
 * (everyone asked, reached or not), what was said (the timeline), and, for the
 * proposer, amend, withdraw or mark the call held. Everything re-reads from the
 * server after any act: the tally and the outcome are the server's to compute.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { CONSENT_ANSWERS, COMMENT_MAX, type ConsentAnswer, type ProposalView } from "@shared/circleConsent";
import Layout from "@/components/Layout";
import ModuleGate, { SignInDoors } from "@/components/modules/ModuleGate";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import GrowingTextField from "@/components/form/GrowingTextField";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, FIELD, H1, H2, HINT, LABEL, NOTE, TILE, WORLD } from "@/components/journey/look";
import ProposalForm from "@/components/consent/ProposalForm";
import ConsentNew from "./ConsentNew";
import TrialNote from "@/components/consent/TrialNote";
import { amendProposal, answerProposal, commentOn, fetchProposal, markCallHeld, withdrawProposal } from "@/components/consent/consentClient";
import { ANSWER_HINTS, ANSWER_WORDS, KIND_WORDS, STATUS_WORDS } from "@/components/consent/consentWords";

const field = `${FIELD} mt-1 block min-h-11 w-full text-base py-2`;
const ALERT = "rounded-lg border border-destructive bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive";

/** The one lazy page for consent: "new" is the send form, anything else a proposal. */
export default function ConsentPage() {
  const { id = "" } = useParams<{ id: string }>();
  return id === "new" ? <ConsentNew /> : <ConsentProposal />;
}

function ConsentProposal() {
  const { id = "" } = useParams<{ id: string }>();
  const { user } = useAuth();
  const modules = useModules();
  const governance = useModule("governance");
  const { t, i18n } = useLingui();
  const [p, setP] = useState<ProposalView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [choice, setChoice] = useState<ConsentAnswer | null>(null);
  const [comment, setComment] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [amending, setAmending] = useState(false);
  const [withdrawAsked, setWithdrawAsked] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    void fetchProposal(id).then((r) => {
      if (!r.ok) return setFailed(r.error);
      setFailed(null);
      setP(r.data.proposal);
      setChoice(r.data.proposal.myAsk?.answer ?? null);
      setComment(r.data.proposal.myAsk?.comment ?? "");
    });
  }, [id]);
  useEffect(() => {
    if (user && governance) load();
  }, [user, governance, load]);

  if (modules.loaded && !governance) return <ModuleGate moduleId="governance" name="Decisions" />;

  const act = async (run: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    setError(null);
    const r = await run();
    setBusy(false);
    if (!r.ok) return setError(r.error === "offline" ? t`That did not go through. Try again in a moment.` : String(r.error));
    load();
  };

  const when = (iso: string) => i18n.date(new Date(iso), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const copyLine = async () => {
    if (!p) return;
    const url = `${window.location.origin}${p.link}`;
    const closes = when(p.closesAt);
    const circle = p.circle.name;
    const title = p.title;
    const line = t({ message: `${title}: consent asked of ${circle} by ${closes}. ${url}`, context: "consent between meetings: the one line copied for a group chat" });
    try {
      await navigator.clipboard.writeText(line);
      setCopied(true);
    } catch {
      setCopied(false);
      window.prompt(t({ message: "Copy this line", context: "consent between meetings: the copy fallback" }), line);
    }
  };

  const open = p?.status === "open";
  const canAmend = !!p && p.isProposer && (p.status === "open" || p.status === "objected" || p.status === "lapsed");
  const callWaiting = !!p && p.asks.some((a) => a.answer === "call" && !a.callHeld);
  const myCallWaiting = !!p?.myAsk && p.myAsk.answer === "call" && !p.myAsk.callHeld;

  return (
    <Layout>
      <div className={WORLD}>
        <div className="container max-w-3xl space-y-6 px-4 py-8 sm:py-12">
          <Link href="/governance/decisions#consent" className="inline-flex min-h-11 items-center text-sm font-semibold text-notice hover:underline">
            <Trans context="consent between meetings: back to the board">Back to the decisions</Trans>
          </Link>
          {!user ? (
            <div className={CARD}>
              <SignInDoors next={`/governance/consent/${id}`} />
            </div>
          ) : failed ? (
            <p role="alert" className={ALERT}>
              {failed}
            </p>
          ) : !p ? (
            <p className={HINT} role="status">
              <Trans context="consent between meetings: the proposal page">Reading the proposal.</Trans>
            </p>
          ) : (
            <>
              <header className="space-y-2">
                <p className={EYEBROW}>
                  <Trans context="consent between meetings: the proposal page, eyebrow">Asked of {p.circle.name}</Trans>
                </p>
                <h1 className={H1}>{p.title}</h1>
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span className={CHIP_SOFT}>{i18n._(STATUS_WORDS[p.status])}</span>
                  {p.highPriority ? (
                    <span className={`${CHIP_SOFT} border-notice/60 text-notice`}>
                      <Trans context="consent between meetings: the high priority chip">High priority</Trans>
                    </span>
                  ) : null}
                  {p.round > 1 ? <span className={CHIP_SOFT}><Trans context="consent between meetings: the round chip">Round {p.round}</Trans></span> : null}
                  {p.proposerRole ? (
                    <span>
                      <Trans context="consent between meetings: who sent it">From the {p.proposerRole} role</Trans>
                      {p.proposerName ? ` (${p.proposerName})` : ""}
                    </span>
                  ) : null}
                </p>
                {p.trial ? <TrialNote /> : null}
              </header>

              {/* WHERE IT STANDS */}
              <section className={`${CARD} space-y-3`} aria-labelledby="stands">
                <h2 id="stands" className={H2}>
                  <Trans context="consent between meetings: the proposal page">Where it stands</Trans>
                </h2>
                {open ? (
                  <p className={NOTE}>
                    {p.paused ? (
                      <Trans context="consent between meetings: the clock">Paused for a call. The clock starts again when the call is marked held.</Trans>
                    ) : (
                      <Trans context="consent between meetings: the clock">Answers close {when(p.closesAt)}.</Trans>
                    )}
                  </p>
                ) : p.decidedWords ? (
                  <p className={NOTE}>{p.decidedWords}</p>
                ) : null}
                <ul className="grid gap-2 sm:grid-cols-2" data-testid="consent-tally">
                  <li className={TILE}>
                    <Trans context="consent between meetings: the tally">Said yes: {p.tally.humanYes} of {p.tally.asked}</Trans>
                    {p.tally.advised > 0 ? (
                      <span className="block text-sm text-muted-foreground">
                        <Trans context="consent between meetings: the tally">{p.tally.advised} with advice</Trans>
                      </span>
                    ) : null}
                  </li>
                  {!open && (p.status === "consented") ? (
                    <li className={TILE}>
                      <Trans context="consent between meetings: the tally, kept apart from the yes">Counted by silence: {p.silenceCount}</Trans>
                    </li>
                  ) : null}
                  {p.tally.objected > 0 ? (
                    <li className={TILE}>
                      <Trans context="consent between meetings: the tally">Objections: {p.tally.objected}</Trans>
                    </li>
                  ) : null}
                  {p.tally.callsOpen > 0 ? (
                    <li className={TILE}>
                      <Trans context="consent between meetings: the tally">Calls waiting: {p.tally.callsOpen}</Trans>
                    </li>
                  ) : null}
                  {p.tally.silentNotReached > 0 && open ? (
                    <li className={TILE}>
                      <Trans context="consent between meetings: the tally">Not reached yet: {p.tally.silentNotReached}</Trans>
                    </li>
                  ) : null}
                </ul>
                <p className={HINT}>
                  {p.clearYes.length > 0 ? (
                    <Trans context="consent between meetings: what silence means here">This proposal needs a clear yes from everyone asked. Silence never counts for it.</Trans>
                  ) : (
                    <>
                      <Trans context="consent between meetings: what silence means here">Silence counts as consent only for a person the message reached.</Trans>
                      {p.highPriority ? (
                        <>
                          {" "}
                          <Trans context="consent between meetings: what silence means here, high priority">High priority: it needs at least one person's yes.</Trans>
                        </>
                      ) : null}
                    </>
                  )}
                </p>
                <button type="button" className={BTN_SECONDARY} onClick={() => void copyLine()}>
                  {copied ? t({ message: "Copied. Paste it in the group chat.", context: "consent between meetings: copy link done" }) : t({ message: "Copy the link and a one-line summary", context: "consent between meetings: copy link for a group chat" })}
                </button>
              </section>

              {/* WHAT IS PROPOSED */}
              <section className={`${CARD} space-y-4`} aria-labelledby="what">
                <h2 id="what" className={H2}>
                  <Trans context="consent between meetings: the proposal page">The proposal</Trans>
                </h2>
                <p className={`${NOTE} whitespace-pre-line`}>{p.what}</p>
                {p.why ? (
                  <div>
                    <h3 className={LABEL}><Trans context="consent between meetings: the proposal page">Why</Trans></h3>
                    <p className={`${NOTE} whitespace-pre-line`}>{p.why}</p>
                  </div>
                ) : null}
                {p.changes ? (
                  <div>
                    <h3 className={LABEL}><Trans context="consent between meetings: the proposal page">What changes, for whom</Trans></h3>
                    <p className={`${NOTE} whitespace-pre-line`}>{p.changes}</p>
                  </div>
                ) : null}
                {p.clearYes.length > 0 ? (
                  <p className="flex flex-wrap gap-2">
                    {p.clearYes.map((k) => (
                      <span key={k} className={`${CHIP_SOFT} border-notice/60 text-notice`}>{i18n._(KIND_WORDS[k])}</span>
                    ))}
                  </p>
                ) : null}
              </section>

              {/* MY ANSWER */}
              {p.myAsk && open ? (
                <section className={`${CARD} space-y-4`} aria-labelledby="mine" data-testid="consent-answer">
                  <h2 id="mine" className={H2}>
                    <Trans context="consent between meetings: the proposal page">Your answer</Trans>
                  </h2>
                  {p.myAsk.answer ? (
                    <p className={HINT}>
                      <Trans context="consent between meetings: your answer so far">You answered: {i18n._(ANSWER_WORDS[p.myAsk.answer])}. You can change it while the window is open.</Trans>
                    </p>
                  ) : null}
                  <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
                    {CONSENT_ANSWERS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        role="radio"
                        aria-checked={choice === a}
                        onClick={() => setChoice(a)}
                        className={`${TILE} min-h-11 text-left ${choice === a ? "border-notice ring-2 ring-notice/40" : ""}`}
                      >
                        <span className="block font-semibold text-foreground">{i18n._(ANSWER_WORDS[a])}</span>
                        <span className="block text-sm text-muted-foreground">{i18n._(ANSWER_HINTS[a])}</span>
                      </button>
                    ))}
                  </div>
                  {choice && choice !== "consent" ? (
                    <label className={`${LABEL} block`}>
                      {choice === "object"
                        ? t({ message: "Your reason", context: "consent between meetings: the box for an objection" })
                        : choice === "advise"
                          ? t({ message: "Your advice", context: "consent between meetings: the box for advice" })
                          : t({ message: "A note for the proposer (optional)", context: "consent between meetings: the box for a call" })}
                      <GrowingTextField value={comment} onChange={(e) => setComment(e.target.value)} maxLength={COMMENT_MAX} rows={3} className={field} />
                    </label>
                  ) : null}
                  <button type="button" className={BTN_PRIMARY} disabled={busy || !choice} onClick={() => choice && void act(() => answerProposal(p.id, choice, choice === "consent" ? "" : comment))}>
                    <Trans context="consent between meetings: send my answer">Send my answer</Trans>
                  </button>
                  {myCallWaiting ? (
                    <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void act(() => markCallHeld(p.id))}>
                      <Trans context="consent between meetings: the call was held">The call was held</Trans>
                    </button>
                  ) : null}
                </section>
              ) : null}

              {error ? (
                <p role="alert" className={ALERT}>
                  {error}
                </p>
              ) : null}

              {/* THE PROPOSER */}
              {canAmend ? (
                <section className={`${CARD} space-y-4`} aria-labelledby="yours">
                  <h2 id="yours" className={H2}>
                    <Trans context="consent between meetings: the proposer's panel">Your proposal</Trans>
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {callWaiting ? (
                      <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void act(() => markCallHeld(p.id))}>
                        <Trans context="consent between meetings: the call was held">The call was held</Trans>
                      </button>
                    ) : null}
                    <button type="button" className={BTN_SECONDARY} aria-expanded={amending} onClick={() => setAmending((x) => !x)}>
                      <Trans context="consent between meetings: amend">Amend it</Trans>
                    </button>
                    {withdrawAsked ? (
                      <button type="button" className={`${BTN_SECONDARY} border-destructive text-destructive`} disabled={busy} onClick={() => void act(() => withdrawProposal(p.id))}>
                        <Trans context="consent between meetings: withdraw, asked twice">Yes, withdraw it</Trans>
                      </button>
                    ) : (
                      <button type="button" className={BTN_SECONDARY} onClick={() => setWithdrawAsked(true)}>
                        <Trans context="consent between meetings: withdraw">Withdraw it</Trans>
                      </button>
                    )}
                  </div>
                  {amending ? (
                    <>
                      <p className={HINT}>
                        <Trans context="consent between meetings: what amending does">Amending asks everyone again, with a fresh window. The answers so far stay in the timeline.</Trans>
                      </p>
                      <ProposalForm
                        initial={{ title: p.title, what: p.what, why: p.why ?? "", changes: p.changes ?? "", clearYes: p.clearYes, highPriority: p.highPriority }}
                        busy={busy}
                        error={null}
                        submitLabel={t({ message: "Send the amended proposal", context: "consent between meetings: amend, send" })}
                        onSubmit={(w) =>
                          void act(async () => {
                            const r = await amendProposal(p.id, w);
                            if (r.ok) setAmending(false);
                            return r;
                          })
                        }
                      />
                    </>
                  ) : null}
                </section>
              ) : null}

              {/* WHO WAS ASKED */}
              <section className={`${CARD} space-y-3`} aria-labelledby="asked">
                <h2 id="asked" className={H2}>
                  <Trans context="consent between meetings: the proposal page">Who was asked</Trans>
                </h2>
                <ul className="space-y-2">
                  {p.asks.map((a, i) => (
                    <li key={a.userId ?? `${a.role}-${i}`} className={`${TILE} space-y-1`}>
                      <span className="block font-semibold text-foreground">
                        {a.name ?? a.role ?? t({ message: "A member", context: "consent between meetings: an unnamed person asked" })}
                        {a.name && a.role ? <span className="font-normal text-muted-foreground"> · {a.role}</span> : null}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {a.answer ? i18n._(ANSWER_WORDS[a.answer]) : t({ message: "No answer yet", context: "consent between meetings: an unanswered ask" })}
                        {a.byAgent ? ` · ${t({ message: "through their assistant", context: "consent between meetings: answered by the person's own assistant" })}` : ""}
                        {!a.answer || (a.answer === "call" && a.callHeld)
                          ? ` · ${a.reached ? t({ message: "reached", context: "consent between meetings: the message reached them" }) : t({ message: "not reached, so silence does not count", context: "consent between meetings: the message has not reached them" })}`
                          : ""}
                      </span>
                      {a.comment ? <span className="block whitespace-pre-line text-sm text-foreground">{a.comment}</span> : null}
                    </li>
                  ))}
                </ul>
              </section>

              {/* WHAT WAS SAID */}
              {p.timeline.length > 0 ? (
                <section className={`${CARD} space-y-3`} aria-labelledby="said">
                  <h2 id="said" className={H2}>
                    <Trans context="consent between meetings: the proposal page">What was said</Trans>
                  </h2>
                  <ol className="space-y-2">
                    {p.timeline.map((e, i) => (
                      <li key={i} className="border-l-2 border-border pl-3 text-sm">
                        <span className="block text-muted-foreground">
                          {when(e.at)} · {e.name ?? e.role ?? ""}
                          {e.byAgent ? ` · ${t({ message: "through their assistant", context: "consent between meetings: answered by the person's own assistant" })}` : ""}
                        </span>
                        <TimelineLine kind={e.kind} body={e.body} round={e.round} />
                      </li>
                    ))}
                  </ol>
                  {!["consented", "withdrawn"].includes(p.status) ? (
                    <div className="space-y-2">
                      <label className={`${LABEL} block`}>
                        <Trans context="consent between meetings: a comment">Add a comment</Trans>
                        <GrowingTextField value={note} onChange={(e) => setNote(e.target.value)} maxLength={COMMENT_MAX} rows={2} className={field} />
                      </label>
                      <button
                        type="button"
                        className={BTN_SECONDARY}
                        disabled={busy || !note.trim()}
                        onClick={() =>
                          void act(async () => {
                            const r = await commentOn(p.id, note);
                            if (r.ok) setNote("");
                            return r;
                          })
                        }
                      >
                        <Trans context="consent between meetings: send a comment">Send the comment</Trans>
                      </button>
                    </div>
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}

function TimelineLine({ kind, body, round }: { kind: string; body: unknown; round: number }) {
  const { i18n } = useLingui();
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (kind === "sent") return <span className="block text-foreground"><Trans context="consent between meetings: the timeline">Sent for consent.</Trans></span>;
  if (kind === "amended") return <span className="block text-foreground"><Trans context="consent between meetings: the timeline">Amended. Round {round} asks everyone again.</Trans></span>;
  if (kind === "call_held") return <span className="block text-foreground"><Trans context="consent between meetings: the timeline">The call was held; the clock runs again.</Trans></span>;
  if (kind === "withdrawn") return <span className="block text-foreground"><Trans context="consent between meetings: the timeline">Withdrawn.</Trans></span>;
  if (kind === "comment") return <span className="block whitespace-pre-line text-foreground">{String(body ?? "")}</span>;
  if (kind === "answer") {
    const a = String(b.answer ?? "") as ConsentAnswer;
    return (
      <span className="block text-foreground">
        {a in ANSWER_WORDS ? i18n._(ANSWER_WORDS[a]) : a}
        {b.comment ? <span className="block whitespace-pre-line">{String(b.comment)}</span> : null}
      </span>
    );
  }
  if (kind === "outcome") return <span className="block text-foreground"><Trans context="consent between meetings: the timeline">Round {round} closed.</Trans></span>;
  return null;
}

