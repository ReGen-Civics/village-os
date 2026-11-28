/**
 * PREPARED FOR REVIEW: the one way to put fireflies on a value the guide
 * prepared, or on the control that accepts it (docs/DESIGN_RULE.md, "Decider
 * calm", the exception of 28 Nov 2026).
 *
 * Rye, 28 Nov 2026, on Sera's prefill of a pay figure: "with the UI taking the
 * person there and the firefly's flying around the pay amount and acceptance
 * buttons on the visible screen". The guide may suggest, the source is
 * recorded, and she "never picks the 'send' button".
 *
 * The lights are drawn only when a value HAS been prepared: a non-empty value
 * and a named source (the role or person it came from). Without both, the
 * children render untouched, so this wrapper cannot light a control for any
 * other reason. Every other Accept, Consent or Yes stays dark.
 *
 * When the prepared value arrives, the marked control is brought into view
 * once (centre of the screen; an instant jump under reduced motion).
 *
 * `target="value"` marks the figure and says who prepared it; `target="accept"`
 * marks the control that accepts it. The lights are the nature kit's Fireflies,
 * so they are decoration only, still under reduced motion, and the control says
 * what it does.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { Trans } from "@lingui/react/macro";
import Fireflies from "@/components/journey/nature/Fireflies";
import { scrollBehavior } from "@/components/natural/scrollBehavior";

export interface Prepared {
  /** What was prepared, as the person will read it (a pay figure, a line for the save bar). */
  value: string;
  /** The role or person it came from. Recorded with the value. */
  source: string;
}

export interface PreparedForReviewProps {
  /** Absent, empty or unsourced: nothing is drawn and the children stand alone. */
  prepared?: Prepared | null;
  /** The prepared value itself, or the control that accepts it. */
  target: "value" | "accept";
  children: ReactNode;
}

/** A value counts as prepared only with both a value and a named source. */
export function isPrepared(prepared: Prepared | null | undefined): prepared is Prepared {
  return !!prepared && prepared.value.trim() !== "" && prepared.source.trim() !== "";
}

export default function PreparedForReview({ prepared, target, children }: PreparedForReviewProps) {
  const ready = isPrepared(prepared);
  const host = useRef<HTMLSpanElement>(null);
  const value = ready ? prepared.value : "";
  const source = ready ? prepared.source : "";

  // Once per arrival: a new prepared value (or source) takes the person to it.
  useEffect(() => {
    if (!ready) return;
    const el = host.current;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "center", behavior: scrollBehavior() });
    }
  }, [ready, value, source]);

  if (!ready) return <>{children}</>;

  return (
    <span ref={host} className="inline-block max-w-full" data-prepared-target={target} data-prepared-source={source}>
      <Fireflies>{children}</Fireflies>
      {target === "value" ? (
        <span className="mt-1 block text-xs text-muted-foreground">
          <Trans>Prepared by {source} for you to review.</Trans>
        </span>
      ) : null}
    </span>
  );
}
