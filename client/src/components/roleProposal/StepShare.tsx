/**
 * Step 6: SHARE AND SUBMIT (role proposals PR C).
 *
 * SHARE. The link is off until the member makes one. Once on, a toggle between
 * members of the village (the default: they read the terms and leave feedback)
 * and anyone with the link (the roles and their words only), a copy button,
 * a new link (the old one then opens nothing) and turning it off. Where the
 * village keeps governance to members, the server says so (`anyoneNote`) and
 * the step shows it under the toggle.
 *
 * FEEDBACK. Every comment on the draft, for the owner, with who wrote it by
 * first name and the day.
 *
 * SUBMIT. "Submit for next season" opens a confirm that says who approves it,
 * shows the exact words the member aligns with (`POST /:id/words`), and sends
 * them back, so nobody aligns with words they did not see. A draft that is
 * not ready has no grey button: it says what is missing, and the button is the
 * way there. Terms that carry money ask who is sending them, right here, where
 * the server used to refuse with nowhere to answer; and a refusal about the
 * terms, or about a role asked for before, comes with the page to go to.
 *
 * THE LAST PRESS SAYS WHAT IT IS DOING (23 Dec 2026). The button only went dim,
 * so on a slow line the most important press of the way was seconds of silence,
 * and a screen reader heard nothing at all. It reads "Sending…", said aloud
 * once; when it takes long, the page says so. No answer is not the same as not
 * sent, so the page then asks the server where the proposal stands before it
 * says anything about it.
 *
 * SOMEBODY WITH NO PASSWORD confirms with Google, which leaves the page. They
 * come back to this step with the confirm open and its words read again, and
 * their own press sends it (lib/confirmTrip.ts).
 */
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Copy, Link2, RefreshCw, Send } from "lucide-react";
import type { ShareAudience } from "@shared/roleProposals";
import {
  fetchComments,
  fetchProposal,
  fetchSubmitWords,
  regenerateShare,
  setShare,
  shareOff,
  submitProposal,
  within,
  type CommentOut,
  type ProposalOut,
  type ShareOut,
} from "./proposalApi";

import { useTrip } from "@/components/alignment/useTrip";
import { arriveAt, itsYou } from "@/lib/confirmTrip";
import { FOCUS, INPUT, LEDE, PANEL, PressButton, PRIMARY, QUIET, SECONDARY } from "./parts";
import DownloadCardText from "./DownloadCardText";
import { cardTextUrl } from "./roleCardApi";
import { useRoleCardWords } from "./roleCardWordsMirror";
import { useProposalWords } from "@/components/roleProposal/proposalWordsMirror";
import { startsWords } from "@/components/season/startsWords";
import { stepTitle, type StepKey } from "./proposalWords";

/** The village's own "confirm it is you", fetched only when the server asks for it. */
const ReconfirmPanel = lazy(() => import("@/components/alignment/AlignButton").then((m) => ({ default: m.ReconfirmPanel })));

/** Names this press for the way back from Google. */
const SUBMIT = "submit";

/** It opens where the button they pressed was, so the focus goes into it: the password, or the way to Google. */
function AskWho({ onConfirmed }: { onConfirmed: () => void }) {
  const RW = useProposalWords();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector<HTMLElement>("input, a")?.focus(), []);
  return (
    <div ref={box}>
      <ReconfirmPanel act={SUBMIT} reason={RW.confirmYou} onConfirmed={onConfirmed} />
    </div>
  );
}

/** Why the proposal cannot be sent yet, and the one press that puts it right, where there is one. */
export interface Blocked {
  why: string;
  act?: { label: string; go: () => void };
}

/**
 * `slowMs`: when a press that is still under way says so. `giveUpMs`: when the page stops waiting and asks where it
 * stands. `againMs`: how long after a lost answer it asks once more. Tests shorten all three.
 */
export const SENDING = { slowMs: 6_000, giveUpMs: 30_000, againMs: 3_000 };

