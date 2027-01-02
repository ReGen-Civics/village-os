/**
 * A MEMBER'S HYPHA ACCOUNT, on their profile: link one, see where an ask
 * stands, stop using it. Under it stands the bridge's own card, so what
 * somebody has on Hypha can come home from here, whether or not the village
 * opens its Wallet page.
 *
 * It draws nothing where linking is closed and this member has nothing linked.
 */
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { cleanAddress, type WalletProof } from "@shared/hyphaBridge";
import { HYPHA_APP, cleanProfileSlug, hyphaProfileUrl, type ConnectResult, type MyHypha } from "@shared/hyphaPeople";
import { authToken } from "@/lib/gameApi";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL, LINK } from "@/components/journey/look";
import { ask } from "./bridgeApi";

const HyphaBridgeCard = lazy(() => import("./HyphaBridgeCard"));

const PROOF: Record<WalletProof, MessageDescriptor> = {
  "steward-checked": msg({ message: "checked by a steward", context: "Hypha account, how it was linked" }),
  signed: msg({ message: "proven by your signature", context: "Hypha account, how it was linked" }),
  "hypha-signin": msg({ message: "confirmed by Hypha", context: "Hypha account, how it was linked" }),
};

/** How the sign-in ended, as the address says it. */
const ENDED: Record<ConnectResult, MessageDescriptor> = {
  linked: msg({ message: "Hypha confirmed it is you. Your account is linked.", context: "Hypha account, after a sign-in to Hypha" }),
  cancelled: msg({ message: "You said no on Hypha, so nothing was linked.", context: "Hypha account, after a sign-in to Hypha" }),
  expired: msg({ message: "That sign-in had run out, or began in another browser. Start again from here.", context: "Hypha account, after a sign-in to Hypha" }),
  "no-profile": msg({ message: "Your Hypha profile is not finished. Finish it on Hypha, then connect again.", context: "Hypha account, after a sign-in to Hypha" }),
  "no-wallet": msg({ message: "Your Hypha profile has no wallet yet. Open Hypha once while signed in, then connect again.", context: "Hypha account, after a sign-in to Hypha" }),
  "not-allowed": msg({ message: "Hypha does not let this account connect yet. Link it by its address instead.", context: "Hypha account, after a sign-in to Hypha" }),
  silent: msg({ message: "Hypha did not answer, so nothing was linked. Try again in a few minutes.", context: "Hypha account, after a sign-in to Hypha" }),
  "not-proven": msg({ message: "Hypha's answer did not check out, so nothing was linked. Tell a steward if it happens again.", context: "Hypha account, after a sign-in to Hypha" }),
  moving: msg({ message: "You have a move on its way to the wallet you have now. Wait for it, or cancel it, then connect again.", context: "Hypha account, after a sign-in to Hypha" }),
  another: msg({ message: "Hypha named another wallet than the one linked here, so nothing changed. If that wallet is yours too, unlink this one first, then connect again.", context: "Hypha account, after a sign-in to Hypha" }),
  taken: msg({ message: "That Hypha account or its wallet belongs to another member here. Ask a steward to look at it with you.", context: "Hypha account, after a sign-in to Hypha" }),
  closed: msg({ message: "Linking a Hypha account is closed in this village just now.", context: "Hypha account, after a sign-in to Hypha" }),
};

/** What the address says, once: the word goes from the address as it is read. */
function endedHere(): ConnectResult | null {
  const url = new URL(window.location.href);
  const said = url.searchParams.get("hypha");
  if (said === null) return null;
  url.searchParams.delete("hypha");
  window.history.replaceState(window.history.state, "", url);
  return Object.hasOwn(ENDED, said) ? (said as ConnectResult) : null;
}

