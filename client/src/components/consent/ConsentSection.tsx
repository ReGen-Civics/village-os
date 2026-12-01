/**
 * ASKED OF THE CIRCLE, BETWEEN MEETINGS: the section of /governance/decisions
 * that lists proposals sent to the anchor circle for consent
 * (docs/CIRCLE_CONSENT_DESIGN.md). Waiting on you first, then the rest that are
 * open, then the recent record. Each row opens /governance/consent/:id, and
 * "Send for consent" opens the form.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowRight } from "lucide-react";
import type { ProposalCard } from "@shared/circleConsent";
import { BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, H2, HINT, TILE } from "@/components/journey/look";
import { fetchBoard, type Board } from "./consentClient";
import { STATUS_WORDS } from "./consentWords";
import TrialNote from "./TrialNote";

const ROW =
  "group flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-foreground no-underline hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ConsentRow({ c }: { c: ProposalCard }) {
  const { t, i18n } = useLingui();
  const closes = i18n.date(new Date(c.closesAt), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const where =
    c.status === "open"
      ? c.paused
        ? t({ message: "Paused for a call", context: "consent between meetings: a row's state" })
        : t({ message: `Closes ${closes}`, context: "consent between meetings: a row's state" })
      : c.decidedWords ?? "";
  return (
    <li>
      <Link href={`/governance/consent/${c.id}`} className={ROW} data-testid={`consent-row-${c.id}`}>
        <span className="min-w-0 space-y-1">
          <span className={`${CHIP_SOFT} ${c.waitingOnMe ? "border-notice/60 text-notice" : ""}`}>
            {c.waitingOnMe ? t({ message: "Waiting on you", context: "consent between meetings: a row's chip" }) : i18n._(STATUS_WORDS[c.status])}
          </span>
          <span className="block break-words font-semibold text-foreground">{c.title}</span>
          <span className="block text-sm text-muted-foreground">
            {c.circleName} · {where}
            {c.status === "open" ? (
              <>
                {" · "}
                <Trans context="consent between meetings: the yes count on a row">{c.tally.humanYes} of {c.tally.asked} said yes</Trans>
              </>
            ) : null}
          </span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-notice motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
      </Link>
    </li>
  );
}

export default function ConsentSection() {
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    void fetchBoard().then((r) => (r.ok ? setBoard(r.data) : setFailed(true)));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const list = board?.proposals ?? [];
  const mine = list.filter((c) => c.waitingOnMe);
  const open = list.filter((c) => !c.waitingOnMe && (c.status === "open" || c.status === "objected" || c.status === "lapsed"));
  const done = list.filter((c) => c.status === "consented" || c.status === "withdrawn");

  return (
    <section id="consent" aria-labelledby="consent-heading" className={`${CARD} scroll-mt-24 space-y-5`} data-testid="consent-section">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={EYEBROW}>
            <Trans context="decisions: the consent section, eyebrow">Between meetings</Trans>
          </p>
          <h2 id="consent-heading" className={`${H2} mt-1`}>
            <Trans context="decisions: the consent section">Asked of the circle</Trans>
          </h2>
          <p className={`${HINT} mt-1`}>
            <Trans context="decisions: the consent section">A role sends a proposal to the anchor circle. Each person consents, advises, objects or asks for a call before the window closes.</Trans>
          </p>
        </div>
        <Link href="/governance/consent/new" className={BTN_SECONDARY}>
          <Trans context="decisions: the consent section, the door to the form">Send for consent</Trans>
        </Link>
      </div>
      {board?.trial ? <TrialNote /> : null}

      {failed ? (
        <div className={`${TILE} space-y-2`} role="alert">
          <p className="text-sm text-foreground">
            <Trans context="decisions: the consent section">The proposals asked of the circle did not load.</Trans>
          </p>
          <button type="button" onClick={load} className={BTN_SECONDARY}>
            <Trans context="retry a failed read">Try again</Trans>
          </button>
        </div>
      ) : board === null ? (
        <p className={HINT} role="status">
          <Trans context="decisions: the consent section">Reading the proposals.</Trans>
        </p>
      ) : list.length === 0 ? (
        <p className={HINT}>
          <Trans context="decisions: the consent section">Nothing has been sent for consent yet.</Trans>
        </p>
      ) : (
        <div className="space-y-5">
          {mine.length > 0 && (
            <div className="space-y-2">
              <h3 className={`${EYEBROW} font-sans`} /* design-ok: a column label set as the eyebrow, which .sheet-night would put in the display face as an h3 */>
                <Trans context="decisions: the consent section">Waiting on your answer</Trans>
              </h3>
              <ul className="space-y-2">{mine.map((c) => <ConsentRow key={c.id} c={c} />)}</ul>
            </div>
          )}
          {open.length > 0 && (
            <div className="space-y-2">
              <h3 className={`${EYEBROW} font-sans`} /* design-ok: a column label set as the eyebrow, which .sheet-night would put in the display face as an h3 */>
                <Trans context="decisions: the consent section">Open, or waiting on a meeting</Trans>
              </h3>
              <ul className="space-y-2">{open.map((c) => <ConsentRow key={c.id} c={c} />)}</ul>
            </div>
          )}
          {done.length > 0 && (
            <div className="space-y-2">
              <h3 className={`${EYEBROW} font-sans`} /* design-ok: a column label set as the eyebrow, which .sheet-night would put in the display face as an h3 */>
                <Trans context="decisions: the consent section">Settled</Trans>
              </h3>
              <ul className="space-y-2">{done.map((c) => <ConsentRow key={c.id} c={c} />)}</ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
