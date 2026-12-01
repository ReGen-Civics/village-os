/**
 * The words of a proposal sent for consent: title, what, why, what changes,
 * and the kinds that always need a clear yes. Every box has the mic. Used to
 * send a new proposal and to amend one; the caller says what happens on send.
 */
import { useState, type ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { CLEAR_YES_KINDS, TEXT_MAX, TITLE_MAX, type ClearYesKind } from "@shared/circleConsent";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, FIELD, HINT, LABEL, TILE } from "@/components/journey/look";
import type { ProposalWords } from "./consentClient";
import { KIND_WORDS } from "./consentWords";

const field = `${FIELD} mt-1 block min-h-11 w-full text-base`;

export const EMPTY_WORDS: ProposalWords = { title: "", what: "", why: "", changes: "", clearYes: [], highPriority: false };

export default function ProposalForm({
  initial = EMPTY_WORDS,
  busy,
  error,
  submitLabel,
  before,
  onSubmit,
}: {
  initial?: ProposalWords;
  busy: boolean;
  error: string | null;
  submitLabel: string;
  /** Above the words: the role picker, when sending. */
  before?: ReactNode;
  onSubmit(words: ProposalWords): void;
}) {
  const { t, i18n } = useLingui();
  const [w, setW] = useState<ProposalWords>(initial);
  const set = (k: keyof Omit<ProposalWords, "clearYes">) => (v: string) => setW((x) => ({ ...x, [k]: v }));
  const toggle = (k: ClearYesKind) => setW((x) => ({ ...x, clearYes: x.clearYes.includes(k) ? x.clearYes.filter((y) => y !== k) : [...x.clearYes, k] }));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(w);
      }}
    >
      {before}
      <label className={`${LABEL} block`}>
        <Trans context="consent between meetings: the form, a label">Title</Trans>
        <MicInput value={w.title} onChange={(e) => set("title")(e.target.value)} maxLength={TITLE_MAX} className={field} required />
      </label>
      <label className={`${LABEL} block`}>
        <Trans context="consent between meetings: the form, a label">What you propose</Trans>
        <GrowingTextField value={w.what} onChange={(e) => set("what")(e.target.value)} maxLength={TEXT_MAX} rows={4} className={`${field} py-2`} required />
      </label>
      <label className={`${LABEL} block`}>
        <Trans context="consent between meetings: the form, a label">Why</Trans>
        <GrowingTextField value={w.why} onChange={(e) => set("why")(e.target.value)} maxLength={TEXT_MAX} rows={3} className={`${field} py-2`} />
      </label>
      <label className={`${LABEL} block`}>
        <Trans context="consent between meetings: the form, a label">What changes, for whom</Trans>
        <GrowingTextField value={w.changes} onChange={(e) => set("changes")(e.target.value)} maxLength={TEXT_MAX} rows={3} className={`${field} py-2`} />
      </label>
      <fieldset className={`${TILE} space-y-2`}>
        <legend className={LABEL}>
          <Trans context="consent between meetings: the form, the clear-yes kinds">Does it touch any of these?</Trans>
        </legend>
        <p className={HINT}>
          <Trans context="consent between meetings: the form, the clear-yes kinds">These always need a clear yes from everyone asked. Silence never counts for them.</Trans>
        </p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {CLEAR_YES_KINDS.map((k) => (
            <label key={k} className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={w.clearYes.includes(k)} onChange={() => toggle(k)} className="size-4" />
              {i18n._(KIND_WORDS[k])}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={`${TILE} flex min-h-11 items-start gap-3 text-sm text-foreground`}>
        <input type="checkbox" checked={w.highPriority} onChange={() => setW((x) => ({ ...x, highPriority: !x.highPriority }))} className="mt-1 size-4" />
        <span>
          <span className="block font-semibold">
            <Trans context="consent between meetings: the form, high priority">High priority</Trans>
          </span>
          <span className={`block ${HINT}`}>
            <Trans context="consent between meetings: the form, high priority">Silence alone does not consent: it needs at least one person's yes as well.</Trans>
          </span>
        </span>
      </label>
      <button type="submit" className={BTN_PRIMARY} disabled={busy || !w.title.trim() || !w.what.trim()}>
        {busy ? t({ message: "Sending…", context: "consent between meetings: the form, sending" }) : submitLabel}
      </button>
      {error ? (
        <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
