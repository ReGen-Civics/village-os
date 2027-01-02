/**
 * MOVING TOKENS TO HYPHA AND BACK, from the member's side.
 *
 * A member moves some of a token out, a steward lists it, the stewards vote on
 * Hypha, and it arrives in the member's own wallet there. To bring it home they
 * send it back from that wallet. What this card has to say plainly is where the
 * tokens are at each step, and, before the first move, that Hypha is public.
 *
 * Where the village's own contract delivers a token (0484) there is no list and
 * no vote, and the words for that token say so.
 *
 * It draws nothing when the bridge is closed here and this member has nothing
 * behind it. A member who does have something there always sees the way home,
 * whichever of their wallets it is in, and wherever the token lives. The one
 * exception is a token the stewards have stopped: then the card says so, and
 * tells nobody to send it anywhere.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { BridgeMoveState, BridgeTokenView, MyBridge, WalletProof } from "@shared/hyphaBridge";
import { authToken } from "@/lib/gameApi";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { useModule } from "@/modules/ModuleProvider";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL, LINK_DOOR } from "@/components/journey/look";
import CopyAddress from "./CopyAddress";
import { amountWords, ask, freshNonce, nothingToShow, typedUnits } from "./bridgeApi";

const headers = (): Record<string, string> => {
  const token = authToken();
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
};

const PROOF: Record<WalletProof, MessageDescriptor> = {
  "steward-checked": msg({ message: "checked by a steward", context: "Hypha bridge, how a member's wallet was linked" }),
  signed: msg({ message: "proven by your signature", context: "Hypha bridge, how a member's wallet was linked" }),
  "hypha-signin": msg({ message: "confirmed by Hypha", context: "Hypha bridge, how a member's wallet was linked" }),
};

const MOVE_STATE: Record<BridgeMoveState, MessageDescriptor> = {
  held: msg({ message: "Waiting for a steward to put it on a list", context: "Hypha bridge, where a move stands" }),
  listed: msg({ message: "On a list. The stewards vote on it on Hypha", context: "Hypha bridge, where a move stands" }),
  confirmed: msg({ message: "Arrived in your wallet on Hypha", context: "Hypha bridge, where a move stands" }),
  refunded: msg({ message: "Did not go. It is back in your balance here", context: "Hypha bridge, where a move stands" }),
  released: msg({ message: "Home again, in your balance here", context: "Hypha bridge, where a move stands" }),
  unclaimed: msg({ message: "Arrived, and a steward has to look at it", context: "Hypha bridge, where a move stands" }),
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long" });

const RECENT = 8;

/** An edged tile, as the rest of the Wallet page draws them. */
const BOX = "rounded-lg border border-border px-4 py-3";

