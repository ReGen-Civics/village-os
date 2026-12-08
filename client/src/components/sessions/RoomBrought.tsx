/**
 * WHAT MEMBERS BROUGHT FOR THIS CIRCLE, in the agenda stage, right after From
 * last time: the agenda library's waiting items this room may take up. Each
 * one comes onto today's agenda with one tap, the way a parked item from last
 * time does, and once it is on the agenda it is offered no more.
 *
 * Each row is drawn the way From last time draws a parked item: the title, the
 * aim and its usual minutes, who brought it and when, and the note, held to
 * three lines with a tap to read it all. "Add to the agenda" shows only to
 * somebody who has joined while the room is open.
 *
 * EACH VIEWER READS THEIR OWN LIST (`actions.library`, GET
 * /api/sessions/:id/library). Joining a room asks nothing about its circle, so
 * a circle's waiting items reach only the people with standing in it, the
 * person who brought each, and admins. The list is read when the stage shows,
 * again whenever the room's version moves, and again every
 * LIBRARY_REREAD_MS while the tab is in front: bringing an item to the library
 * moves no room's version, so an item somebody's own assistant added during
 * the call never reached a screen already on this stage (the lead, 7 Dec
 * 2026: "It didn't show during the session when building the agenda, it
 * should come up there."). A row already on this agenda (an item whose
 * `libraryId` it is) is left out at once, so a screen that has not read the
 * list again yet still offers nothing twice.
 *
 * NEWEST FIRST (the lead, 7 Dec 2026), so what was added just before or
 * during the call is at the top of the card.
 *
 * Words come from shared/sessionLibrary.ts, the contract.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LIBRARY_LIMITS, LIBRARY_MINUTES, LIBRARY_SOURCE_LINE, agendaAimFor, suggestionOrder, type LibraryCard, type SettleInput } from "@shared/sessionLibrary";
import ClampedNote from "./ClampedNote";
import GrowingText from "./GrowingText";
import { BTN_DANGER, BTN_QUIET, BTN_SECONDARY, CARD, CHIP, EYEBROW, H3, HINT, LABEL, type StageProps } from "./roomUi";
import { useRoomWords } from "@/components/sessions/roomWords";
import { AIM_DEFS, LIBRARY_COPY, broughtFor } from "./libraryCopy";
import { formatDate } from "@/i18n/format";

/** How often a screen on the agenda stage reads the library again while its tab is in front. */
export const LIBRARY_REREAD_MS = 15_000;

/** "14 October", in the reader's own locale. */
export function shortDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : formatDate(d, { day: "numeric", month: "long" });
}

/** A YYYY-MM-DD day as "14 December", read as that calendar day wherever the reader is. */
export function dayWords(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : formatDate(d, { day: "numeric", month: "long", timeZone: "UTC" });
}

/**
 * Resolve or dismiss, on one row (0460, the lead, 7 Dec 2026). Each asks once, inline: Resolve opens one short line
 * for the record, Dismiss asks whether. Only for the room's hosts, whoever brought it, and admins (`canSettle`), and only
 * once they have joined the room, as Add. Dismiss shows only where `canDismiss` says so: an item for no circle is
 * dismissed only by whoever brought it (QA finding 39).
 */
function SettleControls({ card, busy, onSettle }: { card: LibraryCard; busy: boolean; onSettle: (input: SettleInput) => Promise<boolean> }) {
  const [mode, setMode] = useState<"resolve" | "dismiss" | null>(null);
  const [answer, setAnswer] = useState("");
  const answerId = `settle-answer-${card.id}`;
  const resolve = () => {
    if (!answer.trim() || busy) return;
    void onSettle({ as: "resolved", answer: answer.trim() }).then((ok) => {
      if (ok) setMode(null);
    });
  };
  if (mode === "resolve") {
    return (
      <form
        className="mt-3 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          resolve();
        }}
      >
        <label htmlFor={answerId} className={LABEL}>
          {LIBRARY_COPY.resolveLabel}
        </label>
        <GrowingText
          id={answerId}
          value={answer}
          onValue={setAnswer}
          onSubmit={resolve}
          onCancel={() => setMode(null)}
          label={LIBRARY_COPY.resolveLabel}
          placeholder={LIBRARY_COPY.resolvePlaceholder}
          max={LIBRARY_LIMITS.resolution}
          minRows={1}
          singleLine
          mic
          autoFocus
        />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={BTN_SECONDARY} disabled={busy || !answer.trim()}>
            {busy ? LIBRARY_COPY.settling : LIBRARY_COPY.resolveYes}
          </button>
          <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setMode(null)}>
            {LIBRARY_COPY.cancel}
          </button>
        </div>
      </form>
    );
  }
  if (mode === "dismiss") {
    return (
      <div className="mt-3 space-y-2" role="group" aria-label={LIBRARY_COPY.dismiss}>
        <p className="text-sm text-foreground">{LIBRARY_COPY.dismissConfirm}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN_DANGER} disabled={busy} onClick={() => void onSettle({ as: "dismissed" })}>
            {busy ? LIBRARY_COPY.settling : LIBRARY_COPY.dismissYes}
          </button>
          <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setMode(null)}>
            {LIBRARY_COPY.keep}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setMode("resolve")}>
        {LIBRARY_COPY.resolve}
      </button>
      {card.canDismiss && (
        <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setMode("dismiss")}>
          {LIBRARY_COPY.dismiss}
        </button>
      )}
    </div>
  );
}

