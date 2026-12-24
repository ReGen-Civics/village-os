/**
 * ONE LINE for a person whose browser remembered the old admin dashboard, or whose village had it on for everybody. It went
 * in December 2026; they open on the garden like everybody else, and this says so. It stands until they press "Got it",
 * which takes what was remembered off the device: a link followed before reading it loses nothing, and another tab still on
 * the old version is not moved under a person's hands. Anybody whose browser remembers neither sees nothing.
 */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { removeStored, storedText } from "@/lib/safeStorage";

/** Where the old choice was kept: "1" for the old dashboard, under the person's own id. */
export const oldAdminKey = (personKey: string) => `admin.gardenOldAdmin:${personKey}`;
/** Where the village's old switch was remembered: "0" while it kept everybody on the old dashboard. */
export const OLD_SWITCH_KEY = "admin.gardenDial";

export default function OldAdminGone({ personKey }: { personKey: string }) {
  const { t } = useLingui();
  const [shown, setShown] = useState(() => storedText("local", oldAdminKey(personKey)) === "1" || storedText("local", OLD_SWITCH_KEY) === "0");
  if (!shown) return null;
  const gotIt = () => {
    removeStored("local", oldAdminKey(personKey));
    removeStored("local", OLD_SWITCH_KEY);
    setShown(false);
  };
  return (
    <div role="status" data-old-admin-gone="" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-card px-4 py-1 text-sm text-card-foreground sm:px-6">
      <p className="min-w-0 flex-1"><Trans context="admin garden, one line, for a person who used the old admin dashboard">The old admin dashboard has gone. Every page it had is here, inside its place, and Search Admin lists them all. For light colours, open your settings, top right.</Trans></p>
      <button type="button" onClick={gotIt} className="inline-flex min-h-11 items-center rounded-lg px-2 font-medium text-foreground underline underline-offset-4">
        {t({ message: "Got it", context: "admin garden, puts away the line about the old admin dashboard" })}
      </button>
    </div>
  );
}
