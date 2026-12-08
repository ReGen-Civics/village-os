/**
 * THE AGENDA: anyone in the room adds an item with an aim and some minutes.
 * Whoever added an item can change its title until it is done, and its aim
 * and minutes while it waits, because once it starts the room's clock reads
 * its minutes (roomUi's `mayEditItemTitle` and `mayEditItemPlan`, the
 * server's rule read for the screen). The facilitator, the note taker and an
 * admin in the room can change any item's words, done ones included, so the
 * record reads right. The facilitator orders it and takes an item off it
 * (there is no delete door, so "off the agenda" parks it, and it can be
 * brought back), because an item's place and status are the facilitator's to
 * set (server/lib/liveSessions.ts, `rolesIn`).
 *
 * The title is the room's growing box on a row of its own, so a long title is
 * read whole, and the aim and minutes sit underneath. Enter saves; Escape
 * puts the form away.
 *
 * Editing an item opens its form on the words the room holds right then, and
 * saving sends only the fields this person changed, so a change somebody else
 * made while the form was open survives unless both touched the same field.
 *
 * THE ROOM VOTES THE ORDER (0290, shared/sessionVotes.ts). Everyone in the
 * room votes each waiting item up or down, and the agenda sorts itself by the
 * score as the votes come in; pressing the same vote again takes it back. The
 * tallies are the room's to see. Whoever runs the room sets the order once
 * the room has voted, which closes the vote, and only then do the arrows
 * show, to move an item by hand. Opening the vote again sorts by the score
 * once more.
 *
 * Moving an item sends the neighbour's position, then checks the answer: if
 * the server swapped the two, that was the whole move; if it only set the one
 * number, the neighbour gets the old one. Either reading of `position` ends in
 * the same order.
 */
import { useState } from "react";
import { ArrowDown, ArrowUp, ThumbsDown, ThumbsUp } from "lucide-react";
import { ITEM_AIMS, SESSION_LIMITS, cleanLine, type ItemAim, type SessionItem } from "@shared/sessions";
import { nextVote, voteScore } from "@shared/sessionVotes";
import { useVoteWords } from "./roomStageWords";
import GrowingText from "./GrowingText";
import FilledInNote from "./FilledInNote";
import {
  BTN_ICON,
  BTN_PRIMARY,
  BTN_QUIET,
  BTN_SECONDARY,
  CHIP,
  HINT,
  INPUT,
  LABEL,
  LABEL_CAPS,
  UNDER_BOX,
  agendaOrder,
  leads,
  mayEditItemPlan,
  mayEditItemTitle,
  nameOf,
  type StageProps,
} from "./roomUi";
import type { ItemPatch } from "./useSessionRoom";
import { useRoomWords } from "@/components/sessions/roomWords";
import { useSessionWords } from "@/components/sessions/sessionWords";
import { AIM_DEFS, LIBRARY_COPY } from "./libraryCopy";

const clampMinutes = (n: number) =>
  Math.min(SESSION_LIMITS.minutesMax, Math.max(SESSION_LIMITS.minutesMin, Math.round(Number.isFinite(n) ? n : SESSION_LIMITS.minutesMin)));

