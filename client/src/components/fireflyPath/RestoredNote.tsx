/**
 * The lines that say where the words already in the form came from (applyStart.ts weighs which; Rye, 15 Nov 2026).
 */
import { useLingui } from "@lingui/react/macro";

/**
 * "draft": this role's own saved draft. "unsent": what they wrote for another role and have not sent (applyStart.ts).
 * "carry": their words from an earlier application. `missing`: files the draft names that this browser did not keep.
 */
export function RestoredNote({ kind, from = "", missing = [] }: { kind: "draft" | "unsent" | "carry"; from?: string; missing?: readonly string[] }) {
  const { t } = useLingui();
  const names = missing.join(", ");
  const again = missing.length > 0 && (
    <span className="mt-1 block font-semibold" data-files-missing="">
      {t({ message: `Please add these files again: ${names}.`, context: "founding application draft: files this browser did not keep" })}
    </span>
  );
  if (kind === "unsent") {
    const other = from || t({ message: "another role", context: "founding application: an unsent proposal for a role with no name here" });
    return (
      <p className="mt-2 text-sm text-foreground" data-unsent-brought="">
        {t({ message: `We brought over what you wrote for ${other}. That proposal is still saved as you left it. Change what is different for this role, and set its terms.`, context: "founding application: an unsent proposal's words brought to another role" })}
        {again}
      </p>
    );
  }
  if (kind === "carry") {
    return (
      <p className="mt-2 text-sm text-foreground" data-carried-over="">
        {t({ message: "We filled in what you wrote in your earlier proposal: your name, contact, about you, what you bring and your voice note's words. Change anything you like. Answers for this role, your price, references, consent and recordings start fresh.", context: "founding application carried over" })}
      </p>
    );
  }
  return (
    <p className="mt-2 text-sm text-foreground" data-draft-restored="">
      {t({ message: "We kept your answers from last time. This browser never keeps references, the background check tick, the agreements or recordings, so add those again.", context: "founding application draft" })}
      {again}
    </p>
  );
}
