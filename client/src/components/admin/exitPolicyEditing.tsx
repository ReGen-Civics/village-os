/**
 * The exit-policy editor's shared parts, moved out of client/src/pages/Admin.tsx.
 *
 * They came out together because they are one idea: the controls and the
 * comparison that let a founder see which of the published exit terms are
 * still the platform's starting words and which the village has made its own.
 * Nothing outside the Departures tab uses them.
 *
 * The move was forced by scripts/check-file-lines.mjs, which holds Admin.tsx
 * to a ratchet it was already sitting exactly on, and it is the move that
 * guard asks for: an admin surface belongs in client/src/components/admin/.
 */
import { useId } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { KitTextBox } from "@/components/kit/textBox";
import { FIELD } from "@/components/journey/look";

/**
 * An ordered list of sentences, editable. Used by the exit policy for the two
 * step lists /exit-policy prints as numbered lists.
 *
 * Rows are addressed by index, so a step keeps its position while it is being
 * retyped. Every control clears 44px and carries a text label, because "the
 * red one deletes" is not a label.
 */
export function StepListEditor({
  label, hint, steps, onChange,
}: {
  label: string;
  hint?: string;
  steps: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useLingui();
  const stepOf = (n: number) => t({ message: `Step ${n} of ${label}`, context: "exit policy editor, hidden label of one step's text box" });
  const upLabel = (n: number) => t({ message: `Move step ${n} up`, context: "exit policy editor, button that moves a step earlier" });
  const downLabel = (n: number) => t({ message: `Move step ${n} down`, context: "exit policy editor, button that moves a step later" });
  const removeLabel = (n: number) => t({ message: `Remove step ${n}`, context: "exit policy editor, button that removes a step" });
  const set = (i: number, v: string) => onChange(steps.map((s, j) => (j === i ? v : s)));
  const remove = (i: number) => onChange(steps.filter((_, j) => j !== i));
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const btn = "inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-sm rounded-lg border border-border text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-40";
  // An HTML id may not contain whitespace, and the label is a sentence.
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return (
    <fieldset className="mb-4 border-0 p-0 m-0">
      <legend className="text-sm font-medium text-foreground">{label}</legend>
      {hint && <p className="text-xs text-muted-foreground mb-2">{hint}</p>}
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={i} className="flex flex-col gap-2 sm:flex-row sm:items-start">
            {/* On a phone the step's words take the whole width and its three buttons sit in a row under them
                (admin phone pass, 7 Dec 2026: the box was 95px wide, its words cut, the buttons a 2x2 jumble). */}
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <span className="text-xs text-muted-foreground mt-3 w-4 text-right shrink-0">{i + 1}.</span>
              <label className="sr-only" htmlFor={`step-${slug}-${i}`}>{stepOf(i + 1)}</label>
              <KitTextBox id={`step-${slug}-${i}`} rows={2} value={s} onChange={(e) => set(i, e.target.value)}
                className={`${FIELD} text-sm`} frameClassName="min-w-0 flex-1" mic={false} />
            </div>
            <div className="flex flex-wrap gap-2 pl-6 sm:shrink-0 sm:pl-0">
              <button type="button" className={btn} onClick={() => move(i, -1)} disabled={i === 0} aria-label={upLabel(i + 1)}><Trans context="exitPolicyEditing, button">Up</Trans></button>
              <button type="button" className={btn} onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label={downLabel(i + 1)}><Trans context="exitPolicyEditing, button">Down</Trans></button>
              <button type="button" className={`${btn} text-destructive border-destructive/40`} onClick={() => remove(i)} aria-label={removeLabel(i + 1)}><Trans context="exitPolicyEditing, button">Remove</Trans></button>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => onChange([...steps, ""])}
        className="mt-2 inline-flex min-h-11 items-center px-3 text-sm rounded-lg border border-border text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring">
        <Trans context="exitPolicyEditing, button">Add a step
      </Trans></button>
    </fieldset>
  );
}

/** Whitespace and case are formatting, so they never count as new words. */
export const sameWords = (a: unknown, b: unknown) =>
  String(a ?? "").replace(/\s+/g, " ").trim().toLowerCase() === String(b ?? "").replace(/\s+/g, " ").trim().toLowerCase();

const sameSteps = (a: unknown, b: unknown) => {
  const x = Array.isArray(a) ? a : [];
  const y = Array.isArray(b) ? b : [];
  return x.length === y.length && x.every((s, i) => sameWords(s, y[i]));
};

/**
 * The rendered terms of the exit policy that are still word for word the
 * platform's. The same four the server checks, computed from the SAME defaults
 * the server sends down, so the editor can never disagree with the refusal.
 */
export function stalePolicyTerms(draft: any, defaults: any): string[] {
  if (!draft || !defaults) return [];
  const out: string[] = [];
  if (sameWords(draft.voluntary?.valuationMethod, defaults.voluntary?.valuationMethod)) out.push("How contributed value is honored"); // i18n-ok: key, compared by the Departures tab (stale.includes) and printed there
  if (sameSteps(draft.voluntary?.unwindSteps, defaults.voluntary?.unwindSteps)) out.push("The steps of a voluntary departure"); // i18n-ok: key, compared by the Departures tab (stale.includes) and printed there
  if (sameWords(draft.involuntary?.process, defaults.involuntary?.process)) out.push("If the village asks someone to leave"); // i18n-ok: key, compared by the Departures tab (stale.includes) and printed there
  if (sameSteps(draft.restorative?.steps, defaults.restorative?.steps)) out.push("The restorative path"); // i18n-ok: key, compared by the Departures tab (stale.includes) and printed there
  return out;
}