/** The fields an item is made of, for adding and for editing. `plan` false shows the title alone. */
function ItemFields({
  idBase,
  title,
  aim,
  minutes,
  plan,
  onTitle,
  onAim,
  onMinutes,
  onSubmit,
  onCancel,
}: {
  idBase: string;
  title: string;
  aim: ItemAim;
  minutes: number;
  plan: boolean;
  onTitle: (v: string) => void;
  onAim: (v: ItemAim) => void;
  onMinutes: (v: number) => void;
  onSubmit: () => void;
  onCancel?: () => void;
}) {
  const SC = useSessionWords();
  const RC = useRoomWords();
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={`${idBase}-title`} className={`${LABEL} mb-1`}>
          {RC.itemTitleLabel}
        </label>
        <GrowingText
          id={`${idBase}-title`}
          value={title}
          onValue={onTitle}
          onSubmit={onSubmit}
          onCancel={onCancel}
          label={RC.itemTitlePlaceholder}
          max={SESSION_LIMITS.agendaTitle}
          minRows={1}
          singleLine
        />
      </div>
      {plan && (
        <>
          <div className={UNDER_BOX}>
            <label htmlFor={`${idBase}-aim`} className="block min-w-[10rem]">
              <span className={LABEL}>{SC.agendaAimLabel}</span>
              <select id={`${idBase}-aim`} className={`${INPUT} mt-1`} value={aim} onChange={(e) => onAim(e.target.value as ItemAim)}>
                {ITEM_AIMS.map((a) => (
                  <option key={a} value={a}>
                    {AIM_DEFS[a].label}
                  </option>
                ))}
              </select>
            </label>
            <label htmlFor={`${idBase}-min`} className="block w-28">
              <span className={LABEL}>{SC.agendaMinutesLabel}</span>
              <input
                id={`${idBase}-min`}
                type="number"
                inputMode="numeric"
                className={`${INPUT} mt-1`}
                min={SESSION_LIMITS.minutesMin}
                max={SESSION_LIMITS.minutesMax}
                value={minutes}
                onChange={(e) => onMinutes(Number(e.target.value))}
              />
            </label>
          </div>
          <p className={HINT}>{AIM_DEFS[aim].hint}</p>
        </>
      )}
    </div>
  );
}

