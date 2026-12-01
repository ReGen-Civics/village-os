/** The trial banner: while the village's trial dial is on, nothing on these pages binds, and every page says so. */
import { Trans } from "@lingui/react/macro";
import { TILE } from "@/components/journey/look";

export default function TrialNote() {
  return (
    <p className={`${TILE} border-notice/60 text-sm text-foreground`} role="note" data-testid="consent-trial">
      <Trans context="consent between meetings: the trial banner">Trial: nothing here binds yet. Everything runs so the circle can practise, and the outcome is a record only.</Trans>
    </p>
  );
}
