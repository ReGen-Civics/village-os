/**
 * The gentler layer: a short tour, optional quests, a calm all-clear,
 * a weekly line, and the switches for all of them.
 */
import { useEffect, useState } from "react";
import { TOUR_STEPS, tourStepWords, bumpWeek, feelOn, opensOnTheFire, setFeel, setOpensOnTheFire, showEverything, simpleNav, weekCount, type FeelKey } from "./adminFeelState";
import { readHandledCount } from "./handledToday";
import { Trans, useLingui } from "@lingui/react/macro";

/** `garden` left out or false: the old dashboard, where a page's own help is called "What is this?". */
export function TourCard({ wait = false, garden = false }: { wait?: boolean; garden?: boolean }) {
  const { t } = useLingui();
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(() => feelOn("tour") && storedTextSeen() === false);
  const [ready, setReady] = useState(!wait);
  useEffect(() => {
    const on = () => { setStep(0); setOpen(true); setReady(true); };
    window.addEventListener("admin:tour", on);
    return () => window.removeEventListener("admin:tour", on);
  }, []);
  useEffect(() => {
    if (!wait) { setReady(true); return; }
    setReady(false);
    const shown = () => setReady(true);
    window.addEventListener("admin:today-ready", shown);
    const t = window.setTimeout(shown, 8000);
    return () => {
      window.removeEventListener("admin:today-ready", shown);
      window.clearTimeout(t);
    };
  }, [wait]);
  if (!open || !feelOn("tour") || !ready) return null;
  const last = step >= TOUR_STEPS.length - 1;
  return (
    <section className="mb-4 rounded-xl border border-gray-200 bg-white p-4 text-gray-900" aria-label={t({ message: "Tour", context: "AdminFeel, aria-label" })}>
      <p className="text-sm text-gray-600"><Trans context="AdminFeel, p">Step {step + 1} of {TOUR_STEPS.length}</Trans></p>
      <p className="mt-1 text-base">{tourStepWords(step, garden)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!last && <button type="button" className="inline-flex min-h-[44px] items-center rounded-lg bg-teal-deep px-3 text-sm text-white" onClick={() => setStep((n) => n + 1)}><Trans context="AdminFeel, button">Next</Trans></button>}
        <button type="button" className="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 px-3 text-sm" onClick={() => { markTourSeen(); setOpen(false); }}>{last ? t({ message: "Done", context: "AdminFeel, tour card, last step button" }) : t({ message: "Skip", context: "AdminFeel, tour card, skip button" })}</button>
      </div>
    </section>
  );
}

function storedTextSeen(): boolean {
  return typeof window !== "undefined" && window.localStorage.getItem("admin.tourSeen") === "1";
}
function markTourSeen() {
  try { window.localStorage.setItem("admin.tourSeen", "1"); } catch { /* the tour can show again */ }
}

export function GentleQuests() {
  const { t } = useLingui();
  const handled = readHandledCount(new Date());
  if (!feelOn("quests")) return null;
  const items = [
    { id: "answer", label: t({ message: "Answer your first request", context: "AdminFeel, gentle quest list item" }), done: handled > 0 },
    { id: "connections", label: t({ message: "Look at your connections", context: "AdminFeel, gentle quest list item" }), done: false },
  ];
  return (
    <section className="mt-4" aria-label={t({ message: "Gentle quests", context: "AdminFeel, aria-label" })}>
      <h3 className="text-base font-semibold text-gray-900"><Trans context="AdminFeel, h3">If you want a small start</Trans></h3>
      <ul className="mt-2 space-y-1">
        {items.map((item) => (
          <li key={item.id} className="text-sm text-gray-800">{item.done ? t({ message: "Done. ", context: "AdminFeel, gentle quest list, before a finished item" }) : ""}{item.label}</li>
        ))}
      </ul>
    </section>
  );
}

export function AllClear({ show }: { show: boolean }) {
  if (!show || !feelOn("clear")) return null;
  return <p className="mt-2 text-base text-gray-900"><Trans context="AdminFeel, p">All clear for today.</Trans></p>;
}

export function WeekRecap() {
  const [count, setCount] = useState(() => weekCount());
  useEffect(() => {
    const on = () => setCount(bumpWeek());
    window.addEventListener("admin:handled", on);
    return () => window.removeEventListener("admin:handled", on);
  }, []);
  if (!feelOn("recap")) return null;
  return <p className="mt-2 text-sm text-gray-700"><Trans context="AdminFeel, p">This week on this device: {count} handled.</Trans></p>;
}

/** In the garden: where Admin opens, and the tour again. On the old dashboard: the simple menu lifted, for who has one. */
export function FeelSettings({ role, onChanged, garden = false }: { role?: string; onChanged?: () => void; garden?: boolean }) {
  const { t } = useLingui();
  const [, redraw] = useState(0);
  const tick = (set: () => void) => { set(); redraw((n) => n + 1); };
  const row = (id: string, checked: boolean, set: (on: boolean) => void, label: string) => (
    <li key={id}>
      <label className="flex min-h-11 w-full cursor-pointer items-center gap-3 py-2 text-sm text-foreground">
        <input type="checkbox" className="h-6 w-6 shrink-0" checked={checked} onChange={(e) => { const on = e.target.checked; tick(() => set(on)); }} />
        {label}
      </label>
    </li>
  );
  const feel = (key: FeelKey, label: string) => row(key, feelOn(key), (on) => setFeel(key, on), label);
  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4" aria-label={t({ message: "On this device", context: "AdminFeel, aria-label" })}>
      <h3 className="text-base font-semibold text-foreground"><Trans context="AdminFeel, h3">On this device</Trans></h3>
      <ul className="mt-2 space-y-1">
        {garden && row("fire", opensOnTheFire(), setOpensOnTheFire, t({ message: "Open on the Fire instead of the grounds", context: "AdminFeel, switch for where Admin opens on this device" }))}
        {feel("tour", t({ message: "Tour", context: "AdminFeel, switch for the tour card" }))}
        {feel("quests", t({ message: "Gentle quests", context: "AdminFeel, switch for the gentle quests" }))}
        {feel("clear", t({ message: "All clear line", context: "AdminFeel, switch for the all-clear line" }))}
        {feel("recap", t({ message: "Weekly recap", context: "AdminFeel, switch for the weekly recap" }))}
      </ul>
      {/* The tour stands at the head of this page, so the press goes to it. */}
      {garden ? <button type="button" className="mt-2 inline-flex min-h-[44px] items-center rounded-lg border border-border px-3 text-sm font-medium text-foreground" onClick={() => tick(replayTour)}>
        <Trans context="AdminFeel, button that shows the tour again from its first step">Replay the short tour</Trans>
      </button> : role !== "admin" && role !== "founder" && (
        <button type="button" className="mt-2 inline-flex min-h-[44px] items-center text-sm font-medium text-teal-deep underline" onClick={() => { tick(showEverything); onChanged?.(); }}>
          {simpleNav(role) ? t({ message: "Show everything", context: "AdminFeel, button that lifts the simple menu" }) : t({ message: "Showing everything", context: "AdminFeel, button label when everything already shows" })}
        </button>
      )}
    </section>
  );
}

/** The tour again, from its first step, where it is drawn: the head of the Fire's home. */
export function replayTour(): void {
  setFeel("tour", true);
  try { window.localStorage.removeItem("admin.tourSeen"); } catch { /* replay still fires the event */ }
  window.dispatchEvent(new CustomEvent("admin:tour"));
  window.scrollTo({ top: 0 });
}
