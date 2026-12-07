/**
 * THANKS FOR FIXES (the Store's view, `/admin?place=store&view=fix-thanks`; docs/FIX_DESK_SPEC.md section 7a).
 *
 * Rye, 4 Dec 2026: "1. Only send tokens when confirmed, token sending is in the store with a list of which accounts did
 * what changes and how many total tokens (so I can confirm a total amount for an account or piecemeal)", and "2. ...
 * with a setting in the store for me to edit these numbers".
 *
 * At the top the settings, each saved through the dial route every dial saves through (`PUT /api/admin/variables/:key`,
 * its own refusals said in its own words). Then one card per account: every change they helped with, what is owed and
 * what was sent. The presses are drawn only for a reader the server says may press (`maySend`); everyone else reads the
 * list with one line saying who sends. A send opens one slip (the kit's receipt) that states the account, how many,
 * the total and the token before anything moves, and after the press it reads back exactly what the server answered.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, EYEBROW, FIELD, H2, HINT, LABEL, LEDE, TILE } from "@/components/journey/look";
import { KitSlip, type SlipRecord } from "@/components/kit/KitSlip";
import { KitTextBox } from "@/components/kit/textBox";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { THANKS_DIALS, type FixSize, type SendAnswer, type ThanksAccount, type ThanksItem, type ThanksView } from "@shared/fixThanks";
import { ownAccount, pressFigure, readSendAnswer, readThanksView } from "./fixThanks";
import { useTokenName, useTokenNameLower } from "@/hooks/useTokenNames";

type Load = { phase: "loading" } | { phase: "ready"; view: ThanksView } | { phase: "failed"; said: string };

async function call(path: string, token: string, method: "GET" | "POST" | "PUT", body?: unknown): Promise<{ ok: boolean; body: unknown; said: string }> {
  const r = await fetch(`${API_BASE}${path}`, {
    method,
    headers: authHeaders(token, body === undefined ? undefined : { "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const b = await r.json().catch(() => null);
  return { ok: r.ok, body: b, said: r.ok ? "" : refusal(b, "") };
}

export default function FixThanksView({ token }: { token: string }) {
  const { t } = useLingui();
  // The recognition token's name is the village's own (client/src/hooks/useTokenNames.ts), never written here.
  const recognition = useTokenName();
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const [said, setSaid] = useState<string | null>(null);
  // The slip keeps the figure it opened with, so after the press it still states what was asked for.
  const [slip, setSlip] = useState<{ userId: string; reportId: string | null; figure: ReturnType<typeof pressFigure> } | null>(null);
  const [answer, setAnswer] = useState<SendAnswer | null>(null);
  const [skipping, setSkipping] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  // The answer the press got, read back by the slip after it lands (state set in the same press is not yet visible there).
  const lastAnswer = useRef<SendAnswer | null>(null);

  const reload = useCallback(async () => {
    const r = await call("/admin/fix-thanks", token, "GET");
    const view = r.ok ? readThanksView(r.body) : null;
    setLoad(view ? { phase: "ready", view } : { phase: "failed", said: r.said || t({ message: "The list could not be read. Try again in a moment.", context: "the Store, thanks for fixes: a failed read" }) });
    return view;
  }, [token, t]);
  useEffect(() => {
    void reload();
  }, [reload]);

  if (load.phase === "loading") return <p className={HINT} role="status">{t({ message: "Loading thanks for fixes...", context: "the Store, thanks for fixes: loading" })}</p>;
  if (load.phase === "failed") return <p className="text-sm text-destructive" data-store-thanks="failed">{load.said}</p>;
  const v = load.view;
  const tokenName = v.tokenName ?? t({ message: "tokens", context: "the Store, thanks for fixes: the token's name when none is chosen" });
  const gratitude = v.settings.token === "gratitude";

  /** A small press that moves nothing: say what the server said, then read the list again. */
  const press = async (path: string, body: unknown, done: string) => {
    const r = await call(path, token, "POST", body);
    setSaid(r.ok ? done : r.said || t({ message: "That did not go through. Nothing changed.", context: "the Store, thanks for fixes: a refusal with no words" }));
    await reload();
  };

  const sizeWord: Record<FixSize, string> = {
    small: t({ message: "small", context: "the Store, thanks for fixes: a fix's size" }),
    medium: t({ message: "medium", context: "the Store, thanks for fixes: a fix's size" }),
    large: t({ message: "large", context: "the Store, thanks for fixes: a fix's size" }),
  };
  /**
   * A fix's size and who set it, as one short phrase with no word said twice (the live test of 1.4.48 read "small,
   * nobody sized it, so it counts as small"). Keyed by the union, so a new way of sizing cannot draw an empty phrase.
   */
  const sizePhrase: Record<ThanksItem["sizeBy"], (size: string) => string> = {
    person: (size) => t({ message: `${size}, set by a person`, context: "the Store, thanks for fixes: a fix's size, set by a person at the desk" }),
    builder: (size) => t({ message: `${size}, from the builder's own count`, context: "the Store, thanks for fixes: a fix's size, from the files and lines the builder measured" }),
    judge: (size) => t({ message: `${size}, the judge's call`, context: "the Store, thanks for fixes: a fix's size, as the judge guessed it" }),
    none: () => t({ message: "nobody sized it yet, so it counts as small", context: "the Store, thanks for fixes: a fix nobody sized" }),
  };
  const stateWord = (i: ThanksItem): string => {
    switch (i.state) {
      case "owed":
        return t({ message: `Owed: ${i.amount} ${tokenName}`, context: "the Store, thanks for fixes: an item's state" });
      case "sent":
        return t({ message: `Sent: ${i.sentAmount ?? 0} ${v.choices.find((c) => c.slug === i.sentToken)?.name ?? i.sentToken ?? ""}`, context: "the Store, thanks for fixes: an item's state" });
      case "pending":
        return t({ message: "Waiting for a second person who holds the mint power to sign it, in the Store's mint requests", context: "the Store, thanks for fixes: an item's state" });
      case "skipped":
        return t({ message: `Skipped: ${i.note ?? ""}`, context: "the Store, thanks for fixes: an item's state" });
      case "sending":
        return t({ message: "A send stopped part way. Check it to see whether it moved.", context: "the Store, thanks for fixes: an item's state" });
      default:
        return "";
    }
  };
  const day = (iso: string | null) => {
    const at = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(at) ? new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  };

  const account = slip ? v.accounts.find((a) => a.userId === slip.userId) ?? null : null;
  const figure = slip ? slip.figure : null;

  return (
    <div className="space-y-6" data-store-view="fix-thanks">
      <header className="space-y-2">
        <h2 className={H2}>{t({ message: "Thanks for fixes", context: "the Store, thanks for fixes: heading" })}</h2>
        <p className={LEDE}>
          {t({ message: "Everyone whose report became a fix that is live, and that someone confirmed works. Send each person their thanks all at once, or one fix at a time.", context: "the Store, thanks for fixes: lede" })}
        </p>
      </header>

      {/* Why nothing can be sent yet (the Game not started, no token chosen): information, said in the notice colour. */}
      {v.blocked ? <p className="text-sm text-notice" data-store-thanks-blocked="">{v.blocked}</p> : null}
      {!v.maySend ? <p className={HINT} data-store-thanks-readonly="">{v.whoMaySend}</p> : null}
      {said ? <p className="text-sm text-foreground" role="status" data-store-thanks-said="">{said}</p> : null}

      {answer ? (
        <section className={`${TILE} space-y-2`} data-store-thanks-answer="" aria-live="polite">
          <p className={EYEBROW}>{t({ message: "What the server answered", context: "the Store, thanks for fixes: after a send" })}</p>
          <p className="text-sm font-semibold text-foreground">{answer.summary}</p>
          <ul className="store-thanks-lines">
            {answer.items.map((i) => (
              <li key={`${i.reportId}:${i.userId}`} data-outcome={i.outcome} className="text-sm text-foreground">
                {i.said}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {slip && account && figure ? (
        <KitSlip
          title={t({ message: `Thanks to ${account.name}`, context: "the Store, thanks for fixes: the slip's heading" })}
          moves={{
            lines: figure.items.map((i) => ({
              from: { kind: "account" as const, name: gratitude ? t({ message: "Game Builder", context: "the Store, thanks for fixes: who gives the recognition token" }) : t({ message: "Minted new", context: "the Store, thanks for fixes: a holder" }) },
              to: { kind: "person" as const, name: account.name },
              amount: i.amount,
              unit: { kind: "token" as const, name: tokenName, decimals: 0 },
              what: i.title ?? t({ message: "A fix with no title", context: "the Store, thanks for fixes: an item with no title" }),
            })),
          }}
          told={{
            people: [{ name: account.name }],
            notice: { title: gratitude ? t({ message: "Game Builder thanks you for your feedback: the fix's title.", context: "the Store, thanks for fixes: the notice" }) : t({ message: "Thanks for helping fix: the fix's title", context: "the Store, thanks for fixes: the notice" }), body: t({ message: `The amount and ${tokenName}.`, context: "the Store, thanks for fixes: the notice's body" }) },
            count: t({ message: `${figure.count} notices, one for each fix`, context: "the Store, thanks for fixes: how many notices" }),
          }}
          undo={{ kind: "new-line" }}
          power={{
            power: t({ message: "As a holder of the mint power", context: "the Store, thanks for fixes: the power used" }),
            second: gratitude
              ? t({ message: `Game Builder gives at most ${v.settings.gratitudeMoonCap} ${recognition} a moon. Past it, the rest waits for next moon.`, context: "the Store, thanks for fixes: the limit" })
              : t({ message: "Above what one person may mint alone, a second holder of the mint power signs it.", context: "the Store, thanks for fixes: the second signer" }),
          }}
          actLabel={t({ message: `Send ${account.name} ${figure.count} thanks, ${figure.total} ${tokenName} in all`, context: "the Store, thanks for fixes: the press, naming the account, the count, the total and the token" })}
          onAct={async () => {
            const r = await call("/admin/fix-thanks/send", token, "POST", slip.reportId ? { userId: account.userId, reportIds: [slip.reportId] } : { userId: account.userId });
            if (!r.ok) return { ok: false, said: r.said || t({ message: "That send did not go through. Nothing moved.", context: "the Store, thanks for fixes: a refusal with no words" }) };
            const a = readSendAnswer(r.body);
            if (!a) return { ok: false, said: t({ message: "The answer could not be read. Read the list again before sending anything more.", context: "the Store, thanks for fixes: an unreadable answer" }) };
            lastAnswer.current = a;
            setAnswer(a);
            return { ok: true };
          }}
          readBack={async (): Promise<SlipRecord> => {
            await reload();
            const a = lastAnswer.current;
            return { rows: (a?.items ?? []).map((i) => ({ label: i.said })), note: a?.summary };
          }}
          onClose={() => setSlip(null)}
        />
      ) : null}

      {v.accounts.length === 0 ? (
        <p className={HINT} data-store-thanks-empty="">{t({ message: "Nobody is owed thanks yet. When a fix someone reported goes live and is confirmed, they appear here.", context: "the Store, thanks for fixes: empty" })}</p>
      ) : (
        <ul className="store-thanks-accounts">
          {v.accounts.map((a) => (
            <AccountCard
              key={a.userId}
              a={a}
              own={ownAccount(v, a)}
              view={v}
              tokenName={tokenName}
              sizeWord={sizeWord}
              sizePhrase={sizePhrase}
              stateWord={stateWord}
              day={day}
              onSend={(reportId) => {
                setAnswer(null);
                setSlip({ userId: a.userId, reportId, figure: pressFigure(a, reportId) });
              }}
              onSize={(rootId, size) => press("/admin/fix-thanks/size", { rootId, size }, t({ message: "The size is changed.", context: "the Store, thanks for fixes: after a size change" }))}
              onUnskip={(reportId) => press("/admin/fix-thanks/unskip", { reportId, userId: a.userId }, t({ message: "It is owed again.", context: "the Store, thanks for fixes: after un-skip" }))}
              onResolve={(reportId) => press("/admin/fix-thanks/resolve", { reportId, userId: a.userId }, t({ message: "Checked against the ledger. The list shows where it stands now.", context: "the Store, thanks for fixes: after a check" }))}
              skipping={skipping}
              setSkipping={(id) => {
                setSkipping(id);
                setWhy("");
              }}
              why={why}
              setWhy={setWhy}
              onSkip={async (reportId) => {
                await press("/admin/fix-thanks/skip", { reportId, userId: a.userId, why }, t({ message: "Skipped. Nothing moved.", context: "the Store, thanks for fixes: after a skip" }));
                setSkipping(null);
              }}
            />
          ))}
        </ul>
      )}

      <section className="space-y-2" data-store-thanks-waiting="">
        <h3 className={EYEBROW}>{t({ message: "Waiting for someone to say it is fixed", context: "the Store, thanks for fixes: the waiting list's heading" })}</h3>
        {v.waiting.length === 0 ? (
          <p className={HINT}>{t({ message: "No live fix is waiting to be confirmed.", context: "the Store, thanks for fixes: nothing waiting" })}</p>
        ) : (
          <ul className="store-thanks-lines">
            {v.waiting.map((w) => (
              <li key={w.rootId} className={`${TILE} space-y-1`} data-store-thanks-wait={w.rootId}>
                <p className="text-sm font-semibold text-foreground">{w.title ?? t({ message: "A fix with no title", context: "the Store, thanks for fixes: an item with no title" })}</p>
                <p className={HINT}>{t({ message: `Live since ${day(w.liveAt)}. ${w.people} reported it. Nobody has said whether it works yet.`, context: "the Store, thanks for fixes: a waiting fix" })}</p>
                {v.mayConfirm ? (
                  <button type="button" className={BTN_SECONDARY} onClick={() => void press("/admin/fix-thanks/confirm", { rootId: w.rootId }, t({ message: "Confirmed. Its reporters are now owed thanks.", context: "the Store, thanks for fixes: after confirming" }))}>
                    {t({ message: "Confirm it works", context: "the Store, thanks for fixes: a founder's press" })}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {!v.mayConfirm && v.waiting.length > 0 ? <p className={HINT}>{t({ message: "A founder confirms a fix works when nobody who reported it has answered.", context: "the Store, thanks for fixes: who confirms" })}</p> : null}
      </section>

      {/* The amounts and the token come after the work, folded: set once, read rarely. Open when nothing can be sent. */}
      <Settings view={v} token={token} onSaved={reload} />
    </div>
  );
}

interface CardProps {
  a: ThanksAccount;
  own: boolean;
  view: ThanksView;
  tokenName: string;
  sizeWord: Record<FixSize, string>;
  sizePhrase: Record<ThanksItem["sizeBy"], (size: string) => string>;
  stateWord: (i: ThanksItem) => string;
  day: (iso: string | null) => string;
  onSend: (reportId: string | null) => void;
  onSize: (rootId: string, size: FixSize) => void;
  onUnskip: (reportId: string) => void;
  onResolve: (reportId: string) => void;
  skipping: string | null;
  setSkipping: (id: string | null) => void;
  why: string;
  setWhy: (v: string) => void;
  onSkip: (reportId: string) => Promise<void>;
}

function AccountCard({ a, own, view, tokenName, sizeWord, sizePhrase, stateWord, day, onSend, onSize, onUnskip, onResolve, skipping, setSkipping, why, setWhy, onSkip }: CardProps) {
  const { t } = useLingui();
  const all = pressFigure(a, null);
  const may = view.maySend && !own && !view.blocked;
  const sent = Object.entries(a.sent).map(([slug, n]) => `${n} ${view.choices.find((c) => c.slug === slug)?.name ?? slug}`).join(", ");
  return (
    <li className={`${CARD} store-thanks-card space-y-3`} data-store-thanks-account={a.userId}>
      <div className="store-thanks-head">
        <p className="text-base font-semibold text-foreground">{a.name}</p>
        <p className="text-sm text-foreground">
          {t({ message: `Owed ${a.owed} ${tokenName}`, context: "the Store, thanks for fixes: an account's total owed" })}
          {sent ? ` · ${t({ message: `Sent before: ${sent}`, context: "the Store, thanks for fixes: an account's total sent" })}` : ""}
        </p>
        {may && all.count > 0 ? (
          <button type="button" className={BTN_PRIMARY} data-store-thanks-send-all="" onClick={() => onSend(null)}>
            {t({ message: `Send all (${all.total} ${tokenName})`, context: "the Store, thanks for fixes: send everything owed to one person" })}
          </button>
        ) : null}
      </div>
      {own ? <p className={HINT}>{t({ message: "These are your own reports. Another holder of the mint power sends your thanks.", context: "the Store, thanks for fixes: the reader's own account" })}</p> : null}
      <ul className="store-thanks-lines">
        {a.items.map((i) => (
          <li key={i.reportId} className="store-thanks-item space-y-1" data-store-thanks-item={i.reportId} data-state={i.state}>
            <p className="text-sm font-semibold text-foreground">{i.title ?? t({ message: "A fix with no title", context: "the Store, thanks for fixes: an item with no title" })}</p>
            <p className={HINT} data-store-thanks-line="">
              {i.role === "reported" ? t({ message: "Reported it", context: "the Store, thanks for fixes: the person's part" }) : t({ message: "Also reported it", context: "the Store, thanks for fixes: the person's part" })}
              {" · "}
              {sizePhrase[i.sizeBy](sizeWord[i.size])}
              {" · "}
              {i.confirmedHow === "founder"
                ? t({ message: `Confirmed by a founder on ${day(i.confirmedAt)}`, context: "the Store, thanks for fixes: how it was confirmed" })
                : t({ message: `A reporter said it is fixed. Live since ${day(i.confirmedAt)}`, context: "the Store, thanks for fixes: how it was confirmed" })}
            </p>
            <p className="text-sm text-foreground">{stateWord(i)}</p>
            <div className="store-thanks-acts">
              {may && i.state === "owed" && i.role === "reported" ? (
                <label className="store-thanks-size">
                  <span className={LABEL}>{t({ message: "Size", context: "the Store, thanks for fixes: the size picker" })}</span>
                  <select className={FIELD} value={i.size} onChange={(e) => onSize(i.rootId, e.target.value as FixSize)}>
                    {(["small", "medium", "large"] as const).map((s) => (
                      <option key={s} value={s}>
                        {sizeWord[s]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {may && i.state === "owed" && i.amount > 0 ? (
                <button type="button" className={BTN_SECONDARY} onClick={() => onSend(i.reportId)}>
                  {t({ message: "Send", context: "the Store, thanks for fixes: send one item" })}
                </button>
              ) : null}
              {may && i.state === "owed" ? (
                <button type="button" className={BTN_SECONDARY} onClick={() => setSkipping(skipping === i.reportId ? null : i.reportId)}>
                  {t({ message: "Skip", context: "the Store, thanks for fixes: skip one item" })}
                </button>
              ) : null}
              {view.maySend && i.state === "skipped" ? (
                <button type="button" className={BTN_SECONDARY} onClick={() => onUnskip(i.reportId)}>
                  {t({ message: "Un-skip", context: "the Store, thanks for fixes: owe a skipped item again" })}
                </button>
              ) : null}
              {view.maySend && i.state === "sending" ? (
                <button type="button" className={BTN_SECONDARY} onClick={() => onResolve(i.reportId)}>
                  {t({ message: "Check it", context: "the Store, thanks for fixes: settle a send that stopped part way" })}
                </button>
              ) : null}
            </div>
            {skipping === i.reportId ? (
              <div className="space-y-2" data-store-thanks-skip="">
                <label className={LABEL} htmlFor={`skip-${i.reportId}`}>
                  {t({ message: "Why is this one skipped? The sentence is kept with it.", context: "the Store, thanks for fixes: the skip box" })}
                </label>
                <KitTextBox id={`skip-${i.reportId}`} value={why} onChange={(e) => setWhy(e.target.value)} />
                <button type="button" className={BTN_SECONDARY} disabled={!why.trim()} onClick={() => void onSkip(i.reportId)}>
                  {t({ message: "Skip it", context: "the Store, thanks for fixes: confirm the skip" })}
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </li>
  );
}

/** The four amounts and the token, at the top: each saved through the dial route, its refusal said in its own words. */
function Settings({ view, token, onSaved }: { view: ThanksView; token: string; onSaved: () => Promise<unknown> }) {
  const { t } = useLingui();
  const recognition = useTokenName();
  const recognitionLower = useTokenNameLower();
  const s = view.settings;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<Record<string, string>>({});
  const save = async (key: string, value: string) => {
    const r = await call(`/admin/variables/${encodeURIComponent(key)}`, token, "PUT", { value });
    setSaid((m) => ({ ...m, [key]: r.ok ? t({ message: "Saved.", context: "the Store, thanks for fixes: a setting saved" }) : r.said || t({ message: "That was not saved. Nothing changed.", context: "the Store, thanks for fixes: a setting refused" }) }));
    if (r.ok) {
      setDrafts((d) => {
        const { [key]: _, ...rest } = d;
        return rest;
      });
      await onSaved();
    }
  };
  const rows: Array<{ key: string; label: string; value: number; line?: string }> = [
    { key: THANKS_DIALS.small, label: t({ message: "A small fix, and everyone who also reported a fix", context: "the Store, thanks for fixes: a setting" }), value: s.small },
    { key: THANKS_DIALS.medium, label: t({ message: "A medium fix", context: "the Store, thanks for fixes: a setting" }), value: s.medium },
    { key: THANKS_DIALS.large, label: t({ message: "A large fix", context: "the Store, thanks for fixes: a setting" }), value: s.large },
    {
      key: THANKS_DIALS.gratitudeMoonCap,
      label: t({ message: `Most ${recognition} Game Builder gives in a moon`, context: "the Store, thanks for fixes: a setting" }),
      value: s.gratitudeMoonCap,
      line: t({ message: `The most ${recognitionLower} Game Builder gives in one moon. The ${recognitionLower} each person received decides their share of the moon's pool.`, context: "the Store, thanks for fixes: what the moon limit does" }),
    },
  ];
  const chosen = view.choices.find((c) => c.slug === s.token) ?? null;
  const meaning = (way: "game_builder" | "mint") =>
    way === "game_builder"
      ? t({ message: "Given by Game Builder. The village mints it, up to its limit each moon.", context: "the Store, thanks for fixes: what paying in the recognition token means" })
      : t({ message: "The village mints it, as the Treasury's mint does, under the same limits.", context: "the Store, thanks for fixes: what paying in a minted token means" });
  return (
    <details className={`${TILE} group space-y-3`} open={!chosen} data-store-thanks-settings="" data-store-thanks-settings-open={!chosen ? "" : undefined}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <h3 id="store-thanks-settings" className={EYEBROW}>{t({ message: "Settings", context: "the Store, thanks for fixes: the settings' heading" })}</h3>
        <ChevronDown className="size-5 shrink-0 text-notice transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="store-thanks-settings">
        {rows.map((r) => (
          <label key={r.key} className="space-y-1 block" data-store-thanks-dial={r.key}>
            <span className={LABEL}>{r.label}</span>
            <span className="store-thanks-row">
              <input className={FIELD} type="number" inputMode="numeric" min={0} value={drafts[r.key] ?? String(r.value)} onChange={(e) => setDrafts((d) => ({ ...d, [r.key]: e.target.value }))} />
              <button type="button" className={BTN_SECONDARY} disabled={drafts[r.key] === undefined} onClick={() => void save(r.key, drafts[r.key] ?? String(r.value))}>
                {t({ message: "Save", context: "the Store, thanks for fixes: save a setting" })}
              </button>
            </span>
            {r.line ? <span className={`${HINT} block`}>{r.line}</span> : null}
            {said[r.key] ? <span className="text-sm text-foreground block" role="status">{said[r.key]}</span> : null}
          </label>
        ))}
        <label className="space-y-1 block" data-store-thanks-dial={THANKS_DIALS.token}>
          <span className={LABEL}>{t({ message: "Thanks are paid in", context: "the Store, thanks for fixes: the token selector" })}</span>
          <select className={FIELD} value={chosen ? s.token : ""} onChange={(e) => e.target.value && void save(THANKS_DIALS.token, e.target.value)}>
            {!chosen ? <option value="">{t({ message: "Choose how thanks are paid", context: "the Store, thanks for fixes: no token chosen" })}</option> : null}
            {view.choices.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          {chosen ? <span className={`${HINT} block`}>{meaning(chosen.way)}</span> : null}
          {said[THANKS_DIALS.token] ? <span className="text-sm text-foreground block" role="status">{said[THANKS_DIALS.token]}</span> : null}
        </label>
      </div>
      {!chosen ? <p className="text-sm text-destructive">{t({ message: "Nothing can be sent until you choose how thanks are paid.", context: "the Store, thanks for fixes: no token chosen" })}</p> : null}
      {view.gameBuilderLeft !== null ? (
        <p className={HINT}>{t({ message: `Game Builder can still give ${view.gameBuilderLeft} ${recognition} this moon.`, context: "the Store, thanks for fixes: the moon's room" })}</p>
      ) : null}
    </details>
  );
}
