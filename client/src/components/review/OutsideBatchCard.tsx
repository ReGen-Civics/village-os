/**
 * ONE OUTSIDE SERVICE'S BATCH on the review page: each proposal with its evidence, the text box that edits it before
 * accepting (the redaction path, and the reason the page exists), and Accept or Reject per proposal or for the batch.
 * Moved out of client/src/pages/Review.tsx unchanged (8 Dec 2026, the approvals desk), so the page could fold its
 * groups without passing the file-lines ratchet.
 */
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import ProposedSeatPreview from "@/components/power/ProposedSeatPreview";
import GrowingTextField from "@/components/form/GrowingTextField";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, FIELD, LABEL, TILE } from "@/components/journey/look";
import type { Batch, ProposalCard, Queue } from "@/components/review/queueTypes";
import { CHANGE_LIMIT_HREF, countWithEdits, limitSentence } from "@/lib/reviewBatchLimit";
import { STRUCTURE_KINDS } from "@shared/structurePlan";

/** The kinds that change the chart, as the structure review reads them. */
const CHART_KINDS: readonly string[] = STRUCTURE_KINDS;

/** The page's own panel, so a batch reads the same as before it moved. */
const CARD_CLASS = "rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6";

/**
 * A hand-kept map keyed by the server's own union, which is the shape
 * `check-mirror-annotations.mjs` asks for. A key added on the server without
 * a sentence here is a compile error and never an empty paragraph.
 */
const EVIDENCE_WORDS: Record<ProposalCard["evidence"], MessageDescriptor> = {
  quoted: msg({ message: "Quoted from the source, with an anchor", context: "review queue, how a proposal is backed" }),
  anchored: msg({ message: "Anchored to a source, with no verbatim quote", context: "review queue, how a proposal is backed" }),
  absent: msg({ message: "No quote and no source. Held to stewards, never shown to members", context: "review queue, how a proposal is backed" }),
};

export default function OutsideBatchCard({
  batch,
  queue,
  edits,
  setEdits,
  busy,
  when,
  acceptOne,
  rejectOne,
  acceptBatch,
}: {
  batch: Batch;
  queue: Queue | null;
  edits: Record<string, string>;
  setEdits: (f: (s: Record<string, string>) => Record<string, string>) => void;
  busy: string | null;
  when: (iso: string | null) => string;
  acceptOne: (item: ProposalCard) => void;
  rejectOne: (item: ProposalCard) => void;
  acceptBatch: (batch: Batch) => void;
}) {
  const { i18n } = useLingui();
  return (
    <div className={CARD_CLASS}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl text-foreground">
          {batch.moduleId
            ? <Trans context="Review, h2">{batch.items.length} proposal(s) from {batch.moduleId}</Trans>
            : <Trans context="Review, h2">{batch.items.length} proposal(s) from an integration</Trans>}
        </h2>
        <p className="text-xs text-muted-foreground"><Trans context="Review, p">Arrived {when(batch.receivedAt)}</Trans></p>
      </div>

      {/* A batch that changes the chart opens whole, as one change, on its
          own page: the map, the seats that already exist, and the draft. */}
      {batch.items.some((i) => CHART_KINDS.includes(i.kind)) && (
        <Link
          href={`/review/structure/${encodeURIComponent(batch.batchId)}`}
          className={`${BTN_PRIMARY} mt-3`}
        >
          <Trans context="Review, Link">Review it as one structure change
        </Trans></Link>
      )}

      {typeof batch.proposedChanges === "number" && typeof queue?.proposalChangeLimit === "number" && (
        <div className="mt-3">
          <p className="text-sm text-muted-foreground">
            {limitSentence(
              queue.proposalChangeLimit,
              countWithEdits(batch.proposedChanges, batch.proposedChangesByItem, edits),
              queue.mayChangeProposalLimit === true,
            )}
          </p>
          {queue.mayChangeProposalLimit === true && (
            <Link
              href={CHANGE_LIMIT_HREF}
              className={`${BTN_SECONDARY} mt-3`}
            >
              <Trans context="Review, Link">Change the limit
            </Trans></Link>
          )}
        </div>
      )}

      <div className="mt-4 space-y-4">
        {batch.items.map((item) => (
          <div key={item.id} className={TILE}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium text-foreground">{item.kind}</p>
              <p className="text-xs text-muted-foreground">
                {item.confidence === null
                  ? <Trans context="Review, p">{item.trustTier}, confidence not stated</Trans>
                  : <Trans context="Review, p">{item.trustTier}, confidence {item.confidence.toFixed(2)}</Trans>}
              </p>
            </div>

            {/* The evidence, the way the Calls tab renders it: the quote
                verbatim, in quotation marks, with a formatted time. */}
            {item.quote ? (
              <p className="text-xs text-muted-foreground mt-2 italic">
                <Trans context="Review, p">&ldquo;{item.quote}&rdquo;, {when(item.sourceOccurredAt)}</Trans>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground mt-2">{i18n._(EVIDENCE_WORDS[item.evidence])}</p>
            )}
            {item.sourceRef && (
              <p className="text-xs text-muted-foreground mt-1"><Trans context="Review, p">Source: {item.sourceRef}</Trans></p>
            )}
            {item.kind === "role.proposed" && (
              <ProposedSeatPreview text={edits[item.id] ?? JSON.stringify(item.payload, null, 2)} />
            )}

            {/* The textarea. This is the redaction path and the reason
                the page exists. */}
            <label className={`${LABEL} mt-3 block`} htmlFor={`edit-${item.id}`}>
              <Trans context="Review, label">What it proposes. Change anything before you accept it.
            </Trans></label>
            <GrowingTextField
              id={`edit-${item.id}`}
              value={edits[item.id] ?? JSON.stringify(item.payload, null, 2)}
              onChange={(e) => setEdits((s) => ({ ...s, [item.id]: e.target.value }))}
              rows={8}
              spellCheck={false}
              className={`${FIELD} mt-1 text-xs font-mono`} // design-ok: the proposal is JSON, and a steward redacts it character by character
            />

            <div className="flex flex-wrap gap-2 mt-3">
              <button
                disabled={busy === item.id}
                onClick={() => void acceptOne(item)}
                className={BTN_NOTICE}
              >
                <Trans context="Review, button">Accept this one
              </Trans></button>
              <button
                disabled={busy === item.id}
                onClick={() => void rejectOne(item)}
                className={BTN_SECONDARY}
              >
                <Trans context="Review, button">Reject
              </Trans></button>
            </div>
          </div>
        ))}
      </div>

      <button
        disabled={busy === batch.batchId}
        onClick={() => void acceptBatch(batch)}
        className={`${BTN_PRIMARY} mt-4`}
      >
        <Trans context="Review, button">Accept all {batch.items.length}, with my edits
      </Trans></button>
    </div>
  );
}
