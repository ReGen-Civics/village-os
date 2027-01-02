/**
 * PEOPLE, from the steward's side: who asked for their Hypha account to be
 * linked, and whether the people in the space on the chain are the people
 * linked here. A wrong address sends a person's tokens to a stranger, so the
 * steward is asked to look at the person's own page on Hypha first.
 */
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { AdminBridge } from "@shared/hyphaBridge";
import { hyphaProfileUrl, type AdminLinkRequest, type AdminPeople, type PeopleReason } from "@shared/hyphaPeople";
import { API_BASE, authHeaders, sendJson } from "@/components/admin/adminApi";
import { authToken } from "@/lib/gameApi";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT, LABEL, LINK, LINK_DOOR } from "@/components/journey/look";
import { ask } from "../bridgeApi";
import CopyAddress from "../CopyAddress";
import type { BridgePerson, Press } from "../HyphaBridgePanel";

const BridgeWallets = lazy(() => import("../BridgeWallets"));

const WHY: Record<PeopleReason, MessageDescriptor> = {
  chosen: msg({ message: "Members can ask for their account to be linked, on their profile.", context: "Hypha people, why linking is open" }),
  tokens: msg({ message: "Open because tokens here can go to Hypha, and they need a wallet to go to.", context: "Hypha people, why linking is open" }),
  decisions: msg({ message: "Open because decisions reach Hypha, and a vote there needs a known voter.", context: "Hypha people, why linking is open" }),
};

const BOX = "rounded-xl border border-border/60 px-4 py-3 text-sm";

export default function PeoplePart() {
  const { t, i18n } = useLingui();
  const key = authToken() ?? "";
  const [data, setData] = useState<AdminPeople | null>(null);
  const [bridge, setBridge] = useState<AdminBridge | null>(null);
  const [people, setPeople] = useState<BridgePerson[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [direct, setDirect] = useState(false);

  const load = useCallback(async () => {
    const got = await ask<AdminPeople>(fetch(`${API_BASE}/admin/hypha/people`, { headers: authHeaders(key) }));
    const ok = got.ok && Array.isArray(got.body?.requests);
    if (ok) setData(got.body);
    setFailed(!ok);
  }, [key]);
  const loadDirect = useCallback(async () => {
    const [b, who] = await Promise.all([
      ask<AdminBridge>(fetch(`${API_BASE}/admin/hypha/bridge`, { headers: authHeaders(key) })),
      ask<BridgePerson[]>(fetch(`${API_BASE}/admin/players`, { headers: authHeaders(key) })),
    ]);
    if (b.ok && Array.isArray(b.body?.wallets)) setBridge(b.body);
    if (who.ok && Array.isArray(who.body)) setPeople(who.body);
  }, [key]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (direct) void loadDirect(); }, [direct, loadDirect]);

  const press: Press = async (what, request, landed) => {
    setBusy(what);
    const got = await ask<any>(request());
    setBusy("");
    if (got.ok) toast.success(typeof landed === "string" ? landed : landed(got.body));
    else toast.error(got.reason);
    await Promise.all([load(), direct ? loadDirect() : null]);
    return got;
  };

  if (!data) {
    return failed ? (
      <p className={HINT}><Trans context="Hypha people, when it would not load">The people list didn't load.</Trans>{" "}
        <button type="button" className={LINK_DOOR} onClick={() => void load()}><Trans context="Hypha people, button">Try again</Trans></button></p>
    ) : <p className={HINT}><Trans context="Hypha people, while it loads">Loading people…</Trans></p>;
  }

  const c = data.compared;
  return (
    <section aria-labelledby="hypha-people" className="space-y-6 rounded-xl border border-border bg-card p-5">
      <div>
        <h3 id="hypha-people" className="font-semibold text-foreground"><Trans context="Hypha people, h3">People</Trans></h3>
        <p className={`${HINT} mt-1`}>
          {!data.moduleOn
            ? t({ message: "The Hypha module is off, so nobody can ask. Members can still unlink their own account.", context: "Hypha people, while the module is off" })
            : data.because
              ? i18n._(WHY[data.because])
              : t({ message: "Members cannot ask yet. Turn on Members link their Hypha accounts in this module's settings, or link somebody yourself below.", context: "Hypha people, while this part is off" })}
        </p>
      </div>

      <div>
        <h4 className="font-semibold text-foreground"><Trans context="Hypha people, h4 over the asks that wait">Waiting for you</Trans></h4>
        {data.requests.length === 0 ? (
          <p className={`${HINT} mt-1`}><Trans context="Hypha people, when nobody asked">Nobody is waiting.</Trans></p>
        ) : (
          <>
            <p className={`${HINT} mt-1`}><Trans context="Hypha people, what to check first">Ask the person to show you the address on their own Hypha screen, and compare it with this one. Tokens sent to a wrong address cannot be called back.</Trans></p>
            <ul className="mt-3 space-y-3">{data.requests.map((r) => <Ask key={r.id} ask={r} busy={busy} press={press} auth={key} />)}</ul>
          </>
        )}
      </div>

      <div>
        <h4 className="font-semibold text-foreground"><Trans context="Hypha people, h4 over the comparison with the chain">Your space on Hypha</Trans></h4>
        {!c ? (
          <p className={`${HINT} mt-1`}>{data.spaceId
            ? t({ message: "Base did not answer just now, so we cannot say who is in the space.", context: "Hypha people, when the chain is silent" })
            : t({ message: "Save your space's number first. Then you see here who is in it.", context: "Hypha people, before a space is set" })}</p>
        ) : (
          <div className="mt-2 grid gap-4 lg:grid-cols-3">
            <Row label={t({ message: "In the space, and linked here", context: "Hypha people, a list" })} rows={c.both} />
            <Row label={t({ message: "On Hypha, not linked here", context: "Hypha people, a list" })} rows={c.onlyThere.map((x) => {
              const was = x.name;
              return { address: x.address, name: was ? t({ message: `${was}'s earlier wallet`, context: "Hypha people, a wallet a member stopped using" }) : "" };
            })} />
            <Row label={t({ message: "Linked here, not in the space", context: "Hypha people, a list" })} rows={c.onlyHere} />
          </div>
        )}
      </div>

      <div>
        <button type="button" aria-expanded={direct} className={BTN_SECONDARY} onClick={() => setDirect(!direct)}><Trans context="Hypha people, button that opens the steward's own form">Link somebody yourself</Trans></button>
        {direct && bridge && <div className="mt-4"><Suspense fallback={null}><BridgeWallets data={bridge} people={people} password={key} press={press} busy={busy} /></Suspense></div>}
      </div>

      <div>
        <h4 className="font-semibold text-foreground"><Trans context="Hypha people, h4 over the sign-in settings">Connect with Hypha</Trans></h4>
        <p className={`${HINT} mt-1`}>
          {data.signIn.ready
            ? t({ message: "Ready. Members see a button on their profile, and Hypha itself says which wallet is theirs.", context: "Hypha people, the sign-in is set up" })
            : t({ message: "With this, Hypha itself says which wallet is whose and no steward has to check. Ask Hypha to register this village as a public client and give them the address below. Then fill in the three Connect with Hypha settings on this module.", context: "Hypha people, how to set the sign-in up" })}
        </p>
        {data.signIn.redirectUri
          ? <div className="mt-3"><CopyAddress address={data.signIn.redirectUri} label={t({ message: "The address Hypha sends people back to", context: "Hypha people, label of the return address" })} /></div>
          : <p className={`${HINT} mt-2`}><Trans context="Hypha people, when the village has no address of its own">This village has no address of its own yet. Set FRONTEND_URL where it is hosted.</Trans></p>}
        {data.signIn.started && !data.signIn.ready && <p className="mt-2 text-sm text-foreground">{t({ message: "Still missing, or not an address we can use:", context: "Hypha people, before the list of settings" })} <code className="font-mono">{data.signIn.missing.join(", ")}</code></p>}
      </div>
    </section>
  );
}

