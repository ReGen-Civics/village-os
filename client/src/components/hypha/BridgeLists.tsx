/**
 * The lists. One is made here, uploaded on Hypha by a person, checked here
 * against the proposal that came of it, and voted on there. The check is the
 * whole reason a steward can vote without reading fifty addresses, so its
 * answer is the largest thing on the screen, and an unread chain is never a yes.
 */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { AdminBridge, AdminBridgeBatch, BridgeBatchState, ProposalCheck } from "@shared/hyphaBridge";
import { MAX_BATCH_LINES } from "@shared/hyphaBridge";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL, TILE } from "@/components/journey/look";
import { checkIn } from "./bridgeApi";
import HandToClaude from "./HandToClaude";
import type { BridgeVillageToken, Press } from "./HyphaBridgePanel";

const STATE: Record<BridgeBatchState, MessageDescriptor> = {
  listed: msg({ message: "Ready for Hypha", context: "Hypha bridge, where a list stands" }),
  published: msg({ message: "On Hypha, waiting for the vote", context: "Hypha bridge, where a list stands" }),
  executed: msg({ message: "Done: everybody has their tokens", context: "Hypha bridge, where a list stands" }),
  dead: msg({ message: "Ended without sending. Its moves are waiting again", context: "Hypha bridge, where a list stands" }),
};

const isOpen = (b: AdminBridgeBatch) => b.state === "listed" || b.state === "published";

interface Shared { password: string; press: Press; busy: string }

