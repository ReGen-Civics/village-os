/**
 * YOUR NEXT STEP, AT THE TOP OF AN APPLICATION (the steward for people and onboarding, 14 Dec 2026: "For each next step
 * in the process for me make sure it's coming up on the top of the card"). Every act waiting on this reader, in order,
 * each a link to where it is done on this page (shared/myNextStep.ts). Nothing at all when nothing waits on them.
 *
 * The shortlist is pressed right here when the page's own act names something else: on the review-first track the
 * conversation is the stage's act, and the shortlist, also this reader's, had no button until the scorecard was in.
 */
import type { ReactNode } from "react";
import { LABEL } from "@/components/journey/look";
import { MY_ACT_ANCHOR, type MyAct } from "@shared/myNextStep";
import { myStepsHeading, myStepWords } from "@/components/admin/gate/myStepWords";

/** Where each act's link lands on the application's page: the walkthrough's act tile, the scorecard, the references, the decision. */
const hrefOf = (a: MyAct): string => `#${MY_ACT_ANCHOR[a]}`;

export default function YourNextSteps({ steps, scoreRole, shortlist }: { steps: readonly MyAct[]; scoreRole: string | null; shortlist?: ReactNode }) {
  if (!steps.length) return null;
  return (
    <div className="mt-4 rounded-xl border-2 border-primary bg-card p-4 shadow-sm" data-walk-yours="">
      <p className={LABEL}>{myStepsHeading(steps.length)}</p>
      <ol className="mt-2 grid gap-2">
        {steps.map((a) => (
          <li key={a} className="grid gap-2" data-walk-your-step={a}>
            <a href={hrefOf(a)} className="font-semibold text-foreground underline underline-offset-4">
              {myStepWords(a, scoreRole)}
            </a>
            {a === "shortlist" && shortlist ? shortlist : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
