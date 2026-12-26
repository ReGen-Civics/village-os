/**
 * THE GATE BOARD'S INBOUND TABS: QUESTIONS, JOINING AND INVESTORS (the lead, 30 Nov 2026; the rules are
 * shared/gateInbound.ts). It rides in the Gate's own chunk, which the garden fetches only when the Gate opens.
 *
 * The same tools as every card: people's votes and comments (CardVotes.tsx) and the story (CardTimeline.tsx). Two
 * views, as every tab: Ranked, one list in people's vote order (layout A), and Kanban, the form's own steps as columns,
 * each in vote order (layout B), one column at a time on a phone.
 *
 * A MOVE is the pipeline's own route (`PUT /api/admin/submissions/:id/status`), one step on, after one confirm that says
 * what happens and who is told. Accepting a membership letter, a request to join or an investor's answer is never a
 * move here: the card opens the form's own page for it.
 *
 * LET THEM IN (the lead, 2 Dec 2026: "yes have this be in the gate too"): an investor interest card offers it beside its
 * moves, as the forms desk does. The same route (`accepted`) and the same power (`intake.moderate`, `mayMove`), one plain
 * question before the press, nothing sent until the yes. An answer from an address nobody proved is never offered it
 * (the card's `reached`, the server's own key-holder test): it says why, and what the person can do instead.
 */
import "./gate.css";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { rankedByVotes, type GateCardsRead } from "@shared/gateCards";
import { INBOUND_COLUMNS, type InboundCard, type InboundColumn, type InboundStep, type InboundTab } from "@shared/gateInbound";
import { INVESTOR_INTEREST_FORM } from "@shared/investorInterest";
import { gameFetch } from "@/lib/gameApi";
import CardTimeline from "./CardTimeline";
import CardVotes from "./CardVotes";
import FormLetter, { FormRepliedLine } from "@/components/admin/FormLetter";
import FormActs from "./FormActs";
import { isSnoozed } from "@/components/admin/adminSnooze";
import { openFromBlank } from "./cardDoor";

type View = "ranked" | "kanban";
/** A move one step on, or letting an investor in (`accepted`, the desk's own act). */
type Move = { card: InboundCard; to: InboundStep; phase: "confirm" | "sending"; letIn?: true };

/** Whether a card offers "Let them in": an investor interest form still on the board, from an account or a proven address. */
export const offersLetIn = (c: InboundCard): boolean => c.type === INVESTOR_INTEREST_FORM && (c.reached === "account" || c.reached === "proven");

const firstOf = (name: string): string => name.trim().split(/\s+/)[0] || name;
const byArrival = (a: InboundCard, b: InboundCard) => (a.arrived ?? "").localeCompare(b.arrived ?? "") || a.ref.localeCompare(b.ref);

/** The form's own page: the forms desk, on this kind. */
// `desk=1`: the forms desk itself, filtered to this kind. Without it the Gate serves the address and opens this board
// again, so "Accept or decline on its page" led back here (gardenMount/placeKit.ts `viewForTab`).
export const formPage = (type: string): string => `/admin?tab=submissions&type=${encodeURIComponent(type)}&desk=1`;

export interface InboundBoardProps {
  tab: InboundTab;
  cards: readonly InboundCard[];
  votes: GateCardsRead | null;
  /** This reader may move a form (the pipeline route's own power); a reader without it gets no move to be refused. */
  mayMove: boolean;
  /** The form's own page opens for this reader (the forms desk, an admin's or a founder's today). */
  mayOpen: boolean;
  /** Read the board again, after a vote, a comment or a move. */
  onChanged: () => void;
  /** The bearer the forms desk's routes take (FormActs.tsx). */
  token: string;
}

