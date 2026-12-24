/**
 * THE ALIGN BUTTON (seat settings PR5, spec section 4.4).
 *
 * One button, "Align", and one plain sentence beside it: "I align with these
 * terms for <seat names>." No typed name, no drawn signature, no hash or
 * version beside the button (those live in the receipt). Rye, 2026-10-01:
 * "Just click to say you align." After the click: "You aligned on 9 Oct 2026".
 *
 * MONEY ASKS ONCE MORE. When the terms carry pay, allowance or bonus and the
 * member's last identity confirmation is older than fifteen minutes, the
 * server answers `reconfirm_required` (decision 3, 2026-10-09). The button
 * then opens the village's existing confirmation in place: the member's
 * password, or "Confirm with Google" for a member who has none
 * (`IdentityConfirmField`, the control exit and delete already use). Once the
 * password is right it aligns, without a second click on Align. Google is
 * another page: back from there this button stands ready with the focus on it,
 * and that press uses the confirmation (`useTrip`).
 *
 * The words never say "sign".
 */
import { useEffect, useId, useRef, useState } from "react";
import { Check} from "lucide-react";
import { Canopy } from "@/components/sacred/living";
import { ALIGN_WORDS, alignedOnWords } from "@shared/alignments";
import { useSeason } from "@/lib/gameApi";
import { IdentityConfirmField, identityBody, identityReady, useIdentityConfirm } from "@/components/auth/ConfirmWithGoogle";
import { ITS_YOU, arriveAt, endTrip, noteTrip, tripFor } from "@/lib/confirmTrip";
import { announceProfileChange } from "@/lib/profileRefresh";
import { asksReconfirm, confirmIdentity, type Answer } from "./alignmentsApi";
import { useLingui } from "@lingui/react/macro";

/**
 * The sheet's look (components/journey/look.ts), copied here rather than
 * imported. This button is pulled in by the boot chunk's neighbours, and
 * importing look.ts from it reshapes rollup's chunk graph: on main plus #1159
 * it moved two shared modules out of a lazy chunk, the remainder fell under
 * `experimentalMinChunkSize`, and first-page JS went from 695 KB to 1113 KB
 * (budget 750). AlignButton.look.test.ts holds these four equal to look.ts,
 * so the copy cannot drift. The build now fails by name when a lazy-only
 * module joins the first page (client/src/lib/bootSet.ts, guardBootSet in
 * vite.config.ts), which is the guard this copy was working around by hand.
 */
export const ALIGN_LOOK = {
  BTN_PRIMARY:
    "jw-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-notice px-5 py-2 font-semibold text-background hover:bg-notice/90 disabled:opacity-50",
  BTN_SECONDARY:
    "jw-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50",
  FIELD:
    "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring",
  TILE: "rounded-xl border border-border bg-muted p-4",
} as const;
const { BTN_PRIMARY, BTN_SECONDARY, FIELD, TILE } = ALIGN_LOOK;

/**
 * An act's side of the trip to Google (lib/confirmTrip.ts). `ready`: Google confirmed them, and the act's own button is
 * the one press left. That press calls `use`, which spends the confirmation. Loading the page never does.
 */
export function useTrip(act: string) {
  const [back, setBack] = useState(() => tripFor(act));
  const use = async () => {
    const answer = await confirmIdentity();
    // Nothing answered: the confirmation is as good as it was, for the next press.
    if (answer.status === 0) return answer;
    if (answer.ok) endTrip();
    else noteTrip(answer.status === 429 ? "rate_limited" : "bad_state");
    setBack(null);
    return answer;
  };
  return { ready: !!back?.ready, refused: !!back?.why, use };
}

/**
 * The confirmation, in place. Shown when the server asks for it, or ahead of
 * time by a Review step whose terms carry money.
 */
