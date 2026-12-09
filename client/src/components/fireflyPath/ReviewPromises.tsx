/**
 * WHAT WE PROMISE, on Review & submit (the lead, 20 Nov 2026, idea 16): the paragraphs that sat under the agreements,
 * as four short lines, with the full wording behind "More". Nothing is dropped: the retention and the reply lines are
 * said whole under "More", and the AI line is shown whole, in the same words as OPEN_AI_DRAFTS, which the
 * confirmation email carries (Rye, 9 Nov 2026). Under the four, the line on AI in admin work (the lead, 28 Nov 2026,
 * ./aiAdminLine.ts), said here once before Send with the role's own number of conversations. Above them, when the form
 * passes it, the letters tick (the lead, 1 Dec 2026, components/openProposal/LettersTick.tsx): unticked, never required.
 */
import { lazy, Suspense } from "react";
import { useLingui } from "@lingui/react/macro";
import { OPEN_ANONYMISE_DAYS, OPEN_CONFIRM_HOURS } from "@shared/openProposals";
import { aiAdminLine } from "./aiAdminLine";

// Loaded lazily: "Start a conversation" draws the same tick from its own chunk, and a static import here would make the
// page's chunk export it to that one, which leaves the page with no chunk of its own to measure (guard-route-first-views).
const LettersTick = lazy(() => import("@/components/openProposal/LettersTick"));

/** `talks`: how many conversations the role names (0 when none). `letters`: the letters tick, when the form carries one.
 * `sent`: an application already sent and confirmed is being changed, so the unconfirmed-deletion promise is left out. */
export function ReviewPromises({ talks = 0, sent, letters }: { talks?: number; sent?: boolean; letters?: { words: string | null; checked: boolean; onChange: (next: boolean) => void } }) {
  const { t, i18n } = useLingui();
  return (
    <div className="grid gap-2 text-sm text-muted-foreground" data-review-promises="">
      {letters && <div className="mb-2 text-base"><Suspense fallback={null}><LettersTick id="propose-letters" words={letters.words} checked={letters.checked} onChange={letters.onChange} /></Suspense></div>}
      <ul className="grid list-disc gap-1 pl-5">
        <li>{t({ message: "We write to this address with every reply.", context: "founding application review, in short" })}</li>
        {!sent && <li>{t({ message: `If you don't confirm within ${OPEN_CONFIRM_HOURS} hours, we delete what you sent.`, context: "founding application review, in short" })}</li>}
        <li>{t({ message: `After a no, or a yes with no account made, your name and email go after ${OPEN_ANONYMISE_DAYS} days.`, context: "founding application review, in short" })}</li>
        <li data-ai-drafts="">{t`An AI may help draft our replies to you; a person always reads and sends them, and no AI takes part in choosing.`}</li>
      </ul>
      <p data-ai-admin="">{aiAdminLine(talks, i18n)}</p>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center font-medium text-notice">{t({ message: "More", context: "founding application review, the full wording" })}</summary>
        <div className="grid gap-1 pb-1">
          <p data-after-approval="">{t({ message: "We'll write to this address with every reply. If we invite you to join, you'll get an email with a button to create your profile.", context: "founding application review" })}</p>
          {!sent && <p data-kept-for="">{t({ message: `If you don't confirm within ${OPEN_CONFIRM_HOURS} hours, we delete what you sent. If we say no, or say yes and you never make your account, we remove your name and email ${OPEN_ANONYMISE_DAYS} days later.`, context: "founding application review" })}</p>}
        </div>
      </details>
    </div>
  );
}
