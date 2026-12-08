/**
 * YOUR LIST: the member's own tasks on their profile, under the task board
 * ("Your list", PR 2).
 *
 * Draws nothing until a steward has turned the member's list on (the server
 * answers `{ on: false }`), so it changes nothing for anybody else. Today,
 * This week and Later are the VILLAGE's days, decided on the server
 * (shared/memberTasks.ts); inside each, tasks are grouped by tier. Pinned
 * tasks and tasks due within two days always show; the rest past the caps sit
 * behind "Show hidden".
 *
 * Every change waits for the server's answer before the card moves. A removed
 * task can be brought back with Undo, here and for 30 days in "Removed".
 *
 * Tasks offered to the member wait above the list under "Offered to you"
 * (OfferedToYou.tsx) until they accept, hand on, or say later.
 *
 * Done, Remove and Redirect wait ten seconds before they are sent (`holdUndo`),
 * and the card draws the Undo bar for that wait itself. It used to be mounted
 * in Admin only, so on the profile the wait showed nothing to stop it.
 */
import { useCallback, useEffect, useState } from "react";
import { HORIZONS, TIERS, type Horizon, type ReasonCode, type Tier } from "@shared/memberTasks";
import { BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, HINT, LABEL_CAPS, PANEL } from "@/components/sessions/roomUi";
import { daysBetween } from "@shared/memberTasks";
import type { FeedbackContext } from "@shared/memberTaskFeedback";
import ReasonSheet, { type ReasonPick } from "./ReasonSheet";
import RoleHandoffs from "./RoleHandoffs";
import OfferedToYou from "./OfferedToYou";
import { holdUndo } from "@/components/admin/adminUndo";
import UndoBar from "@/components/admin/UndoBar";
import {
  acceptOffer, addTask, changeTier, laterOffer, markDone, newFeedbackId, pinTask, readFeedbackSwitch, readList, redirectTask, removeTask, saveFeedbackSwitch, undoTask,
  type ListPayload, type ListTask, type RankedTask,
} from "./yourListApi";
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n as appI18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { live as liveWords } from "@/components/seasonPlaces/liveWords";
import MicInput from "@/components/form/MicInput";

const HORIZON_MSGS: Record<Horizon, MessageDescriptor> = {
  today: msg({ message: "Today", context: "your list card: heading over the tasks for today" }),
  week: msg({ message: "This week", context: "your list card: heading over the tasks for this week" }),
  later: msg({ message: "Later", context: "your list card: heading over the tasks for later" }),
};
const TIER_MSGS: Record<Tier, MessageDescriptor> = {
  high: msg({ message: "High", context: "your list card: a task's tier, the top one" }),
  priority: msg({ message: "Priority", context: "your list card: a task's tier, the middle one" }),
  not_yet: msg({ message: "Not yet", context: "your list card: a task's tier, the lowest one" }),
};
const REASON_MSGS: Record<ReasonCode, MessageDescriptor> = {
  tier_high: msg({ message: "You marked it high.", context: "your list card: why a task is shown" }),
  due_soon: msg({ message: "It is due within two days.", context: "your list card: why a task is shown" }),
  overdue: msg({ message: "Its date has passed.", context: "your list card: why a task is shown" }),
  pinned: msg({ message: "A steward pinned it.", context: "your list card: why a task is shown" }),
  pinned_by_you: msg({ message: "You pinned it to the top.", context: "your list card: why a task is shown" }),
  handed_to_you: msg({ message: "Someone handed it to you.", context: "your list card: why a task is shown" }),
  from_session: msg({ message: "It came from a session.", context: "your list card: why a task is shown" }),
  from_journal: msg({ message: "You made it from your journal.", context: "your list card: why a task is shown" }),
  from_library: msg({ message: "It came from Organisational Memory.", context: "your list card: why a task is shown" }),
  from_call: msg({ message: "It came from a call, for a role you hold.", context: "your list card: why a task is shown" }),
  added_by_you: msg({ message: "You added it.", context: "your list card: why a task is shown" }),
  chosen_today: msg({ message: "You chose today for it.", context: "your list card: why a task is shown" }),
};
/** The words, drawn when a screen reads one (seasonPlaces/liveWords.ts). */
export const HORIZON_WORDS: Record<Horizon, string> = liveWords(HORIZON_MSGS, appI18n);
export const TIER_WORDS: Record<Tier, string> = liveWords(TIER_MSGS, appI18n);
export const REASON_WORDS: Record<ReasonCode, string> = liveWords(REASON_MSGS, appI18n);

