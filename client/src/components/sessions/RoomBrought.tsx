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
import { LIBRARY_MINUTES, LIBRARY_SOURCE_LINE, agendaAimFor, type LibraryCard } from "@shared/sessionLibrary";
import ClampedNote from "./ClampedNote";
import { BTN_SECONDARY, CARD, CHIP, H3, HINT, type StageProps } from "./roomUi";
import { useRoomWords } from "@/components/sessions/roomWords";
import { AIM_DEFS, LIBRARY_COPY, broughtFor } from "./libraryCopy";

/** How often a screen on the agenda stage reads the library again while its tab is in front. */
export const LIBRARY_REREAD_MS = 15_000;

/** Newest first, then the higher id, so two items brought in the same second keep one order. */
export function newestFirst(a: Pick<LibraryCard, "broughtAt" | "id">, b: Pick<LibraryCard, "broughtAt" | "id">): number {
  return (Date.parse(b.broughtAt) || 0) - (Date.parse(a.broughtAt) || 0) || b.id - a.id;
}

/** "14 October", in the reader's own locale. */
function shortDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "long" });
}

function BroughtRow({
  card,
  canAdd,
  busy,
  onAdd,
  noCircleTag,
}: {
  card: LibraryCard;
  canAdd: boolean;
  busy: boolean;
  onAdd: () => void;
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
        </div>
        {canAdd && (
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={onAdd}>
            {LIBRARY_COPY.addToAgenda}
          </button>
        )}
      </div>
      {card.note && <ClampedNote text={card.note} />}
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
  const shown = (cards ?? []).filter((c) => c.status === "waiting" && !onAgenda.has(c.id)).sort(newestFirst);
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

  return (
    <section className={CARD} aria-labelledby="brought-title">
      <h3 ref={heading} tabIndex={-1} id="brought-title" className={`${H3} outline-none`}>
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
            noCircleTag={view.circleId != null && c.circleId == null}
          />
        ))}
      </ul>
    </section>
  );
}