function BroughtRow({
  card,
  canAdd,
  busy,
  onAdd,
  onSettle,
  noCircleTag,
}: {
  card: LibraryCard;
  canAdd: boolean;
  busy: boolean;
  onAdd: () => void;
  onSettle: (input: SettleInput) => Promise<boolean>;
  noCircleTag: boolean;
}) {
  const RC = useRoomWords();
  const aim = agendaAimFor(card.aim);
  const when = shortDay(card.broughtAt);
  return (
    <li className="rounded-xl border border-border bg-muted px-3.5 py-3 text-sm" data-library-id={card.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        {/* At least 12rem for the words, so on a narrow card the button goes under them. */}
        <div className="min-w-[min(12rem,100%)] flex-1">
          <p className="text-base text-foreground">{card.title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground">
            <span className={CHIP}>
              {card.aim ? AIM_DEFS[aim].label : LIBRARY_COPY.aimNotSure} · {LIBRARY_MINUTES[aim]} {RC.minutesShort}
            </span>
            {noCircleTag && <span className={CHIP}>{LIBRARY_COPY.roomNoCircle}</span>}
            <span>{card.mine ? LIBRARY_COPY.broughtByYou(when) : LIBRARY_COPY.broughtBy(card.broughtBy, when)}</span>
          </p>
          {card.source && <p className="mt-1 text-sm text-muted-foreground">{LIBRARY_SOURCE_LINE[card.source.kind](card.source.label)}</p>}
          {(!!card.neededBy || !!card.alsoCircles?.length) && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {card.neededBy && <span className={CHIP}>{LIBRARY_COPY.neededByOn(dayWords(card.neededBy))}</span>}
              {card.alsoCircles?.length ? <span>{LIBRARY_COPY.alsoFor(card.alsoCircles.map((c) => c.name).join(", "))}</span> : null}
            </p>
          )}
          {card.outcomeWanted && <p className="mt-1 text-sm text-foreground">{LIBRARY_COPY.settleWith(card.outcomeWanted)}</p>}
        </div>
        {canAdd && (
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={onAdd}>
            {LIBRARY_COPY.addToAgenda}
          </button>
        )}
      </div>
      {card.note && <ClampedNote text={card.note} />}
      {/* The server settles only for somebody who has joined (`settleFromLibrary`, "Join the room first."), as it adds. */}
      {canAdd && card.canSettle && <SettleControls card={card} busy={busy} onSettle={onSettle} />}
    </li>
  );
}

export default function RoomBrought({ view, actions }: Omit<StageProps, "now">) {
  const RC = useRoomWords();
  const [cards, setCards] = useState<LibraryCard[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const open = view.status === "open";
  // The doors, held so a parent that builds them on every render never makes the read run again.
  const doors = useRef(actions);
  doors.current = actions;
  const heading = useRef<HTMLHeadingElement>(null);

  // Read when the stage shows, again whenever the room moved, and when one of its tensions became an agenda item (that bumps no version).
  const sentCount = Object.keys(view.sentTensions).length;
  const carriedCount = view.carried?.backlog.length ?? 0;
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const read = () => {
      void doors.current.library().then((list) => {
        if (alive && list) setCards(list);
      });
    };
    read();
    // Nothing a room can see moves when an item is brought to the library, so it is asked again on a beat.
    const timer = window.setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden") read();
    }, LIBRARY_REREAD_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [open, view.id, view.version, sentCount, carriedCount]);

  const onAgenda = useMemo(() => new Set(view.items.map((i) => i.libraryId).filter((id): id is number => typeof id === "number")), [view.items]);
  // Whatever is needed soonest first, then the newest (0460): with no dates, that is newest first, as before.
  const shown = (cards ?? []).filter((c) => c.status === "waiting" && !onAgenda.has(c.id)).sort(suggestionOrder);
  if (!open || !shown.length) return null;

  const canAdd = view.me.joined;
  const add = async (id: number) => {
    setBusy(id);
    try {
      const r = await actions.bringFromLibrary([id]);
      // The room's version moved, so the effect reads the list again; until it does, this row leaves on the server's yes.
      if (r.ok) {
        setCards((prev) => (prev ? prev.filter((c) => c.id !== id) : prev));
        // The row it was tapped on leaves; the focus waits on this card's heading.
        heading.current?.focus();
      } else if (r.status === 409) setCards(await actions.library());
    } finally {
      setBusy(null);
    }
  };

  // Resolve or dismiss without the agenda (0460). The room's version moves on the server's yes, so the list is read again.
  const settle = async (id: number, input: SettleInput): Promise<boolean> => {
    setBusy(id);
    try {
      const r = await actions.settleLibrary(id, input);
      if (r.ok) {
        setCards((prev) => (prev ? prev.filter((c) => c.id !== id) : prev));
        heading.current?.focus();
        return true;
      }
      if (r.status === 409 || r.status === 404) setCards(await actions.library());
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className={CARD} aria-labelledby="brought-title">
      <p className={EYEBROW}>{LIBRARY_COPY.suggestedTitle}</p>
      <h3 ref={heading} tabIndex={-1} id="brought-title" className={`${H3} mt-1 outline-none`}>
        {broughtFor(view.circleName)}
      </h3>
      {!canAdd && <p className={`${HINT} mt-1`}>{RC.joinFirst}</p>}
      <ul className="mt-3 space-y-2">
        {shown.map((c) => (
          <BroughtRow
            key={c.id}
            card={c}
            canAdd={canAdd}
            busy={busy != null}
            onAdd={() => void add(c.id)}
            onSettle={(input) => settle(c.id, input)}
            noCircleTag={view.circleId != null && c.circleId == null}
          />
        ))}
      </ul>
    </section>
  );
}
