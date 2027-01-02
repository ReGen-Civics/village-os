/** Tokens that came home from a wallet nobody here has linked. A person says whose they are, and why. */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { AdminBridge } from "@shared/hyphaBridge";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { formatTokenAmount } from "@/lib/tokenAmount";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, FIELD, HINT, LABEL, TILE } from "@/components/journey/look";
import type { BridgePerson, BridgeVillageToken, Press } from "./HyphaBridgePanel";

export default function BridgeUnclaimed({ data, villageTokens, people, password, press, busy }: {
  data: AdminBridge; villageTokens: readonly BridgeVillageToken[]; people: readonly BridgePerson[]; password: string; press: Press; busy: string;
}) {
  const { t } = useLingui();
  const [who, setWho] = useState<Record<string, string>>({});
  const [why, setWhy] = useState<Record<string, string>>({});
  const rows = data.unclaimed ?? [];

  return (
    <div id="bridge-unclaimed" className="scroll-mt-24">
      <h4 className="font-semibold text-foreground"><Trans context="Hypha bridge, h4 on the admin panel">4. Came home from an unknown wallet</Trans></h4>
      {rows.length === 0 ? (
        <p className={`${HINT} mt-1`}><Trans context="Hypha bridge, when nothing came home from an unknown wallet">None waiting.</Trans></p>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((r) => {
            const token = villageTokens.find((x) => x.slug === r.token);
            const name = token?.name ?? data.links.find((l) => l.slug === r.token)?.name ?? r.token;
            const amount = token ? formatTokenAmount(r.units, token.decimals) : "";
            const person = people.find((p) => p.id === who[r.id])?.name ?? "";
            return (
              <li key={r.id} className={`${TILE} space-y-3`}>
                <p className="font-semibold text-foreground">
                  {r.units > 0
                    ? t({ message: `${amount} ${name}`, context: "Hypha bridge, how much came home from an unknown wallet" })
                    : t({ message: `${name}: less than this village can count`, context: "Hypha bridge, an amount too small for the village's ledger" })}
                </p>
                <p className="break-all text-sm text-muted-foreground">
                  <Trans context="Hypha bridge, the wallet an unknown amount came from">From <code className="select-all font-mono">{r.address}</code></Trans>
                </p>
                {r.note && <p className={HINT}>{r.note.error}</p>}
                {r.units > 0 && (
                  <form className="space-y-3" onSubmit={(e) => {
                    e.preventDefault();
                    void press(`assign:${r.id}`, () => fetch(`${API_BASE}/admin/hypha/bridge/unclaimed/${encodeURIComponent(r.id)}/assign`, {
                      method: "POST",
                      headers: authHeaders(password, { "Content-Type": "application/json" }),
                      body: JSON.stringify({ userId: who[r.id], reason: (why[r.id] ?? "").trim() }),
                    }), t({ message: `Given to ${person}`, context: "Hypha bridge, toast after saying whose tokens they are" }));
                  }}>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label htmlFor={`assign-who-${r.id}`} className={LABEL}><Trans context="Hypha bridge, label of the picker for whose tokens these are">Whose are they?</Trans></label>
                        <select id={`assign-who-${r.id}`} value={who[r.id] ?? ""} onChange={(e) => setWho({ ...who, [r.id]: e.target.value })} className={`${FIELD} mt-1`}>
                          <option value="">{t({ message: "Choose a person", context: "Hypha bridge, empty choice in the person picker" })}</option>
                          {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.handle ? ` (@${p.handle})` : ""}</option>)}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <label htmlFor={`assign-why-${r.id}`} className={LABEL}><Trans context="Hypha bridge, label of the reason box for whose tokens these are">How do you know?</Trans></label>
                        <MicInput id={`assign-why-${r.id}`} value={why[r.id] ?? ""} onChange={(e) => setWhy({ ...why, [r.id]: e.target.value })} className={`${FIELD} mt-1`} />
                      </div>
                    </div>
                    <button type="submit" disabled={!who[r.id] || !(why[r.id] ?? "").trim() || busy === `assign:${r.id}`} className={BTN_PRIMARY}>
                      <Trans context="Hypha bridge, button that gives tokens to the person they belong to">Put them in their balance</Trans>
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
