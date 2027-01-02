/**
 * DECIDED, AT THE FOOT OF THE BOARD (the lead, 11 Dec 2026). Every decided proposal of the open tab stands here, apart
 * from the cards still in review, whose order stays people's votes.
 *
 * THE STAMP: "Accepted", "Declined" or "Withdrawn" over the whole card, with the day and who decided. A card is stamped
 * only once its decision letter has gone (shared/gateBoard.ts `isStamped`); until then it reads "Letter not sent yet",
 * so nobody takes a decision the applicant has not heard for one they have.
 *
 * REMOVE, ONE OR MANY, decided cards only: a box on each stamped card, "Remove selected (N)", and one question naming the
 * count. Remove ARCHIVES the card from the board view and keeps the whole record (POST /api/admin/gate-cards/archive);
 * it erases nothing, because erasing an applicant has its own rules and the 90-day name removal. "Show archived" brings
 * them back into view, where "Bring back selected" undoes it. Nothing is sent for ten seconds, and Undo stops it
 * (adminUndo.ts; the garden's header draws the bar). Only whoever may decide may remove, and the server holds the same.
 */
import "./gate.css";
import { useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { holdUndo, pendingUndoLabel, subscribeUndo } from "@/components/admin/adminUndo";
import { isStamped, type DecidedCard, type Outcome } from "@shared/gateBoard";
import { openFromBlank } from "./cardDoor";
import { shortRole } from "./CompactCard";

/** What the board hands this section: the open tab's decided cards (already narrowed to its role, if one is chosen). */
export default function DecidedSection({ cards, mayRemove, onChanged, door }: {
  cards: readonly DecidedCard[];
  mayRemove: boolean;
  onChanged: () => void;
  door: (ref: string) => { href: string; onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void };
}) {
  const { t } = useLingui();
  const [showArchived, setShowArchived] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState(false);
  /** Cards on their way out (or back) while the Undo wait runs: drawn as already moved, and restored by Undo. */
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState("");
  const confirmRef = useRef<HTMLButtonElement>(null);
  const sentRef = useRef(false);

  // Undo drops the held remove: the bar's wait ends with no send, so the cards come back into place.
  useEffect(
    () =>
      subscribeUndo(() => {
        if (pendingUndoLabel() !== null) return;
        // The wait's own end clears the bar and then sends in the same turn; only a wait that ended unsent is an Undo.
        queueMicrotask(() => {
          if (!sentRef.current) setMoving(new Set());
        });
      }),
    [],
  );
  useEffect(() => {
    if (asking) confirmRef.current?.focus();
  }, [asking]);

  const archivedCount = cards.filter((c) => !!c.archived).length;
  const shown = cards.filter((c) => (showArchived ? !!c.archived : !c.archived) && !moving.has(c.ref));
  const choosable = (c: DecidedCard) => mayRemove && isStamped(c.letter);
  const chosen = shown.filter((c) => picked.has(c.ref) && choosable(c)).map((c) => c.ref);
  const n = chosen.length;
  const bringing = showArchived;

  const toggle = (ref: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(ref)) next.delete(ref);
      else next.add(ref);
      return next;
    });

  const send = async (refs: string[], archived: boolean) => {
    sentRef.current = true;
    let ok = false;
    try {
      const res = await gameFetch("/api/admin/gate-cards/archive", { method: "POST", cache: "no-store", body: JSON.stringify({ refs, archived }) });
      ok = res.ok;
    } catch {
      ok = false;
    }
    sentRef.current = false;
    setMoving(new Set());
    setSaid(
      ok
        ? ""
        : t({ message: "That did not go through. The cards are where they were.", context: "admin gate board, Decided: a remove or bring back that failed" }),
    );
    onChanged();
  };

  const go = () => {
    const refs = chosen;
    const archived = !bringing;
    setAsking(false);
    setPicked(new Set());
    setMoving(new Set(refs));
    sentRef.current = false;
    const count = refs.length;
    holdUndo(
      archived
        ? t({ message: `Removing ${count} from the board.`, context: "admin gate board, Decided: the undo line while a remove waits" })
        : t({ message: `Bringing ${count} back to the board.`, context: "admin gate board, Decided: the undo line while a bring back waits" }),
      () => void send(refs, archived),
      `gate-archive:${refs.join(",")}`,
    );
  };

  if (!cards.length) return null;
  const live = cards.filter((c) => !c.archived).length;

  return (
    <section className="gate-band gate-decided" data-gate-decided="" aria-labelledby="gate-decided-title">
      <h4 id="gate-decided-title" className="gate-col-head">
        <span><Trans context="admin gate board, the section of decided proposals at the foot of the board">Decided</Trans></span>{" "}
        <span className="gate-col-count" data-gate-decided-count={live}>{live}</span>
      </h4>
      <p className="gate-small gate-decided-bar">
        <button type="button" className="gate-retry" aria-pressed={showArchived} onClick={() => { setShowArchived((v) => !v); setPicked(new Set()); setAsking(false); }} data-gate-archived-filter="">
          {t({ message: `Archived (${archivedCount})`, context: "admin gate board, Decided: the filter that shows the cards removed from the board" })}
        </button>
        {mayRemove ? (
          <button type="button" className="gate-retry" disabled={n === 0} onClick={() => setAsking(true)} data-gate-remove-selected={n}>
            {bringing
              ? t({ message: `Bring back selected (${n})`, context: "admin gate board, Decided: bring archived cards back to the board" })
              : t({ message: `Remove selected (${n})`, context: "admin gate board, Decided: archive the chosen decided cards from the board" })}
          </button>
        ) : null}
      </p>
      {asking && n > 0 ? (
        <div className="gate-next" role="group" aria-labelledby="gate-remove-ask" data-gate-remove-ask={n}>
          <p id="gate-remove-ask" className="gate-lede">
            {bringing
              ? t({ message: `Bring ${n} back to the board?`, context: "admin gate board, Decided: the one question before bringing cards back" })
              : t({ message: `Remove ${n} decided from the board? Their records stay whole, and Archived brings them back.`, context: "admin gate board, Decided: the one question before a remove, naming the count" })}
          </p>
          <p className="gate-small">
            <button ref={confirmRef} type="button" className="gate-retry gate-go" onClick={go} data-gate-remove-confirm="">
              {bringing
                ? t({ message: `Bring back ${n}`, context: "admin gate board, Decided: confirm bringing cards back" })
                : t({ message: `Remove ${n}`, context: "admin gate board, Decided: confirm the remove" })}
            </button>{" "}
            <button type="button" className="gate-retry" onClick={() => setAsking(false)} data-gate-remove-keep="">
              <Trans context="admin gate board, Decided: keep the cards where they are">Keep them</Trans>
            </button>
          </p>
        </div>
      ) : null}
      <p className="gate-live" role="status" aria-live="polite">{said}</p>
      {shown.length ? (
        <ul className="gate-cards gate-decided-cards">
          {shown.map((c) => (
            <DecidedCardView key={c.ref} card={c} picked={picked.has(c.ref)} onPick={choosable(c) ? () => toggle(c.ref) : null} door={door(c.ref)} />
          ))}
        </ul>
      ) : (
        <p className="gate-note" data-gate-decided-empty="">
          {showArchived
            ? <Trans context="admin gate board, Decided: nothing archived">Nothing is archived.</Trans>
            : <Trans context="admin gate board, Decided: every decided card is archived">Every decided card is archived.</Trans>}
        </p>
      )}
    </section>
  );
}