export function AddItem({ view, actions }: Omit<StageProps, "now">) {
  const SC = useSessionWords();
  const RC = useRoomWords();
  const [title, setTitle] = useState("");
  const [aim, setAim] = useState<ItemAim>("explore");
  const [minutes, setMinutes] = useState(10);
  const [busy, setBusy] = useState(false);
  if (!view.me.joined || view.status !== "open") return null;

  const add = async () => {
    const clean = cleanLine(title, SESSION_LIMITS.agendaTitle);
    if (!clean || busy) return;
    setBusy(true);
    try {
      const r = await actions.addItem({ title: clean, aim, minutes: clampMinutes(minutes) });
      if (r.ok) {
        setTitle("");
        setMinutes(10);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <h4 className={LABEL_CAPS}>{SC.agendaAdd}</h4>
      <ItemFields
        idBase="agenda-new"
        title={title}
        aim={aim}
        minutes={minutes}
        plan
        onTitle={setTitle}
        onAim={setAim}
        onMinutes={setMinutes}
        onSubmit={() => void add()}
      />
      <button type="submit" className={BTN_PRIMARY} disabled={busy || !title.trim()}>
        {RC.addItemButton}
      </button>
    </form>
  );
}

/** One item's vote: up, the score, down. Pressing the vote you gave takes it back. */
function VoteControl({ view, actions, item }: Omit<StageProps, "now"> & { item: SessionItem }) {
  const VOTE_COPY = useVoteWords();
  const [busy, setBusy] = useState(false);
  const votes = item.votes ?? { up: 0, down: 0, mine: 0 as const };
  const score = voteScore(votes);
  const may = view.me.joined && view.status === "open" && !view.state.orderSet && item.status === "waiting" && !!actions.vote;
  const press = async (pressed: 1 | -1) => {
    if (!actions.vote || busy) return;
    setBusy(true);
    try {
      await actions.vote(item.id, nextVote(votes.mine, pressed));
    } finally {
      setBusy(false);
    }
  };
  const tally = VOTE_COPY.tally(votes.up, votes.down);
  // Your own vote reads gold and filled, in the seat card's ring, so it is plain which way you voted.
  const voteButton = (on: boolean) => (on ? `${BTN_ICON.replace("text-muted-foreground", "text-notice")} bg-muted ring-1 ring-inset ring-notice/70` : BTN_ICON);
  if (!may) {
    return votes.up || votes.down ? (
      <span className="shrink-0 text-sm tabular-nums text-muted-foreground" title={tally}>
        <span className="sr-only">{tally}</span>
        <span aria-hidden="true">{score > 0 ? `+${score}` : score}</span>
      </span>
    ) : null;
  }
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label={tally}>
      <button
        type="button"
        className={voteButton(votes.mine === 1)}
        aria-label={VOTE_COPY.voteUp(item.title)}
        aria-pressed={votes.mine === 1}
        disabled={busy}
        onClick={() => void press(1)}
      >
        <ThumbsUp className="h-4 w-4" fill={votes.mine === 1 ? "currentColor" : "none"} aria-hidden="true" />
      </button>
      <span className="min-w-8 text-center text-sm font-bold tabular-nums text-foreground" title={tally} aria-hidden="true">
        {score > 0 ? `+${score}` : score}
      </span>
      <button
        type="button"
        className={voteButton(votes.mine === -1)}
        aria-label={VOTE_COPY.voteDown(item.title)}
        aria-pressed={votes.mine === -1}
        disabled={busy}
        onClick={() => void press(-1)}
      >
        <ThumbsDown className="h-4 w-4" fill={votes.mine === -1 ? "currentColor" : "none"} aria-hidden="true" />
      </button>
    </div>
  );
}

function ItemRow({
  view,
  actions,
  item,
  index,
  count,
  onMove,
  busy,
}: Omit<StageProps, "now"> & {
  item: SessionItem;
  index: number;
  count: number;
  onMove: (item: SessionItem, dir: -1 | 1) => void;
  busy: boolean;
}) {
  const RC = useRoomWords();
  /** What the item held when Edit opened: the form starts here, and save sends what differs from it. */
  const [opened, setOpened] = useState<Pick<SessionItem, "title" | "aim" | "minutes"> | null>(null);
  const editing = opened != null;
  const [title, setTitle] = useState(item.title);
  const [aim, setAim] = useState<ItemAim>(item.aim);
  const [minutes, setMinutes] = useState(item.minutes);
  const [saving, setSaving] = useState(false);
  const mayEdit = mayEditItemTitle(view, item);
  const mayPlan = mayEditItemPlan(view, item);
  const mayRun = leads(view);
  const parked = item.status === "parked";

  const startEdit = () => {
    setTitle(item.title);
    setAim(item.aim);
    setMinutes(item.minutes);
    setOpened({ title: item.title, aim: item.aim, minutes: item.minutes });
  };

  const save = async () => {
    const clean = cleanLine(title, SESSION_LIMITS.agendaTitle);
    if (!clean || !opened) return;
    const patch: ItemPatch = {};
    if (clean !== opened.title) patch.title = clean;
    // The aim and minutes go only from somebody who may set them; the form
    // does not show them to anybody else, and the server would refuse them.
    if (mayPlan && aim !== opened.aim) patch.aim = aim;
    const mins = clampMinutes(minutes);
    if (mayPlan && mins !== opened.minutes) patch.minutes = mins;
    if (!Object.keys(patch).length) {
      setOpened(null);
      return;
    }
    setSaving(true);
    try {
      const r = await actions.patchItem(item.id, patch);
      if (r.ok) setOpened(null);
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (status: "parked" | "waiting") => {
    setSaving(true);
    try {
      await actions.patchItem(item.id, { status });
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <li className="rounded-xl border border-notice/60 bg-card px-4 py-3 ring-1 ring-notice/30">
        <ItemFields
          idBase={`agenda-${item.id}`}
          title={title}
          aim={aim}
          minutes={minutes}
          plan={mayPlan}
          onTitle={setTitle}
          onAim={setAim}
          onMinutes={setMinutes}
          onSubmit={() => void save()}
          onCancel={() => setOpened(null)}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={BTN_PRIMARY} disabled={saving || !title.trim()} onClick={() => void save()}>
            {RC.save}
          </button>
          <button type="button" className={BTN_QUIET} onClick={() => setOpened(null)}>
            {RC.cancel}
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${parked ? "border-dashed border-border" : "border-border bg-card"}`}>
      {!parked && (
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold tabular-nums text-muted-foreground">
          {index + 1}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${parked ? "text-muted-foreground" : "text-foreground"}`}>{item.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className={CHIP}>{AIM_DEFS[item.aim].label}</span>
          <span>
            {item.minutes} {RC.minutesShort}
          </span>
          {item.status !== "waiting" && <span>· {RC.itemStatus[item.status]}</span>}
          {item.broughtBy ? (
            <span>· {LIBRARY_COPY.broughtByName(item.broughtBy)}</span>
          ) : (
            nameOf(view, item.addedBy) && <span>· {nameOf(view, item.addedBy)}</span>
          )}
        </p>
        <FilledInNote filled={item.filledIn} actions={actions} />
      </div>
      {!parked && <VoteControl view={view} actions={actions} item={item} />}
      <div className="flex flex-wrap items-center gap-1">
        {mayRun && !parked && view.state.orderSet && (
          <>
            <button type="button" className={BTN_ICON} aria-label={RC.moveUp} disabled={busy || index === 0} onClick={() => onMove(item, -1)}>
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={BTN_ICON}
              aria-label={RC.moveDown}
              disabled={busy || index === count - 1}
              onClick={() => onMove(item, 1)}
            >
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </button>
          </>
        )}
        {mayEdit && !parked && (
          <button type="button" className={BTN_QUIET} onClick={startEdit}>
            {RC.edit}
          </button>
        )}
        {mayRun && item.status === "waiting" && (
          <button type="button" className={BTN_QUIET} disabled={saving} onClick={() => void setStatus("parked")}>
            {RC.takeOff}
          </button>
        )}
        {mayRun && parked && (
          <button type="button" className={BTN_SECONDARY} disabled={saving} onClick={() => void setStatus("waiting")}>
            {RC.bringBack}
          </button>
        )}
      </div>
    </li>
  );
}

export default function AgendaList({ view, actions }: Omit<StageProps, "now">) {
  const RC = useRoomWords();
  const VOTE_COPY = useVoteWords();
  const [moving, setMoving] = useState(false);
  const [setting, setSetting] = useState(false);
  const ordered = agendaOrder(view.items);
  const orderSet = view.state.orderSet;
  const mayRun = leads(view) && view.status === "open" && !!actions.setOrder;
  const setOrder = async (set: boolean) => {
    if (!actions.setOrder || setting) return;
    setSetting(true);
    try {
      await actions.setOrder(set);
    } finally {
      setSetting(false);
    }
  };
  const onAgenda = ordered.filter((i) => i.status !== "parked");
  const off = ordered.filter((i) => i.status === "parked");

  const move = async (item: SessionItem, dir: -1 | 1) => {
    const at = onAgenda.findIndex((i) => i.id === item.id);
    const neighbour = onAgenda[at + dir];
    if (!neighbour || moving) return;
    setMoving(true);
    try {
      const mine = item.position;
      const theirs = neighbour.position;
      const r = await actions.patchItem(item.id, { position: theirs });
      if (!r.ok || !r.room) return;
      // A server that moves by index has already swapped the two. One that
      // only set the number left the neighbour sharing it: give it the old one.
      const after = r.room.items.find((i) => i.id === neighbour.id);
      if (after && after.position === theirs && mine !== theirs) {
        await actions.patchItem(neighbour.id, { position: mine });
      }
    } finally {
      setMoving(false);
    }
  };

  return (
    <div className="space-y-3">
      {onAgenda.length > 0 && view.status === "open" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted px-4 py-2">
          <p role="status" className="text-sm text-foreground">
            {orderSet ? VOTE_COPY.set : VOTE_COPY.open}
          </p>
          {mayRun &&
            (orderSet ? (
              <button type="button" className={BTN_QUIET} disabled={setting} onClick={() => void setOrder(false)}>
                {VOTE_COPY.reopen}
              </button>
            ) : (
              <button type="button" className={BTN_SECONDARY} disabled={setting} onClick={() => void setOrder(true)}>
                {VOTE_COPY.setOrder}
              </button>
            ))}
        </div>
      )}
      {onAgenda.length ? (
        <ol className="space-y-2">
          {onAgenda.map((item, i) => (
            <ItemRow
              key={item.id}
              view={view}
              actions={actions}
              item={item}
              index={i}
              count={onAgenda.length}
              onMove={(it, d) => void move(it, d)}
              busy={moving}
            />
          ))}
        </ol>
      ) : (
        <p className={HINT}>{RC.agendaEmpty}</p>
      )}
      {off.length > 0 && (
        <div>
          <h4 className={`${LABEL_CAPS} mb-2`}>{RC.offAgenda}</h4>
          <ul className="space-y-2">
            {off.map((item, i) => (
              <ItemRow key={item.id} view={view} actions={actions} item={item} index={i} count={off.length} onMove={() => {}} busy={moving} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
