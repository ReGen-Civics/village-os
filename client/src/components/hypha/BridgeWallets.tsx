/** Whose wallet is whose. A wrong address sends a person's tokens to a stranger, so it is typed twice. */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { cleanAddress, type AdminBridge } from "@shared/hyphaBridge";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL } from "@/components/journey/look";
import type { BridgePerson, Press } from "./HyphaBridgePanel";

export default function BridgeWallets({ data, people, password, press, busy }: {
  data: AdminBridge; people: readonly BridgePerson[]; password: string; press: Press; busy: string;
}) {
  const { t } = useLingui();
  const [userId, setUserId] = useState("");
  const [address, setAddress] = useState("");
  const [again, setAgain] = useState("");
  const [retiring, setRetiring] = useState("");
  const first = cleanAddress(address);
  const second = cleanAddress(again);
  const differ = again.trim() !== "" && !!first && first !== second;
  const personName = people.find((p) => p.id === userId)?.name ?? "";
  const wallets = [...data.wallets].sort((a, b) => Number(b.active) - Number(a.active));
  const has = data.wallets.some((w) => w.userId === userId && w.active);

  const link = async () => {
    if (!first || first !== second || !userId) return;
    const got = await press("wallet", () => fetch(`${API_BASE}/admin/hypha/bridge/wallets`, {
      method: "POST",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ userId, address: first, confirmAddress: second }),
    }), t({ message: `${personName}'s wallet is linked`, context: "Hypha bridge, toast after linking a wallet" }));
    if (got.ok) { setUserId(""); setAddress(""); setAgain(""); }
  };

  return (
    <div>
      <h4 className="font-semibold text-foreground"><Trans context="Hypha bridge, h4 on the admin panel">2. People's wallets</Trans></h4>
      <p className={`${HINT} mt-1`}>
        <Trans context="Hypha bridge, how to link a person's wallet">Ask the person to show you the address in their own Hypha profile. Tokens sent to a wrong address cannot be called back.</Trans>
      </p>
      <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); void link(); }}>
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="min-w-0">
            <label htmlFor="bridge-wallet-person" className={LABEL}><Trans context="Hypha bridge, label of the person picker">Person</Trans></label>
            <select id="bridge-wallet-person" value={userId} onChange={(e) => setUserId(e.target.value)} className={`${FIELD} mt-1`}>
              <option value="">{t({ message: "Choose a person", context: "Hypha bridge, empty choice in the person picker" })}</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.handle ? ` (@${p.handle})` : ""}</option>)}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="bridge-wallet-address" className={LABEL}><Trans context="Hypha bridge, label of the wallet address box">Their wallet address</Trans></label>
            {/* textbox-ok: a wallet address, never spoken */}
            <input id="bridge-wallet-address" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="off" spellCheck={false} className={`${FIELD} mt-1 font-mono text-sm`} />
          </div>
          <div className="min-w-0">
            <label htmlFor="bridge-wallet-again" className={LABEL}><Trans context="Hypha bridge, label of the second wallet address box">The address again</Trans></label>
            {/* textbox-ok: a wallet address, never spoken */}
            <input id="bridge-wallet-again" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="off" spellCheck={false} aria-invalid={differ} className={`${FIELD} mt-1 font-mono text-sm`} />
          </div>
        </div>
        {address.trim() !== "" && !first && <p className="text-sm text-destructive"><Trans context="Hypha bridge, when an address cannot be one">An address is 0x and 40 letters and numbers.</Trans></p>}
        {differ && <p role="alert" className="text-sm text-destructive"><Trans context="Hypha bridge, when the two addresses differ">The two addresses are different. Check them against the person's screen.</Trans></p>}
        {has && <p className={HINT}>{t({ message: `${personName} already has a wallet. Linking this one takes its place, and tokens sent from the old one still come home to them.`, context: "Hypha bridge, when a person already has a wallet" })}</p>}
        <button type="submit" disabled={!userId || !first || first !== second || busy === "wallet"} className={BTN_PRIMARY}>
          <Trans context="Hypha bridge, button that links a wallet">Link this wallet</Trans>
        </button>
      </form>

      {wallets.length > 0 && (
        <ul className="mt-4 space-y-2">
          {wallets.map((w) => {
            const walletName = w.name;
            return (
              <li key={w.address} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border/60 px-4 py-3 text-sm">
                <span className="font-medium text-foreground">{w.name}</span>
                <code className="min-w-0 basis-full break-all sm:flex-1 sm:basis-0 font-mono text-muted-foreground">{w.address}</code>
                <span className={CHIP_SOFT}>
                  {!w.active
                    ? t({ message: "Retired", context: "Hypha bridge, a wallet no longer used" })
                    : w.proof === "signed"
                      ? t({ message: "Signed by them", context: "Hypha bridge, how a wallet was proven" })
                      : w.proof === "hypha-signin"
                      ? t({ message: "Confirmed by Hypha", context: "Hypha bridge, how a wallet was proven" })
                      : t({ message: "Checked by a steward", context: "Hypha bridge, how a wallet was proven" })}
                </span>
                {w.active && (retiring === w.userId ? (
                  <span className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy === `retire:${w.userId}`} className={BTN_SECONDARY}
                      onClick={async () => {
                        await press(`retire:${w.userId}`, () => fetch(`${API_BASE}/admin/hypha/bridge/wallets/${encodeURIComponent(w.userId)}/retire`, {
                          method: "POST", headers: authHeaders(password, { "Content-Type": "application/json" }), body: "{}",
                        }), t({ message: `${walletName}'s wallet is retired. Nothing new goes to it`, context: "Hypha bridge, toast after retiring a wallet" }));
                        setRetiring("");
                      }}>
                      {t({ message: `Yes, retire ${walletName}'s wallet`, context: "Hypha bridge, the second press that retires a wallet" })}
                    </button>
                    <button type="button" className={BTN_SECONDARY} onClick={() => setRetiring("")}><Trans context="Hypha bridge, keep a wallet after all">Keep it</Trans></button>
                  </span>
                ) : (
                  <button type="button" className={BTN_SECONDARY} onClick={() => setRetiring(w.userId)}
                    aria-label={t({ message: `Retire ${walletName}'s wallet`, context: "Hypha bridge, retire button, read aloud" })}>
                    <Trans context="Hypha bridge, button that retires a wallet">Retire</Trans>
                  </button>
                ))}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
