/** Tokens that came home and that the village could not give to anybody by itself. A person says whose they are, or that they are nobody's, and why. */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { AdminBridge } from "@shared/hyphaBridge";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { formatTokenAmount } from "@/lib/tokenAmount";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT, LABEL, TILE } from "@/components/journey/look";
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
            const short = data.links.find((l) => l.slug === r.token)?.short ?? null;
            const asked = r.asked ?? null;
            const nobodys = !!asked && asked.userId === null;
            // What another steward said is where the second one starts from. They may still choose somebody else.
            const chosen = who[r.id] ?? (asked && !asked.mine ? asked.userId ?? "" : "");
            const agrees = !!asked && !asked.mine && !nobodys && chosen === asked.userId;
            const { by: steward = "", person: owner = "", why: because = "" } = asked ?? {};
            const person = people.find((p) => p.id === chosen)?.name ?? (agrees ? owner : "");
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
                {asked && (
                  <p className="text-sm text-foreground [overflow-wrap:anywhere]">
                    {nobodys
                      ? asked.mine
                        ? t({ message: "You said these are nobody's. Another steward has to agree.", context: "Hypha bridge, what this steward already said about an arrival" })
                        : t({ message: `${steward} says these are nobody's: ${because}`, context: "Hypha bridge, what another steward said about an arrival, and why" })
                      : asked.mine
                      ? t({ message: `You said these belong to ${owner}. Another steward has to agree.`, context: "Hypha bridge, what this steward already said about an arrival" })
                      : t({ message: `${steward} says these belong to ${owner}: ${because}`, context: "Hypha bridge, what another steward said about an arrival, and why" })}
                  </p>
                )}
                {r.takesTwo && !asked && (
                  <p className={HINT}><Trans context="Hypha bridge, an arrival too large for one steward">This is more than one steward may give alone, so a second one has to agree.</Trans></p>
                )}
                {short && (
                  <p role="note" className="rounded-lg border border-destructive/60 bg-destructive/10 px-4 py-3 text-sm text-foreground">
                    {t({ message: `What waits here is ${short} ${name} more than the treasury stands behind, so nothing can be given out yet. If this one was made by mistake, or was sent back on Hypha, close it. No more than the missing amount is closed.`, context: "Hypha bridge, over an arrival while more waits than is covered" })}
                  </p>
                )}
                {(r.units > 0 || short) && (
                  <form className="space-y-3" onSubmit={(e) => {
                    e.preventDefault();
                    void press(`assign:${r.id}`, () => fetch(`${API_BASE}/admin/hypha/bridge/unclaimed/${encodeURIComponent(r.id)}/assign`, {
                      method: "POST",
                      headers: authHeaders(password, { "Content-Type": "application/json" }),
                      body: JSON.stringify({ userId: chosen, reason: (why[r.id] ?? "").trim() }),
                    }), (body) => body?.waits
                      ? t({ message: "Written down. Another steward has to agree", context: "Hypha bridge, toast after the first of two stewards said whose tokens they are" })
                      : t({ message: `Given to ${person}`, context: "Hypha bridge, toast after saying whose tokens they are" }));
                  }}>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label htmlFor={`assign-who-${r.id}`} className={LABEL}><Trans context="Hypha bridge, label of the picker for whose tokens these are">Whose are they?</Trans></label>
                        <select id={`assign-who-${r.id}`} value={chosen} onChange={(e) => setWho({ ...who, [r.id]: e.target.value })} className={`${FIELD} mt-1`}>
                          <option value="">{t({ message: "Choose a person", context: "Hypha bridge, empty choice in the person picker" })}</option>
                          {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.handle ? ` (@${p.handle})` : ""}</option>)}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <label htmlFor={`assign-why-${r.id}`} className={LABEL}><Trans context="Hypha bridge, label of the reason box for whose tokens these are">How do you know?</Trans></label>
                        <MicInput id={`assign-why-${r.id}`} value={why[r.id] ?? ""} onChange={(e) => setWhy({ ...why, [r.id]: e.target.value })} className={`${FIELD} mt-1`} />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={!!short || !chosen || !(why[r.id] ?? "").trim() || busy === `assign:${r.id}`} className={short ? BTN_SECONDARY : BTN_PRIMARY}>
                      {agrees
                        ? t({ message: "Agree, and put them in their balance", context: "Hypha bridge, button of the second steward who agrees whose tokens they are" })
                        : t({ message: "Put them in their balance", context: "Hypha bridge, button that gives tokens to the person they belong to" })}
                    </button>
                    {short && (
                      <button type="button" disabled={(why[r.id] ?? "").trim().length < 3 || busy === `shut:${r.id}`} className={BTN_PRIMARY}
                        onClick={() => void press(`shut:${r.id}`, () => fetch(`${API_BASE}/admin/hypha/bridge/unclaimed/${encodeURIComponent(r.id)}/close`, {
                          method: "POST",
                          headers: authHeaders(password, { "Content-Type": "application/json" }),
                          body: JSON.stringify({ reason: (why[r.id] ?? "").trim() }),
                        }), (body) => body?.waits
                          ? t({ message: "Written down. Another steward has to agree", context: "Hypha bridge, toast after the first of two stewards said whose tokens they are" })
                          : body?.rest
                            ? t({ message: "The missing part is closed. The rest still waits for somebody to say whose it is", context: "Hypha bridge, toast after closing part of an arrival" })
                            : t({ message: "Closed. Nobody was paid", context: "Hypha bridge, toast after closing an arrival" }))}>
                        {nobodys && !asked?.mine
                          ? t({ message: "Agree, and close it", context: "Hypha bridge, button of the second steward who agrees that an arrival is nobody's" })
                          : t({ message: "Close it: these are nobody's", context: "Hypha bridge, button that closes an arrival nobody is owed" })}
                      </button>
                    )}
                    </div>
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
