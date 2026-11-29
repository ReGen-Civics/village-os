/**
 * THE FEEDBACK LIST SAYS WHEN IT IS CUT. `GET /api/admin/feedback` sends the newest 300 items of every status and, with
 * them, how many the queue holds (`totals.all`). A list that stops at 300 without saying so reads as the whole queue;
 * with a count it says how many it left out, in the alert's order: what is true first.
 */
import { Trans } from "@lingui/react/macro";

export default function FeedbackCut({ shown, total }: { shown: number; total: unknown }) {
  const all = Number(total);
  if (!Number.isFinite(all) || all <= shown) return null;
  return (
    <p className="text-xs text-muted-foreground" data-testid="feedback-cut">
      <Trans context="Admin, feedback list cut">Showing the newest {shown} of {all} items. The older ones are not listed here.</Trans>
    </p>
  );
}
