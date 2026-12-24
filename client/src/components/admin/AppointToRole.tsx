/**
 * APPOINTING SOMEBODY TO A ROLE, WITH THE TERM THEY WILL HOLD IT FOR.
 *
 * Lifted out of GameRolesTab in Admin.tsx, which sits at its line ratchet, on
 * the day every seat began carrying a term (0199). `POST
 * /api/admin/roles/:id/holders` ends a seat with the season when no date is
 * sent, and a role carrying the steward veto can end no later than that, so
 * the picker says which before the founder presses Appoint.
 *
 * SOMEBODY WHO HOLDS IT ALREADY can be picked too (the lead, 23 Dec 2026). The server then changes nothing and says until
 * when, in the reader's language (lib/serverWords); its sentence stays here, beside the date that would change it, until
 * one press says yes.
 *
 * Drawn in the semantic tokens, so it follows the admin panel's night look.
 */
import { useRef, useState } from "react";
import { civilDayWords } from "@shared/civilDay";
import SeatTermField, { carriesStewardVeto, type SeatTermLook } from "@/components/power/SeatTermField";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD } from "@/components/journey/look";

/** The answer that somebody has a place that still runs: the server's sentence, and the day it ends (null: none). */
export interface HeldUntil {
  endsOn: string | null;
  words: string;
}

const LOOK: SeatTermLook = {
  label: "block text-xs text-muted-foreground",
  input: `mt-1 ${FIELD} text-sm`,
  line: "text-xs text-muted-foreground",
  caution: "text-xs text-notice",
  refusal: "text-xs text-destructive",
};

export function AppointToRole({
  role,
  players,
  onAppoint,
}: {
  role: { id: string; capabilities?: string[] };
  players: Array<{ id: string; name: string; handle?: string | null }>;
  /** Resolves true only when the server said the appointment landed, and to `HeldUntil` when they hold it already. Never throws. */
  onAppoint: (userId: string, termEndsOn: string, insteadOf: HeldUntil | null) => Promise<boolean | HeldUntil>;
}) {
  const { t, i18n } = useLingui();
  const [who, setWho] = useState("");
  const [termEndsOn, setTermEndsOn] = useState("");
  const [held, setHeld] = useState<HeldUntil | null>(null);
  const picker = useRef<HTMLSelectElement>(null);
  // One press at a time: a second tap would ask again for somebody who was just appointed, and be told they hold it already.
  const sending = useRef(false);

  /** `insteadOf` is the yes to moving an end, and names the one that was shown. */
  const appoint = async (insteadOf: HeldUntil | null) => {
    if (!who || sending.current) return;
    sending.current = true;
    const answer = await onAppoint(who, termEndsOn, insteadOf);
    sending.current = false;
    setHeld(typeof answer === "object" ? answer : null);
    if (answer !== true) return;
    setWho("");
    setTermEndsOn("");
    // The button that was pressed has gone with its question.
    if (insteadOf) picker.current?.focus();
  };
  const day = civilDayWords(termEndsOn, i18n.locale);

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
      <select
        ref={picker}
        value={who}
        onChange={(e) => { setWho(e.target.value); setHeld(null); }}
        aria-label={t({ message: "Appoint a member", context: "AppointToRole, aria-label" })}
        className={`${FIELD} text-sm sm:w-auto sm:max-w-full`}
      >
        <option value="">{t({ message: "Appoint a member…", context: "AppointToRole, first option of the member picker" })}</option>
        {players.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.handle ? ` (@${p.handle})` : ""}
          </option>
        ))}
      </select>
      <div className="w-full sm:w-56">
        <SeatTermField
          value={termEndsOn}
          onChange={setTermEndsOn}
          capAtSeasonEnd={carriesStewardVeto(role.capabilities)}
          look={LOOK}
          label={t({ message: "Ends on (optional)", context: "AppointToRole, label" })}
        />
      </div>
      <button
        onClick={() => void appoint(null)}
        disabled={!who}
        className={`${BTN_PRIMARY} sm:self-start`}
      >
        <Trans context="AppointToRole, button">Appoint
      </Trans></button>
      <p role="status" className="w-full text-sm">{held?.words}</p>
      {held && termEndsOn && termEndsOn !== held.endsOn ? (
        <button type="button" onClick={() => void appoint(held)} className={BTN_SECONDARY}>
          {t({ message: `End it on ${day} instead`, context: "AppointToRole, button that moves the end of a place that still runs" })}
        </button>
      ) : null}
    </div>
  );
}