function Row({ label, rows }: { label: string; rows: ReadonlyArray<{ address: string; name: string }> }) {
  return (
    <div className="min-w-0">
      <p className={LABEL}>{label} ({rows.length})</p>
      <ul className="mt-2 space-y-2">
        {rows.map((r) => (
          <li key={r.address} className={BOX}>
            {r.name && <span className="block font-medium text-foreground">{r.name}</span>}
            <code className="break-all font-mono text-xs text-muted-foreground">{r.address}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Ask({ ask: r, busy, press, auth }: { ask: AdminLinkRequest; busy: string; press: Press; auth: string }) {
  const { t } = useLingui();
  const [no, setNo] = useState(false);
  const [reason, setReason] = useState("");
  const name = r.name;
  const id = encodeURIComponent(r.id);
  return (
    <li className={`${BOX} space-y-3`}>
      <div>
        <p className="font-medium text-foreground">{name}</p>
        <code className="break-all font-mono text-foreground">{r.address}</code>
        {r.profileSlug && <p><a href={hyphaProfileUrl(r.profileSlug)} target="_blank" rel="noopener noreferrer" className={LINK}><Trans context="Hypha people, link to a person's page on Hypha">Their page on Hypha</Trans></a></p>}
      </div>
      {r.clash && <p role="note" className="text-destructive"><Trans context="Hypha people, when two people gave one address">Somebody else here has this address, or asked for it too. Find out whose it is before you confirm.</Trans></p>}
      {no ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void press(r.id, () => sendJson(`${API_BASE}/admin/hypha/people/asks/${id}/refuse`, auth, { reason }, "POST"), t({ message: `${name} was told why`, context: "Hypha people, toast after a refusal" })); }}>
          <label htmlFor={`no-${r.id}`} className={LABEL}><Trans context="Hypha people, label of the reason box">What should they put right?</Trans></label>
          {/* textbox-ok: one short line, read by the member */}
          <input id={`no-${r.id}`} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className={FIELD} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={reason.trim().length < 3 || !!busy} className={BTN_PRIMARY}><Trans context="Hypha people, button that refuses">Send it back</Trans></button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setNo(false)}><Trans context="Hypha people, button">Never mind</Trans></button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} className={BTN_PRIMARY} onClick={() => void press(r.id, () => sendJson(`${API_BASE}/admin/hypha/people/asks/${id}/confirm`, auth, { address: r.address }, "POST"), t({ message: `${name}'s account is linked`, context: "Hypha people, toast after confirming" }))}>
            <Trans context="Hypha people, button that confirms">I checked, it is theirs</Trans>
          </button>
          <button type="button" className={BTN_SECONDARY} onClick={() => setNo(true)}><Trans context="Hypha people, button that opens the reason box">Send it back</Trans></button>
        </div>
      )}
    </li>
  );
}
