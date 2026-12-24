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
 * when, in the reader's language (lib/serverWords); its sentence stays here, beside the date that would change it, and
 * whoever may move that end does it with one press more. A sooner day says first what nobody would hold from then on, as
 * taking somebody out does.
 *
 * Drawn in the semantic tokens, so it follows the admin panel's night look.
 */
import { useRef, useState } from "react";
import { civilDayWords } from "@shared/civilDay";
import SeatTermField, { carriesStewardVeto, type SeatTermLook } from "@/components/power/SeatTermField";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD } from "@/components/journey/look";

/** The answer that somebody holds it already: the server's sentence, the day it ends (null: none), and whether the reader may move that day. */
export interface HeldUntil {
  endsOn: string | null;
  words: string;
  mayMove: boolean;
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
  leavesEmpty,
}: {
  role: { id: string; capabilities?: string[] };
  players: Array<{ id: string; name: string; handle?: string | null }>;
  /** Resolves true only when the server said the appointment landed, and to `HeldUntil` when they hold it already. Never throws. */
  onAppoint: (userId: string, termEndsOn: string, insteadOf: HeldUntil | null) => Promise<boolean | HeldUntil>;
  /** The powers nobody would hold with this person gone, in plain words. */
  leavesEmpty: (userId: string) => readonly string[];
}) {
  const { t, i18n } = useLingui();
  const [who, setWho] = useState("");
  const [termEndsOn, setTermEndsOn] = useState("");
  const [held, setHeld] = useState<HeldUntil | null>(null);
  const picker = useRef<HTMLSelectElement>(null);
  // One press at a time, and it is said while it runs: a second tap would ask again for somebody who was just appointed.
  const [sending, setSending] = useState(false);

  /** `insteadOf` is the yes to moving an end, and names the one that was shown. */
  const appoint = async (insteadOf: HeldUntil | null) => {
    if (!who || sending) return;
    setSending(true);
    const answer = await onAppoint(who, termEndsOn, insteadOf);
    setSending(false);
    setHeld(typeof answer === "object" ? answer : null);
    if (answer !== true) return;
    setWho("");
    setTermEndsOn("");
    // The button that was pressed has gone with its question.
    if (insteadOf) picker.current?.focus();
  };
  const day = civilDayWords(termEndsOn, i18n.locale);
  const mayMove = held?.mayMove && termEndsOn && termEndsOn !== held.endsOn;
  const nobody = mayMove && !(held.endsOn && termEndsOn > held.endsOn) ? leavesEmpty(who).join(", ") : "";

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
      <p role="status" className="w-full text-sm">
        {sending ? t({ message: "Saving…", context: "AppointToRole, while an appointment is on its way" }) : held?.words}
        {nobody && !sending ? ` ${t({ message: `From that day nobody holds: ${nobody}.`, context: "AppointToRole, the powers a sooner end leaves with nobody" })}` : null}
      </p>
      {mayMove ? (
        <button type="button" onClick={() => void appoint(held)} className={BTN_SECONDARY}>
          {t({ message: `Move the end to ${day}`, context: "AppointToRole, button that moves the end of a place that still runs" })}
        </button>
      ) : null}
    </div>
  );
}