const post = (path: string, body: object = {}) =>
  fetch(`/api/hypha/people/${path}`, { method: "POST", headers: { Authorization: `Bearer ${authToken() ?? ""}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function HyphaProfileCard() {
  const { t, i18n } = useLingui();
  const [mine, setMine] = useState<MyHypha | null>(null);
  const [ended] = useState(endedHere);
  const [said, setSaid] = useState<{ good: boolean; text: string } | null>(() => (ended ? { good: ended === "linked", text: i18n._(ENDED[ended]) } : null));
  const [busy, setBusy] = useState("");
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [address, setAddress] = useState("");
  const [profile, setProfile] = useState("");

  const load = useCallback(async () => {
    const got = await ask<MyHypha>(fetch("/api/hypha/people/me", { headers: { Authorization: `Bearer ${authToken() ?? ""}` } }));
    if (got.ok && typeof got.body?.open === "boolean") setMine(got.body);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const press = async (key: string, path: string, body: object, landed: string) => {
    setBusy(key);
    setSaid(null);
    const got = await ask<{ url?: string }>(post(path, body));
    if (got.ok && got.body?.url) {
      window.location.assign(got.body.url);
      return;
    }
    setBusy("");
    setSaid({ good: got.ok, text: got.ok ? landed : got.reason });
    if (got.ok) {
      setAsking(false);
      setLeaving(false);
      setAddress("");
      setProfile("");
    }
    await load();
  };

  const bridge = <Suspense fallback={null}><HyphaBridgeCard key={mine?.linked?.address ?? ""} /></Suspense>;
  if (!mine || (!mine.open && !mine.linked && !mine.request && !said)) return bridge;

  const clean = cleanAddress(address);
  const slugOk = profile.trim() === "" || cleanProfileSlug(profile) !== null;
  const waiting = mine.request?.state === "waiting" ? mine.request : null;
  const refused = mine.request?.state === "refused" ? mine.request.reason : null;
  const mayAsk = mine.open && !waiting && !mine.moving;

  return (
    <div className="space-y-4">
      <section aria-labelledby="hypha-account-title" className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div>
          <h2 id="hypha-account-title" className="font-display text-xl font-bold text-foreground"><Trans context="Hypha account, h2 on the profile">Your Hypha account</Trans></h2>
          <p className={`${HINT} mt-1`}><Trans context="Hypha account, what the card is for">Hypha is where this village's tokens and votes can live on a public chain. Linking your account tells the village which wallet there is yours.</Trans></p>
        </div>

        {said && <p role={said.good ? "status" : "alert"} className={`rounded-lg px-4 py-2.5 text-sm ${said.good ? "bg-notice/10 text-foreground" : "bg-destructive/10 text-destructive"}`}>{said.text}</p>}

        {mine.linked && (
          <div className="space-y-2">
            <p className={LABEL}><Trans context="Hypha account, label over the linked wallet">Your wallet there</Trans></p>
            <p className="text-sm text-foreground">
              <code className="break-all font-mono">{mine.linked.address}</code>{" "}
              <span className={CHIP_SOFT}>{i18n._(PROOF[mine.linked.proof])}</span>
            </p>
            {!mine.linked.spoken && (
              <div role="note" className="space-y-3 rounded-lg border border-notice/60 px-4 py-3">
                <p className="text-sm text-foreground"><Trans context="Hypha account, a wallet a steward linked">A steward linked this wallet for you. Is it yours? Until you say so, nothing goes to it by itself, and what comes home from it waits for a steward. If it is not yours, unlink it.</Trans></p>
                <button type="button" disabled={!!busy} className={BTN_PRIMARY} onClick={() => void press("mine", "mine", { address: mine.linked?.address }, t({ message: "Thank you. The village knows this wallet is yours.", context: "Hypha account, after saying a wallet is theirs" }))}>
                  <Trans context="Hypha account, button: this wallet is mine">Yes, this wallet is mine</Trans>
                </button>
              </div>
            )}
            {mine.linked.profileSlug && (
              <p className="text-sm"><a href={hyphaProfileUrl(mine.linked.profileSlug)} target="_blank" rel="noopener noreferrer" className={LINK}><Trans context="Hypha account, link to the member's page on Hypha">Your page on Hypha</Trans></a></p>
            )}
          </div>
        )}

        {waiting && (
          <div className="space-y-3">
            <p className="text-sm text-foreground"><Trans context="Hypha account, an ask that waits">A steward will look at this wallet and confirm it is yours.</Trans></p>
            <code className="block break-all font-mono text-sm text-muted-foreground">{waiting.address}</code>
            <button type="button" disabled={!!busy} className={BTN_SECONDARY} onClick={() => void press("back", "ask/take-back", {}, t({ message: "Taken back. Nothing is waiting.", context: "Hypha account, after taking an ask back" }))}>
              <Trans context="Hypha account, button">Take it back</Trans>
            </button>
          </div>
        )}
        {refused && !asking && (
          <p className="text-sm text-foreground">{t({ message: `A steward did not link it: ${refused}`, context: "Hypha account, a refusal with the steward's own words" })}</p>
        )}
        {mine.moving && <p className={HINT}><Trans context="Hypha account, while tokens are on their way">You have a move on its way, so this stays as it is until it arrives or you cancel it.</Trans></p>}

        {(mayAsk || (mine.linked && !mine.moving)) && !asking && !leaving && (
          <div className="flex flex-wrap gap-2">
            {mine.signIn && mayAsk && (
              <button type="button" disabled={!!busy} className={mine.linked ? BTN_SECONDARY : BTN_PRIMARY} onClick={() => void press("connect", "connect", {}, "")}>
                {busy === "connect" ? t({ message: "Opening Hypha…", context: "Hypha account, sign-in button while it works" }) : t({ message: "Connect with Hypha", context: "Hypha account, button that signs in to Hypha" })}
              </button>
            )}
            {mayAsk && (
              <button type="button" className={mine.signIn || mine.linked ? BTN_SECONDARY : BTN_PRIMARY} onClick={() => { setSaid(null); setAsking(true); }}>
                {mine.linked ? t({ message: "Use another wallet", context: "Hypha account, button that opens the form" }) : t({ message: "Link by wallet address", context: "Hypha account, button that opens the form" })}
              </button>
            )}
            {mine.linked && !mine.moving && (
              <button type="button" className={BTN_SECONDARY} onClick={() => { setSaid(null); setLeaving(true); }}><Trans context="Hypha account, button">Unlink</Trans></button>
            )}
          </div>
        )}

        {leaving && (
          <div className="space-y-3">
            <p className="text-sm text-foreground"><Trans context="Hypha account, before unlinking">Nothing new will go to that wallet. What is in it stays yours, and tokens you send home from it still reach you.</Trans></p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!!busy} className={BTN_PRIMARY} onClick={() => void press("unlink", "unlink", {}, t({ message: "Unlinked.", context: "Hypha account, after unlinking" }))}><Trans context="Hypha account, the press that unlinks">Yes, unlink it</Trans></button>
              <button type="button" className={BTN_SECONDARY} onClick={() => setLeaving(false)}><Trans context="Hypha account, button">Keep it</Trans></button>
            </div>
          </div>
        )}

        {asking && mayAsk && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (clean && slugOk) void press("ask", "ask", { address: clean, profile }, t({ message: "Sent. A steward will look at it.", context: "Hypha account, after asking" })); }}>
            <div>
              <label htmlFor="hypha-address" className={LABEL}><Trans context="Hypha account, label of the wallet box">Your Hypha wallet address</Trans></label>
              <p id="hypha-address-where" className={`${HINT} mt-1`}>
                <Trans context="Hypha account, where to find the address; Hypha is a link">Open <a href={HYPHA_APP} target="_blank" rel="noopener noreferrer" className={LINK}>Hypha</a> and sign in. Press your picture at the top, then the address that starts with 0x. It is copied.</Trans>
              </p>
              {/* textbox-ok: a wallet address, never spoken */}
              <input id="hypha-address" aria-describedby="hypha-address-where" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="off" spellCheck={false} className={`${FIELD} mt-2 font-mono text-sm`} />
              {address.trim() !== "" && !clean && <p className="mt-1 text-sm text-destructive"><Trans context="Hypha account, when an address cannot be one">An address is 0x and 40 letters and numbers.</Trans></p>}
            </div>
            <div>
              <label htmlFor="hypha-profile" className={LABEL}><Trans context="Hypha account, label of the profile box">The link to your page there, if you like</Trans></label>
              {/* textbox-ok: a web address, never spoken */}
              <input id="hypha-profile" value={profile} onChange={(e) => setProfile(e.target.value)} placeholder={hyphaProfileUrl("name")} autoComplete="off" spellCheck={false} className={`${FIELD} mt-1 text-sm`} />
              {!slugOk && <p className="mt-1 text-sm text-destructive"><Trans context="Hypha account, when a profile link is not one">That is not a Hypha profile link.</Trans></p>}
            </div>
            <p role="note" className="rounded-lg border border-border px-4 py-3 text-sm text-foreground">
              <Trans context="Hypha account, the notice before asking">Hypha is public. Anybody can see what a wallet holds and every move in and out of it, for good. Here, the stewards see that this wallet is yours, and no other member is told.</Trans>{" "}
              <Trans context="Hypha account, the notice before asking: what stays after leaving">If you leave the village, this address is deleted here. The village's ledger keeps its own lines, and somebody who holds them could still follow your past moves to the public ones on Hypha.</Trans>
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={!clean || !slugOk || !!busy} className={BTN_PRIMARY}><Trans context="Hypha account, button that asks">Ask a steward to link it</Trans></button>
              <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(false)}><Trans context="Hypha account, button">Not now</Trans></button>
            </div>
          </form>
        )}
      </section>
      {bridge}
    </div>
  );
}
