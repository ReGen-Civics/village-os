/**
 * WHAT ADMIN SHOWS WHILE IT OPENS: the garden's own code is on its way. It says which page is coming, and after a while
 * that this is slow, with a way to try again. (Admin.tsx)
 *
 * Small and free of the garden's look and art: it is drawn before any of that has arrived. It is a sheet, so it takes
 * the look Admin is in (adminLook.ts) and the page never changes colour as it opens.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { BTN_PRIMARY, NOTE } from "@/components/journey/look";

/** How long opening may take before the page says it is slow. */
export const GARDEN_SLOW_MS = 10_000;

export default function AdminWait({ onRetry }: { onRetry: () => void }) {
  const { t } = useLingui();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), GARDEN_SLOW_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <main className="relative sheet-night flex min-h-screen items-center justify-center bg-background px-4 py-10" data-garden-wait="opening">
      <div className="flex w-full max-w-lg flex-col items-center gap-4 text-center">
        <BreathingLoader showLabel label={t({ message: "Opening your village's admin", context: "admin, while the page opens" })} />
        {slow ? (
          <>
            <p className={NOTE} role="status">{t({ message: "This is taking longer than usual. You can wait, or try again.", context: "admin, the page is slow to open" })}</p>
            <button type="button" className={BTN_PRIMARY} onClick={onRetry}>
              {t({ message: "Try again", context: "admin, the page could not be read: read it again" })}
            </button>
          </>
        ) : null}
      </div>
    </main>
  );
}
