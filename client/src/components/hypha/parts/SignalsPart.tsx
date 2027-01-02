/** SIGNALS, in the Hypha module's setup: what the village tells its space's board, and whether it arrives. */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { SIGNAL_DIAL, SIGNAL_KINDS, type AdminSignals, type SignalKind, type SignalView } from "@shared/hyphaSignals";
import { API_BASE, authHeaders, sendJson } from "@/components/admin/adminApi";
import { BTN_SECONDARY, HINT, LINK, LINK_DOOR, QUIET, TICK } from "@/components/journey/look";
import { authToken } from "@/lib/gameApi";
import { ask } from "../bridgeApi";

const KIND: Record<SignalKind, MessageDescriptor> = {
  decision: msg({ message: "A decision passed", context: "Hypha signals, a kind the village may post" }),
  season: msg({ message: "A season opened", context: "Hypha signals, a kind the village may post" }),
  moon: msg({ message: "A moon closed", context: "Hypha signals, a kind the village may post" }),
  quest: msg({ message: "A quest opened", context: "Hypha signals, a kind the village may post" }),
};
const STATE: Record<SignalView["state"], MessageDescriptor> = {
  waiting: msg({ message: "Waiting to go", context: "Hypha signals, how one stands" }),
  sent: msg({ message: "On Hypha", context: "Hypha signals, how one stands" }),
  gave_up: msg({ message: "Did not go", context: "Hypha signals, how one stands" }),
};
/** What went wrong, from the code the server keeps. */
const wrong = (code: string): MessageDescriptor =>
  /^status:40[13]$/.test(code) ? msg({ message: "Hypha refused the key. Ask them for a new one.", context: "Hypha signals, why one did not go" })
    : code === "status:404" ? msg({ message: "Hypha knows no space by that name.", context: "Hypha signals, why one did not go" })
      : /^status:4/.test(code) ? msg({ message: "Hypha would not take it.", context: "Hypha signals, why one did not go" })
        : msg({ message: "Hypha did not answer. It is tried again by itself.", context: "Hypha signals, why one did not go" });

const password = () => authToken() ?? "";

export default function SignalsPart() {
  const { t, i18n } = useLingui();
  const [view, setView] = useState<AdminSignals | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const got = await ask<AdminSignals>(fetch(`${API_BASE}/admin/hypha/signals`, { headers: authHeaders(password()) }));
    setFailed(!got.ok);
    if (got.ok) setView(got.body);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const press = async (request: Promise<Response>, landed: string) => {
    setBusy(true);
    const got = await ask(request);
    if (got.ok) toast.success(landed);
    else toast.error(got.reason);
    await load();
    setBusy(false);
  };

  if (!view) {
    return (
      <p className={HINT}>
        {failed ? <Trans context="Hypha signals, when the page would not load">The signals didn't load.</Trans> : <Trans context="Hypha signals, while the page loads">Loading the signals…</Trans>}{" "}
        {failed && <button type="button" onClick={() => void load()} className={LINK_DOOR}><Trans context="Hypha signals, button">Try again</Trans></button>}
      </p>
    );
  }
  const { space } = view;

  return (
    <section aria-labelledby="hypha-signals" className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h3 id="hypha-signals" className="font-semibold text-foreground"><Trans context="Hypha signals, h3">Signals</Trans></h3>
        <p className={`${HINT} mt-1`}>
          <Trans context="Hypha signals, what they are">Short notes on your space's Signals board, which anybody may be able to read. A note never holds a member's name or an amount. Nothing from before you switch a kind on is sent.</Trans>{" "}
          <Trans context="Hypha signals, when a decision is named">A decision is named only while visitors can read decisions here.</Trans>
        </p>
        <ul className={`${HINT} mt-2 list-disc space-y-1 pl-5`}>
          {!view.on && <li><Trans context="Hypha signals, while it is off">This is off, so nothing is posted.</Trans></li>}
          <li>{space
            ? t({ message: `Your space: ${space}`, context: "Hypha signals, the space they go to" })
            : t({ message: "Set your Hypha address first. It has to be a space on hypha.earth.", context: "Hypha signals, when no space is known" })}</li>
          <li>{view.hasKey
            ? t({ message: "The space's key is set.", context: "Hypha signals, the key" })
            : <Trans context="Hypha signals, when the key is missing">Hypha gives your space a key. Save it under <a href="/admin?tab=integrations" className={LINK}>Integrations</a>.</Trans>}</li>
        </ul>
      </div>

      <fieldset disabled={busy} className="space-y-1">
        <legend className="text-sm font-semibold text-foreground"><Trans context="Hypha signals, heading over the kinds">What to post</Trans></legend>
        {SIGNAL_KINDS.map((kind) => (
          <label key={kind} className="flex min-h-11 items-center gap-3 text-sm text-foreground">
            <input type="checkbox" className={TICK} checked={view.kinds[kind]}
              onChange={(e) => void press(sendJson(`${API_BASE}/admin/variables/${encodeURIComponent(SIGNAL_DIAL[kind])}`, password(), { value: String(e.target.checked) }), t({ message: "Saved", context: "Hypha signals, toast after choosing what to post" }))} />
            {i18n._(KIND[kind])}
          </label>
        ))}
      </fieldset>

      {view.signals.length > 0 && (
        <ul className="space-y-2">
          {view.signals.map((s) => (
            <li key={s.id} className={`${QUIET} flex flex-wrap items-center justify-between gap-2 text-sm`}>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {s.url ? <a href={s.url} target="_blank" rel="noreferrer" className={LINK}>{s.title}</a> : s.title}
                <span className={`block ${s.state === "gave_up" ? "text-destructive" : "text-muted-foreground"}`}>{i18n._(STATE[s.state])}{s.lastError ? `. ${i18n._(wrong(s.lastError))}` : ""}</span>
              </span>
              {s.state === "gave_up" && (
                <button type="button" disabled={busy} className={BTN_SECONDARY}
                  onClick={() => void press(sendJson(`${API_BASE}/admin/hypha/signals/${encodeURIComponent(s.id)}/again`, password(), {}, "POST"), t({ message: "It goes again within five minutes", context: "Hypha signals, toast after asking to try again" }))}>
                  <Trans context="Hypha signals, button that sends one again">Try again</Trans>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
