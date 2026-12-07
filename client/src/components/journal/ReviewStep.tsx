/**
 * The last step of a sitting: everything written, editable in place, then
 * Save. Pulse numbers show as a line each with a way back to change them.
 *
 * WHERE IT GOES is said here, beside Save, because this is the moment it is
 * decided. An entry is shared with the village's organisational memory unless
 * the member keeps it private (ruling 2026-10-05). The sentence says "when
 * that is connected" on purpose: until the bridge carries journal entries,
 * nothing has gone anywhere, and the page must not claim otherwise.
 */
import { JOURNAL_ANSWER_MAX, JOURNAL_REFLECTION_MAX } from "@shared/journal";
import GrowingTextarea from "./GrowingTextarea";
import type { Sitting, Step } from "./sitting";
import { BTN_PRIMARY, BTN_QUIET, CARD, HINT, signed } from "./ui";
import { Trans, useLingui } from "@lingui/react/macro";

export default function ReviewStep({
  sitting,
  steps,
  onText,
  onGoTo,
  onReflection,
  onKeepPrivate,
  onSave,
  saving,
  canSave,
}: {
  sitting: Sitting;
  steps: Step[];
  onText: (key: string, text: string) => void;
  onGoTo: (index: number) => void;
  onReflection: (text: string) => void;
  onKeepPrivate: (keepPrivate: boolean) => void;
  onSave: () => void;
  saving: boolean;
  canSave: boolean;
}) {
  const { t } = useLingui();
  return (
    <div className="space-y-5">
      <h2 className="font-display text-2xl font-bold text-foreground md:text-3xl"><Trans context="ReviewStep, h2">Read it back</Trans></h2>
      <p className={HINT}><Trans context="ReviewStep, p">Change anything you like before it is saved. Empty answers are left out.</Trans></p>

      <ol className="space-y-4">
        {steps.map((step, i) => {
          if (step.kind === "metric") {
            const v = sitting.scores[step.key];
            return (
              <li key={`m-${step.key}`} className={CARD}>
                <p className="text-sm font-semibold text-foreground">{step.prompt}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-foreground">
                  {typeof v === "number" ? (
                    <span className="text-lg font-bold">{signed(v, step.min < 0)}</span>
                  ) : (
                    <span className="text-muted-foreground"><Trans context="ReviewStep, span">Not answered</Trans></span>
                  )}
                  <button type="button" className={BTN_QUIET} onClick={() => onGoTo(i)}>
                    <Trans context="ReviewStep, button">Change
                  </Trans></button>
                </p>
              </li>
            );
          }
          if (step.kind !== "question") return null;
          const id = `review-${step.key}`;
          return (
            <li key={`q-${step.key}`} className={CARD}>
              <label htmlFor={id} className="block font-semibold text-foreground">
                {step.prompt}
              </label>
              <div className="mt-2">
                <GrowingTextarea
                  id={id}
                  value={sitting.texts[step.key] ?? ""}
                  onValue={(t) => onText(step.key, t)}
                  minRows={2}
                  maxLength={JOURNAL_ANSWER_MAX}
                />
              </div>
            </li>
          );
        })}
      </ol>

      {sitting.reflection && (
        <div className={`${CARD} border-sage/40`}>
          <label htmlFor="review-reflection" className="block font-semibold text-foreground">
            <Trans context="ReviewStep, label">Your reflection, confirmed as your own words
          </Trans></label>
          <div className="mt-2">
            <GrowingTextarea
              id="review-reflection"
              value={sitting.reflection}
              onValue={onReflection}
              minRows={2}
              maxLength={JOURNAL_REFLECTION_MAX}
            />
          </div>
          <button type="button" className={`${BTN_QUIET} mt-1`} onClick={() => onReflection("")}>
            <Trans context="ReviewStep, button">Leave the reflection out
          </Trans></button>
        </div>
      )}

      <div className={CARD}>
        <label className="flex items-start gap-3 font-semibold text-foreground">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0 accent-current"
            checked={sitting.keepPrivate === true}
            onChange={(e) => onKeepPrivate(e.target.checked)}
            aria-describedby="review-privacy-hint"
          />
          <Trans context="journal review, checkbox that keeps an entry private">Keep this entry private</Trans>
        </label>
        <p id="review-privacy-hint" className={`${HINT} mt-1`}>
          {sitting.keepPrivate === true
            ? t({ message: "It stays in this village, for you alone.", context: "journal review, what a private entry means" })
            : t({ message: "Unless you keep it private, this entry is shared with the village's organisational memory when that is connected, with member names replaced by code-names. Inside the village it is still yours alone.", context: "journal review, what a shared entry means" })}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_PRIMARY} onClick={onSave} disabled={saving || !canSave}>
          {saving ? t({ message: "Saving...", context: "journal review, save button while saving" }) : t({ message: "Save to my journal", context: "journal review, save button" })}
        </button>
        {!canSave && <p className={HINT}><Trans context="ReviewStep, p">Write or choose something first, then save.</Trans></p>}
      </div>
    </div>
  );
}
