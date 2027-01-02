/**
 * Whose wallet is whose. A wrong address sends a person's tokens to a stranger, so it is typed twice. This fills an
 * empty place only: whoever has a wallet changes it or stops using it on their own profile. A link that was wrong is
 * taken away by another steward, as long as nothing has crossed through it.
 */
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
        <Trans context="Hypha bridge, how to link a person's wallet">Ask the person to show you the address in their own Hypha profile. Tokens sent to a wrong address cannot be called back.</Trans>{" "}
        <Trans context="Hypha bridge, what happens after linking a person's wallet">They are told at once, and from then on only they can change it. Nothing goes to it by itself until they say on their profile that it is theirs.</Trans>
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
        {has && <p className={HINT}>{t({ message: `${personName} already has a wallet, and only they can change it. They do that on their own profile, and you confirm it under People.`, context: "Hypha bridge, when a person already has a wallet" })}</p>}
        <button type="submit" disabled={has || !userId || !first || first !== second || busy === "wallet"} className={BTN_PRIMARY}>
          <Trans context="Hypha bridge, button that links a wallet">Link this wallet</Trans>
        </button>
      </form>

      {wallets.length > 0 && (
        <ul className="mt-4 space-y-2">
          {wallets.map((w) => {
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
                {w.active && !w.spoken && <span className={CHIP_SOFT}><Trans context="Hypha bridge, a wallet its member has not confirmed">They have not said it is theirs</Trans></span>}
                {w.proof !== "hypha-signin" && <WrongLink address={w.address} name={w.name} password={password} press={press} busy={busy} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The way out of a wrong link. The server says whether it is still open: not once anything has crossed through it. */
function WrongLink({ address, name, password, press, busy }: { address: string; name: string; password: string; press: Press; busy: string }) {
  const { t } = useLingui();
  const key = `free:${address}`;
  return (
    <details className="basis-full">
      <summary className="min-h-11 cursor-pointer py-2.5 text-sm text-muted-foreground"><Trans context="Hypha bridge, fold over taking a wrong wallet link away">This link is wrong</Trans></summary>
      <div className="space-y-3">
        <p className={HINT}><Trans context="Hypha bridge, what taking a wrong wallet link away does">The link goes and the address is free again. Another steward than the one who linked it does this, and only while nothing has crossed through this wallet. The person is told.</Trans></p>
        <button type="button" disabled={busy === key} className={BTN_SECONDARY}
          onClick={() => void press(key, () => fetch(`${API_BASE}/admin/hypha/bridge/wallets/free`, {
            method: "POST",
            headers: authHeaders(password, { "Content-Type": "application/json" }),
            body: JSON.stringify({ address }),
          }), t({ message: `${name} no longer has that wallet`, context: "Hypha bridge, toast after taking a wrong wallet link away" }))}>
          <Trans context="Hypha bridge, button that takes a wrong wallet link away">Take the link away</Trans>
        </button>
      </div>
    </details>
  );
}
