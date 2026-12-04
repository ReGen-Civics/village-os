/**
 * THE FIX DESK'S ROOT (spec 2.2; Rye, 4 Dec 2026: "a super easy and joyful process for submitting it on both mobile
 * and desktop"). Mounted ONCE in App.tsx, beside FindAnythingRoot and outside every Layout, so the form opens on every
 * page, Admin and the living map included, and a page's own loading screen can never unmount it (the trap
 * lib/guideFeedback.ts describes).
 *
 * In the shell it is only listeners and a lazy boundary. Everything that draws (the sheet, the form, "Your reports",
 * a report's card) is in the form's lazy chunk, fetched on the first open.
 *
 * What it hears:
 *   - a picture pasted anywhere outside a text field (fixDeskPaste.ts): the form opens with it attached;
 *   - `#report-<id>` on any address, the link a notification carries back to the page a report came from: that
 *     report's card opens (a hash added by a link inside the app counts too);
 *   - the open event (`openGuideFeedback()`) and `#feedback`, ONLY while FIX_DESK_HOSTS_FORM is on. Until the phone's
 *     corner lane lands, the guide's panel in the corner (mobile/MobileFab.tsx) still answers those two, and this root
 *     stays out of the way so two panels never open at once.
 *
 * Every way in reads the page in its own handler, before the panel draws (fixDeskCapture.ts); the lazy chunk turns
 * that reading into the report's checked and scrubbed context (fixDeskContext.ts).
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { FEEDBACK_HASH, OPEN_FEEDBACK_EVENT, holdFeedbackOpen, releaseFeedback, rememberPage } from "@/lib/guideFeedback";
import { captureNow, notePage, takeCapture, type CaptureEnv } from "./fixDeskCapture";
import { pastedPicture } from "./fixDeskPaste";

/**
 * Whether this root hosts the form for the open event and `#feedback`. OFF while MobileFab.tsx still hosts it (the
 * hosting move is the intake lane's last step, after the phone-corners branch is merged in). Paste and
 * `#report-<id>` are live either way: nothing else answers them.
 */
export const FIX_DESK_HOSTS_FORM = false;

/** A report's address on any page: `#report-<id>`. */
export const REPORT_HASH = /^#report-([\w-]{1,64})$/;

/** What the panel opens on. */
export type DeskOpen =
  | { start: "form"; shot: File | null; capture: CaptureEnv }
  | { start: "reports"; report: string | null };

// From the form's own chunk, never a file of its own: see the note beside the re-export in GuideFeedback.tsx.
const FixDeskPanel = lazy(() => import("./GuideFeedback").then((m) => ({ default: m.FixDeskPanel })));

/** Take `#report-<id>` (or any fragment) off the address without a new history entry, so a reload does not reopen it. */
export function clearHash(): void {
  if (!window.location.hash) return;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
}

export function FixDeskRoot() {
  const [location] = useLocation();
  const [desk, setDesk] = useState<DeskOpen | null>(null);
  const isOpen = useRef(false);
  isOpen.current = desk !== null;

  // The router noted a page change: the trail of the last five pages, and the page /feedback sends a member back to.
  useEffect(() => {
    notePage(window.location.pathname);
    rememberPage(location);
  }, [location]);

  // `#report-<id>`, and `#feedback` while this root hosts the form.
  useEffect(() => {
    const fromHash = () => {
      const m = REPORT_HASH.exec(window.location.hash);
      if (m) {
        setDesk({ start: "reports", report: m[1] });
        return;
      }
      if (FIX_DESK_HOSTS_FORM && window.location.hash === FEEDBACK_HASH) {
        holdFeedbackOpen();
        const capture = captureNow();
        clearHash();
        setDesk({ start: "form", shot: null, capture });
      }
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("popstate", fromHash);
    // wouter's navigate() fires these instead of hashchange, so a link inside the app to `#report-<id>` lands too.
    window.addEventListener("pushState", fromHash);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("popstate", fromHash);
      window.removeEventListener("pushState", fromHash);
    };
  }, [location]);

  // A picture pasted anywhere outside a text field.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isOpen.current) return;
      const shot = pastedPicture(e);
      if (!shot) return;
      e.preventDefault();
      setDesk({ start: "form", shot, capture: captureNow() });
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  // The open event (the footer's button, the guide's door), while this root hosts the form.
  useEffect(() => {
    if (!FIX_DESK_HOSTS_FORM) return;
    const onOpen = () => setDesk({ start: "form", shot: null, capture: takeCapture() ?? captureNow() });
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen);
  }, []);

  const close = useCallback(() => {
    if (REPORT_HASH.test(window.location.hash)) clearHash();
    releaseFeedback();
    setDesk(null);
  }, []);

  if (!desk) return null;
  return (
    <Suspense fallback={null}>
      <FixDeskPanel open={desk} onClose={close} />
    </Suspense>
  );
}

export default FixDeskRoot;
