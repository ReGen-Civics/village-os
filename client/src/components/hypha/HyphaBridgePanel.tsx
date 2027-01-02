/**
 * THE BRIDGE, FROM THE STEWARD'S SIDE, in the order the work is done: does
 * everything agree, which tokens cross, whose wallet is whose, the lists that go
 * to Hypha, and what came home that nobody here sent.
 *
 * Nothing here signs or publishes anything. A person publishes on Hypha and the
 * stewards vote there; this screen says what to choose, and whether the proposal
 * they are about to vote on is the list this village made.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { AdminBridge, BridgeMode, Said } from "@shared/hyphaBridge";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { BTN_SECONDARY, CHIP_SOFT, HINT, LINK_DOOR, NOTE } from "@/components/journey/look";
import { type Answer, ask } from "./bridgeApi";
import BridgeTokens from "./BridgeTokens";
import BridgeWallets from "./BridgeWallets";
import BridgeLists from "./BridgeLists";
import BridgeUnclaimed from "./BridgeUnclaimed";

/** A person the pickers may offer. */
export interface BridgePerson { id: string; name: string; handle?: string | null }
/** A village token the link form may offer. */
export interface BridgeVillageToken { slug: string; name: string; kind: string; decimals: number; governance: string; transferable?: boolean; isExample?: boolean; expiryPolicy?: string | null }

/** One press of a button on this screen: what it sends, and what it says when it landed. */
export type Press = (key: string, request: () => Promise<Response>, landed: string | ((body: any) => string)) => Promise<Answer<any>>;

const MODE: Record<BridgeMode, MessageDescriptor> = {
  off: msg({ message: "Off", context: "Hypha bridge, admin status line, the bridge's mode" }),
  shadow: msg({ message: "Shadow", context: "Hypha bridge, admin status line, the bridge's mode" }),
  live: msg({ message: "Live", context: "Hypha bridge, admin status line, the bridge's mode" }),
};
const MODE_MEANS: Record<BridgeMode, MessageDescriptor> = {
  off: msg({ message: "Nobody can move tokens to Hypha.", context: "Hypha bridge, what a mode means" }),
  shadow: msg({ message: "The bridge shows its work and moves nothing. Use it to try the steps.", context: "Hypha bridge, what a mode means" }),
  live: msg({ message: "Members can move the tokens you allow below.", context: "Hypha bridge, what a mode means" }),
};

/** Red beats grey: a stopped token is a fact, whatever the chain says just now. */
export function totals(data: AdminBridge): { tone: "good" | "bad" | "unknown" | "none"; token: string; reasons: readonly Said[] } {
  const live = data.links.filter((l) => l.state !== "pending");
  const bad = live.find((l) => l.state === "quarantined") ?? live.find((l) => l.agree === false);
  if (bad) return { tone: "bad", token: bad.name, reasons: bad.reasons };
  if (live.length === 0) return { tone: "none", token: "", reasons: [] };
  if (data.network.finalized === null || live.some((l) => l.agree === null)) return { tone: "unknown", token: "", reasons: [] };
  return { tone: "good", token: "", reasons: [] };
}