const limited = <T,>(ask: (signal: AbortSignal) => Promise<T>): Promise<T> => within(SENDING.giveUpMs, ask);

/** The bar's own submit follows this panel: ready to press, busy, or stepped aside while the confirm is open. */
export type SubmitGate = { open: () => void; state: "ready" | "busy" | "asking" };

const absolute = (link: string) => (typeof window !== "undefined" ? `${window.location.origin}${link}` : link);

function SharePanel({
  proposal,
  onShare,
  termsOpen = false,
  partner = "",
}: {
  proposal: ProposalOut;
  onShare: (share: ShareOut) => void;
  /** The terms rows are all still open, so the operations role is the natural reader. */
  termsOpen?: boolean;
  partner?: string;
}) {
  const RW = useProposalWords();
  const share = proposal.share;
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  if (!share) return null;
  const readers = termsOpen ? partner : "";

  const run = async (act: () => ReturnType<typeof setShare>, done: string | null = null): Promise<boolean> => {
    setBusy(true);
    setSaid(null);
    const r = await act();
    setBusy(false);
    if (r.ok) {
      onShare(r.data.share);
      setSaid(done);
      return true;
    }
    setSaid(r.error);
    return false;
  };

  const copy = async () => {
    if (!share.link) return;
    try {
      await navigator.clipboard.writeText(absolute(share.link));
      setSaid(RW.copied);
    } catch {
      setSaid(RW.copyFailed);
    }
  };

  const audiences: Array<{ key: ShareAudience; label: string; line: string }> = [
    { key: "members", label: RW.membersOnlyTier, line: RW.membersOnlyLine },
    { key: "anyone", label: RW.anyoneTier, line: RW.anyoneLine },
  ];

  return (
    <section aria-labelledby="rp-share" className={`${PANEL} grid gap-3`} data-share={share.on ? share.audience : "off"}>
      <h3 id="rp-share" className="font-semibold text-foreground">
        {RW.shareHeading}
      </h3>
      <p className={LEDE}>{RW.shareLede}</p>
      {!share.on ? (
        <>
          <p className="text-sm text-muted-foreground">{RW.shareOff}</p>
          {readers && <p className={LEDE}>{RW.sendOpsLine(readers)}</p>}
          {/* A link is all it makes: nobody is told, and the gold button on this screen is the one that sends the proposal. */}
          <div>
            <button type="button" disabled={busy} onClick={() => void run(() => setShare(proposal.id, share.audience), readers ? RW.linkForOps(readers) : null)} className={SECONDARY}>
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {readers ? RW.makeLinkFor(readers) : RW.makeLink}
            </button>
          </div>
        </>
      ) : (
        <>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold text-foreground">{RW.whoReads}</legend>
            {audiences.map((a) => (
              <label key={a.key} className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border p-3 ${share.audience === a.key ? "border-dash-gold bg-dash-gold/10" : "border-border"}`}>
                <input
                  type="radio"
                  name="rp-audience"
                  value={a.key}
                  checked={share.audience === a.key}
                  disabled={busy}
                  onChange={() => {
                    // The toggle moves at once; the server's answer then confirms it, or puts it back.
                    const before = share;
                    onShare({ ...share, audience: a.key });
                    void run(() => setShare(proposal.id, a.key)).then((ok) => {
                      if (!ok) onShare(before);
                    });
                  }}
                  className={`mt-0.5 size-5 shrink-0 accent-dash-gold ${FOCUS}`}
                />
                <span className="grid gap-0.5">
                  <span className="font-medium text-foreground">{a.label}</span>
                  <span className="text-sm text-muted-foreground">{a.line}</span>
                </span>
              </label>
            ))}
            {share.audience === "anyone" && share.anyoneNote && <p className="text-sm text-muted-foreground">{share.anyoneNote}</p>}
          </fieldset>
          {share.link && (
            <label className="grid gap-1 text-sm font-medium text-foreground">
              {RW.theLink}
              <input readOnly value={absolute(share.link)} onFocus={(e) => e.currentTarget.select()} className={`min-h-[44px] ${INPUT} text-sm`} data-share-link="" />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copy()} className={SECONDARY}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              {RW.copyLink}
            </button>
            <button type="button" disabled={busy} onClick={() => void run(() => regenerateShare(proposal.id, share.audience), RW.regenerated)} className={SECONDARY}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {RW.regenerate}
            </button>
            <button type="button" disabled={busy} onClick={() => void run(() => shareOff(proposal.id))} className={QUIET}>
              {RW.turnOff}
            </button>
          </div>
          {share.token && (
            <a href={`/role-proposals/shared/${encodeURIComponent(share.token)}`} target="_blank" rel="noopener noreferrer" className={`${QUIET} -ml-3 w-fit`}>
              {RW.openShared}
            </a>
          )}
        </>
      )}
      {said && (
        <p role="status" className="text-sm text-foreground">
          {said}
        </p>
      )}
    </section>
  );
}

export function FeedbackList({ comments }: { comments: readonly CommentOut[] | null }) {
  const RW = useProposalWords();
  return (
    <section aria-labelledby="rp-feedback" className={`${PANEL} grid gap-2`} data-feedback="">
      <h3 id="rp-feedback" className="font-semibold text-foreground">
        {RW.feedbackHeading}
      </h3>
      {comments === null ? null : comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{RW.noFeedback}</p>
      ) : (
        <ul className="grid gap-2">
          {comments.map((c) => (
            <li key={c.id} className="rounded-lg border border-border p-3">
              <p className="whitespace-pre-line break-words text-foreground">{c.text}</p>
              <p className="mt-1 text-xs text-muted-foreground">{c.from ? RW.fromWho(c.from, c.writtenOn) : c.writtenOn}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SubmitPanel({
  proposal,
  blocked,
  beforeSubmit,
  onSubmitted,
  onSubmitGate,
  onStep,
}: {
  proposal: ProposalOut;
  blocked: Blocked | null;
  beforeSubmit: () => Promise<boolean>;
  onSubmitted: (p: ProposalOut) => void;
  onSubmitGate?: (gate: SubmitGate) => void;
  onStep: (step: StepKey) => void;
}) {
  const RW = useProposalWords();
  const trip = useTrip(SUBMIT);
  const [asking, setAsking] = useState(false);
  /** The server asked who is sending terms that carry money, or Google did not say. */
  const [askWho, setAskWho] = useState(trip.refused);
  const confirmBox = useRef<HTMLDivElement>(null);
  const [words, setWords] = useState<string | null>(null);
  // Who adopts it in this village, as the server read it from who holds the power (E8).
  const [who, setWho] = useState<string | null>(null);
  /** Which press is under way: opening the confirmation, or sending. */
  const [doing, setDoing] = useState<"opening" | "sending" | null>(null);
  const busy = doing !== null;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!doing) return;
    const clock = setTimeout(() => setSlow(true), SENDING.slowMs);
    return () => {
      clearTimeout(clock);
      setSlow(false);
    };
  }, [doing]);
  const [said, setSaid] = useState<string | null>(null);
  /** Where a refusal at the last press is put right: a step here, or the page of the role asked for before. */
  const [fix, setFix] = useState<{ step?: StepKey; href?: string } | null>(null);

  const open = async () => {
    setFix(null);
    setSaid(null);
    setDoing("opening");
    const saved = await beforeSubmit();
    if (!saved) {
      setDoing(null);
      setSaid(RW.notSaved);
      return;
    }
    const w = await limited((signal) => fetchSubmitWords(proposal.id, signal));
    setDoing(null);
    if (!w.ok) {
      setSaid(w.error);
      return;
    }
    setWords(w.data.body);
    setWho(typeof w.data.whoApproves === "string" && w.data.whoApproves.trim() ? w.data.whoApproves : null);
    setAsking(true);
  };

  // Back from Google: the confirm they left opens again. Opening it reads its words and sends nothing.
  useEffect(() => {
    if ((trip.ready || trip.refused) && !blocked) void open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirm = async () => {
    setDoing("sending");
    setSaid(null);
    setFix(null);
    // This press uses the confirmation. When it no longer holds, the server asks who they are again.
    if (trip.ready) await limited((signal) => trip.use(signal));
    const r = await limited((signal) => submitProposal(proposal.id, words ?? undefined, signal));
    // No answer, or "it is no longer a draft": the press before this one may have landed with its answer lost on the way.
    const unsure = r.ok ? !r.data.proposal : r.status === 0 || (r.status >= 500 && !r.body) || r.body?.error === "submitted";
    const where = () => limited((signal) => fetchProposal(proposal.id, signal));
    let stands = unsure ? await where() : null;
    // The server marks it as sent at the end of its checks, so one that arrived just now still reads as a draft: ask once more before saying it was not sent.
    if (stands?.ok && stands.data.proposal.status === "draft") {
      await new Promise((later) => setTimeout(later, SENDING.againMs));
      stands = await where();
    }
    setDoing(null);
    const sent = r.ok && r.data.proposal ? r.data.proposal : stands?.ok && stands.data.proposal.status !== "draft" ? stands.data.proposal : null;
    if (sent) {
      setAsking(false);
      onSubmitted(sent);
      return;
    }
    if (r.ok || unsure) {
      setSaid(stands?.ok ? RW.notSent : RW.sentUnknown);
      return;
    }
    if (r.status === 403 && r.body?.error === "reconfirm_required") {
      setAskWho(true);
      return;
    }
    // The words moved under the member: show the new ones and ask again.
    if (r.body?.error === "words_changed" && typeof r.body.body === "string") setWords(r.body.body);
    setSaid(r.error);
    if (r.field === "seatSettings") setFix({ step: "terms" });
    else if (typeof r.body?.applicationId === "string") setFix({ href: `/role-applications/${encodeURIComponent(r.body.applicationId)}` });
  };

  // Before the paint, so the bar's button never stands there for a moment with nothing behind it.
  useLayoutEffect(() => {
    onSubmitGate?.({ open: () => void open(), state: asking ? "asking" : busy ? "busy" : "ready" });
  });

  // The confirm opens under a pinned bar: the eye and the focus go to its first line together.
  useEffect(() => {
    if (!asking) return;
    confirmBox.current?.focus({ preventScroll: true });
    confirmBox.current?.scrollIntoView?.({ block: "start" });
    return trip.ready ? arriveAt(() => confirmBox.current?.querySelector<HTMLElement>("[data-send]")) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking]);
  const onePressLeft = asking && trip.ready;

  return (
    <section aria-labelledby="rp-submit" className={`${PANEL} grid gap-3`} data-submit="">
      <h3 id="rp-submit" className="font-semibold text-foreground">
        {proposal.target?.begun ? RW.submitNow : RW.submit}
      </h3>
      {blocked ? (
        <>
          <p className="text-sm font-medium text-foreground" data-submit-blocked="">
            {blocked.why}
          </p>
          {blocked.act && (
            <div>
              <button type="button" onClick={blocked.act.go} className={PRIMARY}>
                {blocked.act.label}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      ) : !asking ? (
        <div>
          <PressButton data-open-submit="" busy={busy} underWay={RW.gettingReady} icon={<Send className="h-4 w-4" aria-hidden="true" />} onPress={() => void open()}>
            {proposal.target?.begun ? RW.submitNow : RW.submit}
          </PressButton>
        </div>
      ) : (
        <div ref={confirmBox} tabIndex={-1} className="grid scroll-mt-44 gap-3 rounded-lg border border-dash-gold bg-dash-gold/10 p-3 outline-none" data-submit-confirm="">
          <p className="font-medium text-foreground">{who ?? RW.whoApproves}</p>
          <p className="text-sm text-foreground" data-starts="">
            {startsWords(proposal.target && !proposal.target.begun ? proposal.target.startsOn : null)}
          </p>
          {words && (
            <div className="grid gap-1">
              <p className="text-sm text-muted-foreground">{RW.youAlign}</p>
              <p className="whitespace-pre-line break-words rounded-lg border border-border bg-card p-3 text-sm text-foreground" data-aligned-words="">
                {words}
              </p>
            </div>
          )}
          {askWho && (
            // Once it is them, the proposal goes: no second press on the button they pressed already.
            <Suspense fallback={null}>
              <AskWho
                onConfirmed={() => {
                  setAskWho(false);
                  // The panel that held the focus goes, and what is being sent stands in this box.
                  confirmBox.current?.focus({ preventScroll: true });
                  void confirm();
                }}
              />
            </Suspense>
          )}
          <div className="flex flex-wrap gap-2">
            {!askWho && (
              <PressButton data-send="" busy={busy} underWay={RW.sending} onPress={() => void confirm()}>
                {RW.confirm}
              </PressButton>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAskWho(false);
                setAsking(false);
              }}
              className={SECONDARY}
            >
              {RW.notYet}
            </button>
          </div>
        </div>
      )}
      {/* On the page before there is anything to say, so a screen reader hears the change: once when it goes, once when it is slow. */}
      <p role="status" className={(doing === "sending" ? slow : onePressLeft) ? "text-sm text-foreground" : "sr-only"} data-send-status="">
        {doing === "sending" ? (slow ? RW.stillSending : RW.sending) : doing === "opening" ? RW.gettingReady : onePressLeft ? itsYou() : ""}
      </p>
      {said && (
        <p role="alert" className="text-sm text-coral">
          {said}
        </p>
      )}
      {fix?.step && (
        <div>
          <button type="button" onClick={() => onStep(fix.step!)} className={SECONDARY}>
            {stepTitle(fix.step)}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {fix?.href && (
        <Link href={fix.href} className={`${SECONDARY} w-fit`}>
          {RW.profileSee}
        </Link>
      )}
    </section>
  );
}

export default function StepShare({
  proposal,
  blocked,
  onShare,
  beforeSubmit,
  onSubmitted,
  termsOpen = false,
  partner = "",
  onSubmitGate,
  onStep,
}: {
  proposal: ProposalOut;
  blocked: Blocked | null;
  onShare: (share: ShareOut) => void;
  beforeSubmit: () => Promise<boolean>;
  onSubmitted: (p: ProposalOut) => void;
  onSubmitGate?: (gate: SubmitGate) => void;
  /** Opens another step, for a refusal that is put right there. */
  onStep: (step: StepKey) => void;
  /** Terms left open. The server still decides whether submit is ready. */
  termsOpen?: boolean;
  partner?: string;
}) {
  const RCW = useRoleCardWords();
  const [comments, setComments] = useState<CommentOut[] | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchComments(proposal.id).then((r) => {
      if (alive) setComments(r.ok ? r.data.comments : []);
    });
    return () => {
      alive = false;
    };
  }, [proposal.id]);
  return (
    <div className="grid gap-4">
      <SharePanel proposal={proposal} onShare={onShare} termsOpen={termsOpen} partner={partner} />
      <section aria-label={RCW.download} className={`${PANEL} grid gap-2`} data-card-text="">
        <p className={LEDE}>{RCW.downloadLine}</p>
        <div>
          <DownloadCardText url={cardTextUrl(proposal.id)} className={SECONDARY} />
        </div>
      </section>
      <FeedbackList comments={comments} />
      <SubmitPanel proposal={proposal} blocked={blocked} beforeSubmit={beforeSubmit} onSubmitted={onSubmitted} onSubmitGate={onSubmitGate} onStep={onStep} />
    </div>
  );
}