export function ReconfirmPanel({ onConfirmed, reason = ALIGN_WORDS.reconfirmLine, act }: { onConfirmed: () => void; reason?: string; act?: string }) {
  const { t } = useLingui();
  const state = useIdentityConfirm("align", act);
  const box = useRef<HTMLDivElement>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setBusy(true);
    setError("");
    const answer = await confirmIdentity(identityBody(state, password).password);
    endTrip();
    setBusy(false);
    setPassword("");
    if (answer.ok) onConfirmed();
    else {
      state.reset();
      setError(answer.error);
    }
  };

  // Confirmed already as this panel opens: spend the cookie at once, so the member does not press twice. The panel opens on
  // a press, or on the profile's settings where no act waits, never on the page an act was left on.
  useEffect(() => {
    if (state.confirmWith === "google" && state.confirmed) void confirm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.confirmWith, state.confirmed]);

  // Back without a yes: the reason is in view, and the focus on the way to try again.
  useEffect(
    () => (state.returnError && state.confirmWith ? arriveAt(() => box.current?.querySelector<HTMLElement>("a, input")) : undefined),
    [state.returnError, state.confirmWith],
  );

  return (
    <div ref={box} data-reconfirm="" className={`${TILE} mt-3`}>
      <p className="flex items-start gap-2 text-sm text-foreground">
        <Canopy className="mt-0.5 size-4 shrink-0 text-notice" aria-hidden="true" />
        {reason}
      </p>
      {/* A form, so Enter confirms (red team U8). */}
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && identityReady(state, password)) void confirm();
        }}
      >
        <IdentityConfirmField
          state={state}
          action="align"
          password={password}
          onPassword={setPassword}
          label={t({ message: "Your password", context: "AlignButton, label" })}
          placeholder={t({ message: "Your password", context: "AlignButton, placeholder" })}
          inputClassName={`${FIELD} min-h-11 max-w-xs`}
        />
        {/* Unknown yet draws the password box, as exit and delete do. */}
        {state.confirmWith !== "google" && state.confirmWith !== "none" && (
          <button
            type="submit"
            disabled={busy || !identityReady(state, password)}
            className={BTN_SECONDARY}
          >
            {t({ message: "Confirm it is you", context: "AlignButton, the button beside the password" })}
          </button>
        )}
      </form>
      {state.returnError && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {state.returnError}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export interface AlignButtonProps {
  /** "Align", or "Align for the village" for a holder adopting. */
  label?: string;
  /** The one sentence beside the button. */
  sentence: string;
  /** When this member already aligned, ISO. The button gives way to the date. */
  alignedAt?: string | null;
  /** The act itself. Its answer may ask for the re-confirm. */
  onAlign: () => Promise<Answer<any>>;
  /** After a landed alignment, to reload what the page shows. */
  onDone?: (data: any) => void;
  disabled?: boolean;
  /** Why we ask for the password. Defaults to the line for terms that carry money; an agreement with no money passes its own. */
  reconfirmReason?: string;
  /**
   * The caller already knows the last identity confirmation is stale: ask for
   * it BEFORE the act is sent, so the server is never asked for something it
   * must refuse. After the confirm the act runs as usual.
   */
  askFirst?: boolean;
  /** Names this act among others on the page, for the way back from Google. Defaults to the sentence. */
  act?: string;
}

export default function AlignButton({ label = ALIGN_WORDS.align, sentence, alignedAt = null, onAlign, onDone, disabled = false, reconfirmReason, askFirst = false, act = sentence }: AlignButtonProps) {
  const season = useSeason();
  const { i18n } = useLingui();
  const trip = useTrip(act);
  const button = useRef<HTMLButtonElement>(null);
  const itsYou = useId();
  const [busy, setBusy] = useState(false);
  // Google said no, or they turned round: the way to confirm stands open again, with the reason.
  const [asking, setAsking] = useState(trip.refused);
  const [error, setError] = useState("");
  const [confirmedHere, setConfirmedHere] = useState(false);
  useEffect(() => (trip.ready ? arriveAt(() => button.current) : undefined), [trip.ready]);

  if (alignedAt) {
    return (
      <p data-aligned="" className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
        <Check className="size-4 text-notice" aria-hidden="true" />
        {ALIGN_WORDS.youAligned(alignedOnWords(alignedAt, season?.timezone))}
      </p>
    );
  }

  const run = async () => {
    setBusy(true);
    setError("");
    // Refused or used, the act's own answer decides: it asks again when they are still to be confirmed.
    if (trip.ready) await trip.use();
    const answer = await onAlign();
    setBusy(false);
    if (answer.ok) {
      setAsking(false);
      onDone?.(answer.data);
      // The next step moves with it: without this the profile kept asking for the agreement just aligned with, its
      // button leading to a card that had gone (the rehearsal, 22 Dec 2026). lib/usePath.ts reads the path again.
      announceProfileChange();
    } else if (asksReconfirm(answer)) {
      setAsking(true);
    } else {
      setError(answer.error);
    }
  };

  return (
    <div data-align-button="">
      <p className="text-sm text-foreground">{sentence}</p>
      <button
        ref={button}
        type="button"
        disabled={busy || disabled}
        aria-describedby={trip.ready ? itsYou : undefined}
        onClick={() => (askFirst && !confirmedHere && !trip.ready ? setAsking(true) : void run())}
        className={`${BTN_PRIMARY} mt-2`}
      >
        <Check className="size-4" aria-hidden="true" />
        {label}
      </button>
      {trip.ready && !disabled && (
        <p id={itsYou} role="status" className="mt-2 text-sm text-foreground">
          {i18n._(ITS_YOU)}
        </p>
      )}
      {asking && !trip.ready && <ReconfirmPanel
          act={act}
          reason={reconfirmReason}
          onConfirmed={() => {
            setConfirmedHere(true);
            void run();
          }}
        />}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
