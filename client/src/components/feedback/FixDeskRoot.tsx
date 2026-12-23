/**
 * THE FIX DESK'S ROOT, the ONE host of the Fixes & features form (spec 2.2; Rye, 4 Dec 2026: "a super easy and
 * joyful process for submitting it on both mobile and desktop"). Mounted ONCE in App.tsx, beside FindAnythingRoot and
 * outside every Layout, so the form opens on every page, Admin and the living map included, and a page's own loading
 * screen can never unmount it (the bug lib/guideFeedback.ts used to work around: a loading screen's corner heard the
 * request and was unmounted with it).
 *
 * In the shell it is only listeners and lazy boundaries. Everything that draws (the sheet, the form, "Your reports",
 * a report's card) is in the form's lazy chunk, fetched on the first open.
 *
 * What it hears, on every page:
 *   - the open event (`openGuideFeedback()`: the footer's button, the guide's door, the corner's row);
 *   - `#feedback` on any address (where `/feedback` sends a member, App.tsx), taken off once heard;
 *   - a picture pasted anywhere outside a text field (fixDeskPaste.ts): the form opens with it attached;
 *   - `#report-<id>`, the link a notification carries back to the page a report came from: that report's card opens
 *     (a hash added by a link inside the app counts too).
 *
 * Every way in reads the page in its own handler, before the panel draws (fixDeskCapture.ts); the lazy chunk turns
 * that reading into the report's checked and scrubbed context (fixDeskContext.ts).
 *
 * THE PHONE'S CORNER WHERE NO SHELL IS DRAWN. Fixes & features is a row of the guide's corner (mobile/MobileFab.tsx,
 * inside Layout). /admin draws no Layout, so on Admin this root stands the same corner, lazily, lifted over Admin's
 * own phone bar: the guide's macaw, and a tap opens the same list (the ops request of 23 Dec 2026; a round wrench stood
 * there before). The shell's own corner draws nothing on Admin, so there are never two.
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { FEEDBACK_HASH, OPEN_FEEDBACK_EVENT, rememberPage, takePrefill } from "@/lib/guideFeedback";
import { standsCornerWithoutShell } from "@/lib/shellLess";
import { captureNow, notePage, takeCapture, type CaptureEnv } from "./fixDeskCapture";
import { pastedPicture } from "./fixDeskPaste";

/** A report's address on any page: `#report-<id>`. */
export const REPORT_HASH = /^#report-([\w-]{1,64})$/;

/** What the panel opens on. */
export type DeskOpen =
  | { start: "form"; shot: File | null; capture: CaptureEnv; /** Words a door wrote for the person to start from. */ prefill?: string }
  | { start: "reports"; report: string | null };

// From the form's own chunk, never a file of its own: see the note beside the re-export in GuideFeedback.tsx.
const FixDeskPanel = lazy(() => import("./GuideFeedback").then((m) => ({ default: m.FixDeskPanel })));

/*
 * ADMIN'S OWN FOOT ON A PHONE. Two bars can hold it, read and never imported: the old admin's phone bar
 * (components/admin/AdminMobileNav.tsx, `[data-admin-bottom-bar]`: a 1px top border, `pt-1`, one 44px row and
 * `pb-[max(0.5rem,env(safe-area-inset-bottom))]`), and the garden's foot (components/kit/KitPage.tsx, `[data-kit-foot]`:
 * its dock and the "Find and the guide" bar, as tall as what it holds). A steward who is not an admin reads /admin/review
 * in the member's layout, whose tab bar (`[data-mobile-tabbar]`) is then the foot. The button stands 0.75rem clear of whichever
 * is drawn, MEASURED from its box on the page (the garden's grows with its dock); until it is measured, it stands
 * clear of the old bar's height read off its classes.
 */
export const ABOVE_ADMIN_BAR = "calc(max(0.5rem, env(safe-area-inset-bottom, 0px)) + 3rem + 1px + 0.75rem)";
export const ADMIN_FEET = "[data-admin-bottom-bar], [data-kit-foot], [data-mobile-tabbar]";

/** How far above the window's foot Admin's own bars reach, in px; 0 when none is drawn. Pure over the page. */
export function adminFootReach(doc: Document = document, innerHeight: number = window.innerHeight): number {
  let reach = 0;
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>(ADMIN_FEET))) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.top < innerHeight) reach = Math.max(reach, Math.round(innerHeight - r.top));
  }
  return reach;
}

/** The button's offset over Admin's foot, followed as the page changes. */
function useAdminLift(): React.CSSProperties {
  const [reach, setReach] = useState<number | null>(null);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setReach(adminFootReach()));
    };
    read();
    const seen = new MutationObserver(read);
    seen.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", read);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      window.removeEventListener("resize", read);
    };
  }, []);
  const bottom = reach === null ? ABOVE_ADMIN_BAR : reach > 0 ? `calc(${reach}px + 0.75rem)` : "max(calc(env(safe-area-inset-bottom, 0px) + 1rem), 1rem)";
  return { "--fab-bottom": bottom } as React.CSSProperties;
}

/** The corner, fetched only on a page that draws no shell. */
const AdminCorner = lazy(() =>
  import("@/components/mobile/MobileFab").then((m) => ({
    default: function AdminCorner() {
      return <m.default overAdmin={useAdminLift()} />;
    },
  })),
);

/** Take a fragment off the address without a new history entry, so a reload does not reopen what it opened. */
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

  // `#report-<id>` and `#feedback`, on arrival and whenever the hash changes.
  useEffect(() => {
    const fromHash = () => {
      const m = REPORT_HASH.exec(window.location.hash);
      if (m) {
        setDesk({ start: "reports", report: m[1] });
        return;
      }
      if (window.location.hash === FEEDBACK_HASH) {
        const capture = captureNow();
        // The hash has done its work; a reload or a shared link should not open the form again.
        clearHash();
        setDesk({ start: "form", shot: null, capture });
      }
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("popstate", fromHash);
    // wouter's navigate() fires these instead of hashchange, so a link inside the app to a hash lands too.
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

  // The open event: the footer's button, the guide's door, the corner's row. The reading was taken in the
  // press itself (openGuideFeedback); one taken now stands in only when nothing was held for this page.
  useEffect(() => {
    const onOpen = () => setDesk((now) => now ?? { start: "form", shot: null, capture: takeCapture() ?? captureNow(), prefill: takePrefill() });
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen);
  }, []);

  const close = useCallback(() => {
    if (REPORT_HASH.test(window.location.hash)) clearHash();
    setDesk(null);
  }, []);

  return (
    <>
      {standsCornerWithoutShell(location) ? (
        <Suspense fallback={null}>
          <AdminCorner />
        </Suspense>
      ) : null}
      {desk ? (
        <Suspense fallback={null}>
          <FixDeskPanel open={desk} onClose={close} />
        </Suspense>
      ) : null}
    </>
  );
}

export default FixDeskRoot;
