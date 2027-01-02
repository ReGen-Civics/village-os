/**
 * TOKENS, in the Hypha module's setup: where new ones start, where each one
 * lives, what the daily look at Hypha found, and then the bridge itself.
 *
 * Choosing a home says first how many people hold the token and what would
 * move. Nothing moves until that has been read and, where balances would start
 * going out, the token's name has been typed.
 */
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { TOKEN_HOMES, type HeldBy, type HomePreview, type HomesView, type TokenHome, type TokenHomeRow, type WatchCode, type WatchRow } from "@shared/hyphaHomes";
import { API_BASE, authHeaders, sendJson } from "@/components/admin/adminApi";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL, LINK_DOOR, TILE } from "@/components/journey/look";
import { authToken } from "@/lib/gameApi";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { ask } from "../bridgeApi";
import HyphaBridgePanel from "../HyphaBridgePanel";

const HOME: Record<TokenHome, MessageDescriptor> = {
  village: msg({ message: "The village", context: "Hypha tokens, where a token lives" }),
  both: msg({ message: "Both places", context: "Hypha tokens, where a token lives" }),
  hypha: msg({ message: "Hypha only", context: "Hypha tokens, where a token lives" }),
};
const MEANS: Record<TokenHome, MessageDescriptor> = {
  village: msg({ message: "It stays here. Nothing goes to Hypha.", context: "Hypha tokens, what a home means" }),
  both: msg({ message: "It works here, and a member may move some to Hypha and bring it back.", context: "Hypha tokens, what a home means" }),
  hypha: msg({ message: "It is given here and used on Hypha. What a member receives goes on to their own wallet there, and they no longer send or spend it here. A member with no wallet there goes on using it here.", context: "Hypha tokens, what a home means" }),
};

const FOUND: Record<WatchCode, MessageDescriptor> = {
  "not-sendable": msg({ message: "Holders can no longer send this token on Hypha.", context: "Hypha watch, a finding" }),
  "send-list": msg({ message: "Only a list of addresses may send this token on Hypha now.", context: "Hypha watch, a finding" }),
  archived: msg({ message: "This token was archived on Hypha.", context: "Hypha watch, a finding" }),
  "mints-alone": msg({ message: "Proposal Auto-Minting is on for this token on Hypha.", context: "Hypha watch, a finding" }),
  "other-owner": msg({ message: "This token answers to another address now.", context: "Hypha watch, a finding" }),
  "new-code": msg({ message: "The code of this token's contract was replaced.", context: "Hypha watch, a finding" }),
  "new-minter": msg({ message: "Somebody this village did not choose may make this token.", context: "Hypha watch, a finding" }),
  "new-helper": msg({ message: "Who may move anybody's tokens without asking them was changed on Hypha.", context: "Hypha watch, a finding" }),
  "other-kind": msg({ message: "This is not one of Hypha's ordinary tokens, so it could not come home whole.", context: "Hypha watch, a finding" }),
  "credit-on": msg({ message: "Mutual Credit is on for this token on Hypha.", context: "Hypha watch, a finding" }),
  "for-sale": msg({ message: "This token is for sale on Hypha, and a sale makes more of it.", context: "Hypha watch, a finding" }),
  "space-treasury": msg({ message: "The space's treasury is not the address tokens come home to.", context: "Hypha watch, a finding" }),
  "weak-vote": msg({ message: "The space can pass a proposal with less than half its people (quorum / unity).", context: "Hypha watch, a finding" }),
  "one-member": msg({ message: "The space has fewer than two members, so one person decides.", context: "Hypha watch, a finding" }),
  "member-in": msg({ message: "Somebody joined the space.", context: "Hypha watch, a finding" }),
  "member-out": msg({ message: "Somebody left the space.", context: "Hypha watch, a finding" }),
  "vote-changed": msg({ message: "The space changed how it votes (quorum / unity).", context: "Hypha watch, a finding" }),
  unpaid: msg({ message: "The space's Hypha subscription ran out, so nobody can propose or vote there.", context: "Hypha watch, a finding" }),
  "unpaid-soon": msg({ message: "The space's Hypha subscription ends soon.", context: "Hypha watch, a finding" }),
  "other-space": msg({ message: "A token here is linked to a space that is not the village's own.", context: "Hypha watch, a finding" }),
};

const password = () => authToken() ?? "";

