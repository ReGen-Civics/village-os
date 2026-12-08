/**
 * THE FOOTER'S OBVIOUS WAY INTO FIXES & FEATURES, and the form's mark.
 *
 * The founder, in his first words for the fix desk: "an obvious button in the footer for 'fixes & features'". The live
 * test of 1.4.47 found only a plain text link among nine in the Community column. So the footer's first column, under
 * the village's own line, holds a real button with the form's mark, drawn in the band's own button look: the classes of
 * the header's "Main Site" button (BAND_BUTTON), so no new class reaches a member's first view. The Community column
 * keeps its link too. Both open the same form (`openGuideFeedback`).
 *
 * BESIDE IT, when the village has uploaded the Fixes & features guide (a PDF, set in Admin), a small download link
 * (GuideDownload.tsx): a link of its own, never nested in the button.
 *
 * The press puts focus on the button before the form opens (a browser that does not focus a pressed button, Safari,
 * would otherwise leave focus on the page), so the panel gives focus back to it when it closes (FixDeskPanel.tsx).
 *
 * THE MARK is the form's own glyph, a wrench and a spark, drawn inline: a new lucide icon would cost every first view.
 * The companions' menu (mobile/MobileFab.tsx) and Admin's round button (mobile/FixesButton.tsx) draw the same one.
 */
import { Trans } from "@lingui/react/macro";
import { openGuideFeedback } from "@/lib/guideFeedback";
import { GuideDownloadLink } from "./GuideDownload";

/** The band's own outlined button (the header's "Main Site"), white on the footer's brand ground in both themes. */
export const BAND_BUTTON =
  "inline-flex min-h-11 items-center gap-1.5 px-3 py-2 border border-white/50 text-white rounded-lg font-medium hover:bg-white/10 transition-colors text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-teal-deep";

/**
 * The form's mark: a wrench for a fix and a spark for a new idea, the two things the form takes (Rye, 7 Dec 2026: the
 * button "needs a better icon to say what it does"; it was a speech bubble with a plus, which read as "a message").
 * Decorative; the words beside it, or a label, name the control.
 */
export function FixesMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-fixes-mark="" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
      <path d="M5.5 2.5v4M3.5 4.5h4" />
    </svg>
  );
}

export function FooterFixes() {
  return (
    <div className="mt-6 flex items-center gap-1">
      <button
        type="button"
        data-footer-fixes=""
        onClick={(e) => {
          e.currentTarget.focus();
          openGuideFeedback();
        }}
        className={BAND_BUTTON}
      >
        <FixesMark className="w-4 h-4" />
        <Trans context="Layout, Link">Fixes & features</Trans>
      </button>
      {/* Beside the button and never inside it: the village's own how-to PDF, drawn only once it is uploaded (Admin). */}
      <GuideDownloadLink guide="fixes" tone="band" />
    </div>
  );
}
