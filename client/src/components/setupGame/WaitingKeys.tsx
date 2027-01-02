/**
 * KEYS WAITING FOR A SECOND PERSON, at the top of the setup game.
 *
 * After launch a keystone key saved anywhere (Integrations, Comms Settings, the
 * Spring plot) waits here for another admin's co-sign, or, in a village with
 * one admin, for its cooling-off to pass while a steward or founder may decline
 * it (server/routes/plantingRequests.ts). The card shows what each request is,
 * who asked and its last four characters, and never a value. It draws nothing
 * when nothing waits, and `frame`, the wrapper a page puts around the card,
 * comes with it, so an empty wrapper is never drawn either.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { commsCall } from "@/components/admin/comms/commsSettingsApi";
import { authToken } from "@/lib/gameApi";
import { said } from "./setupGameApi";
import { Trans, useLingui } from "@lingui/react/macro";

interface Waiting {
  id: string;
  slot: string;
  title: string;
  last4: string;
  requestedBy: string;
  mode: "cosign" | "cooling_off";
  appliesAt: number | null;
  expiresAt: number;
}

const when = (s: number) => new Date(s * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function WaitingKeys({ frame }: { frame?: (card: ReactNode) => ReactNode } = {}) {
  const { t } = useLingui();
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await commsCall<{ waiting: Waiting[]; me: string | null }>("/admin/planting-requests", authToken() ?? "");
    if (r.ok) {
      setWaiting(r.data.waiting ?? []);
      setMe(r.data.me);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function act(id: string, what: "cosign" | "decline") {
    setBusy(true);
    setError("");
    const r = await commsCall<{ waiting: Waiting[] }>(`/admin/planting-requests/${id}/${what}`, authToken() ?? "", { method: "POST" });
    setBusy(false);
    if (!r.ok) return setError(said(r.data, t({ message: "That did not go through. Try again.", context: "setup game, waiting keys: a co-sign or decline did not go through" })));
    setWaiting(r.data.waiting ?? []);
  }
  if (waiting.length === 0) return null;
  const card = (
    <div className="sg-card" aria-live="polite">
      <h3><Trans context="WaitingKeys, h3">Keys waiting for a second person</Trans></h3>
      <ul className="sg-cellar">
        {waiting.map((w) => {
          const lands = w.appliesAt ? when(w.appliesAt) : "";
          const expires = when(w.expiresAt);
          return (
          <li key={w.id}>
            {w.title} {w.last4 ? `····${w.last4}` : t({ message: "(to be cleared)", context: "setup game, waiting keys: a request to clear a key" })}
            <span>
              {w.mode === "cooling_off" && w.appliesAt
                ? t({ message: `Lands on ${lands} unless somebody declines it. Nobody else can co-sign.`, context: "setup game, waiting keys: a key in its cooling-off" })
                : t({ message: `Waits for another admin's co-sign until ${expires}.`, context: "setup game, waiting keys: a key waiting for a second admin" })}
            </span>
            <div className="sg-actions">
              {w.requestedBy !== me && w.mode === "cosign" && (
                <button type="button" className="sg-primary" disabled={busy} onClick={() => void act(w.id, "cosign")}>
                  <Trans context="WaitingKeys, button">Co-sign
                </Trans></button>
              )}
              <button type="button" className="sg-link" disabled={busy} onClick={() => void act(w.id, "decline")}>
                {w.requestedBy === me ? t({ message: "Withdraw", context: "setup game, waiting keys: button for the person who asked to take their request back" }) : t({ message: "Decline", context: "setup game, waiting keys: button to decline another person's request" })}
              </button>
            </div>
          </li>
          );
        })}
      </ul>
      {error ? (
        <div className="sg-msg" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
  return frame ? <>{frame(card)}</> : card;
}