export default function HyphaBridgePanel({ password }: { password: string }) {
  const { t, i18n } = useLingui();
  const [data, setData] = useState<AdminBridge | null>(null);
  const [failed, setFailed] = useState("");
  const [people, setPeople] = useState<BridgePerson[]>([]);
  const [villageTokens, setVillageTokens] = useState<BridgeVillageToken[]>([]);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const got = await ask<AdminBridge>(fetch(`${API_BASE}/admin/hypha/bridge`, { headers: authHeaders(password) }));
    if (got.ok && Array.isArray(got.body?.links) && Array.isArray(got.body?.batches)) {
      setData(got.body);
      setFailed("");
    } else {
      setFailed(got.ok ? "unread" : got.reason);
    }
  }, [password]);

  useEffect(() => {
    void load();
    void (async () => {
      const [who, tokens] = await Promise.all([
        ask<BridgePerson[]>(fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) })),
        ask<{ tokens: BridgeVillageToken[] }>(fetch(`${API_BASE}/admin/tokens`, { headers: authHeaders(password) })),
      ]);
      setPeople(who.ok && Array.isArray(who.body) ? who.body : []);
      setVillageTokens(tokens.ok && Array.isArray(tokens.body?.tokens) ? tokens.body.tokens : []);
    })();
  }, [load, password]);

  const press: Press = async (key, request, landed) => {
    setBusy(key);
    const got = await ask<any>(request());
    setBusy("");
    if (got.ok) toast.success(typeof landed === "string" ? landed : landed(got.body));
    else toast.error(got.reason);
    await load();
    return got;
  };

  if (!data) {
    if (!failed) return <p className={HINT}><Trans context="Hypha bridge, admin panel while it loads">Loading the token bridge…</Trans></p>;
    return (
      <p className={HINT}>
        <Trans context="Hypha bridge, admin panel when it would not load">The token bridge didn't load.</Trans>{" "}
        <button type="button" onClick={() => void load()} className={LINK_DOOR}><Trans context="Hypha bridge, button">Try again</Trans></button>
      </p>
    );
  }

  const sum = totals(data);
  const badToken = sum.token;
  const block = data.network.finalized;

  return (
    <section aria-labelledby="hypha-bridge-admin" className="space-y-6 rounded-xl border border-border bg-card p-5">
      <div>
        <h3 id="hypha-bridge-admin" className="font-semibold text-foreground"><Trans context="Hypha bridge, h3 on the admin panel">Token bridge</Trans></h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className={CHIP_SOFT} data-testid="bridge-mode">
            {data.paused
              ? t({ message: "Paused", context: "Hypha bridge, admin status line, the bridge's mode" })
              : i18n._(MODE[data.mode])}
          </span>
          {sum.tone !== "none" && (
            <span
              data-testid="bridge-totals"
              data-tone={sum.tone}
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                sum.tone === "good" ? "border-open/40 bg-open/10 text-open"
                  : sum.tone === "bad" ? "border-destructive/60 bg-destructive/10 text-destructive"
                    : "border-border bg-muted text-muted-foreground"
              }`}
            >
              {sum.tone === "good"
                ? t({ message: "Totals agree", context: "Hypha bridge, admin status line" })
                : sum.tone === "bad"
                  ? t({ message: `Stopped: ${badToken}`, context: "Hypha bridge, admin status line, the token that stopped" })
                  : t({ message: "Base did not answer", context: "Hypha bridge, admin status line" })}
            </span>
          )}
          <button
            type="button"
            disabled={busy === "run"}
            onClick={() => void press("run", () => fetch(`${API_BASE}/admin/hypha/bridge/run`, {
              method: "POST", headers: authHeaders(password, { "Content-Type": "application/json" }), body: "{}",
            }), t({ message: "Read Base and checked every move", context: "Hypha bridge, toast after a check" }))}
            className={BTN_SECONDARY}
          >
            {busy === "run"
              ? t({ message: "Checking…", context: "Hypha bridge, check button while it works" })
              : t({ message: "Check now", context: "Hypha bridge, button that reads the chain now" })}
          </button>
        </div>
        {sum.reasons.length > 0 && <div role="alert" className="mt-2 space-y-1 text-sm [overflow-wrap:anywhere] text-destructive">{sum.reasons.map((r) => <p key={r.error}>{r.error}</p>)}</div>}
        {sum.tone === "unknown" && (
          <p className={`${HINT} mt-2`}><Trans context="Hypha bridge, what a silent chain means">Nothing changes until it does. Balances stay as they were.</Trans></p>
        )}
        <p className={`${HINT} mt-2`}>
          {data.paused
            ? t({ message: "New moves and new lists are stopped. Tokens can still come home.", context: "Hypha bridge, what paused means" })
            : i18n._(MODE_MEANS[data.mode])}{" "}
          <Trans context="Hypha bridge, where the mode is set">The mode and the pause are settings on this module.</Trans>
        </p>
        {!data.moduleOn && (
          <p className={`${HINT} mt-2`}><Trans context="Hypha bridge, admin notice while the module is off">The Hypha module is off, so no new move, list or link can start. Tokens can still come home.</Trans></p>
        )}
        {block !== null && (
          <p className="mt-2 text-xs text-muted-foreground">{t({ message: `Last settled block on the chain: ${block}`, context: "Hypha bridge, admin status line" })}</p>
        )}
      </div>

      <BridgeTokens data={data} villageTokens={villageTokens} password={password} press={press} busy={busy} />
      <BridgeWallets data={data} people={people} password={password} press={press} busy={busy} />
      <BridgeLists data={data} villageTokens={villageTokens} password={password} press={press} busy={busy} />
      <BridgeUnclaimed data={data} villageTokens={villageTokens} people={people} password={password} press={press} busy={busy} />

      <p className={NOTE}>
        <Trans context="Hypha bridge, who pays tokens out">New tokens made here are paid out by hand for now: mint rules cannot pay them yet.</Trans>
      </p>
    </section>
  );
}