/** One stretch of this long page. Open where there is room for it, and folded to its heading on a phone. */
function Fold({ name, children }: { name: string; children: ReactNode }) {
  const [wide] = useState(() => typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 640px)").matches);
  return (
    <details open={wide}>
      <summary className="flex min-h-11 cursor-pointer items-center py-2"><h4 className="inline font-semibold text-foreground">{name}</h4></summary>
      {children}
    </details>
  );
}

export default function TokensPart() {
  const { t, i18n } = useLingui();
  const [view, setView] = useState<HomesView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const got = await ask<HomesView>(fetch(`${API_BASE}/admin/hypha/homes`, { headers: authHeaders(password()) }));
    setFailed(!got.ok);
    if (got.ok) setView(got.body);
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** One press: what it sends, and what to say when it landed. */
  const press = async (key: string, request: () => Promise<Response>, landed: string): Promise<boolean> => {
    setBusy(key);
    const got = await ask(request());
    setBusy("");
    if (got.ok) toast.success(landed);
    else toast.error(got.reason);
    await load();
    return got.ok;
  };

  if (!view) {
    return (
      <p className={HINT}>
        {failed ? (
          <>
            <Trans context="Hypha tokens, when the page would not load">Where your tokens live didn't load.</Trans>{" "}
            <button type="button" onClick={() => void load()} className={LINK_DOOR}><Trans context="Hypha tokens, button">Try again</Trans></button>
          </>
        ) : <Trans context="Hypha tokens, while it loads">Loading your tokens…</Trans>}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <fieldset className={TILE}>
        <legend className={`${LABEL} px-1`}><Trans context="Hypha tokens, question">Where should a new token live?</Trans></legend>
        {TOKEN_HOMES.map((h) => (
          <label key={h} className="flex min-h-11 items-start gap-2 py-1 text-sm text-foreground">
            <input type="radio" name="hypha-tokens-home" className="mt-0.5 size-5 shrink-0 accent-notice" checked={view.newTokens === h} disabled={busy === "dial"}
              onChange={() => void press("dial", () => sendJson(`${API_BASE}/admin/variables/hypha.tokens_home`, password(), { value: h }), t({ message: "Saved. The tokens you already have stay where they are", context: "Hypha tokens, toast after choosing where new tokens live" }))} />
            <span><strong>{i18n._(HOME[h])}</strong><br /><span className={HINT}>{i18n._(MEANS[h])}</span></span>
          </label>
        ))}
      </fieldset>

      <Fold name={t({ message: "Where each token lives", context: "Hypha tokens, h4" })}>
        {view.tokens.length === 0 && <p className={`${HINT} mt-1`}><Trans context="Hypha tokens, when there are none">No credit token here yet. Make one under Tokens.</Trans></p>}
        <ul className="mt-3 space-y-3">
          {view.tokens.map((row) => <Token key={row.slug} row={row} press={press} busy={busy} />)}
        </ul>
      </Fold>

      {view.watch.length > 0 && <Watch rows={view.watch} tokens={view.tokens} press={press} busy={busy} />}
      {/* Drawn again after a change, because its own switches follow where a token lives. */}
      <Fold name={t({ message: "The bridge", context: "Hypha tokens, h4" })}>
        <HyphaBridgePanel key={view.tokens.map((x) => `${x.slug}:${x.home}:${x.onlyThere}`).join()} password={password()} />
      </Fold>
    </div>
  );
}

type Press = (key: string, request: () => Promise<Response>, landed: string) => Promise<boolean>;

function Token({ row, press, busy }: { row: TokenHomeRow; press: Press; busy: string }) {
  const { t, i18n } = useLingui();
  const [asked, setAsked] = useState<HomePreview | null>(null);
  const [trouble, setTrouble] = useState("");
  const name = row.name;
  const waits = formatTokenAmount(row.waits.units, row.decimals);
  const waiting = row.waits.people;
  const kept = formatTokenAmount(row.kept.units, row.decimals);
  const keeping = row.kept.people;
  const started = row.onlyThere;
  const ready = row.state === "linked" || row.state === "quarantined";
  /** Somebody started it, and its day has not come. */
  const from = row.startsAt && Date.parse(row.startsAt) > Date.now() ? dayOf(row.startsAt) : null;

  const look = async (to: TokenHome) => {
    setTrouble("");
    const got = await ask<{ preview: HomePreview }>(fetch(`${API_BASE}/admin/hypha/homes/${encodeURIComponent(row.slug)}/preview?to=${to}`, { headers: authHeaders(password()) }));
    if (got.ok) setAsked(got.body.preview);
    else setTrouble(got.reason);
  };

  return (
    <li className={TILE}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-foreground">{name}</p>
        <span className={CHIP_SOFT}>{i18n._(HOME[row.home])}</span>
      </div>
      {row.home === "hypha" && !started && (
        <p className={`${HINT} mt-1`}>
          {from
            ? t({ message: `Everybody who holds it was told. It works here until ${from}, and then balances start going to Hypha.`, context: "Hypha tokens, a token whose day to go has been set" })
            : row.startsAt
            ? t({ message: "Started. Balances go as soon as the bridge is live and the module is on for members.", context: "Hypha tokens, a token whose day has come while the way there is closed" })
            : ready
            ? t({ message: "Chosen, and not running: it works here until the bridge is live and you start it.", context: "Hypha tokens, a token that should live on Hypha and does not yet" })
            : t({ message: "It works here until it is made on Hypha and linked below. Then you start it.", context: "Hypha tokens, a token that should live on Hypha and does not yet" })}
        </p>
      )}
      {started && waiting > 0 && <p className={`${HINT} mt-1`}>{t({ message: `${waits} waits here for a Hypha wallet. People: ${waiting}.`, context: "Hypha tokens, balances that cannot go yet" })}</p>}
      {started && keeping > 0 && <p className={`${HINT} mt-1`}>{t({ message: `${kept} stays here, because it came home or a move was taken back. People: ${keeping}.`, context: "Hypha tokens, balances that stay here" })}</p>}
      {started && row.keptBy.length > 0 && (
        <ul className="mt-2 space-y-1">
          {row.keptBy.map((p) => {
            const person = p.name;
            return (
              <li key={p.userId}>
                <button type="button" disabled={busy === `on:${row.slug}:${p.userId}`} className={BTN_SECONDARY}
                  onClick={() => void press(`on:${row.slug}:${p.userId}`, () => sendJson(`${API_BASE}/admin/hypha/homes/${encodeURIComponent(row.slug)}/send-on`, password(), { userId: p.userId }, "POST"), t({ message: "It waits for a list now", context: "Hypha tokens, toast after sending a kept balance on" }))}>
                  {t({ message: `Send ${person}'s on to Hypha`, context: "Hypha tokens, button: a steward sends one member's kept balance on" })}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {TOKEN_HOMES.filter((h) => h !== row.home || (h === "hypha" && ready && !row.startsAt)).map((h) => (
          <button key={h} type="button" onClick={() => void look(h)} className={BTN_SECONDARY} aria-label={`${name}: ${i18n._(HOME[h])}`}>
            {h === row.home ? t({ message: "Start it", context: "Hypha tokens, button that starts a token living on Hypha" }) : i18n._(HOME[h])}
          </button>
        ))}
      </div>
      {trouble && <p role="alert" className="mt-2 text-sm text-destructive">{trouble}</p>}
      {asked && <Choice p={asked} press={press} busy={busy} onClose={() => setAsked(null)} />}
    </li>
  );
}

const dayOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long" });
const LINE = "flex justify-between gap-4";

function Held({ held, decimals, children }: { held: HeldBy; decimals: number; children: ReactNode }) {
  const { t } = useLingui();
  const amount = formatTokenAmount(held.units, decimals);
  const people = held.people;
  return <div className={LINE}><dt>{children}</dt><dd>{t({ message: `${amount}, held by ${people}`, context: "Hypha tokens, an amount and how many people hold it" })}</dd></div>;
}

/** What one choice does, and the press that makes it. */
function Choice({ p, press, busy, onClose }: { p: HomePreview; press: Press; busy: string; onClose: () => void }) {
  const { t, i18n } = useLingui();
  const [typed, setTyped] = useState("");
  const name = p.name;
  const field = `hypha-home-${p.slug}`;
  const named = !p.starts || typed.trim().toLowerCase() === name.trim().toLowerCase();
  const prices = p.prices.join(", ");
  const days = p.noticeDays;
  const starts = dayOf(new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString());
  return (
    <form className="mt-4 space-y-3 border-t border-border pt-4" onSubmit={async (e) => {
      e.preventDefault();
      if (await press(`home:${p.slug}`, () => sendJson(`${API_BASE}/admin/hypha/homes/${encodeURIComponent(p.slug)}`, password(), { home: p.to, confirm: typed }, "POST"), t({ message: `Saved where ${name} lives`, context: "Hypha tokens, toast after choosing a home" }))) onClose();
    }}>
      <p className="text-sm text-foreground"><strong>{i18n._(HOME[p.to])}.</strong> {i18n._(MEANS[p.to])}</p>
      {p.to === "hypha" ? (
        <dl className="max-w-md space-y-1 text-sm text-foreground" data-testid="home-preview">
          <Held held={p.goes} decimals={p.decimals}><Trans context="Hypha tokens, preview row">Goes to Hypha wallets</Trans></Held>
          <Held held={p.waits} decimals={p.decimals}><Trans context="Hypha tokens, preview row">Waits here for a wallet</Trans></Held>
          {p.kept.people > 0 && <Held held={p.kept} decimals={p.decimals}><Trans context="Hypha tokens, preview row">Kept here by choice</Trans></Held>}
          {p.elsewhere.units > 0 && (
            <div className={LINE}><dt><Trans context="Hypha tokens, preview row">Held by the village and its ventures, and stays</Trans></dt><dd>{formatTokenAmount(p.elsewhere.units, p.decimals)}</dd></div>
          )}
        </dl>
      ) : p.from === "hypha" && <p className={HINT}><Trans context="Hypha tokens, when a token comes back to the village">Members can send and spend it here again. What is on Hypha stays there until its owner brings it home.</Trans></p>}
      {p.prices.length > 0 && (
        <p role="note" className="rounded-lg border border-notice/60 px-4 py-3 text-sm text-foreground">
          {t({ message: `Nobody could pay for these any more, so price them in another token: ${prices}.`, context: "Hypha tokens, rooms and gatherings still priced in the token" })}
        </p>
      )}
      {p.refused && <p role="alert" className="text-sm text-destructive">{p.refused.error}</p>}
      {p.starts && !p.refused && (
        <div>
          <p className="mb-3 text-sm text-foreground">
            {days > 0
              ? t({ message: `Everybody who holds it is told now, and balances start going on ${starts}. You can change your mind until then, and after.`, context: "Hypha tokens, what starting does, with the day it begins" })
              : t({ message: "Everybody who holds it is told now, and balances start going at once.", context: "Hypha tokens, what starting does, with no days of notice" })}
          </p>
          <label htmlFor={field} className={LABEL}>{t({ message: `Type ${name} to start`, context: "Hypha tokens, label of the box that confirms" })}</label>
          {/* textbox-ok: the token's own name, typed to confirm */}
          <input id={field} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={`${FIELD} mt-1 max-w-60`} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!!p.refused || !named || busy === `home:${p.slug}`} className={BTN_PRIMARY}><Trans context="Hypha tokens, button that saves where a token lives">Choose this</Trans></button>
        <button type="button" onClick={onClose} className={BTN_SECONDARY}><Trans context="Hypha tokens, button">Not now</Trans></button>
      </div>
    </form>
  );
}

function Watch({ rows, tokens, press, busy }: { rows: WatchRow[]; tokens: TokenHomeRow[]; press: Press; busy: string }) {
  const { t, i18n } = useLingui();
  const nameOf = (subject: string) => {
    const at = subject.indexOf(":");
    const ref = subject.slice(at + 1);
    return subject.startsWith("token:") ? tokens.find((x) => x.slug === ref)?.name ?? ref : t({ message: `Space ${ref}`, context: "Hypha watch, a space by its number" });
  };
  return (
    <Fold name={t({ message: "What we watch on Hypha", context: "Hypha watch, h4" })}>
      <p className={`${HINT} mt-1`}><Trans context="Hypha watch, what it is for">Read once a day. A token whose contract changes stops by itself, both ways.</Trans></p>
      <ul className="mt-3 space-y-2 text-sm text-foreground">
        {rows.map((w) => (
          <li key={w.subject} className={TILE}>
            <p className="font-semibold">{nameOf(w.subject)}{w.checkedAt && <span className={`${HINT} font-normal`}> {new Date(w.checkedAt).toLocaleString()}</span>}</p>
            {w.findings.length === 0
              ? <p className={HINT}><Trans context="Hypha watch, nothing found">As it should be.</Trans></p>
              : <ul className="list-disc pl-5">{w.findings.map((f) => <li key={f.code + f.detail}>{FOUND[f.code] ? i18n._(FOUND[f.code]) : f.code} <span className="break-all">{f.detail}</span></li>)}</ul>}
          </li>
        ))}
      </ul>
      <button type="button" disabled={busy === "watch"} className={`${BTN_SECONDARY} mt-3`}
        onClick={() => void press("watch", () => sendJson(`${API_BASE}/admin/hypha/watch/run`, password(), {}, "POST"), t({ message: "Looked at Hypha", context: "Hypha watch, toast" }))}>
        <Trans context="Hypha watch, button">Look now</Trans>
      </button>
    </Fold>
  );
}
