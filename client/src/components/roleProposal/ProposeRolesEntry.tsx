/**
 * The role proposal card on the member's own profile.
 *
 * It reads `GET /api/governance/role-proposals/mine` once. With no draft it
 * says "Propose your role" and starts one. With a draft it says "Continue
 * your role proposal" and shows how much is written, or that it is ready and
 * not sent yet, whatever optional part is empty. Once the newest one is
 * submitted, it says where that one stands. A guest or a village with
 * governance off gets nothing: a card that leads to a refusal is worse than
 * none. Nobody signed out is asked anything.
 *
 * Beside the door, "Download my card as text" stays: the draft when one is
 * open, or the current card.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { authToken } from "@/lib/gameApi";
import { draftFill } from "@shared/roleProposalProgress";
import { NEXT_SEASON_HREF } from "@shared/roleProposals";
import { BTN_GOLD, KICKER, PANEL } from "@/components/profileDash/dashUi";
import { fetchMine, type MineOut, type ProposalOut } from "./proposalApi";
import { consentHeadings } from "./consentWords";
import DownloadCardText from "./DownloadCardText";
import { MY_CARD_TEXT_URL } from "./roleCardApi";
import { proposalWords, useProposalWords } from "@/components/roleProposal/proposalWordsMirror";

const standingLine = (p: ProposalOut): string => (p.decided ? consentHeadings().adopted : p.consent ? consentHeadings().states[p.consent.state] : proposalWords().submitted);

export default function ProposeRolesEntry() {
  const RW = useProposalWords();
  const [mine, setMine] = useState<MineOut | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!authToken()) return;
    let alive = true;
    void fetchMine().then((r) => {
      if (!alive) return;
      if (r.ok) {
        setMine(r.data);
        setFailed(false);
      } else if (r.status !== 403 && r.status !== 404) setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [attempt]);
  if (failed && !mine) {
    return (
      <article className={`${PANEL} p-5 sm:p-6`} data-propose-entry="failed">
        <p className="text-sm text-foreground">{RW.profileFailed}</p>
        <button type="button" className={`${BTN_GOLD} mt-3`} onClick={() => setAttempt((n) => n + 1)}>
          {RW.tryAgain}
        </button>
      </article>
    );
  }
  if (!mine) return null;

  const proposals = mine.proposals ?? [];
  const draftId = mine.draftId;
  const draft = draftId ? (proposals.find((p) => p.id === draftId) ?? null) : null;
  const submitted = proposals.find((p) => p.status === "submitted") ?? null;
  // A submitted proposal for an earlier season does not stand in for this one.
  const nextId = mine.nextSeason?.seasonId ?? null;
  const standing = submitted && (!nextId || !submitted.target?.seasonId || submitted.target.seasonId === nextId) ? submitted : null;
  const fill = draftId
    ? draftFill({
        roleCount: (draft?.roles.length ?? 0) + (draft?.newRoles.length ?? 0),
        love: draft?.season?.ownWords?.love,
        offer: draft?.season?.ownWords?.offer,
        why: draft?.season?.ownWords?.why,
        aim: draft?.season?.aim,
        goalCount: draft?.season?.seasonalGoals?.length ?? 0,
      })
    : null;
  const ready = !!draft?.readyToSubmit;
  const fillLine = fill ? (ready ? RW.draftReady : RW.draftLine(fill.done, fill.total)) : "";
  const title = draftId ? RW.profileContinue : standing ? RW.profileSubmitted : RW.profilePropose;
  const line = fill ? fillLine : standing ? standingLine(standing) : RW.profileProposeLine;
  const action = draftId ? RW.profileContinue : standing ? RW.profileSee : RW.profilePropose;
  const kind = draftId ? "continue" : standing ? "submitted" : "propose";
  const others = kind === "submitted" ? (mine.notProposed ?? []) : [];
  const width = fill ? (ready ? 100 : Math.round((fill.done / fill.total) * 100)) : 0;

  return (
    <article className={`${PANEL} p-5 sm:p-6`} data-propose-entry={kind} aria-labelledby="propose-role-title">
      <p className={KICKER}>{((draft ?? standing)?.target ?? mine.nextSeason)?.begun ? RW.profileKickerNow : RW.profileKicker}</p>
      <h2 id="propose-role-title" className="mt-1 font-display text-xl font-bold text-foreground">
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{line}</p>
      {fill && (
        <div
          className="mt-3 h-2.5 overflow-hidden rounded-md border border-dash-edge bg-dash-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={fill.total}
          aria-valuenow={ready ? fill.total : fill.done}
          aria-label={fillLine}
        >
          <div className="h-full bg-dash-gold" style={{ width: `${width}%` }} />
        </div>
      )}
      {mine.nextSeasonWords && <p className="mt-2 text-sm text-muted-foreground">{mine.nextSeasonWords}</p>}
      {others.length > 0 && <p className="mt-2 text-sm text-foreground">{RW.alsoHeld(others.join(", "))}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href={
            draftId
              ? `/role-proposals/${encodeURIComponent(draftId)}`
              : standing
                ? `/role-proposals/${encodeURIComponent(standing.id)}`
                : NEXT_SEASON_HREF
          }
          className={BTN_GOLD}
        >
          {action}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        {others.length > 0 && (
          <Link href={NEXT_SEASON_HREF} className="inline-flex min-h-11 items-center text-sm font-medium text-notice underline underline-offset-2">
            {RW.startNext}
          </Link>
        )}
        {submitted && !standing && (
          <Link href={`/role-proposals/${encodeURIComponent(submitted.id)}`} className="inline-flex min-h-11 items-center text-sm font-medium text-notice underline underline-offset-2">
            {RW.profileSee}
          </Link>
        )}
        <DownloadCardText url={MY_CARD_TEXT_URL} />
      </div>
    </article>
  );
}
