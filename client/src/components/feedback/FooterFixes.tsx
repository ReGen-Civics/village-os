/**
 * THE FOOTER'S OBVIOUS WAY INTO FIXES & FEATURES, and the form's mark.
 *
 * The founder, in his first words for the fix desk: "an obvious button in the footer for 'fixes & features'". The live
 * test of 1.4.47 found only a plain text link among nine in the Community column. So the footer's first column, under
 * the village's own line, holds a real button with the form's mark, drawn in the band's own button look: the classes of
 * the header's "Main Site" button (BAND_BUTTON), so no new class reaches a member's first view. The Community column
 * keeps its link too. Both open the same form (`openGuideFeedback`).
 *
 * The press puts focus on the button before the form opens (a browser that does not focus a pressed button, Safari,
 * would otherwise leave focus on the page), so the panel gives focus back to it when it closes (FixDeskPanel.tsx).
 *
 * THE MARK is the form's own glyph, a speech bubble with a plus, drawn inline: a new lucide icon would cost every first
 * view. The phone's round button (mobile/FixesButton.tsx) draws the same one.
 */
import { Trans } from "@lingui/react/macro";
import { openGuideFeedback } from "@/lib/guideFeedback";

/** The band's own outlined button (the header's "Main Site"), white on the footer's brand ground in both themes. */
export const BAND_BUTTON =
  "inline-flex min-h-11 items-center gap-1.5 px-3 py-2 border border-white/50 text-white rounded-lg font-medium hover:bg-white/10 transition-colors text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-teal-deep";

/** The form's mark: a speech bubble with a plus. Decorative; the words beside it, or a label, name the control. */
export function FixesMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-fixes-mark="" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z" />
      <path d="M12 7.5v6M9 10.5h6" />
    </svg>
  );
}

export function FooterFixes() {
  return (
    <button
      type="button"
      data-footer-fixes=""
      onClick={(e) => {
        e.currentTarget.focus();
        openGuideFeedback();
      }}
      className={`${BAND_BUTTON} mt-6`}
    >
      <FixesMark className="w-4 h-4" />
      <Trans context="Layout, Link">Fixes & features</Trans>
    </button>
  );
}
