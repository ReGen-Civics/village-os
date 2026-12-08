/**
 * Village Network (S67): what we share with the network, and what the
 * network shares with us.
 *
 * Federation, worn lightly: the page reads one payload — this village's own
 * published needs/offers plus the cached items of every peer village — and
 * renders them side by side. Admins additionally publish, close, and manage
 * the peer list right here, because a separate admin screen for four
 * actions would be ceremony.
 *
 * Nothing on this page is a person. Items are village-level; the optional
 * contact is an address the publishing admin chose to attach. The people
 * directory Rye wants later arrives as a new item type with per-member
 * consent rows — not by loosening this page.
 */
import { gardenGate } from "@/lib/gardenGate";
import Layout from "@/components/Layout";
import LoadFailed from "@/components/LoadFailed";
import ModuleGate from "@/components/modules/ModuleGate";
import { useCallback, useEffect, useState } from "react";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/lib/adminAccess";
import { authToken } from "@/lib/gameApi";
import { Globe2, HandHeart, HelpingHand, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { ExampleChip, ExamplesBanner, forgetExamplesCache } from "@/components/ExamplesBanner";
import { failureWords } from "@/lib/failureWords";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};

// A peer's stored status stays English (the server's key); the list shows its words.
const PEER_STATUS_WORD: Record<string, MessageDescriptor> = {
  active: msg({ message: "active", context: "network, the list of peer villages, status of a peer that is syncing" }),
  paused: msg({ message: "paused", context: "network, the list of peer villages, status of a peer whose sync is paused" }),
};
const peerStatusWord = (status: string): string => (PEER_STATUS_WORD[status] ? i18n._(PEER_STATUS_WORD[status]) : status);

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function TypeBadge({ type }: { type: string }) {
  const { t } = useLingui();
  const need = type === "need";
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide rounded-full border px-2 py-0.5 ${
      need ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"
    }`}>
      {need ? <HelpingHand className="w-3 h-3" /> : <HandHeart className="w-3 h-3" />}
      {need ? t({ message: "Need", context: "network, badge on a shared item that asks for something" }) : t({ message: "Offer", context: "network, badge on a shared item that gives something" })}
    </span>
  );
}

function Network() {
  const { t } = useLingui();
  const modules = useModules();
  const networkModule = useModule("network");
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  // A failed read is said as one (whole-app QA, 25 Nov 2026): it used to leave this page empty, blank or loading.
  const [loadFailed, setLoadFailed] = useState(false);
  const [peers, setPeers] = useState<any[]>([]);
  const [form, setForm] = useState({ type: "need", title: "", detail: "", contact: "" });
  const [peerUrl, setPeerUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  // What the last sync actually did. The button reported nothing either way,
  // and on a network holding only the example village it reaches no one at
  // all (the sweep skips example rows on purpose), so pressing it looked
  // broken rather than finished.
  const [syncNote, setSyncNote] = useState("");

  const load = useCallback(() => {
    fetch("/api/network", { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { setData(d); setLoadFailed(false); })
      .catch(() => setLoadFailed(true));
  }, []);
  const loadPeers = useCallback(() => {
    fetch("/api/admin/network/peers", { headers: headers() })
      .then((r) => (r.ok ? r.json() : { peers: [] }))
      .then((d) => setPeers(d.peers ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (networkModule) {
      load();
      if (hasAdminAccess(user)) loadPeers();
    }
  }, [networkModule?.id, user?.id]);

  if (modules.loaded && !networkModule) return <ModuleGate moduleId="network" name="Village Network" />;

  const call = (route: string, opts: RequestInit, key: string) => {
    setBusy(key);
    setError("");
    return fetch(route, { headers: headers(), ...opts })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.message ?? d.error ?? t({ message: "That did not go through", context: "network, error when an action does not go through" }));
        return d;
      })
      .catch((e) => { setError(failureWords(e)); return null; })
      .finally(() => setBusy(""));
  };

  const publish = async () => {
    const d = await call("/api/admin/network/share", { method: "POST", body: JSON.stringify(form) }, "publish");
    if (d) { setForm({ type: "need", title: "", detail: "", contact: "" }); forgetExamplesCache("network"); load(); }
  };
  const addPeerUrl = async () => {
    const d = await call("/api/admin/network/peers", { method: "POST", body: JSON.stringify({ baseUrl: peerUrl }) }, "peer");
    if (d) { setPeerUrl(""); loadPeers(); setTimeout(load, 2500); }
  };

  const canManage = !!data?.canManage;

  return (
    <Layout>
      <section className="py-12 bg-gradient-to-b from-teal-deep/5 to-background">
        <div className="container text-center">
          <h1 className="font-display text-4xl font-bold text-foreground mb-3"><Trans context="Network, h1">Village Network</Trans></h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            <Trans context="Network, p">Villages running this platform can hear each other: what one needs,
            another may have. Each village chooses whom it listens to.
          </Trans></p>
          <ExamplesBanner moduleId="network" noun="need or offer" />
        </div>
      </section>

      <section className="py-8 bg-background">
        <div className="container max-w-3xl space-y-6">
          {error && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2.5">{error}</p>}

          {/* ── What we share ── */}
          <div className="bg-card border border-border rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <Globe2 className="w-4 h-4 text-teal-deep" />
              <p className="font-semibold text-foreground text-sm">
                {data?.village
                  ? <Trans context="Network, p">What {data.village} shares with the network</Trans>
                  : <Trans context="Network, p">What this village shares with the network</Trans>}</p>
            </div>
            {loadFailed && !data && <LoadFailed onRetry={load} />}
            {data && (data.mine ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground"><Trans context="Network, p">Nothing published yet.</Trans></p>
            )}
            <div className="space-y-2.5">
              {(data?.mine ?? []).map((m: any) => (
                <div key={m.id} className={`border border-border rounded-lg px-4 py-3 ${m.status === "closed" ? "opacity-50" : ""}`}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <TypeBadge type={m.type} />
                    <p className="text-sm font-medium text-foreground">{m.title}</p>
                    {/* Publishing a real share retires the module's examples,
                        so the two can only overlap for as long as retirement
                        takes. The row carries the flag anyway (SELECT s.*):
                        the banner above is dropped optimistically, and this is
                        what still tells the truth in that window. */}
                    {!!m.is_example && <ExampleChip />}
                    {m.status === "closed" && <span className="text-[10px] text-muted-foreground uppercase"><Trans context="Network, span">closed</Trans></span>}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{m.detail}</p>
                  <div className="flex items-center gap-3 mt-1.5 text-[11px] text-muted-foreground">
                    <span>{day(m.created_at)}</span>
                    {m.contact && <span><Trans context="Network, span">reach us: {m.contact}</Trans></span>}
                    {canManage && !m.is_example && (
                      <button
                        onClick={async () => {
                          const d = await call(`/api/admin/network/share/${m.id}`, { method: "PUT", body: JSON.stringify({ status: m.status === "open" ? "closed" : "open" }) }, m.id);
                          if (d) load();
                        }}
                        className="text-teal-deep font-medium hover:underline"
                      >
                        {m.status === "open" ? t({ message: "Close", context: "network, button that closes a shared item" }) : t({ message: "Reopen", context: "network, button that reopens a shared item" })}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {canManage && (
              <div className="border-t border-border mt-4 pt-4 space-y-2">
                <p className="text-xs font-medium text-muted-foreground"><Trans context="Network, p">Publish to the network (visible to every peer village)</Trans></p>
                <div className="flex gap-2">
                  {(data?.types ?? ["need", "offer"]).map((t: string) => (
                    <button key={t} onClick={() => setForm({ ...form, type: t })}
                      className={`text-xs rounded-lg border px-3 py-1.5 font-medium capitalize ${form.type === t ? "border-teal-deep bg-teal-deep/5 text-teal-deep" : "border-border text-muted-foreground"}`}>
                      {t}
                    </button>
                  ))}
                </div>
                <MicInput value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={form.type === "need" ? t({ message: "We're looking for…", context: "Network, placeholder" }) : t({ message: "We can offer…", context: "Network, placeholder" })}
                  className="w-full text-sm border border-border rounded-lg px-3 py-2" />
                <GrowingTextField value={form.detail} onChange={(e) => setForm({ ...form, detail: e.target.value })} rows={3}
                  placeholder={t({ message: "Enough detail for another village to act on.", context: "Network, placeholder" })}
                  className="w-full text-sm border border-border rounded-lg px-3 py-2" />
                <MicInput value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })}
                  placeholder={t({ message: "How the network reaches your village about this (a shared inbox, not a personal one)", context: "Network, placeholder" })}
                  className="w-full text-sm border border-border rounded-lg px-3 py-2" />
                <button onClick={publish} disabled={busy === "publish" || form.title.trim().length < 4 || form.detail.trim().length < 10}
                  className="inline-flex items-center gap-1.5 text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40">
                  {busy === "publish" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} <Trans context="network, button that publishes a shared item">Publish</Trans>
                </button>
              </div>
            )}
          </div>

          {/* ── What peers share ── */}
          <div className="bg-card border border-border rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <p className="font-semibold text-foreground text-sm"><Trans context="Network, p">From other villages</Trans></p>
              {canManage && (
                <button
                  onClick={async () => {
                    setSyncNote("");
                    const d = await call("/api/admin/network/sync", { method: "POST" }, "sync");
                    if (!d) return;
                    const heard = Number(d.synced ?? 0);
                    const quiet = Number(d.failed ?? 0);
                    setSyncNote(
                      heard === 0 && quiet === 0
                        ? t({ message: "Nothing to reach. Every village listed here is an example, so there is no address to call.", context: "network, note after listening to every village when none could be reached" })
                        : quiet > 0
                          ? t({ message: `Heard from ${heard} village(s), ${quiet} did not answer.`, context: "network, note after listening to every village, some did not answer" })
                          : t({ message: `Heard from ${heard} village(s).`, context: "network, note after listening to every village" }),
                    );
                    load();
                  }}
                  disabled={busy === "sync"}
                  className="inline-flex items-center gap-1.5 text-xs text-teal-deep font-medium"
                >
                  <Trans context="Network, button"><RefreshCw className={`w-3.5 h-3.5 ${busy === "sync" ? "animate-spin" : ""}`} /> Sync now
                </Trans></button>
              )}
            </div>
            {syncNote && (
              <p role="status" className="text-xs text-teal-deep bg-teal-deep/10 rounded-lg px-3 py-2 mb-3">{syncNote}</p>
            )}
            {(data?.peers ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground">
                <Trans context="Network, p">Not listening to any villages yet{canManage ? ". Add one below." : "."}</Trans>
              </p>
            )}
            <div className="space-y-4">
              {(data?.peers ?? []).map((p: any) => (
                <div key={p.peerId}>
                  <p className="text-xs font-semibold text-foreground mb-1.5">
                    {p.village}
                    {/* Adding a real peer is not a retirement trigger, so a
                        fictional village and a real one can sit in this list
                        together under one banner calling everything on the
                        page an example. The row says which is which. */}
                    {p.isExample && <ExampleChip className="ml-1.5 align-middle" />}
                    <span className="text-muted-foreground font-normal">
                      {p.version ? ` · ${p.version}` : ""}
                      {" "}· {p.lastSyncAt ? t({ message: `heard ${day(p.lastSyncAt)}`, context: "network, a peer village row, when it was last heard from" }) : t({ message: "not heard yet", context: "network, a peer village row, never heard from" })}
                      {p.status === "paused" && <> · {t({ message: "paused", context: "network, a peer village row, its sharing is paused" })}</>}
                    </span>
                  </p>
                  {p.lastError && canManage && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 rounded px-2 py-1 mb-1.5">{p.lastError}</p>
                  )}
                  {(p.items ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground"><Trans context="Network, p">Nothing shared right now.</Trans></p>
                  ) : (
                    <div className="space-y-2">
                      {p.items.map((it: any) => (
                        <div key={it.id} className="border border-border rounded-lg px-4 py-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <TypeBadge type={it.type} />
                            <p className="text-sm font-medium text-foreground">{it.title}</p>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{it.detail}</p>
                          <p className="text-[11px] text-muted-foreground mt-1.5">
                            {day(it.createdAt)}{it.contact && <> · {t({ message: `reach them: ${it.contact}`, context: "network, a shared item, how to reach the person who posted it" })}</>}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {canManage && (
              <div className="border-t border-border mt-4 pt-4 space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  <Trans context="Network, p">Listen to a village (its address, the handshake does the rest)
                </Trans></p>
                <div className="flex gap-2 flex-wrap">
                  <input inputMode="url" value={peerUrl} onChange={(e) => setPeerUrl(e.target.value)}
                    placeholder={t({ message: "https://their-village.example", context: "Network, placeholder" })}
                    className="flex-1 min-w-[220px] text-sm border border-border rounded-lg px-3 py-2" />
                  <button onClick={addPeerUrl} disabled={busy === "peer" || !peerUrl.trim()}
                    className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40">
                    {busy === "peer" ? t({ message: "Shaking hands…", context: "network, add a village button while working" }) : t({ message: "Add", context: "network, add a village button" })}
                  </button>
                </div>
                {peers.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {peers.map((p: any) => (
                      <p key={p.id} className="text-[11px] text-muted-foreground flex items-center gap-2">
                        {p.name} · {p.base_url} · {peerStatusWord(p.status)}
                        {p.status === "paused" && (
                          <button
                            onClick={async () => { const d = await call(`/api/admin/network/peers/${p.id}/resume`, { method: "POST" }, p.id); if (d) { loadPeers(); load(); } }}
                            className="text-teal-deep font-medium hover:underline"
                          >
                            <Trans context="Network, button">accept & resume
                          </Trans></button>
                        )}
                        <button
                          onClick={async () => {
                            if (!window.confirm(t({ message: `Stop listening to ${p.name}? Their shared items disappear from this page.`, context: "network, confirm before removing a village that is listened to" }))) return;
                            const d = await call(`/api/admin/network/peers/${p.id}`, { method: "DELETE" }, p.id);
                            if (d) { loadPeers(); load(); }
                          }}
                          className="text-red-500 hover:text-red-700"
                          aria-label={t({ message: `Remove ${p.name}`, context: "network, remove-a-village button accessible name" })}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </Layout>
  );
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(Network);