function DecidedCardView({ card, picked, onPick, door }: { card: DecidedCard; picked: boolean; onPick: (() => void) | null; door: { href: string; onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void } }) {
  const { t } = useLingui();
  const name = card.name ?? t({ message: "Name removed", context: "admin gate board, Decided: a card whose name the 90-day removal took" });
  const first = card.name?.split(/\s+/)[0] ?? name;
  const stamped = isStamped(card.letter);
  const STAMP: Record<Outcome, string> = {
    accepted: t({ message: "Accepted", context: "admin gate board, the decision stamp" }),
    declined: t({ message: "Declined", context: "admin gate board, the decision stamp" }),
    withdrawn: t({ message: "Withdrawn", context: "admin gate board, the decision stamp" }),
  };
  const day = card.decidedAt ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(card.decidedAt)) : "";
  const by = card.decidedBy === "applicant"
    ? t({ message: "by the applicant", context: "admin gate board, the decision stamp: who decided, for a withdrawal" })
    : card.decidedBy
      ? t({ message: `by ${card.decidedBy}`, context: "admin gate board, the decision stamp: who decided, a first name" })
      : "";
  const roles = card.roles.map((r) => r.name).filter((x): x is string => !!x);
  const boxId = `gate-pick-${card.ref}`;
  return (
    <li className="gate-card gate-card-decided" data-gate-card={card.ref} data-gate-opens="" data-gate-decided-card={card.outcome} data-gate-stamped={stamped ? "" : undefined} data-gate-archived={card.archived ? "" : undefined} onClick={openFromBlank}>
      {/* The name is the card's door, as in the kanban, and the whole card opens it: a button would lie under the stamp. */}
      <div className="gate-compact-head">
        {onPick ? (
          <label className="gate-pick">
            <input id={boxId} type="checkbox" checked={picked} onChange={onPick} data-gate-pick={card.ref} aria-label={t({ message: `Choose ${first}'s card`, context: "admin gate board, Decided: the box that chooses a card to remove or bring back" })} />
          </label>
        ) : null}
        <a className="gate-compact-name" {...door} data-gate-door="" aria-label={t({ message: `Open ${first}'s proposal`, context: "admin gate board, a card's door" })}><span className="gate-card-name">{name}</span></a>
      </div>
      {roles.length ? <p className="gate-card-line" title={roles.join(", ")}>{roles.map(shortRole).join(", ")}</p> : null}
      {stamped ? (
        <div className="gate-stamp" data-gate-stamp={card.outcome} role="img" aria-label={[STAMP[card.outcome], day, by].filter(Boolean).join(" ")}>
          <span className="gate-stamp-word">{STAMP[card.outcome]}</span>
          <span className="gate-stamp-when">{[day, by].filter(Boolean).join(" ")}</span>
        </div>
      ) : (
        <p className="gate-card-line gate-card-flag" role="note" data-gate-letter-waiting="">
          {t({ message: `${STAMP[card.outcome]}. Letter not sent yet.`, context: "admin gate board, Decided: a decision whose letter has not gone yet, so the card is not stamped" })}
        </p>
      )}
      {card.archived ? <p className="gate-card-line" data-gate-archived-line=""><Trans context="admin gate board, Decided: a card removed from the board view">Archived. The record is kept.</Trans></p> : null}
    </li>
  );
}