export default function BridgeLists({ data, villageTokens, ...shared }: Shared & { data: AdminBridge; villageTokens: readonly BridgeVillageToken[] }) {
  const { t } = useLingui();
  const { password, press, busy } = shared;
  const open = data.batches.filter(isOpen);
  const past = data.batches.filter((b) => !isOpen(b));
  const linked = data.links.filter((l) => l.state === "linked");
  const nameOf = (slug: string) => data.links.find((l) => l.slug === slug)?.name ?? slug;
  const amountOf = (slug: string, units: number) => {
    const row = villageTokens.find((x) => x.slug === slug);
    return row ? formatTokenAmount(units, row.decimals) : null;
  };
  const closed = !data.moduleOn || data.paused || data.mode === "off";
  const most = MAX_BATCH_LINES;

  return (
    <div>
      <h4 className="font-semibold text-foreground"><Trans context="Hypha bridge, h4 on the admin panel">3. Lists to send</Trans></h4>
      <p className={`${HINT} mt-1`}>
        <Trans context="Hypha bridge, what a list is">A list takes up to {most} waiting moves of one token. One list at a time for each token.</Trans>
      </p>

      {linked.filter((l) => !open.some((b) => b.token === l.slug)).map((l) => {
        const name = l.name;
        const waiting = l.inFlight > 0 ? amountOf(l.slug, l.inFlight) ?? "" : null;
        return (
          <div key={l.slug} className={`${TILE} mt-3 flex flex-wrap items-center justify-between gap-3`}>
            <p className="text-sm text-foreground">
              {waiting !== null
                ? t({ message: `${waiting} ${name} waiting to go`, context: "Hypha bridge, tokens waiting for a list" })
                : t({ message: `No ${name} is waiting to go`, context: "Hypha bridge, no tokens waiting for a list" })}
            </p>
            {waiting !== null && (
              <button type="button" disabled={closed || busy === `list:${l.slug}`} className={BTN_PRIMARY}
                onClick={() => void press(`list:${l.slug}`, () => fetch(`${API_BASE}/admin/hypha/bridge/batches`, {
                  method: "POST",
                  headers: authHeaders(password, { "Content-Type": "application/json" }),
                  body: JSON.stringify({ token: l.slug }),
                }), t({ message: "List made. Nobody on it can cancel now", context: "Hypha bridge, toast after making a list" }))}>
                <Trans context="Hypha bridge, button that makes a list">Make list</Trans>
              </button>
            )}
          </div>
        );
      })}

      {open.map((b) => <OpenList key={b.id} batch={b} name={nameOf(b.token)} contract={data.links.find((l) => l.slug === b.token)?.contract ?? ""} {...shared} />)}

      {past.length > 0 && (
        <details className="mt-3">
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-foreground"><Trans context="Hypha bridge, fold over lists that ended">Earlier lists</Trans></summary>
          <ul className="space-y-2">
            {past.map((b) => {
              const count = b.lines.length;
              const name = nameOf(b.token);
              return (
                <li key={b.id} className="rounded-xl border border-border/60 px-4 py-3 text-sm">
                  <ListHead batch={b} name={name} />
                  <p className="text-muted-foreground">{t({ message: `Lines: ${count}`, context: "Hypha bridge, how many people a past list held" })}</p>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}

function ListHead({ batch, name }: { batch: AdminBridgeBatch; name: string }) {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="font-semibold text-foreground">{name}</p>
      <span className={CHIP_SOFT}>{i18n._(STATE[batch.state])}</span>
    </div>
  );
}

function download(batch: AdminBridgeBatch) {
  const url = URL.createObjectURL(new Blob([batch.csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `hypha-${batch.token}-${batch.lines[0]?.moveNo ?? batch.id}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function OpenList({ batch, name, contract, password, press, busy }: Shared & { batch: AdminBridgeBatch; name: string; contract: string }) {
  const { t } = useLingui();
  const [fresh, setFresh] = useState<ProposalCheck | null>(null);
  const [closing, setClosing] = useState(false);
  const [typed, setTyped] = useState("");
  const check = fresh ?? batch.check;
  const word = t({ message: "close", context: "Hypha bridge, the word a steward types to close a list" });
  const still = batch.lines.filter((l) => !l.arrived);
  const count = still.length;
  const arrived = batch.lines.length - count;
  const checking = busy === `check:${batch.id}`;
  const numbers = still.map((l) => l.moveNo);
  const [first, last] = [Math.min(...numbers), Math.max(...numbers)];
  const short = name.slice(0, 18).trim(); // Hypha takes 50 letters in a title

  return (
    <div className={`${TILE} mt-3 space-y-4`} data-testid="bridge-list">
      <ListHead batch={batch} name={name} />

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t({ message: `The list for ${name}`, context: "Hypha bridge, caption of a list's table" })}</caption>
          <thead>
            <tr className="text-muted-foreground">
              <th className="py-1.5 pr-3 font-medium"><Trans context="Hypha bridge, column of a list: the move's number">Move</Trans></th>
              <th className="py-1.5 pr-3 font-medium"><Trans context="Hypha bridge, column of a list: who">Person</Trans></th>
              <th className="py-1.5 pr-3 font-medium"><Trans context="Hypha bridge, column of a list: the wallet address">Address</Trans></th>
              <th className="py-1.5 text-right font-medium"><Trans context="Hypha bridge, column of a list: how much">Amount</Trans></th>
            </tr>
          </thead>
          <tbody>
            {batch.lines.map((l) => (
              <tr key={l.moveNo} className="border-t border-border text-foreground">
                <td className="py-1.5 pr-3 tabular-nums">{l.moveNo}</td>
                <td className="py-1.5 pr-3">{l.name}{l.arrived && <> <span className={CHIP_SOFT}><Trans context="Hypha bridge, a line of a list whose tokens have arrived">Arrived</Trans></span></>}</td>
                <td className="py-1.5 pr-3 font-mono text-xs">{l.address}</td>
                <td className="py-1.5 text-right tabular-nums">{l.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {arrived > 0 && (
        <p role="note" className="rounded-lg border border-notice/60 px-4 py-3 text-sm text-foreground">
          <Trans context="Hypha bridge, a list some of whose lines have arrived">Part of this list has arrived. The file holds only the lines that still wait, so make any new proposal from it and not from an older file.</Trans>
        </p>
      )}

      <div className="space-y-2">
        <p className={LABEL}><Trans context="Hypha bridge, heading over how to publish a list">Publish it on Hypha</Trans></p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground">
          <li><Trans context="Hypha bridge, one step of publishing a list">Download the file.</Trans></li>
          <li><Trans context="Hypha bridge, one step of publishing a list">On Hypha, open <strong>Airdrop Tokens</strong>. Method: <strong>Mint</strong>. Token: <strong>{name}</strong>.</Trans></li>
          <li><Trans context="Hypha bridge, one step of publishing a list">Under Recipients choose <strong>CSV upload</strong> and give it the file. It should count {count}.</Trans></li>
          <li><Trans context="Hypha bridge, one step of publishing a list">Publish, come back here, and check it before anybody votes.</Trans></li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => download(batch)} className={BTN_SECONDARY}><Trans context="Hypha bridge, button that saves a list as a file">Download CSV</Trans></button>
          <button
            type="button"
            disabled={checking}
            onClick={async () => {
              setFresh(null);
              const got = await press(`check:${batch.id}`, () => fetch(`${API_BASE}/admin/hypha/bridge/batches/${encodeURIComponent(batch.id)}/check`, {
                method: "POST", headers: authHeaders(password, { "Content-Type": "application/json" }), body: "{}",
              }), t({ message: "Looked for the proposal on Base", context: "Hypha bridge, toast after checking a proposal" }));
              // A check that did not land leaves no old answer standing.
              setFresh(got.ok ? checkIn(got.body) : { result: "unknown" });
            }}
            className={BTN_PRIMARY}
          >
            {checking
              ? t({ message: "Reading the proposal…", context: "Hypha bridge, check-the-proposal button while it works" })
              : t({ message: "Check the proposal", context: "Hypha bridge, button that compares the proposal with the list" })}
          </button>
        </div>
        {batch.state === "listed" && (
          <HandToClaude kind="airdrop" token={contract} lines={still}
            title={t({ message: `${short}, moves ${first} to ${last}`, context: "Hypha bridge, title of a proposal on Hypha, 50 letters at most" })}
            text={t({ message: `Moves ${first} to ${last} on our village's list: ${count} people take ${name} to their own wallets on Hypha. These amounts have already left their balances in the village. Vote once the village says this proposal matches its list.`, context: "Hypha bridge, text of a proposal on Hypha that sends a list" })} />
        )}
      </div>

      {!checking && check && <Verdict check={check} />}

      {batch.state === "listed" && (
        <div className="border-t border-border pt-3">
          {!closing ? (
            <button type="button" onClick={() => setClosing(true)} className={BTN_SECONDARY}><Trans context="Hypha bridge, button that starts closing a list">Close this list</Trans></button>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-foreground">
                <Trans context="Hypha bridge, warning before closing a list"><strong>Only close a list that was never published on Hypha.</strong> Its moves go back to waiting and can go on a new list. If a proposal for this one were to pass as well, people would be paid twice and the token would stop.</Trans>
              </p>
              <div>
                <label htmlFor={`bridge-close-${batch.id}`} className={LABEL}>{t({ message: `Type ${word} to close it`, context: "Hypha bridge, label of the box that confirms closing a list" })}</label>
                {/* textbox-ok: one fixed word typed on purpose */}
                <input id={`bridge-close-${batch.id}`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={`${FIELD} mt-1 max-w-60`} />
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={typed.trim().toLowerCase() !== word.toLowerCase() || busy === `close:${batch.id}`} className={BTN_DANGER}
                  onClick={() => void press(`close:${batch.id}`, () => fetch(`${API_BASE}/admin/hypha/bridge/batches/${encodeURIComponent(batch.id)}/close`, {
                    method: "POST",
                    headers: authHeaders(password, { "Content-Type": "application/json" }),
                    body: JSON.stringify({ confirm: "close" }),
                  }), t({ message: "List closed. Its moves are waiting again", context: "Hypha bridge, toast after closing a list" }))}>
                  <Trans context="Hypha bridge, the button that closes a list for good">Close the list</Trans>
                </button>
                <button type="button" onClick={() => { setClosing(false); setTyped(""); }} className={BTN_SECONDARY}><Trans context="Hypha bridge, keep a list after all">Keep the list</Trans></button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The answer, big enough to read across a table. */
export function Verdict({ check }: { check: ProposalCheck }) {
  const { t } = useLingui();
  const good = check.result === "matches";
  const bad = check.result === "differs";
  const warnings = check.result === "unknown" ? [] : check.warnings;
  const proposalId = check.result === "matches" || check.result === "differs" ? check.proposalId : "";
  return (
    <div
      role={bad ? "alert" : "status"}
      data-result={check.result}
      className={`rounded-xl border-2 px-4 py-4 ${good ? "border-open bg-open/10" : bad ? "border-destructive bg-destructive/10" : "border-border bg-card"}`}
    >
      <p className={`font-display text-3xl font-bold ${good ? "text-open" : bad ? "text-destructive" : "text-foreground"}`}>
        {good
          ? t({ message: "Matches the list", context: "Hypha bridge, the answer when a proposal is the list" })
          : bad
            ? t({ message: "Do not vote", context: "Hypha bridge, the answer when a proposal is not the list" })
            : check.result === "not_found"
              ? t({ message: "No proposal yet", context: "Hypha bridge, the answer when no proposal was found" })
              : t({ message: "Not known. Do not vote yet", context: "Hypha bridge, the answer when the chain did not answer" })}
      </p>
      <p className="mt-1 text-sm text-foreground">
        {good
          ? t({ message: `Proposal ${proposalId} sends exactly these amounts to exactly these addresses, and does nothing else.`, context: "Hypha bridge, under the answer when a proposal is the list" })
          : bad
            ? t({ message: `Proposal ${proposalId} is different from this list:`, context: "Hypha bridge, over what differs" })
            : check.result === "not_found"
              ? t({ message: "Nothing from your space since this list was made. A new proposal can take a few minutes to show.", context: "Hypha bridge, under the answer when no proposal was found" })
              : t({ message: "Base did not answer. Try again in a few minutes.", context: "Hypha bridge, under the answer when the chain did not answer" })}
      </p>
      {check.result === "differs" && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm [overflow-wrap:anywhere] text-foreground">{check.problems.map((p) => <li key={p.error}>{p.error}</li>)}</ul>
      )}
      {warnings.length > 0 && (
        <div className="mt-3 border-t border-border pt-3">
          <p className={LABEL}><Trans context="Hypha bridge, heading over warnings beside the answer">Also look at</Trans></p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm [overflow-wrap:anywhere] text-foreground">{warnings.map((w) => <li key={w.error}>{w.error}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
