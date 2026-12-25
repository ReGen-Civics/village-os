/** Small pieces both camp pages draw with. The look is the sheet's (components/journey/look.ts). */
import { cloneElement, useId, type ReactElement } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { inLocale } from "@shared/camp";
import { BTN_SECONDARY, HINT, LABEL } from "@/components/journey/look";

/** A choice that shows whether it is on by its fill, its edge and its pressed state. */
export const CHOICE =
  "jw-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 aria-pressed:border-open aria-pressed:bg-open/15 aria-pressed:font-semibold";

/** The act a person runs, and whether it went through. The page says what happened. */
export type Act = (run: () => Promise<unknown>, said?: string) => Promise<boolean>;

/** One of several, as buttons a thumb can find. Pressing the chosen one again lets it go when `clears`. */
export function Choices<T extends string>({ label, hint, value, options, onPick, clears = true, disabled }: { label: string; hint?: string; value: T | ""; options: readonly { id: T; label: string }[]; onPick(v: T | ""): void; clears?: boolean; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label}>
      <p className={LABEL}>{label}</p>
      {hint ? <p className={HINT}>{hint}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.id} type="button" disabled={disabled} aria-pressed={value === o.id} className={CHOICE} onClick={() => onPick(clears && value === o.id ? "" : o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A labelled field. The label holds only its words and the help describes the field, so a screen reader reads each once. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactElement<{ id?: string; "aria-describedby"?: string }> }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={`${LABEL} mb-1 block`}>{label}</label>
      {cloneElement(children, { id, ...(hint ? { "aria-describedby": `${id}-help` } : {}) })}
      {hint ? <p id={`${id}-help`} className={`${HINT} mt-1`}>{hint}</p> : null}
    </div>
  );
}

/** Text somebody wrote, with its own line breaks, in the reader's language when there is one. */
export function Said({ en, es = "", className = "" }: { en: string; es?: string; className?: string }) {
  const { i18n } = useLingui();
  const text = inLocale(en, es, i18n.locale);
  return text ? <p className={`whitespace-pre-line break-words ${className}`}>{text}</p> : null;
}

/** An act that cannot be undone, asked twice in its own place. */
export function AskTwice({ ask, yes, open, onYes, onNo }: { ask: string; yes: string; open: boolean; onYes(): void; onNo(): void }) {
  if (!open) return null;
  return (
    <div role="alertdialog" aria-label={ask} className="mt-3 rounded-xl border border-destructive/60 p-4">
      <p className="text-foreground">{ask}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="jw-btn inline-flex min-h-11 items-center justify-center rounded-lg border border-destructive/60 px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive/10" onClick={onYes}>
          {yes}
        </button>
        <button type="button" className={BTN_SECONDARY} onClick={onNo}>
          <Trans context="camp">Keep it</Trans>
        </button>
      </div>
    </div>
  );
}
