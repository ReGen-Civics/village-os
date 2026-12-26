/**
 * YOUR NEXT STEP, AT THE TOP OF AN APPLICATION (the steward for people and onboarding, 14 Dec 2026: "For each next step
 * in the process for me make sure it's coming up on the top of the card"). Every act waiting on this reader, in order,
 * each a link to where it is done on this page (shared/myNextStep.ts). Nothing at all when nothing waits on them.
 *
 * The shortlist is pressed right here when the page's own act names something else: on the review-first track the
 * conversation is the stage's act, and the shortlist, also this reader's, had no button until the scorecard was in.
 *
 * THE CIRCLE'S QUESTION IS ONE OF THEM (23 Dec 2026). It had a bar of its own, pinned over a phone's page beside this list:
 * two lists of what waits on one person. It leads to the round and names both answers, so it leans to neither.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { LABEL } from "@/components/journey/look";
import { MY_ACT_ANCHOR, type MyAct } from "@shared/myNextStep";
import { myStepsHeading, myStepWords } from "./myStepWords";

/** Where each act's link lands on the application's page: the walkthrough's act tile, the scorecard, the references, the decision. */
const hrefOf = (a: MyAct): string => `#${MY_ACT_ANCHOR[a]}`;
/** A step is pressed with a thumb as often as with a mouse: a row 44 px tall, however short its words. */
const STEP = "flex min-h-11 items-center py-1 font-semibold text-foreground underline underline-offset-4";

export default function YourNextSteps({ steps, scoreRole, shortlist, toCircle = false, circleAsks = false }: {
  steps: readonly MyAct[];
  scoreRole: string | null;
  shortlist?: ReactNode;
  /** Our yes sends the proposal straight to the circle (`goesToCircle`, OurReview.tsx). */
  toCircle?: boolean;
  /** The circle asked this reader, and they have not answered. */
  circleAsks?: boolean;
}) {
  const { t } = useLingui();
  const n = steps.length + (circleAsks ? 1 : 0);
  if (!n) return null;
  return (
    <div className="mt-4 rounded-xl border-2 border-primary bg-card p-4 shadow-sm" data-walk-yours="">
      <p className={LABEL}>{myStepsHeading(n)}</p>
      <ol className="mt-1 grid">
        {steps.map((a) => (
          <li key={a} className="grid" data-walk-your-step={a}>
            <a href={hrefOf(a)} className={STEP}>
              {myStepWords(a, scoreRole, toCircle)}
            </a>
            {a === "shortlist" && shortlist ? <div className="pb-2">{shortlist}</div> : null}
          </li>
        ))}
        {circleAsks && (
          <li data-walk-your-step="consent">
            <a href="#op-round" className={STEP}>
              {t({ message: "Say whether you consent, or object", context: "your next step on an application: the circle asked this reader" })}
            </a>
          </li>
        )}
      </ol>
    </div>
  );
}