type Live = Extract<ListPayload, { on: true }>;

function TaskRow({ task, busy, onDone, onPick, onPin, onTier, others, selected, onToggle }: {
  task: RankedTask;
  others: { id: string; title: string }[];
  busy: boolean;
  selected: boolean;
  onToggle: () => void;
  onDone: () => void;
  onPick: (mode: "remove" | "redirect", p: ReasonPick) => void;
  onPin: () => void;
  onTier: (t: Tier) => void;
}) {
  const { t } = useLingui();
  const taskTitle = task.title;
  const [why, setWhy] = useState(false);
  const [sheet, setSheet] = useState<"remove" | "redirect" | null>(null);
  return (
    <li className="rounded-xl border border-border bg-muted px-3.5 py-3 text-foreground">
      <div className="flex flex-wrap items-start gap-2">
        <input type="checkbox" aria-label={t({ message: `Select ${taskTitle}`, context: "your list card: a task's tick box, read aloud" })} className="mt-1 h-11 w-11 shrink-0" checked={selected} onChange={onToggle} />
        <span className="min-w-0 flex-1 break-words text-base">
          {task.memberPinned ? <span className="mr-1 font-semibold"><Trans context="YourListCard, span">Pinned:</Trans></span> : null}
          {task.title}
        </span>
        {task.dueOn && <span className={HINT}><Trans context="YourListCard, span">Due {task.dueOn}</Trans></span>}
      </div>
      {task.origin?.line && <p className={`${HINT} mt-1`}>{task.origin.line}</p>}
      {task.requestedBy && <p className={`${HINT} mt-1`}><Trans context="YourListCard, p">Asked by {task.requestedBy}</Trans></p>}
      {task.waitingForRole && <p className={`${HINT} mt-1`}><Trans context="YourListCard, p">This one belongs to a role nobody holds yet. A steward will see it.</Trans></p>}
      {task.privateDetail && (
        <p className={`${HINT} mt-1 whitespace-pre-line`}>
          <span className="font-semibold"><Trans context="YourListCard, span">Only you see this: </Trans></span>
          {task.privateDetail}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={onDone}><Trans context="YourListCard, button">It's done</Trans></button>
        <button type="button" className={BTN_QUIET} disabled={busy} aria-expanded={sheet === "remove"} onClick={() => setSheet(sheet === "remove" ? null : "remove")}><Trans context="YourListCard, button">Remove</Trans></button>
        <button type="button" className={BTN_QUIET} disabled={busy} aria-expanded={sheet === "redirect"} onClick={() => setSheet(sheet === "redirect" ? null : "redirect")}><Trans context="YourListCard, button">Hand it on</Trans></button>
        <button type="button" className={BTN_QUIET} disabled={busy} aria-pressed={!!task.memberPinned} onClick={onPin}>{task.memberPinned ? t({ message: "Unpin", context: "your list card: button, take a task off the top" }) : t({ message: "Pin to top", context: "your list card: button, keep a task at the top" })}</button>
        <label className="inline-flex items-center gap-1 text-sm text-foreground">
          <span className="sr-only"><Trans context="YourListCard, span">Tier</Trans></span>
          <select className="min-h-11 rounded-lg border border-border bg-background px-2 text-foreground" value={task.tier} disabled={busy} onChange={(e) => onTier(e.target.value as Tier)}>
            {TIERS.map((t) => <option key={t} value={t}>{TIER_WORDS[t]}</option>)}
          </select>
        </label>
        <button type="button" className={BTN_QUIET} aria-expanded={why} onClick={() => setWhy((w) => !w)}><Trans context="YourListCard, button">Why this is here</Trans></button>
      </div>
      {why && (
        <ul className={`${HINT} mt-1 list-disc pl-5`}>
          {task.reasons.map((r) => <li key={r}>{REASON_WORDS[r]}</li>)}
        </ul>
      )}
      {sheet && (
        <ReasonSheet
          mode={sheet}
          busy={busy}
          others={others}
          onCancel={() => setSheet(null)}
          onPick={(p) => {
            setSheet(null);
            onPick(sheet, p);
          }}
        />
      )}
    </li>
  );
}

export default function YourListCard() {
  const { t } = useLingui();
  const [list, setList] = useState<ListPayload | null>(null);
  const [title, setTitle] = useState("");
  const [tier, setTier] = useState<Tier>("priority");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [undo, setUndo] = useState<ListTask | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const [sharing, setSharing] = useState<boolean | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState<"remove" | "redirect" | null>(null);
  const [listTick, setListTick] = useState(0);

  const load = useCallback(async () => {
    setList(await readList());
    setListTick((n) => n + 1);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void readFeedbackSwitch().then(setSharing); }, []);

  if (!list || !list.on) return null;
  const live = list as Live;

  const act = async (fn: () => Promise<{ ok: boolean; error?: string; task?: ListTask | null }>, after?: (t: ListTask | null) => void) => {
    setBusy(true);
    setProblem(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) setProblem((r as { error: string }).error === "conflict" ? t({ message: "That task changed somewhere else. Here is the latest.", context: "your list card: a task was changed elsewhere, so the list was read again" }) : (r as { error: string }).error);
    else after?.(r.task ?? null);
    await load();
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await act(() => addTask(title.trim(), tier), () => setTitle(""));
  };

  const contextOf = (t: RankedTask): FeedbackContext => ({
    shownIn: t.shown ? t.horizonNow : "hidden",
    rankScore: t.score,
    daysOnList: Math.max(0, daysBetween(t.createdOn, live.today)),
    surface: "profile",
  });
  const pressed = (t: RankedTask, mode: "remove" | "redirect", p: ReasonPick) => {
    const press = { feedbackId: newFeedbackId(), reason: p.reason, note: p.note, context: contextOf(t), ...(p.mergedIntoTaskId ? { mergedIntoTaskId: p.mergedIntoTaskId } : {}) };
    return mode === "remove"
      ? act(() => removeTask(t, press), (gone) => setUndo(gone))
      : act(() => redirectTask(t, press, { toUserId: p.toUserId, toRoleId: p.toRoleId, handoffNote: p.handoffNote, ...(p.handoffDueOn ? { handoffDueOn: p.handoffDueOn } : {}) }), (gone) => setUndo(gone));
  };
  const flipSharing = async () => {
    if (sharing === null) return;
    const next = await saveFeedbackSwitch(!sharing);
    if (next === null) setProblem(t({ message: "That did not save. Try again.", context: "your list card: the switch to share choices with Organisational Memory was not saved" }));
    else setSharing(next);
  };

  const shown = (h: Horizon) => live.open.filter((t) => t.horizonNow === h && (showHidden || t.shown));
  const chosen = live.open.filter((t) => selected.includes(t.id));
  // The held action's subject: the same tasks pressed again take the earlier hold's place (adminUndo.ts).
  const bulkKey = `tasks:${chosen.map((t) => t.id).join(",")}`;
  const chosenCount = chosen.length;
  const applyingWords = t({ message: `Applying this to ${chosenCount} tasks.`, context: "your list card: the held note while a bulk action waits to be undone" });
  const doneWords = t({ message: "Marking this done.", context: "your list card: the held note while marking a task done waits to be undone" });
  const removeWords = t({ message: "Removing this task.", context: "your list card: the held note while removing a task waits to be undone" });
  const handOnWords = t({ message: "Handing this task on.", context: "your list card: the held note while handing a task on waits to be undone" });
  const hiddenCount = live.counts.hidden;
  const hiddenNote = hiddenCount > 0 ? `, ${t({ message: `${hiddenCount} hidden`, context: "your list card: after the counts, how many tasks are hidden" })}` : "";
  const undoTitle = undo?.title ?? "";
  const pickReasonWords = t({ message: "Pick a reason.", context: "your list card: a bulk action was pressed with no reason chosen" });
  const applyBulk = async (mode: "remove" | "redirect" | "done", p?: ReasonPick) => {
    setBusy(true);
    setProblem(null);
    for (const t of chosen) {
      const press = p ? { feedbackId: newFeedbackId(), reason: p.reason, note: p.note, context: contextOf(t), ...(p.mergedIntoTaskId ? { mergedIntoTaskId: p.mergedIntoTaskId } : {}) } : null;
      const result = mode === "done"
        ? await markDone(t)
        : mode === "remove" && press
          ? await removeTask(t, press)
          : press
            ? await redirectTask(t, press, { toUserId: p?.toUserId, toRoleId: p?.toRoleId, handoffNote: p?.handoffNote, ...(p?.handoffDueOn ? { handoffDueOn: p.handoffDueOn } : {}) })
            : { ok: false as const, error: pickReasonWords };
      if (!result.ok) {
        setProblem(result.error);
        setBusy(false);
        await load();
        return;
      }
    }
    setSelected([]);
    setBulk(null);
    setBusy(false);
    await load();
  };

  return (
    <section className={PANEL} aria-labelledby="your-list-h">
      {/* The ten-second Undo, drawn on <body> in the profile's night world: the profile hides this tab on a phone. */}
      <UndoBar world="sheet-night" />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="your-list-h" className="font-display text-2xl text-foreground"><Trans context="YourListCard, h2">Your list</Trans></h2>
        <p className={HINT}>
          <Trans context="YourListCard, p">{live.counts.today} today, {live.counts.week} this week, {live.counts.later} later
          {hiddenNote}</Trans>
        </p>
      </div>

      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={add}>
        <label className="min-w-0 flex-1">
          <span className={LABEL_CAPS}><Trans context="YourListCard, span">Add a task</Trans></span>
          <MicInput
            className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t({ message: "What needs doing?", context: "YourListCard, placeholder" })}
          />
        </label>
        <label>
          <span className={LABEL_CAPS}><Trans context="YourListCard, span">Tier</Trans></span>
          <select className="mt-1 block min-h-11 rounded-xl border border-border bg-background px-3 text-foreground" value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
            {TIERS.map((t) => <option key={t} value={t}>{TIER_WORDS[t]}</option>)}
          </select>
        </label>
        <button type="submit" className={BTN_PRIMARY} disabled={busy || !title.trim()}><Trans context="YourListCard, button">Add</Trans></button>
      </form>

      <RoleHandoffs refresh={listTick} />

      <OfferedToYou
        offers={live.offers ?? []}
        busy={busy}
        onAccept={(task) => act(() => acceptOffer(task))}
        onLater={(task) => act(() => laterOffer(task))}
        onNotMine={(task, p) => holdUndo(t({ message: "Handing this task on.", context: "YourListCard, undo" }), () => {
          const press = { feedbackId: newFeedbackId(), reason: p.reason, note: p.note, context: { shownIn: null, rankScore: null, daysOnList: Math.max(0, daysBetween(task.createdOn, live.today)), surface: "profile" as const } };
          void act(() => redirectTask(task, press, { toUserId: p.toUserId, toRoleId: p.toRoleId, handoffNote: p.handoffNote, ...(p.handoffDueOn ? { handoffDueOn: p.handoffDueOn } : {}) }), (gone) => setUndo(gone));
        }, `task:${task.id}`)}
      />

      {problem && <p role="alert" className="mt-2 text-sm text-foreground">{problem}</p>}
      {undo && (
        <p className="mt-2 flex items-center gap-2 text-sm text-foreground" role="status">
          <Trans context="your list card: after a task is moved off the list, with its title">Moved "{undoTitle}" off your list.</Trans>
          <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => act(() => undoTask(undo), () => setUndo(null))}><Trans context="YourListCard, button">Undo</Trans></button>
        </p>
      )}

      {chosen.length > 0 && (
        <div className="mt-4 rounded-xl border border-border bg-background p-3">
          <p className="text-sm text-foreground"><Trans context="YourListCard, p">{chosen.length} selected. The reason you pick applies to every task you selected.</Trans></p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => holdUndo(applyingWords, () => { void applyBulk("done"); }, bulkKey)}><Trans context="YourListCard, button">Done</Trans></button>
            <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setBulk(bulk === "remove" ? null : "remove")}><Trans context="YourListCard, button">Remove</Trans></button>
            <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setBulk(bulk === "redirect" ? null : "redirect")}><Trans context="YourListCard, button">Redirect</Trans></button>
          </div>
          {bulk && (
            <ReasonSheet
              mode={bulk}
              busy={busy}
              others={chosen.map((t) => ({ id: t.id, title: t.title }))}
              onCancel={() => setBulk(null)}
              onPick={(p) => holdUndo(applyingWords, () => { void applyBulk(bulk, p); }, bulkKey)}
            />
          )}
        </div>
      )}

      {HORIZONS.map((h) => {
        const tasks = shown(h);
        return (
          <div key={h} className="mt-5">
            <h3 className={LABEL_CAPS}>{HORIZON_WORDS[h]}</h3>
            {tasks.length === 0 ? (
              <p className={`${HINT} mt-1`}><Trans context="YourListCard, p">Nothing here.</Trans></p>
            ) : (
              TIERS.map((tr) => {
                const inTier = tasks.filter((t) => t.tier === tr);
                if (!inTier.length) return null;
                return (
                  <div key={tr} className="mt-2">
                    <p className={HINT}>{TIER_WORDS[tr]}</p>
                    <ul className="mt-1 space-y-2">
                      {inTier.map((t) => (
                        <TaskRow
                          key={t.id}
                          task={t}
                          others={tasks.filter((o) => o.id !== t.id).map((o) => ({ id: o.id, title: o.title }))}
                          busy={busy}
                          selected={selected.includes(t.id)}
                          onToggle={() => setSelected((cur) => cur.includes(t.id) ? cur.filter((id) => id !== t.id) : [...cur, t.id])}
                          onDone={() => holdUndo(doneWords, () => { void act(() => markDone(t)); }, `task:${t.id}`)}
                          onPick={(mode, p) => holdUndo(mode === "remove" ? removeWords : handOnWords, () => { void pressed(t, mode, p); }, `task:${t.id}`)}
                          onPin={() => act(() => pinTask(t, !t.memberPinned))}
                          onTier={(tr2) => act(() => changeTier(t, tr2, contextOf(t)))}
                        />
                      ))}
                    </ul>
                  </div>
                );
              })
            )}
          </div>
        );
      })}

      <div className="mt-5 flex flex-wrap gap-2">
        {live.counts.hidden > 0 && (
          <button type="button" className={BTN_QUIET} aria-pressed={showHidden} onClick={() => setShowHidden((s) => !s)}>
            {showHidden ? t({ message: "Hide the extra tasks", context: "your list card: button, hide the extra tasks again" }) : t({ message: `Show hidden (${hiddenCount})`, context: "your list card: button, show the hidden tasks" })}
          </button>
        )}
        {live.removed.length > 0 && (
          <button type="button" className={BTN_QUIET} aria-expanded={showRemoved} onClick={() => setShowRemoved((s) => !s)}>
            <Trans context="YourListCard, button">Removed ({live.removed.length})
          </Trans></button>
        )}
      </div>
      {sharing !== null && (
        <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 text-sm text-foreground">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={sharing} onChange={flipSharing} />
          <span>
            <Trans context="YourListCard, span">Help Organisational Memory learn from my choices. When this is on, the reason you pick for a task it sent you goes back to it.
            Your journal words never do.
          </Trans></span>
        </label>
      )}
      {showRemoved && (
        <ul className="mt-2 space-y-2">
          {live.removed.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="min-w-0 flex-1">{t.title}</span>
              <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => act(() => undoTask(t))}><Trans context="YourListCard, button">Bring it back</Trans></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
