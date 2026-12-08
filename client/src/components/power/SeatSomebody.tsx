/**
 * Seating a holder: a member of the village, or one of its software agents.
 *
 * ── WHY THIS IS A COMPONENT AND NOT SIXTEEN MORE LINES IN Admin.tsx ──────
 *
 * The server has been able to seat an agent since 0142, and nothing in the
 * product could ask it to. `seatHolder` takes `isAgent` and `agentSlug`, the
 * column exists, the refusal that keeps an agent off the member plane exists,
 * and the seat card (`SeatRoster`) already says "An agent" for a holder who is one. The
 * only missing piece was a control, so the whole feature was reachable by curl
 * and by nothing else. A gate nobody can reach through the product is a gate
 * that does not exist.
 *
 * It lives here rather than inline because the monolith ratchet had two lines
 * of headroom across the four tracked files, and because a control that now
 * has two modes and its own state had outgrown being a fragment anyway.
 * Extracting it makes that ratchet better rather than worse.
 *
 * ── WHAT THE TWO MODES ACTUALLY DIFFER IN ────────────────────────────────
 *
 * A member seating sends a `userId` and nothing else. An agent seating sends
 * `isAgent` with a name and NEVER a `userId`, which is the combination
 * `seatHolder` refuses: an agent carrying a member account would pass the
 * settlement job's `holder_kind = 'member'` filter and could open the one
 * seat-plane permission door. The refusal lives at the write, so this control
 * cannot create that row even by mistake. Sending the right thing is courtesy;
 * the server is what makes it safe.
 */
import { useState } from "react";
import { useRoleWord, useSeatWord } from "@/lib/gameApi";
import SeatTermField from "./SeatTermField";
import MicInput from "@/components/form/MicInput";
import { Trans, useLingui } from "@lingui/react/macro";

const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";

/** The sentinel the picker uses for "not a person". */
const AGENT = "__agent__";

export function SeatSomebody({
  roleId,
  members,
  call,
  onSeated,
  onFailed,
}: {
  roleId: string;
  members: Array<{ id: string; name?: string }>;
  call: (path: string, body?: any, method?: string) => Promise<any>;
  onSeated: (what: string) => void;
  onFailed?: (why: string) => void;
}) {
  const { t } = useLingui();
  /* What this village calls one person's turn holding a role. Default "Seat". */
  const seatWord = useSeatWord();
  const roleWord = useRoleWord();
  const [who, setWho] = useState("");
  const [agentName, setAgentName] = useState("");
  /* Every seat has a term (0199). Empty sends no date: the seat ends with the season. */
  const [termEndsOn, setTermEndsOn] = useState("");
  const seatingAnAgent = who === AGENT;
  const ready = seatingAnAgent ? agentName.trim().length > 0 : who.length > 0;

  const seat = async () => {
    const term = termEndsOn ? { termEndsOn } : {};
    const body = seatingAnAgent
      ? { isAgent: true, displayName: agentName.trim(), agentSlug: agentName.trim(), ...term }
      : { userId: who, ...term };
    const ok = await call(`/admin/org/roles/${roleId}/holders`, body);
    // Held rather than assumed. The control says a seating landed only when the
    // response said so, which is the whole of what the save-honesty rule asks.
    if (!ok) {
      onFailed?.(t({ message: `That ${roleWord.name.toLowerCase()} was not filled`, context: "seat somebody, refusal when the role could not be filled" }));
      return;
    }
    onSeated(seatingAnAgent ? t({ message: "Agent seated", context: "seat somebody, status after an agent was seated" }) : t({ message: "Seated", context: "seat somebody, status after a person was seated" }));
    setWho("");
    setAgentName("");
    setTermEndsOn("");
  };

  return (
    <>
      <label className="text-xs text-muted-foreground">
        {t({ message: `${seatWord.name} someone`, context: "seat somebody, label of the member choice" })}
        <select className={`${inputCls} mt-1`} value={who} onChange={(e) => setWho(e.target.value)}>
          <option value=""><Trans context="SeatSomebody, select option asking for a member">Choose a member...</Trans></option>
          {members.map((m: any) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
          <option value={AGENT}><Trans context="SeatSomebody, select option for seating an agent">An agent, not a person</Trans></option>
        </select>
      </label>
      {seatingAnAgent && (
        <label className="text-xs text-muted-foreground">
          <Trans context="SeatSomebody, label of the agent name box">What the agent is called</Trans>
          <MicInput
            className={`${inputCls} mt-1`}
            value={agentName}
            placeholder={t({ message: "Meeting Memory", context: "SeatSomebody, placeholder" })}
            onChange={(e) => setAgentName(e.target.value)}
          />
        </label>
      )}
      <SeatTermField
        value={termEndsOn}
        onChange={setTermEndsOn}
        label={t({ message: "Ends on (optional)", context: "SeatSomebody, label" })}
        look={{
          label: "block text-xs text-muted-foreground",
          input: `${inputCls} mt-1`,
          line: "text-xs text-muted-foreground",
          caution: "text-xs text-amber-700",
          refusal: "text-xs text-red-600",
        }}
      />
      <button
        className="text-sm bg-teal-deep text-white rounded-lg px-3 py-2 font-medium disabled:opacity-40"
        disabled={!ready}
        onClick={() => void seat()}
      >
        <Trans context="SeatSomebody, button">Seat
      </Trans></button>
    </>
  );
}
