/**
 * WHAT ADMIN SHOWS WHILE IT OPENS, AND WHEN IT CANNOT: the garden's own two states, so the old frame never has to stand
 * in for either (Admin.tsx).
 *
 *   opening   the village's switch, or the garden's own code, is on its way. It says which page is coming, and after a while
 *             that this is slow, with a retry.
 *   failed    the switch could not be read on a device that has never been told it. Nothing was changed; one press reads
 *             it again. A sign-in the server no longer accepts says that, and offers the sign-in.
 *
 * Small and free of the garden's look and art: it is drawn before any of that has arrived.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { BTN_PRIMARY, H2, NOTE } from "@/components/journey/look";

/** How long opening may take before the page says it is slow. */
export const GARDEN_SLOW_MS = 10_000;

export default function AdminWait({ failed = false, refused = false, onRetry, onSignIn }: { failed?: boolean; refused?: boolean; onRetry: () => void; onSignIn?: () => void }) {
  const { t } = useLingui();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (failed) return;
    const timer = window.setTimeout(() => setSlow(true), GARDEN_SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [failed]);
  const signIn = refused && !!onSignIn;
  return (
    <main className="relative sheet-night flex min-h-screen items-center justify-center bg-background px-4 py-10" data-garden-wait={failed ? "failed" : "opening"}>
      <div className="flex w-full max-w-lg flex-col items-center gap-4 text-center">
        {failed ? (
          <div role="alert" className="flex flex-col gap-2">
            <h1 className={H2}>{t({ message: "Admin didn't open", context: "admin, the page could not be read" })}</h1>
            <p className={NOTE}>
              {signIn
                ? t({ message: "Your sign-in is no longer accepted here. Nothing was changed. Sign in again to go on.", context: "admin, the page could not be read: the sign-in was refused" })
                : t({ message: "The village's settings didn't load, so Admin does not know what to show you. Nothing was changed. Check your connection and try again.", context: "admin, the page could not be read" })}
            </p>
          </div>
        ) : (
          <>
            <BreathingLoader showLabel label={t({ message: "Opening your village's admin", context: "admin, while the page opens" })} />
            {slow ? <p className={NOTE} role="status">{t({ message: "This is taking longer than usual. You can wait, or try again.", context: "admin, the page is slow to open" })}</p> : null}
          </>
        )}
        {failed || slow ? (
          <button type="button" className={BTN_PRIMARY} onClick={signIn ? onSignIn : onRetry}>
            {signIn ? t({ message: "Sign in again", context: "admin, the page could not be read: the way to sign in" }) : t({ message: "Try again", context: "admin, the page could not be read: read it again" })}
          </button>
        ) : null}
      </div>
    </main>
  );
}
