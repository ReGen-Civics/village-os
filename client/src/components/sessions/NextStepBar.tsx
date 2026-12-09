/**
 * THE NEXT STEP, ALWAYS IN SIGHT. Rye, 2026-10-30: "make this a more obvious
 * button and find other places to make the next step more obvious and easy
 * for other facilitators to find to move the meeting along in a clear way."
 *
 * The facilitator sees one bar under the stage, held to the bottom of the
 * screen while they scroll (above the tab bar on a phone). It names the one
 * next thing and offers one button to do it:
 *
 *   agenda   up next is the first item: start it, which moves the room to
 *            the items and starts that item's clock
 *   items    with an item on: up next is the following one, wrap this up and
 *            start it (or wrap it up, on the last); with none on: start the
 *            next; with every item done: on to the actions
 *   close    the last step, which takes them to the close button
 *   any other stage, an agenda with nothing waiting, and a room not yet
 *            begun: the next stage by name, with "Next stage" (or "Begin
 *            the session") as its button
 *
 * EVERY STAGE HAS IT. The lead, 7 Dec 2026: "I want that again where the
 * next stage button is anywhere on the page where I'm at." The facilitator's
 * bar at the top already holds the gold forward button, but it scrolls away
 * with the page, so this bar says the same move on every stage, held where
 * the facilitator is. It still speaks only for the room's own stage, never a
 * stage they are only looking at.
 * WHEN THE TIME IS UP the bar says so, in the room's notice colour, and offers
 * five more minutes beside the wrap up, so the prompt is where their thumb
 * already is. Its line is a polite live region, so the change is heard.
 *
 * This bar's button is the plain strong one, so the gold stays one per screen.
 */
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { SESSION_LIMITS, SESSION_STAGES, timebox, type SessionAction, type SessionStage, type SessionView } from "@shared/sessions";
import { BTN_PRIMARY, BTN_SECONDARY, agendaOrder, leads } from "./roomUi";
import type { RoomActions } from "./useSessionRoom";
import { roomWords, useRoomWords } from "@/components/sessions/roomWords";
import { useSessionWords } from "@/components/sessions/sessionWords";
import { stageDefs } from "./roomStageWords";

/** What a button does: moves for the room, in order, or a place on the page to go to. */
type Move = { acts: SessionAction[] } | { focus: string };

export interface NextStep {
  line: string;
  over: boolean;
  primary: { label: string; move: Move };
  secondary?: { label: string; move: Move };
}

/** Where the close stage's button lives, for the bar to take the facilitator to. */
export const CLOSE_TARGET = "close-session";

/** On to the stage after this one, by name: what every stage without a nearer next thing offers. */
function onToNext(stage: SessionStage): NextStep | null {
  const next = SESSION_STAGES[SESSION_STAGES.indexOf(stage) + 1];
  if (!next) return null;
  return {
    line: roomWords().upNext(stageDefs()[next].title),
    over: false,
    primary: { label: `${roomWords().nextStage}: ${stageDefs()[next].short}`, move: { acts: [{ type: "go", stage: next }] } },
  };
}

/** The one next thing on the stage the room is on, for whoever leads it, on every stage. Null for anybody else. */
export function nextStep(view: Pick<SessionView, "state" | "items" | "status" | "me">, now: number): NextStep | null {
  if (!leads(view)) return null;
  const stage = view.state.stage;
  if (view.state.startedAt == null) {
    return { line: roomWords().upNext(stageDefs()[stage].title), over: false, primary: { label: roomWords().beginSession, move: { acts: [{ type: "start" }] } } };
  }
  const order = agendaOrder(view.items);
  if (stage === "agenda") {
    const first = order.find((i) => i.status === "waiting");
    if (!first) return onToNext(stage);
    return {
      line: roomWords().upNext(first.title),
      over: false,
      primary: { label: roomWords().startFirst, move: { acts: [{ type: "go", stage: "items" }, { type: "item", itemId: first.id }] } },
    };
  }
  if (stage === "items") {
    const active = view.items.find((i) => i.id === view.state.activeItemId) ?? null;
    const next = order.find((i) => i.status === "waiting" && i.id !== active?.id) ?? null;
    if (active) {
      const over = timebox(view.state.itemStartedAt, active.minutes, view.state.itemExtraMin, now).phase === "over";
      return {
        line: over ? roomWords().timeUpFor(active.title) : next ? roomWords().upNext(next.title) : roomWords().lastItem,
        over,
        primary: { label: next ? roomWords().wrapNext : roomWords().wrapUp, move: { acts: [{ type: "item", itemId: next?.id ?? null }] } },
        ...(over ? { secondary: { label: roomWords().extendFive, move: { acts: [{ type: "extend", minutes: SESSION_LIMITS.extendStepMin }] } } } : {}),
      };
    }
    if (next) {
      const begun = view.items.some((i) => i.status === "done");
      return {
        line: roomWords().upNext(next.title),
        over: false,
        primary: { label: begun ? roomWords().startNext : roomWords().startFirst, move: { acts: [{ type: "item", itemId: next.id }] } },
      };
    }
    return {
      line: roomWords().itemsDone,
      over: false,
      primary: { label: `${roomWords().nextStage}: ${stageDefs().actions.short}`, move: { acts: [{ type: "go", stage: "actions" }] } },
    };
  }
  if (stage === "close") {
    return { line: roomWords().closeLast, over: false, primary: { label: roomWords().goToClose, move: { focus: CLOSE_TARGET } } };
  }
  return onToNext(stage);
}

export default function NextStepBar({
  view,
  now,
  actions,
  shown,
  onMoved,
}: {
  view: SessionView;
  now: number;
  actions: RoomActions;
  /** The stage on this screen: the bar speaks for the room's own stage only. */
  shown: SessionStage;
  onMoved: () => void;
}) {
  const SC = useSessionWords();
  const RC = useRoomWords();
  const [busy, setBusy] = useState(false);
  const step = shown === view.state.stage ? nextStep(view, now) : null;
  if (!step) return null;

  const run = async (move: Move) => {
    if ("focus" in move) {
      const target = document.getElementById(move.focus);
      target?.scrollIntoView({ block: "center" });
      target?.querySelector<HTMLElement>("button")?.focus();
      return;
    }
    setBusy(true);
    try {
      for (const action of move.acts) {
        const r = await actions.act(action);
        if (!r.ok) return;
      }
      onMoved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label={RC.nextStepLabel}
      data-next-step=""
      className={`sticky bottom-[calc(var(--tabbar-h)+0.75rem)] z-30 flex items-center gap-3 rounded-2xl border px-3 py-2 shadow-lg backdrop-blur sm:flex-wrap sm:px-4 sm:py-3 ${
        step.over ? "border-destructive/60 bg-muted/95" : "border-notice/60 bg-card/95"
      }`}
    >
      <div className="min-w-0 flex-1">
        {/* On a phone the bar stays two lines at most, so it covers as little of the stage as it can (7 Dec 2026). */}
        <p className="hidden text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:block">{RC.nextStepLabel}</p>
        <p role="status" aria-live="polite" aria-atomic="true" className="line-clamp-2 text-sm font-semibold text-foreground sm:mt-0.5 sm:line-clamp-none sm:text-base">
          {step.line}
          {step.over && <span className="sr-only"> {SC.overChoices}</span>}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">
        {step.secondary && (
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void run(step.secondary!.move)}>
            {step.secondary.label}
          </button>
        )}
        <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void run(step.primary.move)}>
          {step.primary.label}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
