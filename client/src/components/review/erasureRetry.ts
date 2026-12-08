/**
 * What the "Ask again" press on /review says, from the answer of
 * POST /api/review/erasure/retry (server/routes/erasureQueue.ts).
 *
 * The local sweeps and the outside stores are reported separately because
 * they are separate work: folding a finished local sweep into the vendor
 * count would say a store confirmed something no store was ever asked about.
 * A press that found nothing to do still says so. A silent button is one a
 * steward presses again, and again.
 */
import { toast } from "sonner";
import { t } from "@lingui/core/macro";
import { announceOwedCancels, type OwedCancelPass } from "./OwedCancels";

/** The retry route's answer. */
export interface ErasureRetryAnswer {
  asked?: number;
  finished?: number;
  resumed?: number;
  swept?: number;
  /** Sweeps still stopped after this press. */
  stillStuck?: number;
  /** Members whose exit was cancelled, so their deletions were ended (round 4). */
  stayed?: number;
  /** The owed Stripe cancels this press tried (round 4). */
  cancels?: OwedCancelPass;
  error?: string;
}

export function announceErasureRetry(d: ErasureRetryAnswer): void {
  const finished = d.finished ?? 0;
  const swept = d.swept ?? 0;
  const resumed = d.resumed ?? 0;
  const asked = d.asked ?? 0;
  const stayed = d.stayed ?? 0;
  const stuck = d.stillStuck ?? resumed;
  if (d.resumed) {
    toast.success(
      swept > 0
        ? t({ message: `${swept} of ${resumed} unfinished sweeps completed here.`, context: "review, ask again: sweeps completed" })
        : d.stillStuck === 0 && d.stayed
          ? t({ message: `${stayed} of these members stayed, so their deletions were ended.`, context: "review, ask again: members who stayed" })
          : t({ message: `${stuck} unfinished sweeps are still stuck. The queue says which step.`, context: "review, ask again: sweeps still stuck" }),
    );
  }
  if (d.asked) {
    toast.success(
      finished > 0
        ? t({ message: `${finished} of ${asked} finished. The rest have still not confirmed.`, context: "review, ask again: outside stores that finished" })
        : t({ message: `Asked about ${asked}. None of them confirmed yet.`, context: "review, ask again: outside stores asked, none confirmed" }),
    );
  }
  announceOwedCancels(d.cancels);
  if (!d.resumed && !d.asked && !d.cancels?.owed) toast.success(t({ message: "Nothing was outstanding.", context: "review, ask again: nothing to do" }));
}
