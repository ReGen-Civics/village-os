/**
 * ONE LINE, ONCE, for a person whose browser remembered the old admin dashboard. It went in December 2026; they open on
 * the garden like everybody else, and this says so. The remembered choice is taken off the device as the line is drawn,
 * so a reload does not say it again. Anybody whose browser never kept that choice sees nothing.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { removeStored, storedText } from "@/lib/safeStorage";

/** Where the old choice was kept: "1" for the old dashboard, under the person's own id. */
export const oldAdminKey = (personKey: string) => `admin.gardenOldAdmin:${personKey}`;

export default function OldAdminGone({ personKey }: { personKey: string }) {
  const { t } = useLingui();
  const [shown, setShown] = useState(() => storedText("local", oldAdminKey(personKey)) === "1");
  useEffect(() => { removeStored("local", oldAdminKey(personKey)); }, [personKey]);
  if (!shown) return null;
  return (
    <div role="status" data-old-admin-gone="" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-card px-4 py-1 text-sm text-card-foreground sm:px-6">
      <p className="min-w-0 flex-1"><Trans context="admin garden, one line, once, for a person who used the old admin dashboard">The old admin dashboard has gone. Every page it had is here, inside its place. For light colours, open your settings, top right.</Trans></p>
      <button type="button" onClick={() => setShown(false)} className="inline-flex min-h-11 items-center rounded-lg px-2 font-medium text-foreground underline underline-offset-4">
        {t({ message: "Got it", context: "admin garden, puts away the line about the old admin dashboard" })}
      </button>
    </div>
  );
}
