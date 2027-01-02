/** The tokens that cross: what to choose on Hypha, the link once it exists, and a token that was stopped. */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { AdminBridge, AdminBridgeLink, PreparedToken } from "@shared/hyphaBridge";
import { cleanAddress } from "@shared/hyphaBridge";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { formatTokenAmount } from "@/lib/tokenAmount";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL, LINK, TILE } from "@/components/journey/look";
import HandToClaude from "./HandToClaude";
import type { BridgeVillageToken, Press } from "./HyphaBridgePanel";

/** Vouchers for one thing of the village's. They stay here. */
const VOUCHERS = new Set(["stay-credit", "library-credit"]);

const ORDER = { quarantined: 0, pending: 1, linked: 2 } as const;

interface Shared { password: string; press: Press; busy: string }

export default function BridgeTokens({ data, villageTokens, ...shared }: Shared & { data: AdminBridge; villageTokens: readonly BridgeVillageToken[] }) {
  const { t } = useLingui();
  const [other, setOther] = useState("");
  // A token the village chose to keep has nothing to make on Hypha.
  const links = data.links.filter((l) => l.state !== "pending" || l.home !== "village").sort((a, b) => ORDER[a.state] - ORDER[b.state]);
  /** Members must be able to send it here before it can cross. Unknown counts as yes: the server asks again. */
  const sendable = (slug: string) => villageTokens.find((x) => x.slug === slug)?.transferable !== false;
  const decimals = (slug: string) => villageTokens.find((x) => x.slug === slug)?.decimals ?? null;
  const taken = new Set(data.links.map((l) => l.slug));
  const offer = villageTokens.filter((x) => x.governance === "platform" && x.kind === "credit" && !x.isExample && !x.expiryPolicy && !VOUCHERS.has(x.slug) && !taken.has(x.slug));
  const chosen = offer.find((x) => x.slug === other) ?? null;

  return (
    <div>
      <h4 className="font-semibold text-foreground"><Trans context="Hypha bridge, h4 on the admin panel">1. Tokens</Trans></h4>
      {links.length === 0 && (
        <p className={`${HINT} mt-1`}><Trans context="Hypha bridge, when no token is set up to cross">No token crosses yet. Make a new one under Tokens, or start with one you already have.</Trans></p>
      )}
      <ul className="mt-3 space-y-3">
        {links.map((link) => (
          <li key={link.slug} className={TILE}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-foreground">{link.name}</p>
              <span className={CHIP_SOFT}>
                {link.state === "pending"
                  ? t({ message: "Not on Hypha yet", context: "Hypha bridge, the state of a token's link" })
                  : link.state === "linked"
                    ? t({ message: "Linked", context: "Hypha bridge, the state of a token's link" })
                    : t({ message: "Stopped", context: "Hypha bridge, the state of a token's link" })}
              </span>
            </div>
            {link.state === "pending" && <MakeAndLink slug={link.slug} name={link.name} prepared={link.prepared} space={data.space} open={data.moduleOn} sendable={sendable(link.slug)} {...shared} />}
            {link.state === "quarantined" && <Release link={link} {...shared} />}
            {link.state !== "pending" && <Linked link={link} decimals={decimals(link.slug)} {...shared} />}
          </li>
        ))}
      </ul>

      {data.moduleOn && offer.length > 0 && (
        <div className="mt-3 rounded-xl border border-border/60 px-4 py-3">
          <label htmlFor="bridge-other-token" className={LABEL}><Trans context="Hypha bridge, label of the picker for a token the village already has">Take a token you already have to Hypha</Trans></label>
          <select id="bridge-other-token" value={other} onChange={(e) => setOther(e.target.value)} className={`${FIELD} mt-1 max-w-sm`}>
            <option value="">{t({ message: "Choose a token", context: "Hypha bridge, empty choice in the token picker" })}</option>
            {offer.map((x) => <option key={x.slug} value={x.slug}>{x.name}</option>)}
          </select>
          {chosen && <MakeAndLink key={chosen.slug} slug={chosen.slug} name={chosen.name} prepared={null} space={data.space} open sendable={sendable(chosen.slug)} {...shared} />}
        </div>
      )}
    </div>
  );
}