export default function InboundBoard({ tab, cards: all, votes, mayMove, mayOpen, onChanged, token }: InboundBoardProps) {
  const { t, i18n } = useLingui();
  const [view, setView] = useState<View>("ranked");
  const [phoneCol, setPhoneCol] = useState<InboundColumn>(INBOUND_COLUMNS[0]);
  const [move, setMove] = useState<Move | null>(null);
  // Forms put off with Tomorrow or Next week stay out of sight on this device until then, as on the forms desk.
  const [showLater, setShowLater] = useState(false);
  const later = all.filter((c) => isSnoozed(c.id));
  const cards = showLater ? all : all.filter((c) => !isSnoozed(c.id));
  const putOff = later.length;
  const [live, setLive] = useState("");
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (move?.phase === "confirm") confirmRef.current?.focus();
  }, [move?.phase]);

  const kindWords: Record<string, string> = {
    "prosperity-packet": t({ message: "Ask for the Details", context: "admin gate inbound, a form's kind" }),
    contact: t({ message: "Contact request", context: "admin gate inbound, a form's kind" }),
    partner: t({ message: "Partnership offer", context: "admin gate inbound, a form's kind" }),
    "visit-inquiry": t({ message: "Request to visit", context: "admin gate inbound, a form's kind" }),
    "membership-request": t({ message: "Request to join", context: "admin gate inbound, a form's kind" }),
    "membership-508": t({ message: "Membership letter", context: "admin gate inbound, a form's kind" }),
    resident: t({ message: "Wish to live here", context: "admin gate inbound, a form's kind" }),
    "investor-interest": t({ message: "Investor interest", context: "admin gate inbound, a form's kind" }),
    investor: t({ message: "Investor", context: "admin gate inbound, a form's kind" }),
  };
  const stepWords: Record<InboundStep, string> = {
    new: t({ message: "New", context: "admin gate inbound, a form's step" }),
    reviewing: t({ message: "Being read", context: "admin gate inbound, a form's step" }),
    "in-conversation": t({ message: "In conversation", context: "admin gate inbound, a form's step" }),
    accepted: t({ message: "Accepted", context: "admin gate inbound, a form's step" }),
  };
  const nameOf = (c: InboundCard) => c.name?.trim() || t({ message: "Someone", context: "admin gate inbound, a form that gave no name" });
  const ranked = rankedByVotes(cards, votes, byArrival);
  const columns = INBOUND_COLUMNS.map((step) => ({ step, cards: ranked.filter((c) => c.status === step) }));
  const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat(i18n.locale || undefined, { day: "numeric", month: "short" }).format(new Date(iso)) : "");

  const confirm = async () => {
    if (!move || move.phase !== "confirm") return;
    const { card, to, letIn } = move;
    setMove({ ...move, phase: "sending" });
    let ok = false;
    try {
      const res = await gameFetch(`/api/admin/submissions/${encodeURIComponent(card.id)}/status`, { method: "PUT", cache: "no-store", body: JSON.stringify({ status: to }) });
      ok = res.ok;
    } catch {
      ok = false;
    }
    setMove(null);
    const first = firstOf(nameOf(card));
    const step = stepWords[to];
    setLive(
      letIn
        ? ok
          ? t({ message: `Thanks. ${first} can read the investor page now. They are kept in the Store from here.`, context: "admin gate inbound, said after letting an investor in" })
          : t({ message: `That did not go through. ${first} is not let in yet.`, context: "admin gate inbound, letting an investor in failed" })
        : ok
          ? t({ message: `Done. ${first}'s form is at ${step}.`, context: "admin gate inbound, said after a move" })
          : t({ message: `That did not go through. ${first}'s form is where it was.`, context: "admin gate inbound, a move that failed" }),
    );
    if (ok) onChanged();
  };

  const cardOf = (c: InboundCard) => {
    const name = nameOf(c);
    const first = firstOf(name);
    const page = formPage(c.type);
    return (
      <li key={c.ref} className="gate-card" data-gate-card={c.ref} data-gate-opens={mayOpen ? "" : undefined} onClick={mayOpen ? openFromBlank : undefined}>
        {/* The card's one door, its primary act, beside the name (cardDoor.ts); a click on the card's blank space opens it too. */}
        <div className="gate-card-head">
          <p className="gate-card-name">{name}</p>
          {mayOpen ? (
            <a className="gate-open gate-door" href={page} data-gate-door="" aria-label={t({ message: `Open ${first}'s form`, context: "admin gate inbound, a card's door" })}>
              <Trans context="admin gate board, a card's door, short">Open</Trans>
            </a>
          ) : null}
        </div>
        <p className="gate-card-line">
          {kindWords[c.type] ?? c.type}
          {c.arrived ? <> · <Trans context="admin gate inbound, a card's arrival">Arrived {when(c.arrived)}</Trans></> : null}
        </p>
        {c.replied ? <FormRepliedLine reply={c.replied} className="gate-card-line" /> : null}
        <div className="gate-card-row" role="group" aria-label={t({ message: `What you can do with ${first}'s card`, context: "admin gate board, a card's row of actions" })}>
          <CardVotes cardRef={c.ref} first={first} tag={stepWords[c.status]} served={votes?.cards[c.ref]} totals={!!votes?.totals} onVoted={onChanged} />
          <CardTimeline cardRef={c.ref} first={first} form />
          {!mayMove ? null : c.next ? (
            <button type="button" className="gate-open" onClick={() => { setLive(""); setMove({ card: c, to: c.next!, phase: "confirm" }); }} data-gate-move-to={c.next}>
              {t({ message: `Move to ${stepWords[c.next]}`, context: "admin gate inbound, a card's move, one step on" })}
            </button>
          ) : null}
          {mayMove && offersLetIn(c) ? (
            <button type="button" className="gate-open" onClick={() => { setLive(""); setMove({ card: c, to: "accepted", phase: "confirm", letIn: true }); }} data-gate-let-in={c.id}>
              <Trans context="admin gate inbound, the act that opens the investor page to one person">Let them in</Trans>
            </button>
          ) : null}
          {/* The forms desk's acts on the card itself (FormActs.tsx): accepting a membership letter or a request to join,
              Decline, Tomorrow, Next week, Redirect and Remove, each through the desk's own route and power. */}
          {mayMove ? <FormActs card={c} first={first} token={token} onSaid={setLive} onChanged={onChanged} /> : null}
          {/* Writing back to them (the lead, 24 Dec 2026), for whoever may open the form and answer it. */}
          {mayOpen ? <FormLetter id={c.id} first={first} token={token} look="gate" onSent={onChanged} /> : null}
        </div>
        {mayMove && c.type === INVESTOR_INTEREST_FORM && c.reached === "unproven" ? (
          <p className="gate-small" data-gate-let-in-unproven={c.id}>
            <Trans context="admin gate inbound, an investor answer from an address nobody proved">This form came from an address nobody has proved, so letting it in would open the page to nobody. Ask them to confirm their email with the code, and send the form again.</Trans>
          </p>
        ) : null}
      </li>
    );
  };

  return (
    <div className="gate-inbound" data-gate-inbound={tab}>
      <div className="gate-board-views" role="group" aria-label={t({ message: "How the cards are shown", context: "admin gate board, the two views' group" })}>
        <button type="button" className="gate-retry" aria-pressed={view === "ranked"} onClick={() => setView("ranked")} data-gate-board-view="ranked">
          <Trans context="admin gate board, the view ranked by people's votes">Ranked by votes</Trans>
        </button>
        <button type="button" className="gate-retry" aria-pressed={view === "kanban"} onClick={() => setView("kanban")} data-gate-board-view="kanban">
          <Trans context="admin gate board, the kanban view: every card in its step's column">Kanban</Trans>
        </button>
      </div>

      {mayMove ? null : (
        <p className="gate-note" data-gate-inbound-no-move="">
          <Trans context="admin gate inbound, said to a reader who may not move these forms">You can vote, comment and read each timeline here. Moving a form takes the power over the forms people send, which an admin can give.</Trans>
        </p>
      )}
      <p className="gate-live" role="status" aria-live="polite" data-gate-live="">{live}</p>
      {move?.letIn ? <LetInPanel move={move} name={nameOf(move.card)} confirmRef={confirmRef} onConfirm={() => void confirm()} onKeep={() => setMove(null)} /> : null}
      {move && !move.letIn ? <InboundMovePanel move={move} name={nameOf(move.card)} step={stepWords[move.to]} confirmRef={confirmRef} onConfirm={() => void confirm()} onKeep={() => setMove(null)} /> : null}

      {later.length ? (
        <p className="gate-small" data-gate-later={later.length}>
          {showLater
            ? t({ message: `Showing ${putOff} put off on this device.`, context: "admin gate inbound, forms put off with Tomorrow or Next week, shown" })
            : t({ message: `${putOff} put off on this device until later.`, context: "admin gate inbound, forms put off with Tomorrow or Next week, hidden" })}{" "}
          <button type="button" className="gate-open" aria-pressed={showLater} onClick={() => setShowLater(!showLater)} data-gate-later-show="">
            {showLater ? <Trans context="admin gate inbound, hide the forms put off">Hide them</Trans> : <Trans context="admin gate inbound, show the forms put off">Show them</Trans>}
          </button>
        </p>
      ) : null}
      {cards.length === 0 ? (
        <p className="gate-note" data-gate-inbound-empty=""><Trans context="admin gate inbound, a tab with nothing waiting">Nothing waits here now.</Trans></p>
      ) : view === "ranked" ? (
        <ol className="gate-ranked" data-gate-ranked="" aria-label={t({ message: "Every card, ordered by people's votes", context: "admin gate board, the ranked list's name" })}>
          {ranked.map(cardOf)}
        </ol>
      ) : (
        <>
          <div className="gate-tabs gate-step-chips" role="group" aria-label={t({ message: "Which step to show", context: "admin gate board, the step chips that switch the kanban's column on a phone" })} data-gate-step-chips="">
            {columns.map(({ step, cards: cs }) => (
              <button key={step} type="button" className="gate-tab" aria-pressed={phoneCol === step} onClick={() => setPhoneCol(step)} data-gate-step-chip={step}>
                {stepWords[step]} <span className="gate-col-count">{cs.length}</span>
              </button>
            ))}
          </div>
          <ol className="gate-board" data-gate-board="">
            {columns.map(({ step, cards: cs }) => (
              <li key={step} className="gate-col" data-gate-col={step} data-phone-shown={phoneCol === step ? "" : undefined} aria-labelledby={`gate-in-col-${step}`}>
                <h4 id={`gate-in-col-${step}`} className="gate-col-head">
                  <span>{stepWords[step]}</span> <span className="gate-col-count" data-gate-col-count={cs.length}>{cs.length}</span>
                </h4>
                <ul className="gate-cards">{cs.map(cardOf)}</ul>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

function InboundMovePanel({ move, name, step, confirmRef, onConfirm, onKeep }: { move: Move; name: string; step: string; confirmRef: RefObject<HTMLButtonElement | null>; onConfirm: () => void; onKeep: () => void }) {
  const first = firstOf(name);
  const sending = move.phase === "sending";
  return (
    <div className="gate-next" role="group" aria-labelledby="gate-in-move-title" data-gate-move-panel="confirm">
      <h4 id="gate-in-move-title" className="gate-role"><Trans context="admin gate inbound, the confirm's title">Move {first}'s form to {step}?</Trans></h4>
      <p className="gate-small" data-gate-move-told="">
        {move.card.toldOnNext ? (
          <Trans context="admin gate inbound, the confirm: the member who sent it is told">{first} sent it as a member, so they are told in the village where it is now.</Trans>
        ) : move.card.member ? (
          <Trans context="admin gate inbound, the confirm: a member, and this step has no notice">{first} gets no notice for this step.</Trans>
        ) : (
          <Trans context="admin gate inbound, the confirm: sent without an account">{first} sent it without an account, so no notice reaches them.</Trans>
        )}
        {move.to === "accepted" ? (
          <>
            {" "}
            <Trans context="admin gate inbound, the confirm: what accepting also does">Accepting also moves them along the village's email path for this kind of form, where there is one.</Trans>
          </>
        ) : null}
      </p>
      <p className="gate-small">
        <button ref={confirmRef} type="button" className="gate-retry gate-go" disabled={sending} onClick={onConfirm} data-gate-confirm="">
          <Trans context="admin gate inbound, the confirm's press">Move it to {step}</Trans>
        </button>{" "}
        <button type="button" className="gate-retry" disabled={sending} onClick={onKeep} data-gate-keep="">
          <Trans context="admin gate inbound, keep the form where it is">Keep it here</Trans>
        </button>
      </p>
    </div>
  );
}

/** The one plain question before letting an investor in: what it opens, what it does not, and who is told. */
function LetInPanel({ move, name, confirmRef, onConfirm, onKeep }: { move: Move; name: string; confirmRef: RefObject<HTMLButtonElement | null>; onConfirm: () => void; onKeep: () => void }) {
  const first = firstOf(name);
  const sending = move.phase === "sending";
  return (
    <div className="gate-next" role="group" aria-labelledby="gate-let-in-title" data-gate-move-panel="let-in">
      <h4 id="gate-let-in-title" className="gate-role"><Trans context="admin gate inbound, letting an investor in: the question">Let {name} read the whole investor page?</Trans></h4>
      <p className="gate-small" data-gate-let-in-does="">
        {move.card.reached === "account" ? (
          <Trans context="admin gate inbound, letting an investor in: how, by their account">They read it signed in to their own account.</Trans>
        ) : (
          <Trans context="admin gate inbound, letting an investor in: how, by a proven address">They read it from the address the entrance proved.</Trans>
        )}{" "}
        <Trans context="admin gate inbound, letting an investor in: nothing else opens">Nothing else opens: no account, no invitation, no email.</Trans>
      </p>
      <p className="gate-small" data-gate-let-in-told="">
        <Trans context="admin gate inbound, letting an investor in: who is told">{first} is not sent a message. They find the page open on their next visit.</Trans>
      </p>
      <p className="gate-small">
        <button ref={confirmRef} type="button" className="gate-retry gate-go" disabled={sending} onClick={onConfirm} data-gate-confirm="">
          <Trans context="admin gate inbound, letting an investor in: the press">Yes, let them in</Trans>
        </button>{" "}
        <button type="button" className="gate-retry" disabled={sending} onClick={onKeep} data-gate-keep="">
          <Trans context="admin gate inbound, letting an investor in: not now">Not now</Trans>
        </button>
      </p>
    </div>
  );
}
