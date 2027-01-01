/**
 * A camp's whole new week on the approval card (shared/campSchedule.ts): what the holder says Yes to, as it will read.
 * Everything the write sends is drawn, old and new. What this could not draw whole, the card shows raw (`newWeek`).
 * Beside it, the answers a camp's guests gave by email (shared/campReplies.ts).
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { BLOCK_KINDS, isDay, minutesOf, oneOf, type CampBlock } from "@shared/camp";
import type { EmailReply } from "@shared/campReplies";
import type { CampTime } from "@shared/campSchedule";
import { blockTime, lead, longDay } from "@/components/camp/campDates";

type Slot = Omit<CampBlock, "id" | "place" | "offerId"> & { placed?: boolean };
/** A time that stands, as the list says it: with a mark for its place and whether a session is in it (`StandingTime`). */
function old(v: unknown): Slot | null {
  const { hasOffer, placeMark, ...rest } = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const x = typeof hasOffer === "boolean" && typeof placeMark === "string" ? slot(rest) : null;
  return x && { ...x, placed: placeMark !== "" };
}
/** One time of a camp's week as it is sent (`CampTime`, shared/campSchedule.ts), or null when the card could not show it whole. */
function slot(v: unknown): Slot | null {
  if (!v || typeof v !== "object" || Object.keys(v).sort().join() !== "day,end,kind,start,text,textEs,title,titleEs" || !Object.values(v).every((x) => typeof x === "string")) return null;
  const { day, kind, title, titleEs, text, textEs, ...at } = v as CampTime;
  const [start, end] = [minutesOf(at.start), minutesOf(at.end)];
  return isDay(day) && oneOf(BLOCK_KINDS, kind) && start !== null && end !== null ? { day, start, end, kind, title, titleEs, text, textEs } : null;
}
/** A time is known by its day, its start and its title, as the server knows it. */
const known = (x: Slot) => `${x.day} ${x.start} ${x.title}`;
const says = ({ placed: _, ...x }: Slot) => JSON.stringify(x);
/**
 * A write that sets a camp's whole week, or null: what the card could not show whole is shown raw. Two times that share
 * a name are drawn when both stay as they are or both go, which is all the server takes.
 */
export function newWeek(body: unknown): { was: Slot[]; now: Slot[] } | null {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (Object.keys(b).sort().join() !== "now,was") return null;
  const [was, now] = [Array.isArray(b.was) ? b.was.map(old) : [null], Array.isArray(b.now) ? b.now.map(slot) : [null]];
  const whole = (all: (Slot | null)[]): all is Slot[] => all.every(Boolean);
  if (!whole(was) || !whole(now)) return null;
  const told = [...was, ...now].every((x) => {
    const [old, next] = [was, now].map((all) => all.filter((y) => known(y) === known(x)).map(says).sort());
    return next.length === 0 || (old.length < 2 && next.length < 2) || old.join() === next.join();
  });
  return told ? { was, now } : null;
}

/** All one time says: its hours, its name, its kind, and its words in both languages. */
function OneTime({ x }: { x: Slot }) {
  const { t } = useLingui();
  const kind = { held: t({ message: "Held by the hosts", context: "camp, a time on the schedule" }), open: t({ message: "Open for guests", context: "camp, a time on the schedule" }), meal: t({ message: "A meal", context: "camp, a time on the schedule" }) }[x.kind];
  return (
    <div className="whitespace-pre-line break-words">
      <p><span className="tabular-nums">{blockTime(x)}</span> <strong className="ml-1">{x.title}</strong>{x.titleEs ? <span lang="es"> / {x.titleEs}</span> : null}</p>
      <p className="text-xs text-muted-foreground">{kind}</p>
      {x.text ? <p>{x.text}</p> : null}
      {x.textEs ? <p lang="es">{x.textEs}</p> : null}
    </div>
  );
}

/** The week as it will be, day by day, with a mark on what is new or changed, and under it what goes away. */
export default function WeekAsked({ was, now }: { was: Slot[]; now: Slot[] }) {
  const { t } = useLingui();
  const mark = "text-xs font-semibold text-notice";
  const byDay = (all: Slot[], draw: (x: Slot) => ReactNode) =>
    Array.from(new Set(all.map((x) => x.day))).sort().map((d) => (
      <section key={d} className="rounded-lg border border-border p-3">
        <h3 className="text-base">{lead(longDay(d))}</h3>
        <ul className="mt-2 grid gap-3">{all.filter((x) => x.day === d).sort((a, b) => a.start - b.start || a.end - b.end).map((x, i) => <li key={i}>{draw(x)}</li>)}</ul>
      </section>
    ));
  const gone = was.filter((x) => !now.some((y) => known(y) === known(x)));
  return (
    <div className="mt-2 grid gap-3 text-sm text-foreground">
      {byDay(now, (x) => {
        if (was.some((y) => says(y) === says(x))) return <OneTime x={x} />;
        const before = was.find((y) => known(y) === known(x));
        if (!before) return <><p className={mark}>{t({ message: "New", context: "agent confirmations, a time on a camp's schedule" })}</p><OneTime x={x} /></>;
        return (
          <>
            <p className={mark}>{t({ message: "Changed", context: "agent confirmations, a time on a camp's schedule" })}</p>
            <OneTime x={x} />
            <div className="mt-1 border-l border-border pl-3 text-muted-foreground"><p className="text-xs font-semibold">{t({ message: "It says now", context: "agent confirmations, the old words of a text" })}</p><OneTime x={before} /></div>
          </>
        );
      })}
      {gone.length ? <p className="text-base font-semibold">{t({ message: "Goes away", context: "agent confirmations, times on a camp's schedule that will be gone" })}</p> : null}
      {byDay(gone, (x) => <><OneTime x={x} />{x.placed ? <p className={mark}>{t({ message: "Its place goes with it. Somebody writes it again by hand.", context: "agent confirmations, a time on a camp's schedule that will be gone" })}</p> : null}</>)}
    </div>
  );
}

/** Answers guests gave by email: each name, and under it the days, or that they can't come. A line may be left out, and only the agent hears which, so that is said here. */
export function RepliesAsked({ replies }: { replies: EmailReply[] }) {
  const { t } = useLingui();
  return (
    <div className="mt-2 grid gap-3">
      <p>{t({ message: "Only people with a yes and no answer yet are changed. Ask your agent who was left out.", context: "camp desk" })}</p>
      <ul className="grid gap-3">
        {replies.map((r, i) => (
          <li key={i} className="rounded-lg border border-border p-3 text-foreground">
            <strong className="break-words">{r.name}</strong>
            {r.days.length ? r.days.map((d) => <p key={d}>{lead(longDay(d))}</p>) : <p>{t({ message: "Can't come", context: "camp desk" })}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
