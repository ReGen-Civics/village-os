/**
 * A LIST THAT DID NOT LOAD SAYS SO, in the alert's shape: what failed, then what to do (docs/COPY_STYLE_KEY.md, R49:
 * "An alert (something failed). What failed, then what to do. The system says it, never the guide").
 *
 * The feedback tab drew a failed read as "Nothing yet." (polish after train 148, C4), so a failure read as a fact about
 * the village: nobody had written. The sentence is the caller's own, in its own words; this draws it as an alert with
 * the one thing to do, which is to read again.
 */
import type { ReactNode } from "react";
import { Trans } from "@lingui/react/macro";

export default function ReadFailed({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-gray-200 bg-white p-4" data-testid="read-failed">
      <p className="text-base text-gray-900">{children}</p>
      <button type="button" onClick={onRetry} className="mt-3 inline-flex min-h-[44px] items-center rounded-lg bg-teal-deep px-4 text-white">
        <Trans context="ReadFailed, button">Try again</Trans>
      </button>
    </div>
  );
}