export default function HyphaBridgeCard({ onMoved }: {
  /** Called when a balance on this page has changed. */
  onMoved?: () => void;
}) {
  const { t, i18n } = useLingui();
  // Only for a read that failed: a village that never turned Hypha on hears nothing about it.
  const hyphaOn = !!useModule("hypha");
  const [mine, setMine] = useState<MyBridge | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<{ slug: string; what: "move" | "home" } | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState("");

  const load = useCallback(async () => {
    const got = await ask<MyBridge>(fetch("/api/hypha/bridge/me", { headers: headers() }));
    if (got.ok && Array.isArray(got.body?.tokens) && Array.isArray(got.body?.moves)) {
      setMine(got.body);
      setFailed(false);
      return;
    }
    // 404 is a village with no bridge at all: a state, not a fault.
    setFailed(got.ok || got.status !== 404);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const press = async (busy: string, path: string, landed: string) => {
    setCancelling(busy);
    setError("");
    setNotice("");
    const got = await ask(fetch(`/api/hypha/bridge/${path}`, { method: "POST", headers: headers(), body: "{}" }));
    setCancelling("");
    if (got.ok) {
      setNotice(landed);
      onMoved?.();
    } else {
      setError(got.reason);
    }
    await load();
  };

  const cancel = (id: string) => press(id, `moves/${encodeURIComponent(id)}/cancel`, t({ message: "Cancelled. The tokens are back in your balance here.", context: "Hypha bridge, after cancelling a move" }));

  if (!mine) {
    if (!failed || !hyphaOn) return null;
    return (
      <div className="rounded-xl border border-border bg-card p-5">
        <p className={HINT}>
          <Trans context="Hypha bridge, when the member's card would not load">Your Hypha moves didn't load.</Trans>{" "}
          <button type="button" onClick={() => void load()} className={LINK_DOOR}>
            <Trans context="Hypha bridge, button">Try again</Trans>
          </button>
        </p>
      </div>
    );
  }
  if (nothingToShow(mine)) return null;

  const moves = [...mine.moves].sort((a, b) => b.moveNo - a.moveNo);
  const firstMove = !mine.moves.some((m) => m.direction === "out");
  const wayHome = mine.tokens.some(comesHome);
  const movingOpen = mine.moduleOn && mine.mode === "live" && !mine.paused;

  return (
    <section aria-labelledby="hypha-bridge-title" className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h2 id="hypha-bridge-title" className="text-sm font-semibold text-foreground">
          <Trans context="Hypha bridge, h2 on the member's card">Move tokens to Hypha and back</Trans>
        </h2>
        <p className={`${HINT} mt-1`}>
          <Trans context="Hypha bridge, what the member's card is for">A token is in one place at a time: here, or in your own wallet on Hypha.</Trans>
        </p>
      </div>

      {!movingOpen && (
        <p role="note" className={`${BOX} text-sm text-foreground`}>
          {!mine.moduleOn || mine.mode === "off"
            ? wayHome
              ? t({ message: "Moving to Hypha is closed in this village just now. What you hold there is still yours, and you can bring it home.", context: "Hypha bridge, notice while moving out is closed" })
              : t({ message: "Moving to Hypha is closed in this village just now. What you hold there is still yours.", context: "Hypha bridge, notice while moving out is closed" })
            : mine.paused
              ? wayHome
                ? t({ message: "New moves to Hypha are paused. You can still bring tokens home.", context: "Hypha bridge, notice while paused" })
                : t({ message: "New moves to Hypha are paused.", context: "Hypha bridge, notice while paused" })
              : t({ message: "The stewards are testing the bridge, so nobody can move tokens to Hypha yet.", context: "Hypha bridge, notice while the bridge only practises" })}
        </p>
      )}

      {notice && <p role="status" className="rounded-lg bg-notice/10 px-4 py-2.5 text-sm text-foreground">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-2.5 text-sm text-destructive">{error}</p>}

      <div>
        <p className={LABEL}><Trans context="Hypha bridge, label over the member's wallet address">Your wallet on Hypha</Trans></p>
        {mine.wallet ? (
          <p className="mt-1 text-sm text-foreground">
            <code className="break-all font-mono">{mine.wallet.address}</code>{" "}
            <span className={CHIP_SOFT}>{i18n._(PROOF[mine.wallet.proof])}</span>
          </p>
        ) : (
          <p className={`${HINT} mt-1`}>
            <Trans context="Hypha bridge, when the member has no linked wallet">None linked yet. Ask a steward to link yours: show them the address in your Hypha profile.</Trans>
          </p>
        )}
      </div>

      {mine.tokens.length === 0 ? (
        <p className={HINT}><Trans context="Hypha bridge, when no token can move">No token here can move to Hypha yet.</Trans></p>
      ) : (
        <ul className="space-y-3">
          {mine.tokens.map((tok) => {
            const isOpen = open?.slug === tok.slug ? open.what : null;
            const onItsWay = mine.moves.some((m) => m.token === tok.slug && m.direction === "out" && (m.state === "held" || m.state === "listed"));
            // A token that lives on Hypha goes by itself, except to a wallet so new that only its owner sends there yet.
            const canMove = movingOpen && tok.canMove && !!mine.wallet && !onItsWay && (!tok.onlyThere || !!tok.worksHere);
            const canComeHome = comesHome(tok);
            const name = tok.name;
            return (
              <li key={tok.slug} className={BOX}>
                <p className="font-semibold text-foreground">{tok.name}</p>
                <dl className="mt-2 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-muted-foreground"><Trans context="Hypha bridge, how much of a token is held in the village">Here</Trans></dt>
                    <dd className="text-lg font-bold text-foreground">{formatTokenAmount(tok.balance, tok.decimals)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground"><Trans context="Hypha bridge, how much of a token is held on Hypha">On Hypha</Trans></dt>
                    {!tok.contract || !tok.inWallets.length ? (
                      <dd className="text-muted-foreground"><Trans context="Hypha bridge, a token that is not on Hypha for this member">None</Trans></dd>
                    ) : tok.onHypha === null ? (
                      <dd className="text-muted-foreground"><Trans context="Hypha bridge, when the chain did not answer">No answer just now</Trans></dd>
                    ) : (
                      <dd className="text-lg font-bold text-foreground">{formatTokenAmount(tok.onHypha, tok.decimals)}</dd>
                    )}
                  </div>
                </dl>
                {tok.onlyThere && <LivesThere token={tok} wallet={!mine.wallet ? "none" : mine.wallet.spoken ? "new" : "unsaid"} busy={cancelling === tok.slug} onSendOn={() => void press(tok.slug, `tokens/${encodeURIComponent(tok.slug)}/send-on`, tok.byContract
                  ? t({ message: "It is waiting for the village's own contract, which sends it to Hypha, usually within minutes.", context: "Hypha bridge, after a member sends a kept balance on" })
                  : t({ message: "It is waiting for a steward's list, and goes to Hypha from there.", context: "Hypha bridge, after a member sends a kept balance on" }))} />}
                {tok.stopped && (
                  <p role="note" className="mt-2 rounded-lg border border-notice/60 px-4 py-3 text-sm text-foreground">
                    {t({ message: "Stopped while the stewards look into it. Do not send it anywhere for now. Nothing is lost.", context: "Hypha bridge, a token the stewards have stopped" })}
                  </p>
                )}
                {/* The closed door, the missing wallet and the move already on its way are each said once, in their own place. */}
                {tok.reason && !tok.canMove && !tok.stopped && !tok.onlyThere && movingOpen && !!mine.wallet && !onItsWay && <p className={`${HINT} mt-2`}>{tok.reason.error}</p>}
                {movingOpen && onItsWay && !tok.onlyThere && (
                  <p className={`${HINT} mt-2`}>{t({ message: `You have a move of ${name} on its way. One at a time.`, context: "Hypha bridge, when a second move has to wait" })}</p>
                )}
                {(canMove || canComeHome) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canMove && (
                      <button type="button" aria-expanded={isOpen === "move"} className={BTN_SECONDARY}
                        onClick={() => { setNotice(""); setError(""); setOpen(isOpen === "move" ? null : { slug: tok.slug, what: "move" }); }}>
                        {t({ message: `Move ${name} to Hypha`, context: "Hypha bridge, button that opens the move form" })}
                      </button>
                    )}
                    {canComeHome && (
                      <button type="button" aria-expanded={isOpen === "home"} className={BTN_SECONDARY}
                        onClick={() => { setNotice(""); setError(""); setOpen(isOpen === "home" ? null : { slug: tok.slug, what: "home" }); }}>
                        {t({ message: `Bring ${name} home`, context: "Hypha bridge, button that opens how to bring a token back" })}
                      </button>
                    )}
                  </div>
                )}
                {isOpen === "move" && canMove && mine.wallet && (
                  <MoveForm
                    token={tok}
                    wallet={mine.wallet.address}
                    firstMove={firstMove}
                    onClose={() => setOpen(null)}
                    onDone={async () => {
                      setOpen(null);
                      setNotice(tok.byContract
                        ? t({ message: "Those tokens have left your balance here. The village's own contract makes the move, usually within minutes. Once it starts, you cannot cancel.", context: "Hypha bridge, after a move was asked for" })
                        : t({ message: "Your move is waiting for a steward. Those tokens have left your balance here. You can cancel until they are on a list.", context: "Hypha bridge, after a move was asked for" }));
                      onMoved?.();
                      await load();
                    }}
                    onUnsure={load}
                  />
                )}
                {isOpen === "home" && canComeHome && <BringHome token={tok} />}
              </li>
            );
          })}
        </ul>
      )}

      {moves.length > 0 && (
        <div>
          <h3 className={LABEL}><Trans context="Hypha bridge, h3 over the list of moves">Your recent moves</Trans></h3>
          <ul className="mt-2 space-y-2">
            {moves.slice(0, RECENT).map((m) => {
              const amount = amountWords(m.units, m.token, mine.tokens);
              const moveNo = m.moveNo;
              const when = day(m.createdAt);
              return (
                <li key={m.id} className="rounded-xl border border-border/60 px-4 py-3 text-sm">
                  <p className="font-medium text-foreground">
                    {m.direction === "out"
                      ? t({ message: `${amount} to Hypha`, context: "Hypha bridge, one move on the member's list" })
                      : t({ message: `${amount} home from Hypha`, context: "Hypha bridge, one move on the member's list" })}
                  </p>
                  <p className="text-muted-foreground">{m.byContract ? t({ message: "Being made on Hypha by the village's own contract", context: "Hypha bridge, where a move stands" })
                    : m.contractNext ? t({ message: "Waiting for the village's own contract, usually a few minutes. You can cancel until it starts", context: "Hypha bridge, where a move stands" })
                      : i18n._(MOVE_STATE[m.state])}</p>
                  <p className="text-xs text-muted-foreground">
                    {t({ message: `Move ${moveNo}, ${when}`, context: "Hypha bridge, a move's number and day" })}
                  </p>
                  {m.direction === "out" && m.state === "held" && (
                    <button type="button" disabled={cancelling === m.id} onClick={() => void cancel(m.id)} className={`${BTN_SECONDARY} mt-2`}
                      aria-label={t({ message: `Cancel move ${moveNo}`, context: "Hypha bridge, cancel button, read aloud" })}>
                      {cancelling === m.id
                        ? t({ message: "Cancelling…", context: "Hypha bridge, cancel button while it works" })
                        : t({ message: "Cancel", context: "Hypha bridge, cancel a move that is still waiting" })}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Some of it is in a wallet of theirs on Hypha, or nobody can say that it is not, and there is somewhere to send it. */
const comesHome = (tok: BridgeTokenView): boolean => !!tok.homeAddress && !tok.stopped && tok.inWallets.some((w) => w.units === null || w.units > 0);

/** A token that lives on Hypha: where what they hold here is going, in one sentence, and the one press there is. */
function LivesThere({ token, wallet, busy, onSendOn }: { token: BridgeTokenView; wallet: "none" | "unsaid" | "new"; busy: boolean; onSendOn: () => void }) {
  const { t } = useLingui();
  const name = token.name;
  const when = token.goesFrom ? day(token.goesFrom) : "";
  // No wallet there, or one so new that nothing goes to it yet: it works here for them as it always did.
  if (token.worksHere) {
    return (
      <p className={`${HINT} mt-2`}>
        {wallet === "unsaid"
          ? t({ message: `${name} lives on Hypha now. A steward linked a wallet for you, and you have not said it is yours, so what you hold stays and works here.`, context: "Hypha bridge, a member whose wallet a steward linked" })
          : wallet === "new"
          ? t({ message: `${name} lives on Hypha now. Your wallet was linked a short while ago, so until ${when} what you hold stays and works here. From then on it goes to that wallet by itself. Balances there are public, for good.`, context: "Hypha bridge, a member whose wallet is new" })
          : t({ message: `${name} lives on Hypha now. You have no wallet linked, so what you hold here works as it always did. Once you link one, it goes there. Balances there are public, for good.`, context: "Hypha bridge, a member with no wallet" })}
      </p>
    );
  }
  return (
    <div className={`${HINT} mt-2 space-y-2`}>
      <p>{t({ message: `${name} lives on Hypha. Send it and spend it there, from your own wallet.`, context: "Hypha bridge, a token that lives on Hypha only" })}</p>
      {token.balance > 0 && !token.keptHere && (
        <p>{token.byContract
          ? t({ message: "What you hold here goes to your wallet by itself, usually within minutes. Balances there are public, for good. Once the village's own contract starts a move, you cannot take it back.", context: "Hypha bridge, a balance that is about to be sent on" })
          : t({ message: "What you hold here goes to your wallet by itself. Balances there are public, for good. You can take a move back until a steward puts it on a list.", context: "Hypha bridge, a balance that is about to be sent on" })}</p>
      )}
      {token.balance > 0 && token.keptHere && (
        <>
          <p>{t({ message: "What you hold here stays here until you send it on.", context: "Hypha bridge, a balance kept in the village" })}</p>
          <button type="button" disabled={busy} onClick={onSendOn} className={BTN_SECONDARY}>{t({ message: `Send ${name} on to Hypha`, context: "Hypha bridge, button that sends a kept balance on" })}</button>
        </>
      )}
    </div>
  );
}

function MoveForm({ token, wallet, firstMove, onClose, onDone, onUnsure }: {
  token: BridgeTokenView;
  wallet: string;
  firstMove: boolean;
  onClose: () => void;
  onDone: () => Promise<void>;
  /** The server may have taken it: read the list again. */
  onUnsure: () => Promise<void>;
}) {
  const { t } = useLingui();
  const [amount, setAmount] = useState("");
  const [told, setTold] = useState(!firstMove);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The same key for the same ask, however often it is pressed. A new amount is a new ask.
  const nonce = useRef(freshNonce());

  const name = token.name;
  const held = formatTokenAmount(token.balance, token.decimals);
  const units = typedUnits(amount, token.decimals);
  const tooMuch = units !== null && units > token.balance;
  const places = token.decimals;

  const move = async () => {
    if (units === null || tooMuch) return;
    setBusy(true);
    setError("");
    const got = await ask(fetch("/api/hypha/bridge/move", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ token: token.slug, units, nonce: nonce.current }),
    }));
    setBusy(false);
    if (got.ok) { await onDone(); return; }
    setError(got.reason);
    if (got.status === 0) await onUnsure();
  };

  const field = `hypha-move-${token.slug}`;

  if (!told) {
    return (
      <div className="mt-4 space-y-3 border-t border-border pt-4">
        <p className={LABEL}><Trans context="Hypha bridge, heading of the notice before a first move">Before your first move</Trans></p>
        <ul className="list-disc space-y-1.5 pl-5 text-base leading-relaxed text-foreground">
          <li><Trans context="Hypha bridge, notice before a first move">Balances and moves on Hypha are public, for good, and can be connected to your name. Nobody can erase them later.</Trans></li>
          <li><Trans context="Hypha bridge, notice before a first move">You can bring your tokens back here.</Trans></li>
          <li><Trans context="Hypha bridge, notice before a first move">Keeping them here changes nothing about your pay, your role or your place.</Trans></li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTold(true)} className={BTN_PRIMARY}>
            <Trans context="Hypha bridge, button that goes on after the notice">I understand, go on</Trans>
          </button>
          <button type="button" onClick={onClose} className={BTN_SECONDARY}>
            <Trans context="Hypha bridge, button that stops before a first move">Keep them here</Trans>
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="mt-4 space-y-3 border-t border-border pt-4" onSubmit={(e) => { e.preventDefault(); void move(); }}>
      <div>
        <label htmlFor={field} className={LABEL}>{t({ message: `How much ${name} to move`, context: "Hypha bridge, label of the amount box" })}</label>
        <input
          id={field}
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          aria-describedby={`${field}-hint`}
          aria-invalid={(amount.trim() !== "" && units === null) || tooMuch}
          onChange={(e) => { setAmount(e.target.value); nonce.current = freshNonce(); setError(""); }}
          className={`${FIELD} mt-1 max-w-60`}
        />
        <p id={`${field}-hint`} className={`${HINT} mt-1`}>
          {tooMuch
            ? t({ message: `You hold ${held} here.`, context: "Hypha bridge, when the amount is more than the member holds" })
            : amount.trim() !== "" && units === null
              ? places > 0
                ? t({ message: `Type a number with at most ${places} decimals, with a point.`, context: "Hypha bridge, when the amount cannot be read" })
                : t({ message: "Type a whole number.", context: "Hypha bridge, when the amount cannot be read" })
              : t({ message: `Up to ${held}.`, context: "Hypha bridge, hint under the amount box" })}
        </p>
      </div>
      <p className={HINT}>
        {token.byContract
          ? <Trans context="Hypha bridge, what happens when a member moves a token">They go to <code className="break-all font-mono text-foreground">{wallet}</code>. They leave your balance here now, and the village's own contract makes them there, usually within minutes. Once it starts, you cannot cancel.</Trans>
          : <Trans context="Hypha bridge, what happens when a member moves a token">They go to <code className="break-all font-mono text-foreground">{wallet}</code>. They leave your balance here now, and arrive once the stewards have voted on Hypha.</Trans>}
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || units === null || tooMuch} className={BTN_PRIMARY}>
          {busy
            ? t({ message: "Moving…", context: "Hypha bridge, move button while it works" })
            : t({ message: "Move to Hypha", context: "Hypha bridge, the button that moves the tokens" })}
        </button>
        <button type="button" onClick={onClose} className={BTN_SECONDARY}><Trans context="Hypha bridge, close the move form">Not now</Trans></button>
      </div>
    </form>
  );
}

function BringHome({ token }: { token: BridgeTokenView }) {
  const { t } = useLingui();
  const name = token.name;
  const wallet = token.inWallets.find((w) => w.linked)?.address;
  const earlier = token.inWallets.filter((w) => !w.linked);
  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <p className="text-base leading-relaxed text-foreground">
        <Trans context="Hypha bridge, how to bring a token home">In your Hypha wallet, send the {name} you want back to this address. It shows up in your balance here a while after it arrives.</Trans>
      </p>
      <CopyAddress address={token.homeAddress ?? ""} label={t({ message: `Send ${name} here`, context: "Hypha bridge, label over the address that brings a token home" })} />
      {token.onlyThere && !token.worksHere && (
        <p className={HINT}>{t({ message: `${name} lives on Hypha, so what comes home waits here until you send it on.`, context: "Hypha bridge, on bringing home a token that lives on Hypha" })}</p>
      )}
      {earlier.length > 0 ? (
        <div role="note" className="rounded-lg border border-notice/60 px-4 py-3 text-base leading-relaxed text-foreground">
          <p><Trans context="Hypha bridge, warning on bringing a token home from an earlier wallet"><strong>Send only from these wallets.</strong> An earlier one of yours counts too. From any other wallet the village cannot tell whose they are, and a steward has to sort it out by hand.</Trans></p>
          <ul className="mt-2 space-y-1">
            {token.inWallets.filter((w) => w.units !== 0).map((w) => (
              <li key={w.address}>
                <code className="break-all font-mono text-sm">{w.address}</code>{w.units !== null && <>: {formatTokenAmount(w.units, token.decimals)}</>}
              </li>
            ))}
          </ul>
        </div>
      ) : wallet && (
        <p role="note" className="rounded-lg border border-notice/60 px-4 py-3 text-base leading-relaxed text-foreground">
          <Trans context="Hypha bridge, warning on bringing a token home"><strong>Send only from your linked wallet</strong>, <code className="break-all font-mono text-sm">{wallet}</code>. From any other wallet the village cannot tell whose they are, and a steward has to sort it out by hand.</Trans>
        </p>
      )}
    </div>
  );
}
