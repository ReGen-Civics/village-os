/**
 * The recurring payments a departed member's erasure could not cancel, on
 * /review, with the two ways to settle them (round 4, finding 2).
 *
 * With no Stripe key, or a Stripe that failed, the erasure and the renewal
 * gate hand each cancel to a person and write that on the audit trail, and
 * that row is the obligation (server/lib/owedCancels.ts). This card counts
 * them, naming nobody, like the two erasure cards beside it:
 *
 *   - Finish them runs the same retry as the other erasure cards, which with
 *     Stripe connected cancels each one and settles it;
 *   - "I cancelled these by hand" is for a person who cancelled them in the
 *     Stripe dashboard. It sends back the `asOf` the card was read with, so a
 *     hand-off that landed after the card was read stays owed.
 *
 * The subscription ids stay on the admins' bell and in the audit trail: the
 * dashboard search starts there, and this screen never names who left.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/** `subscriptions` on `GET /api/review/erasure`. */
export interface OwedCancelsSummary {
  count: number;
  oldestSince: string | null;
  asOf: string | null;
}

/** `cancels` on `POST /api/review/erasure/retry`: what Finish did about them. */
export interface OwedCancelPass {
  owed: number;
  cleared: number;
  connected: boolean;
}

/** What Finish says about the owed cancels: their own work, said on its own. */
export function announceOwedCancels(pass: OwedCancelPass | undefined): void {
  if (!pass?.owed) return;
  const cleared = pass.cleared;
  const owed = pass.owed;
  toast.success(
    !pass.connected
      ? i18n._(msg({ message: "Stripe is not connected, so the owed cancels still need a person in the Stripe dashboard.", context: "review, ask again: Stripe is not connected" }))
      : i18n._(msg({ message: `${cleared} of ${owed} owed recurring payments are now cancelled in Stripe.`, context: "review, ask again: owed cancels settled" })),
  );
}

export default function OwedCancels({
  summary,
  aged,
  busy,
  onFinish,
  headers,
  onChanged,
}: {
  summary: OwedCancelsSummary | undefined;
  /** ", the oldest 3 days ago", as the page words an age. */
  aged: string;
  busy: boolean;
  onFinish: () => void;
  headers: () => Record<string, string>;
  onChanged: () => void;
}) {
  const { t } = useLingui();
  const [confirming, setConfirming] = useState(false);
  if (!summary || summary.count <= 0) return null;
  const count = summary.count;

  const confirm = async () => {
    setConfirming(true);
    try {
      const r = await fetch("/api/review/erasure/subscriptions-cancelled", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ asOf: summary.asOf }),
      });
      const d = (await r.json().catch(() => ({}))) as { cleared?: number; error?: string };
      if (r.status === 409) toast.error(t({ message: "More arrived since this card was read. Check the new count and confirm again.", context: "OwedCancels, toast" }));
      else if (!r.ok) toast.error(d?.error ?? t({ message: "That did not go through", context: "OwedCancels, toast" }));
      else {
        const cleared = d.cleared ?? 0;
        toast.success(d.cleared === 1 ? t({ message: "Recorded as cancelled by hand.", context: "OwedCancels, toast after one was recorded" }) : t({ message: `${cleared} recorded as cancelled by hand.`, context: "OwedCancels, toast after several were recorded" }));
      }
    } catch {
      toast.error(t({ message: "Could not reach the server", context: "OwedCancels, toast" }));
    } finally {
      setConfirming(false);
      onChanged();
    }
  };

  return (
    <div data-owed-cancels="" className="bg-card border border-border rounded-xl p-5">
      <h2 className="text-sm font-semibold text-foreground">
        {summary.count === 1
          ? t({ message: "A departed member's recurring payment still needs cancelling in Stripe", context: "OwedCancels, h2 for one payment" })
          : t({ message: `${count} departed members' recurring payments still need cancelling in Stripe`, context: "OwedCancels, h2 for several payments" })}
      </h2>
      <p className="text-sm text-muted-foreground mt-2">
        <Trans context="OwedCancels, p">Their erasure, or their exit as a former member, could not cancel it, because Stripe was not connected or did not answer{aged}. The admins'
        notices list each subscription id. With Stripe connected, Finish them cancels each one here. If you
        cancelled them in the Stripe dashboard yourself, say so and the village stops asking.
      </Trans></p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className="text-sm bg-teal-deep text-white rounded-lg px-3 py-2 font-medium disabled:opacity-40"
          disabled={busy || confirming}
          onClick={onFinish}
        >
          {busy ? t({ message: "Finishing", context: "OwedCancels, button while the cancels are being finished" }) : t({ message: "Finish them", context: "OwedCancels, button that finishes the owed cancels" })}
        </button>
        <button
          className="text-sm border border-border rounded-lg px-3 py-2 font-medium disabled:opacity-40"
          disabled={busy || confirming || !summary.asOf}
          onClick={() => void confirm()}
        >
          {confirming ? t({ message: "Recording", context: "OwedCancels, button while the by-hand answer is sent" }) : t({ message: "I cancelled these by hand", context: "OwedCancels, button that records the cancels were done by hand" })}
        </button>
      </div>
    </div>
  );
}
