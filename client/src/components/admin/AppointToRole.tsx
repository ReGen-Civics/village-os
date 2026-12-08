/**
 * APPOINTING SOMEBODY TO A ROLE, WITH THE TERM THEY WILL HOLD IT FOR.
 *
 * Lifted out of GameRolesTab in Admin.tsx, which sits at its line ratchet, on
 * the day every seat began carrying a term (0199). `POST
 * /api/admin/roles/:id/holders` ends a seat with the season when no date is
 * sent, and a role carrying the steward veto can end no later than that, so
 * the picker says which before the founder presses Appoint.
 *
 * Drawn in the semantic tokens, so it follows the admin panel's night look.
 */
import { useState } from "react";
import SeatTermField, { carriesStewardVeto, type SeatTermLook } from "@/components/power/SeatTermField";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, FIELD } from "@/components/journey/look";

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
  role: { id: string; holders?: Array<{ userId: string }>; capabilities?: string[] };
  players: Array<{ id: string; name: string; handle?: string | null }>;
  /** Resolves true only when the server said the appointment landed. */
  onAppoint: (userId: string, termEndsOn: string) => Promise<boolean>;
}) {
  const { t } = useLingui();
  const [who, setWho] = useState("");
  const [termEndsOn, setTermEndsOn] = useState("");

  const appoint = async () => {
    if (!who) return;
    if (await onAppoint(who, termEndsOn)) {
      setWho("");
      setTermEndsOn("");
    }
  };

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
      <select
        value={who}
        onChange={(e) => setWho(e.target.value)}
        aria-label={t({ message: "Appoint a member", context: "AppointToRole, aria-label" })}
        className={`${FIELD} text-sm sm:w-auto sm:max-w-full`}
      >
        <option value="">{t({ message: "Appoint a member…", context: "AppointToRole, first option of the member picker" })}</option>
        {players
          .filter((p) => !(role.holders ?? []).some((h) => h.userId === p.id))
          .map((p) => (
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
        onClick={() => void appoint()}
        disabled={!who}
        className={`${BTN_PRIMARY} sm:self-start`}
      >
        <Trans context="AppointToRole, button">Appoint
      </Trans></button>
    </div>
  );
}
