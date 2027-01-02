/**
 * AUTOMATIC DELIVERY, in the Hypha module's setup: the village's key, its own
 * contract for each token, every check read from Base, and what was sent.
 *
 * The setting itself is drawn above this by the module's page. The server keeps
 * it at People until a token here has passed every check and somebody has typed
 * that they know nobody outside has reviewed the contract.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { CHECK_ORDER, NO_REVIEW_WORDS, type AdminDelivery, type DeliveryChecks, type DeliveryToken, type SendState } from "@shared/hyphaOperator";
import { API_BASE, authHeaders, sendJson } from "@/components/admin/adminApi";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL, LINK_DOOR, NOTE, TILE } from "@/components/journey/look";
import { authToken } from "@/lib/gameApi";
import { ask } from "../bridgeApi";
import CopyAddress from "../CopyAddress";

const password = () => authToken() ?? "";

const CHECK: Record<keyof DeliveryChecks, MessageDescriptor> = {
  key: msg({ message: "The village has a key", context: "Hypha automatic delivery, a check" }),
  code: msg({ message: "Its code is the code we publish", context: "Hypha automatic delivery, a check" }),
  token: msg({ message: "It was made for this token", context: "Hypha automatic delivery, a check" }),
  operator: msg({ message: "It takes its moves from this village's key", context: "Hypha automatic delivery, a check" }),
  minter: msg({ message: "Your space voted to let it make this token", context: "Hypha automatic delivery, a check" }),
  cap: msg({ message: "Its cap is above zero", context: "Hypha automatic delivery, a check" }),
  running: msg({ message: "No steward has paused it", context: "Hypha automatic delivery, a check" }),
};
const SENT: Record<SendState, MessageDescriptor> = {
  open: msg({ message: "Sent, and waiting for a block", context: "Hypha automatic delivery, where a move stands" }),
  mined: msg({ message: "In a block, and not settled yet", context: "Hypha automatic delivery, where a move stands" }),
  done: msg({ message: "Made on Hypha", context: "Hypha automatic delivery, where a move stands" }),
  failed: msg({ message: "Not made. It waits for a list again", context: "Hypha automatic delivery, where a move stands" }),
};

type Press = (key: string, request: () => Promise<Response>, landed: string) => Promise<boolean>;

export default function AutomaticPart() {
  const { t, i18n } = useLingui();
  const [data, setData] = useState<AdminDelivery | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [replacing, setReplacing] = useState(false);

  const load = useCallback(async () => {
    const got = await ask<AdminDelivery>(fetch(`${API_BASE}/admin/hypha/auto-mint`, { headers: authHeaders(password()) }));
    setFailed(!got.ok);
    if (got.ok) setData(got.body);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const press: Press = async (key, request, landed) => {
    setBusy(key);
    const got = await ask<{ waiting?: string | null }>(request());
    setBusy("");
    if (got.ok) toast.success(got.body?.waiting || landed);
    else toast.error(got.reason);
    await load();
    return got.ok;
  };

  if (!data) {
    return failed ? (
      <p className={HINT}>
        <Trans context="Hypha automatic delivery, when it would not load">This didn't load.</Trans>{" "}
        <button type="button" onClick={() => void load()} className={LINK_DOOR}><Trans context="Hypha automatic delivery, button">Try again</Trans></button>
      </p>
    ) : <p className={HINT}><Trans context="Hypha automatic delivery, while it loads">Loading…</Trans></p>;
  }

  const { key, gas } = data;
  const need = data.gasNeeded ?? "";
  const makeKey = async () => {
    await press("key", () => sendJson(`${API_BASE}/admin/hypha/auto-mint/key`, password(), { make: true, replace: key.set }, "POST"), t({ message: "The village has a key", context: "Hypha automatic delivery, toast" }));
    setReplacing(false);
  };

  return (
    <div className="space-y-5">
      <p className={NOTE} role="note">
        <Trans context="Hypha automatic delivery, the warning">Nobody outside has reviewed this contract. If the village's key is stolen, whoever has it can make tokens up to the cap your stewards set, again in every period, until one of them pauses it. Keep the cap small and the period long.</Trans>
      </p>

      <section className={TILE}>
        <h4 className="font-semibold text-foreground"><Trans context="Hypha automatic delivery, h4">1. The village's key</Trans></h4>
        {key.address ? (
          <div className="mt-2 space-y-2">
            <CopyAddress address={key.address} label={t({ message: "Its address. It pays Base's fee for each move", context: "Hypha automatic delivery, label of the key's address" })} />
            {gas !== null && (
              <p className={data.gasLow ? "text-sm text-destructive" : HINT}>
                {data.gasLow
                  ? t({ message: `It holds ${gas} ether on Base and needs at least ${need}. Send it more, or moves will wait.`, context: "Hypha automatic delivery, the key's money is low" })
                  : t({ message: `It holds ${gas} ether on Base.`, context: "Hypha automatic delivery, the key's money" })}
              </p>
            )}
          </div>
        ) : (
          <p className={`${HINT} mt-1`}><Trans context="Hypha automatic delivery, before there is a key">The village makes its own key and seals it. Nobody sees it, and only its address is shown.</Trans></p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {!key.set && <button type="button" disabled={busy === "key"} onClick={() => void makeKey()} className={BTN_PRIMARY}><Trans context="Hypha automatic delivery, button">Make a key</Trans></button>}
          {key.set && !replacing && <button type="button" onClick={() => setReplacing(true)} className={BTN_SECONDARY}><Trans context="Hypha automatic delivery, button">Make another key</Trans></button>}
          {replacing && (
            <>
              <p className={`${HINT} basis-full`}><Trans context="Hypha automatic delivery, before the key is replaced">Every contract that knows the old key stops until its stewards name the new one.</Trans></p>
              <button type="button" disabled={busy === "key"} onClick={() => void makeKey()} className={BTN_SECONDARY}><Trans context="Hypha automatic delivery, the second press">Yes, make another key</Trans></button>
              <button type="button" onClick={() => setReplacing(false)} className={BTN_SECONDARY}><Trans context="Hypha automatic delivery, keep the key after all">Keep this one</Trans></button>
            </>
          )}
        </div>
      </section>

      <section>
        <h4 className="font-semibold text-foreground"><Trans context="Hypha automatic delivery, h4">2. A contract for each token</Trans></h4>
        {data.tokens.length === 0
          ? <p className={`${HINT} mt-1`}><Trans context="Hypha automatic delivery, no token is linked">Link a token under Tokens first.</Trans></p>
          : <div className="mt-3 space-y-4">{data.tokens.map((tok) => <Token key={tok.slug} tok={tok} hasKey={!!key.address} busy={busy} press={press} />)}</div>}
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-foreground"><Trans context="Hypha automatic delivery, h4">What was sent</Trans></h4>
          <button type="button" disabled={busy === "run"} onClick={() => void press("run", () => sendJson(`${API_BASE}/admin/hypha/auto-mint/run`, password(), {}, "POST"), t({ message: "Looked, and sent what could go", context: "Hypha automatic delivery, toast after a run" }))} className={BTN_SECONDARY}>
            {busy === "run" ? t({ message: "Working…", context: "Hypha automatic delivery, run button while it works" }) : t({ message: "Look now", context: "Hypha automatic delivery, run button" })}
          </button>
        </div>
        {data.sends.length === 0
          ? <p className={`${HINT} mt-1`}><Trans context="Hypha automatic delivery, nothing was sent">Nothing yet.</Trans></p>
          : (
            <ul className="mt-2 space-y-1 text-sm">
              {data.sends.map((s) => {
                const moveNo = s.moveNo;
                const name = data.tokens.find((x) => x.slug === s.token)?.name ?? s.token;
                return (
                  <li key={s.moveNo} className="flex flex-wrap gap-x-3">
                    <span className="text-foreground">{t({ message: `Move ${moveNo}, ${name}`, context: "Hypha automatic delivery, one move and its token" })}</span>
                    <span className="text-muted-foreground">{i18n._(SENT[s.state])}</span>
                  </li>
                );
              })}
            </ul>
          )}
      </section>
    </div>
  );
}

function Token({ tok, hasKey, busy, press }: { tok: DeliveryToken; hasKey: boolean; busy: string; press: Press }) {
  const { t, i18n } = useLingui();
  const [contract, setContract] = useState("");
  const [deployTx, setDeployTx] = useState("");
  const [typed, setTyped] = useState("");
  const [changing, setChanging] = useState(false);
  const { slug, name, checks, limits } = tok;
  const ready = !!checks && CHECK_ORDER.every((k) => checks[k] === true);
  const count = tok.waiting;
  const words = NO_REVIEW_WORDS;

  const add = async () => {
    if (await press(slug, () => sendJson(`${API_BASE}/admin/hypha/auto-mint/contracts`, password(), { slug, contract, deployTx }, "POST"), t({ message: "The contract is here", context: "Hypha automatic delivery, toast" }))) {
      setContract(""); setDeployTx(""); setChanging(false);
    }
  };

  return (
    <div className={TILE}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium text-foreground">{name}</p>
        {tok.armed && <span className={CHIP_SOFT}><Trans context="Hypha automatic delivery, a token that is switched on">Allowed</Trans></span>}
        {count > 0 && <span className={CHIP_SOFT}>{t({ message: `Waiting: ${count}`, context: "Hypha automatic delivery, how many moves wait" })}</span>}
      </div>

      {tok.contract && <code className="mt-2 block break-all font-mono text-sm text-muted-foreground">{tok.contract}</code>}
      {checks && (
        <ul className="mt-3 space-y-1 text-sm">
          {CHECK_ORDER.map((k) => (
            <li key={k} data-check={k} data-ok={String(checks[k])} className={checks[k] === false ? "text-destructive" : "text-muted-foreground"}>
              {i18n._(CHECK[k])}:{" "}
              {checks[k] === true ? t({ message: "yes", context: "Hypha automatic delivery, a check that holds" })
                : checks[k] === false ? t({ message: "not yet", context: "Hypha automatic delivery, a check that does not hold" })
                  : t({ message: "Base did not say", context: "Hypha automatic delivery, a check with no answer" })}
            </li>
          ))}
        </ul>
      )}
      {checks?.minter === false && (
        <p className={`${HINT} mt-2`}><Trans context="Hypha automatic delivery, how the space lets the contract mint">On Hypha, change this token's settings, add the contract's address under Authorized Minters, and vote.</Trans></p>
      )}
      {limits && (() => {
        const { cap, left, hours, threshold } = limits;
        const all = limits.stewards.length;
        return (
          <div className={`${HINT} mt-3 space-y-1`}>
            <p>{t({ message: `At most ${cap} ${name} in any ${hours} hours. ${left} left now.`, context: "Hypha automatic delivery, the contract's cap" })}</p>
            <p>{t({ message: `Any steward can pause it. ${threshold} of ${all} can change it:`, context: "Hypha automatic delivery, the contract's stewards, a list of addresses follows" })}</p>
            <ul>{limits.stewards.map((s) => <li key={s} className="break-all font-mono">{s}</li>)}</ul>
          </div>
        );
      })()}

      {tok.contract && !changing && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {tok.armed
            ? <button type="button" disabled={busy === slug} onClick={() => void press(slug, () => sendJson(`${API_BASE}/admin/hypha/auto-mint/contracts/${encodeURIComponent(slug)}/disarm`, password(), {}, "POST"), t({ message: `${name} is delivered by people again`, context: "Hypha automatic delivery, toast" }))} className={BTN_SECONDARY}><Trans context="Hypha automatic delivery, button">Stop for this token</Trans></button>
            : (
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void press(slug, () => sendJson(`${API_BASE}/admin/hypha/auto-mint/contracts/${encodeURIComponent(slug)}/arm`, password(), { words: typed }, "POST"), t({ message: `${name} can be delivered automatically`, context: "Hypha automatic delivery, toast" })); }}>
                <div>
                  <label htmlFor={`arm-${slug}`} className={LABEL}>{t({ message: `Type: ${words}`, context: "Hypha automatic delivery, label of the box. The words stay in English" })}</label>
                  {/* textbox-ok: exact words typed to confirm, never spoken */}
                  <input id={`arm-${slug}`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={`${FIELD} mt-1`} />
                </div>
                <button type="submit" disabled={!ready || busy === slug || typed.trim().toLowerCase() !== words} className={BTN_PRIMARY}><Trans context="Hypha automatic delivery, button">Allow for this token</Trans></button>
              </form>
            )}
          <button type="button" onClick={() => setChanging(true)} className={BTN_SECONDARY}><Trans context="Hypha automatic delivery, button">Use another contract</Trans></button>
        </div>
      )}

      {(!tok.contract || changing) && (
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <p className={HINT}>
            {hasKey
              ? <Trans context="Hypha automatic delivery, who deploys the contract">An engineer you trust deploys it with their own key, by ops/hypha/README.md, and gives you these two.</Trans>
              : <Trans context="Hypha automatic delivery, the key comes first">Make the village's key first. The contract has to know its address.</Trans>}
          </p>
          <div>
            <label htmlFor={`bridge-${slug}`} className={LABEL}><Trans context="Hypha automatic delivery, label">The contract's address</Trans></label>
            {/* textbox-ok: a contract address, never spoken */}
            <input id={`bridge-${slug}`} value={contract} onChange={(e) => setContract(e.target.value)} autoComplete="off" spellCheck={false} className={`${FIELD} mt-1 font-mono text-sm`} />
          </div>
          <div>
            <label htmlFor={`deploy-${slug}`} className={LABEL}><Trans context="Hypha automatic delivery, label">The transaction that deployed it</Trans></label>
            {/* textbox-ok: a transaction's hash, never spoken */}
            <input id={`deploy-${slug}`} value={deployTx} onChange={(e) => setDeployTx(e.target.value)} autoComplete="off" spellCheck={false} className={`${FIELD} mt-1 font-mono text-sm`} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={!hasKey || !contract.trim() || !deployTx.trim() || busy === slug} className={BTN_PRIMARY}><Trans context="Hypha automatic delivery, button">Check it and keep it</Trans></button>
            {changing && <button type="button" onClick={() => setChanging(false)} className={BTN_SECONDARY}><Trans context="Hypha automatic delivery, button">Never mind</Trans></button>}
          </div>
        </form>
      )}
    </div>
  );
}
