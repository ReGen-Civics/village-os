/**
 * THE WAY OUT OVER WORDS THIS BROWSER KEPT, for somebody whose they are not (lib/ownWords.ts, fireflyPath/RestoredNote.tsx).
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";

const QUIET = "min-h-11 text-left underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";

/**
 * The press asks once more, in its own place: "No" stands first and takes the cursor, so a second tap or a held key keeps
 * them. After "Yes" the cursor is for the page to place.
 */
export function NotYours({ ask, yes, onYes }: { ask: string; yes: string; onYes: () => void }) {
  const { t } = useLingui();
  /** Null until the first press, so nothing takes the cursor when the page arrives. */
  const [asking, setAsking] = useState<boolean | null>(null);
  if (!asking) return <button type="button" autoFocus={asking === false} onClick={() => setAsking(true)} className={QUIET}>{ask}</button>;
  return (
    <span role="group" aria-label={ask} className="inline-flex flex-wrap gap-x-4">
      <button type="button" autoFocus onClick={() => setAsking(false)} className={QUIET}>{t({ message: "No, keep them", context: "words this browser kept: the way back from removing them" })}</button>
      <button type="button" onClick={() => { setAsking(null); onYes(); }} className={`${QUIET} font-semibold text-destructive`}>{yes}</button>
    </span>
  );
}

/** The line over answers that came back, with the way out in it. `from` says where they are from when "last time" does not. */
export function KeptAnswers({ from, onClear }: { from?: string; onClear: () => void }) {
  const { t } = useLingui();
  return (
    <p className="mt-2 text-sm text-foreground" data-answers-kept="">
      {from ?? t({ message: "We kept your words from last time.", context: "a form that opened with words kept from last time" })}{" "}
      <NotYours
        ask={t({ message: "Not yours? Clear them.", context: "a form that opened with words kept from last time" })}
        yes={t({ message: "Yes, clear them", context: "words this browser kept: the second press that clears them" })}
        onYes={onClear}
      />
    </p>
  );
}
