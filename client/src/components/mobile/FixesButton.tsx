/**
 * THE PHONE'S RIGHT-HAND CORNER: "Fixes & features" (the fix desk, docs/FIX_DESK_SPEC.md section 3).
 *
 * SINCE 7 DEC 2026 ONLY INSIDE ADMIN (`standsFixesButtonWithoutShell`, lib/shellLess.ts). Rye:
 * "weave in the fixes and features button into the Scarlet button": on every other page Fixes & features is a row of
 * the companions' menu (MobileFab.tsx), and this round button is drawn by the app's root (FixDeskRoot) where that
 * corner is not. What follows is its history and its rules, which still hold where it stands.
 *
 * Rye, 4 Dec 2026: "have the button on mobile on the FAB on the bottom right (also we need to move our agents
 * on mobile to be always bottom left so agents on the left and fab on the right." So below `md` the
 * companions stand bottom left (MobileFab.tsx) and this round button stands bottom right. From `md` up it is
 * not drawn: a computer reaches the form by pasting a picture, the footer and the guide's door.
 *
 * One press opens the feedback form over the page as it stands (`openGuideFeedback`, lib/guideFeedback.ts), so
 * the page the reporter means is the page behind the form. It works with whichever host listens for that
 * request: today the corner's own guide panel, later the app-level host the intake piece mounts.
 *
 * It carries `data-mobile-fab`, so EVERY rule index.css holds the corner to holds it too, with no copy to drift:
 * hidden under a dialog, sheet or drawer and under `[data-hides-fab]` / `[data-hides-fab-phone]`, hidden while a
 * field has focus on a phone, lifted over a page's bottom bar, the circle peek, the your-turn bar and a role
 * proposal's step bar. The corner draws it (MobileFab), so it also shares the corner's routes (none on a bare
 * route, a founding page or the portal entrance), its offset over the tab bar, and its tuck while the reader
 * scrolls down.
 *
 * No lucide icon: each new one costs every first view (the icons chunk). The glyph is the form's mark, a speech
 * bubble with a plus, drawn inline (FixesMark, feedback/FooterFixes.tsx, which the footer's button draws too).
 *
 * THE PAGE'S ONE CLEAR CALL (the live test of 1.4.47: a dark circle with a thin outline on a dark page was hard to
 * see). It is filled the way the form's own primary buttons are (BTN_PRIMARY in journey/look.ts: `bg-notice`, the ink
 * `text-background`, `hover:bg-notice/90`), reused exactly so no new class reaches a member's first view: the night's
 * sand with the night's ink in night mode, the warm amber with the page's light ink on a light page.
 * FixesButton.test.tsx measures both.
 */
import { forwardRef } from "react";
import { useLingui } from "@lingui/react/macro";
import { openGuideFeedback } from "@/lib/guideFeedback";
import { FixesMark } from "@/components/feedback/FooterFixes";
import { useStepsOutWhileWriting } from "./whileWriting";

export const FixesButton = forwardRef<
  HTMLButtonElement,
  {
    /** Tucked away: the reader is scrolling down, or the corner's menu is open. */
    hidden: boolean;
    /** The corner's offset over the tab bar (`--fab-bottom`), shared so the two sit level. */
    style: React.CSSProperties;
    /** A keyboard reaching it brings it back (the corner's tuck). */
    onFocus: () => void;
  }
>(function FixesButton({ hidden, style, onFocus }, ref) {
  const { t } = useLingui();
  useStepsOutWhileWriting();
  return (
    <div
      data-mobile-fab=""
      data-fixes-corner=""
      className="fixed right-4 bottom-[var(--fab-bottom)] z-[60] pointer-events-none print:hidden md:hidden"
      style={style}
    >
      <button
        ref={ref}
        type="button"
        onClick={openGuideFeedback}
        onFocus={onFocus}
        aria-label={t({ message: "Fixes & features", context: "the phone's corner: the round button that opens the form for a fix or an idea, read aloud" })}
        className={`flex size-12 items-center justify-center rounded-full bg-notice text-background shadow-sm transition-[transform,opacity] duration-300 motion-reduce:transition-none hover:bg-notice/90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
          hidden ? "pointer-events-none scale-0 opacity-0" : "pointer-events-auto"
        }`}
      >
        <FixesMark className="size-6" />
      </button>
    </div>
  );
});
