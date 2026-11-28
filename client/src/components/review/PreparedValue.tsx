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
 * When the prepared value arrives, the marked control is brought into view (unless `arrive` is false, for a caller that scrolls one container)
 * once (centre of the screen; an instant jump under reduced motion).
 *
 * `target="value"` marks the figure and says who prepared it; `target="accept"`
 * marks the control that accepts it. The lights are the nature kit's Fireflies,
 * so they are decoration only, still under reduced motion, and the control says
 * what it does.
 */
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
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
  /**
   * Bring this wrapper into view once when the prepared value arrives (default true).
   * With false it never scrolls, so a caller can bring ONE container holding the value
   * and its accept control into view together (`useArriveTogether`).
   */
  arrive?: boolean;
  /** Render the host as a block at full width, for a full-width field (default false). */
  block?: boolean;
  /** Print "Prepared by {source} for you to review." under a value (default true). False leaves the line off; `source` is still required. */
  sourceLine?: boolean;
  children: ReactNode;
}

/** A value counts as prepared only with both a value and a named source. */
export function isPrepared(prepared: Prepared | null | undefined): prepared is Prepared {
  return !!prepared && prepared.value.trim() !== "" && prepared.source.trim() !== "";
}

/** Bring an element to the centre of the screen, once; an instant jump under reduced motion. */
export function arriveAt(el: Element | null | undefined): void {
  if (el && typeof el.scrollIntoView === "function") {
    el.scrollIntoView({ block: "center", behavior: scrollBehavior() });
  }
}

/**
 * One arrival for a container that holds the value and its accept control, so both
 * land on the visible screen. Pass the container's ref and whether a value was
 * prepared (a changed `key` brings it back into view for a new value). Give the
 * container a `scroll-mt-*` class to leave room for a sticky header.
 */
export function useArriveTogether(ref: RefObject<Element | null>, prepared: Prepared | null | undefined): void {
  const ready = isPrepared(prepared);
  const key = ready ? `${prepared.value}|${prepared.source}` : "";
  useEffect(() => {
    if (ready) arriveAt(ref.current);
  }, [ready, key, ref]);
}

export default function PreparedForReview({ prepared, target, arrive = true, block = false, sourceLine = true, children }: PreparedForReviewProps) {
  const ready = isPrepared(prepared);
  const host = useRef<HTMLSpanElement>(null);
  const value = ready ? prepared.value : "";
  const source = ready ? prepared.source : "";

  // Once per arrival: a new prepared value (or source) takes the person to it.
  useEffect(() => {
    if (ready && arrive) arriveAt(host.current);
  }, [ready, arrive, value, source]);

  if (!ready) return <>{children}</>;

  return (
    <span
      ref={host}
      className={`${block ? "block w-full" : "inline-block"} max-w-full scroll-mt-24`}
      data-prepared-target={target}
      data-prepared-source={source}
    >
      <Fireflies block={block}>{children}</Fireflies>
      {target === "value" && sourceLine ? (
        <span className="mt-1 block text-xs text-muted-foreground">
          <Trans>Prepared by {source} for you to review.</Trans>
        </span>
      ) : null}
    </span>
  );
}
