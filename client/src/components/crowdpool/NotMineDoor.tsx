/**
 * K41 d: the person's "this is not my payment", beside their yes to a money-in record (E1). It is ECON's door, POST
 * /api/crowdpool/money-in/not-mine (#2500 `1731e0bb`), sent with the fingerprint the person was shown, so they disown
 * exactly the record they read, and only their own: ECON looks the fingerprint up among the signed-in account's records
 * alone. It sits wherever the yes is given: the maker's status page and a named partner's view on the campaign page.
 *
 * Asked twice, as a withdrawal is: the first press opens the question with an optional reason (ECON keeps up to 2000
 * characters), the second sends it. The answer goes back to the page (`onAnswer`), which reads the offer again: the
 * record no longer waits for a yes, so this door and the yes leave the row, and the row says the record was disowned
 * (`DisownedLine`, from FLOW's hold `disowned`, K39 e). A refusal's sentence is the page's to show for the same reason.
 */
import { useId, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { I18n } from "@lingui/core";
import MicInput from "@/components/form/MicInput";
import { BTN_SECONDARY, FIELD, HINT, LABEL, QUIET } from "@/components/journey/look";
import { crowdpoolApi } from "./api";
import { DOOR_EDGED, DOOR_FILLED, DoorPair } from "./Cofounder";

/** ECON's limit on the reason, in characters. */
export const NOT_MINE_REASON_MAX = 2000;

/** FLOW's hold on a delivery whose record its person disowned (K39 e). */
export const DISOWNED_HOLD = "disowned";

/** ECON's refusals on the door, each with its sentence and next step. Any other answer reads as "try again". */
const NOT_MINE_SAYS = {
  auth_required: msg({ message: "Sign in to answer for this payment, then open this page again.", context: "crowdpool not mine: refused, not signed in, K41 d" }),
  fingerprint_required: msg({ message: "This page could not say which record you meant. It has read your offer again; answer from the record below.", context: "crowdpool not mine: refused, no fingerprint, K41 d" }),
  invalid: msg({ message: "What is wrong can be up to 2000 characters. Shorten it, then send it again.", context: "crowdpool not mine: refused, the reason is too long, K41 d" }),
  not_found: msg({ message: "This record is no longer waiting for your answer. The page has read your offer again.", context: "crowdpool not mine: refused, no such record of yours, K41 d" }),
  wrong_state: msg({ message: "This payment is already confirmed, so only a steward can decline it now. Reply to the stewards' email to tell them it is not yours.", context: "crowdpool not mine: refused, already confirmed, K41 d" }),
} as const;
const TRY_AGAIN = msg({ message: "That did not go through. Try again in a moment.", context: "crowdpool status: an act failed" });

/** Which refusals mean the record moved, so the page reads the offer again. */
const REREAD: ReadonlySet<string> = new Set(["fingerprint_required", "not_found", "wrong_state"]);

export interface NotMineAnswer {
  /** The sentence to show, or null when the record was disowned. */
  said: string | null;
  /** Whether the page reads the offer again. */
  reread: boolean;
}

/** ECON's answer to the door, as the page shows it. */
export function notMineAnswer(i18n: I18n, r: { ok: true } | { ok: false; refusal: { error?: unknown } | null }): NotMineAnswer {
  if (r.ok) return { said: null, reread: true };
  const code = typeof r.refusal?.error === "string" ? r.refusal.error : "";
  const says = (NOT_MINE_SAYS as Record<string, (typeof NOT_MINE_SAYS)[keyof typeof NOT_MINE_SAYS]>)[code] ?? TRY_AGAIN;
  return { said: i18n._(says), reread: REREAD.has(code) };
}

export function NotMineDoor({ fingerprint, disabled, onAnswer }: { fingerprint: string; disabled: boolean; onAnswer: (a: NotMineAnswer) => void }) {
  const { t, i18n } = useLingui();
  const id = useId();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      const r = await crowdpoolApi.notMine(fingerprint, reason.trim());
      const a = notMineAnswer(i18n, r);
      if (a.said === null) {
        setAsking(false);
        setReason("");
      }
      onAnswer(a);
    } catch {
      onAnswer({ said: i18n._(TRY_AGAIN), reread: false });
    } finally {
      setSending(false);
    }
  };
  if (!asking)
    return (
      <button type="button" className={`${BTN_SECONDARY} justify-self-start`} disabled={disabled} onClick={() => setAsking(true)} data-not-mine="">
        {t({ message: "This is not my payment", context: "crowdpool not mine: the door beside the yes, K41 d" })}
      </button>
    );
  return (
    <span className={`${QUIET} grid gap-3`} data-not-mine-ask="">
      <span className="text-foreground">
        {t({ message: "Tell the stewards this record is not yours? It will not count. If you did pay, a steward can record your payment again.", context: "crowdpool not mine: asked before sending, K41 d" })}
      </span>
      <span className="grid gap-1">
        <label htmlFor={`${id}-reason`} className={LABEL}>
          {t({ message: "What is wrong? You can leave this empty.", context: "crowdpool not mine: the optional reason, K41 d" })}
        </label>
        <MicInput id={`${id}-reason`} className={FIELD} value={reason} maxLength={NOT_MINE_REASON_MAX} onChange={(e) => setReason(e.target.value)} data-not-mine-reason="" />
      </span>
      <DoorPair>
        <button type="button" className={DOOR_EDGED} disabled={sending || disabled} onClick={() => void send()} data-not-mine-send="">
          {t({ message: "Tell the stewards it is not mine", context: "crowdpool not mine: send, K41 d" })}
        </button>
        <button type="button" className={DOOR_FILLED} disabled={sending} onClick={() => setAsking(false)} data-not-mine-back="">
          {t({ message: "Go back", context: "crowdpool not mine: close the question without sending, K41 d" })}
        </button>
      </DoorPair>
    </span>
  );
}

/** A delivery whose record the person disowned (FLOW's hold, K39 e): what that means, and what comes next (K41 c). */
export function DisownedLine({ holds }: { holds: readonly string[] }) {
  const { t } = useLingui();
  if (!holds.includes(DISOWNED_HOLD)) return null;
  return (
    <span className={`${HINT} block`} data-delivery-disowned="">
      {t({ message: "You told the stewards this payment record is not yours, so it does not count. If you did pay, a steward can record your payment again.", context: "crowdpool not mine: a delivery whose record was disowned, K39 e and K41 c" })}
    </span>
  );
}