/** What to choose on Hypha, word for word, and the two things to bring back. */
function MakeAndLink({ slug, name, prepared, space: ours, open, sendable, password, press, busy }: Shared & { slug: string; name: string; prepared: PreparedToken | null; space: AdminBridge["space"]; open: boolean; sendable: boolean }) {
  const { t } = useLingui();
  const [contract, setContract] = useState("");
  const [spaceId, setSpaceId] = useState("");
  const tokenName = prepared?.name ?? name;
  const shortName = tokenName.slice(0, 30).trim();
  const symbol = prepared?.symbol ?? "";
  const maxSupply = prepared ? String(prepared.maxSupply) : "";
  const address = cleanAddress(contract);
  const space = spaceId.trim();
  // Empty means the space number already in this village's settings.
  const spaceOk = space === "" || /^[1-9]\d*$/.test(space);
  const field = `bridge-link-${slug}`;

  if (!sendable) {
    return (
      <p role="note" className="mt-3 rounded-lg border border-notice/60 px-4 py-3 text-sm text-foreground">
        {t({ message: `Members cannot send ${name} to each other, so it cannot cross. Open Peer transfers for it under Tokens first, then come back.`, context: "Hypha bridge, a token that must be sendable before it can cross" })}
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-4">
      <div>
        <p className={LABEL}><Trans context="Hypha bridge, heading over the settings to choose on Hypha">On Hypha, open Issue New Token and choose exactly this</Trans></p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-foreground">
          <li><Trans context="Hypha bridge, one setting to choose on Hypha">Token Type: <strong>Community Currency</strong></Trans></li>
          <li><Trans context="Hypha bridge, one setting to choose on Hypha">Token Name: <strong>{tokenName}</strong></Trans></li>
          <li>{symbol
            ? <Trans context="Hypha bridge, one setting to choose on Hypha">Token Symbol: <strong>{symbol}</strong></Trans>
            : <Trans context="Hypha bridge, one setting to choose on Hypha">Token Symbol: 2 to 10 capital letters</Trans>}</li>
          <li><Trans context="Hypha bridge, one setting to choose on Hypha">Token Icon: any picture. Hypha will not go on without one</Trans></li>
          <li><Trans context="Hypha bridge, one setting to choose on Hypha">Enable Advanced Settings: <strong>on</strong></Trans></li>
          <li>{maxSupply
            ? <Trans context="Hypha bridge, one setting to choose on Hypha">Enable Limited Supply: <strong>on</strong>. Max Supply: <strong>{maxSupply}</strong>. Max Supply Type: <strong>Updatable Over Time</strong></Trans>
            : <Trans context="Hypha bridge, one setting to choose on Hypha">Enable Limited Supply: <strong>on</strong>, with a Max Supply above every token you will ever send there. Max Supply Type: <strong>Updatable Over Time</strong></Trans>}</li>
          <li><Trans context="Hypha bridge, one setting to choose on Hypha">Enable Proposal Auto-Minting: <strong>off</strong>. It starts on</Trans></li>
          <li><Trans context="Hypha bridge, one setting to choose on Hypha">Transferable: <strong>on</strong>. Advanced Transfer Controls: <strong>off</strong></Trans></li>
          <li><Trans context="Hypha bridge, one setting to choose on Hypha">Enable Token Price and Enable Mutual Credit: <strong>off</strong>. Authorized Minters: empty</Trans></li>
        </ol>
        <p className={`${HINT} mt-2`}>
          <Trans context="Hypha bridge, what to do after the token is made on Hypha">Publish it and vote it through. Give nobody any yet: a token that already has a supply cannot be linked.</Trans>
        </p>
        {prepared && (
          <HandToClaude kind="issue-new-token" name={tokenName} symbol={symbol} maxSupply={prepared.maxSupply}
            title={t({ message: `New token: ${shortName}`, context: "Hypha bridge, title of a proposal on Hypha, 50 letters at most" })}
            text={t({ message: `${tokenName} already works in our village. This makes it here as well, so members can hold it in their own wallets. Nobody receives any yet.`, context: "Hypha bridge, text of a proposal on Hypha that makes a token" })} />
        )}
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!address || !spaceOk) return;
          void press(`link:${slug}`, () => fetch(`${API_BASE}/admin/hypha/bridge/links`, {
            method: "POST",
            headers: authHeaders(password, { "Content-Type": "application/json" }),
            body: JSON.stringify({ slug, contract: address, spaceId: space }),
          }), t({ message: `${name} is linked. Nobody can move it until you allow it`, context: "Hypha bridge, toast after linking a token" }));
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <div>
            <label htmlFor={`${field}-contract`} className={LABEL}><Trans context="Hypha bridge, label of the contract address box">The new token's contract address</Trans></label>
            {/* textbox-ok: a contract address, copied and pasted, never spoken */}
            <input id={`${field}-contract`} value={contract} onChange={(e) => setContract(e.target.value)} autoComplete="off" spellCheck={false}
              aria-invalid={contract.trim() !== "" && !address} className={`${FIELD} mt-1 font-mono text-sm`} />
            {contract.trim() !== "" && !address && (
              <p className="mt-1 text-sm text-destructive"><Trans context="Hypha bridge, when an address cannot be one">An address is 0x and 40 letters and numbers.</Trans></p>
            )}
          </div>
          <div>
            <label htmlFor={`${field}-space`} className={LABEL}><Trans context="Hypha bridge, label of the space number box">Your space's number on Hypha</Trans></label>
            {/* Once the Game has started it is the village's vote, so the box only shows it. */}
            <input id={`${field}-space`} inputMode="numeric" value={ours?.fixed ? ours.id : spaceId} readOnly={ours?.fixed} onChange={(e) => setSpaceId(e.target.value)} autoComplete="off"
              aria-invalid={!spaceOk} className={`${FIELD} mt-1`} />
            <p className={`${HINT} mt-1`}>
              {!ours?.fixed
                ? <Trans context="Hypha bridge, hint under the space number box">Leave it empty to use the one in your settings.</Trans>
                : ours.id
                  ? <Trans context="Hypha bridge, hint under the space number box once the Game has started">This is the village's own space. Changing it takes the village's vote.</Trans>
                  : <Trans context="Hypha bridge, hint under the space number box when none is set and the Game has started">No space is set yet. Since the Game started, the village's vote sets it.</Trans>}
            </p>
          </div>
        </div>
        <button type="submit" disabled={!open || !address || !spaceOk || busy === `link:${slug}`} className={BTN_PRIMARY}>
          {busy === `link:${slug}`
            ? t({ message: "Reading the contract…", context: "Hypha bridge, link button while it works" })
            : t({ message: "Check it and link", context: "Hypha bridge, button that links a token" })}
        </button>
      </form>
    </div>
  );
}

function Linked({ link, decimals, password, press, busy }: Shared & { link: AdminBridgeLink; decimals: number | null }) {
  const { t } = useLingui();
  const name = link.name;
  // Without the token's scale a figure would be wrong by a hundred, so none is shown.
  const show = (n: number | null) => (n === null || decimals === null
    ? t({ message: "No answer", context: "Hypha bridge, a figure the chain did not give" })
    : formatTokenAmount(n, decimals));
  const settled = link.out - link.inFlight;
  // What came home and waits for a steward is at the treasury there and still counted as left here. It is not gone, and it is somebody's.
  const waits = link.unclaimed > 0 && decimals !== null ? formatTokenAmount(link.unclaimed, decimals) : null;
  const short = link.short ?? null;
  const less = link.circulating !== null && link.agree === true ? settled - link.unclaimed - link.circulating : 0;
  const gone = less > 0 && decimals !== null ? formatTokenAmount(less, decimals) : null;

  return (
    <div className="mt-3 space-y-3">
      <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground"><Trans context="Hypha bridge, units that left the village's ledger">Left here</Trans></dt>
          <dd className="font-bold text-foreground">{decimals === null ? "…" : formatTokenAmount(link.out, decimals)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground"><Trans context="Hypha bridge, units that left and have not arrived">Still on the way</Trans></dt>
          <dd className="font-bold text-foreground">{decimals === null ? "…" : formatTokenAmount(link.inFlight, decimals)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground"><Trans context="Hypha bridge, units people hold on Hypha">Held on Hypha</Trans></dt>
          <dd className="font-bold text-foreground">{show(link.circulating)}</dd>
        </div>
      </dl>
      {waits && (
        <p role="note" className="rounded-lg border border-notice/60 px-4 py-3 text-sm text-foreground">
          {t({ message: `${waits} ${name} came home and waits for you to say whose it is.`, context: "Hypha bridge, an arrival nobody claimed, under its token" })}{" "}
          <a href="#bridge-unclaimed" className={LINK}><Trans context="Hypha bridge, link to the arrivals that wait for a steward">Say whose it is</Trans></a>
        </p>
      )}
      {short && (
        <p role="note" className="rounded-lg border border-destructive/60 bg-destructive/10 px-4 py-3 text-sm text-foreground">
          {t({ message: `What waits is ${short} ${name} more than the treasury stands behind. That much was made by mistake, or was sent back on Hypha. Until somebody closes it, nothing of this token comes home by itself.`, context: "Hypha bridge, when more waits than is covered" })}
        </p>
      )}
      {link.alsoOpen.map((id) => (
        <p key={id} role="note" className="rounded-lg border border-destructive/60 bg-destructive/10 px-4 py-3 text-sm text-foreground">
          {t({ message: `Proposal ${id} on Hypha would make a finished list's tokens a second time. Withdraw it there, or vote no.`, context: "Hypha bridge, a second proposal for a finished list" })}
        </p>
      ))}
      {gone && (
        <p className={HINT}>{t({ message: `Held there is ${gone} less than what arrived: on its way home, or destroyed by whoever held it. Nothing to fix.`, context: "Hypha bridge, when fewer are held on Hypha than arrived" })}</p>
      )}
      <p className="break-all text-xs text-muted-foreground">
        <Trans context="Hypha bridge, where a linked token lives">Contract <code className="select-all font-mono">{link.contract}</code>, space {link.spaceId}. Tokens come home to <code className="select-all font-mono">{link.bridgeAddress}</code>.</Trans>
      </p>
      {/* Where it lives decides the rest: one that stays here never leaves, and one that lives on Hypha goes by itself. */}
      {link.state === "linked" && (link.home ?? "both") === "both" && (
        <button
          type="button"
          role="switch"
          aria-checked={link.canMove}
          disabled={busy === `move:${link.slug}`}
          onClick={() => void press(`move:${link.slug}`, () => fetch(`${API_BASE}/admin/hypha/bridge/links/${encodeURIComponent(link.slug)}/can-move`, {
            method: "POST",
            headers: authHeaders(password, { "Content-Type": "application/json" }),
            body: JSON.stringify({ canMove: !link.canMove }),
          }), link.canMove
            ? t({ message: `Nobody can move ${name} to Hypha now. What is there can still come home`, context: "Hypha bridge, toast after closing moves" })
            : t({ message: `Members can move ${name} to Hypha`, context: "Hypha bridge, toast after allowing moves" }))}
          className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium ${link.canMove ? "border-notice/40 bg-notice/10 text-notice" : "border-border bg-background text-muted-foreground"}`}
          aria-label={t({ message: `Members may move ${name} to Hypha`, context: "Hypha bridge, the switch, read aloud" })}
        >
          {link.canMove
            ? t({ message: "Members may move it: yes", context: "Hypha bridge, the allow-moves switch" })
            : t({ message: "Members may move it: no", context: "Hypha bridge, the allow-moves switch" })}
        </button>
      )}
    </div>
  );
}

function Release({ link, password, press, busy }: Shared & { link: AdminBridgeLink }) {
  const { t } = useLingui();
  const [reason, setReason] = useState("");
  const name = link.name;
  const field = `bridge-release-${link.slug}`;
  return (
    <div className="mt-3 space-y-3 rounded-lg border border-destructive/60 bg-destructive/10 px-4 py-3">
      <p className="text-sm font-semibold text-destructive"><Trans context="Hypha bridge, heading on a stopped token">Both directions are stopped for this token</Trans></p>
      {link.reasons.length > 0
        ? link.reasons.map((r) => <p key={r.error} className="text-sm [overflow-wrap:anywhere] text-foreground">{r.error}</p>)
        : <p className="text-sm text-foreground">{t({ message: "No reason was written down.", context: "Hypha bridge, a stopped token with no reason" })}</p>}
      <div>
        <label htmlFor={field} className={LABEL}><Trans context="Hypha bridge, label of the reason box when starting a stopped token again">What did you find, and why is it safe to start again?</Trans></label>
        <MicInput id={field} value={reason} onChange={(e) => setReason(e.target.value)} className={`${FIELD} mt-1`} />
      </div>
      <button
        type="button"
        disabled={!reason.trim() || busy === `release:${link.slug}`}
        onClick={() => void press(`release:${link.slug}`, () => fetch(`${API_BASE}/admin/hypha/bridge/links/${encodeURIComponent(link.slug)}/release`, {
          method: "POST",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify({ reason: reason.trim() }),
        }), t({ message: `${name} can cross again. Your reason is on the record`, context: "Hypha bridge, toast after starting a stopped token again" }))}
        className={BTN_SECONDARY}
      >
        <Trans context="Hypha bridge, button that starts a stopped token again">Start it again</Trans>
      </button>
    </div>
  );
}
