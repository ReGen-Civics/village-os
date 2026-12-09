/**
 * TODAY: what is waiting on this member, as four doors (approved design,
 * 2026-10-30).
 *
 *   a consent      the first role proposal their circle is asked about
 *                  (/api/governance/waiting-on-me, `toConsent`)
 *   tasks          how many session tasks wait, and the nearest date
 *                  (/api/sessions/tasks/count)
 *   unread         the newest unread conversation (/api/messages)
 *   a session      the next meeting of a circle they sit in (/api/sessions)
 *   work to check  quest work turned in and waiting, for a member who may
 *                  consent it, only while some waits (/api/admin/quest-claims)
 *
 * Each card stands only when its read answered with something to say, so a
 * village with the sessions module off simply has fewer cards. The design's
 * "clear them all for a full moon streak" line is left out: the platform keeps
 * no streak, and a promise of one would be a reward that never arrives.
 */
import { Link } from "wouter";
import type { DashData } from "./useDashData";
import { daysUntil } from "./dashModel";
// A value import of the runtime, so the build compiles the messages in the helpers below (config/navWords.ts says why).
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

type Tone = "gold" | "cash" | "session";
const TONE_TEXT: Record<Tone, string> = { gold: "text-dash-gold-lit", cash: "text-dash-cash", session: "text-dash-session" };
const TONE_EDGE: Record<Tone, string> = { gold: "border-dash-warm-edge", cash: "border-dash-edge", session: "border-dash-edge" };

interface TodayCard {
  key: string;
  kicker: string;
  title: string;
  meta: string;
  href: string;
  tone: Tone;
}

/**
 * A due date in calendar days, the reader's own: a task due at six this
 * evening is due TODAY, whatever the hours say. A bare "YYYY-MM-DD" is that
 * day where the reader is, never UTC midnight shifted into yesterday.
 */
const dayWords = (iso: string, now = new Date()): string => {
  const bare = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const due = bare ? new Date(Number(bare[1]), Number(bare[2]) - 1, Number(bare[3])) : new Date(iso);
  if (!Number.isFinite(due.getTime())) return "";
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const left = Math.round((day(due) - day(now)) / 86_400_000);
  if (left < 0) return i18n._(msg({ message: "Overdue", context: "today strip, a task's due date: the date has passed" }));
  if (left === 0) return i18n._(msg({ message: "Due today", context: "today strip, a task's due date: due today" }));
  if (left === 1) return i18n._(msg({ message: "Due tomorrow", context: "today strip, a task's due date: due tomorrow" }));
  const date = due.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return i18n._(msg({ message: `Due ${date}`, context: "today strip, a task's due date: a day further off, the date" }));
};

/** The cards, in the design's order. Pure, so the order and the wording are testable. */
export function todayCards(d: Pick<DashData, "consents" | "tasks" | "messages" | "session"> & Partial<Pick<DashData, "asks" | "toCheck">>, now = new Date()): TodayCard[] {
  const out: TodayCard[] = [];
  // Someone is stuck on this member first: an ask marked blocking leads the strip.
  if (d.asks && d.asks.waiting > 0) {
    out.push({
      key: "asks",
      kicker: d.asks.blocking > 0 ? i18n._(msg({ message: "Someone is stuck on you", context: "today strip, asks card: a blocking ask waits" })) : i18n._(msg({ message: "Asked of you", context: "today strip, asks card: kicker" })),
      title: i18n._(msg({ message: plural(d.asks.waiting, { one: "One ask waiting on you", other: "# asks waiting on you" }), context: "today strip, asks card: how many asks wait" })),
      meta: d.asks.blocking > 0 ? i18n._(msg({ message: `${d.asks.blocking} blocking · Open your asks`, context: "today strip, asks card: the count of blocking asks, then the link" })) : i18n._(msg({ message: "Open your asks", context: "today strip, asks card: link" })),
      href: "/profile#waiting",
      tone: "gold",
    });
  }
  const consent = d.consents?.[0];
  if (consent) {
    const left = daysUntil(consent.closesOn, now);
    const more = (d.consents?.length ?? 0) - 1;
    out.push({
      key: "consent",
      kicker: [
        i18n._(msg({ message: "Your consent", context: "today strip, consent card: kicker" })),
        left === null ? "" : left === 0 ? i18n._(msg({ message: "closes today", context: "today strip, consent card: the circle's window closes today" })) : i18n._(msg({ message: plural(left, { one: "# day left", other: "# days left" }), context: "today strip, consent card: days left in the circle's window" })),
      ].filter(Boolean).join(" · "),
      title: `${consent.circle}: ${consent.roles.join(", ")}`,
      meta: more > 0 ? i18n._(msg({ message: `Consent or object · ${more} more waiting`, context: "today strip, consent card: link, and how many more consents wait" })) : i18n._(msg({ message: "Consent or object", context: "today strip, consent card: link" })),
      href: consent.href,
      tone: "gold",
    });
  }
  if (d.tasks && d.tasks.waiting > 0) {
    out.push({
      key: "tasks",
      kicker: d.tasks.nextDue ? dayWords(d.tasks.nextDue, now) : i18n._(msg({ message: "Waiting on you", context: "today strip, tasks card: kicker when no task has a date" })),
      title: i18n._(msg({ message: plural(d.tasks.waiting, { one: "One task from your sessions", other: "# tasks from your sessions" }), context: "today strip, tasks card: how many session tasks wait" })),
      meta: i18n._(msg({ message: "Open your task board", context: "today strip, tasks card: link" })),
      href: "/profile#my-tasks",
      tone: "gold",
    });
  }
  // Quest work waiting for a check, only while some waits (the lead, 27 Nov 2026), from the consent queue itself.
  if (d.toCheck && d.toCheck.waiting > 0) {
    out.push({
      key: "to-check",
      kicker: i18n._(msg({ message: "Work to check", context: "today strip, quest work card: kicker" })),
      title: d.toCheck.waiting === 1 ? (d.toCheck.newest ?? i18n._(msg({ message: "One quest turned in", context: "today strip, quest work card: one piece of work waits, no title" }))) : i18n._(msg({ message: `${d.toCheck.waiting} quests turned in`, context: "today strip, quest work card: how many pieces of work wait" })),
      meta: i18n._(msg({ message: "Read it and consent · Open the review page", context: "today strip, quest work card: link" })),
      href: "/review",
      tone: "gold",
    });
  }
  if (d.messages && d.messages.unreadTotal > 0) {
    const top = d.messages.top;
    out.push({
      key: "messages",
      kicker: i18n._(msg({ message: `${d.messages.unreadTotal} unread`, context: "today strip, messages card: how many unread" })),
      title: top?.title || i18n._(msg({ message: "Your messages", context: "today strip, messages card: title when the conversation has none" })),
      meta: top?.preview ?? "",
      href: top ? `/messages/${encodeURIComponent(top.id)}` : "/messages",
      tone: "cash",
    });
  }
  if (d.session) {
    out.push({
      key: "session",
      kicker: i18n._(msg({ message: `Live session · ${d.session.words}`, context: "today strip, session card: kicker, then when it starts" })),
      title: d.session.title || d.session.circle,
      meta: i18n._(msg({ message: "Add to the agenda", context: "today strip, session card: link" })),
      href: d.session.href,
      tone: "session",
    });
  }
  return out;
}

/**
 * `pathSpeaks`: the "Your path" card above already names the one next step
 * (the Root), so an empty Today draws no line of its own. Two voices saying
 * "nothing waits" and "align with this" on one screen is the defect the path
 * exists to end.
 */
/** The cards the quest log does not already draw (B+): its asks, tasks and the week's session are drawn there. */
export const BEYOND_THE_LOG = ["consent", "to-check", "messages"] as const;

/**
 * ALSO WAITING ON YOU, inside the quest log (B+, 8 Dec 2026): the Today strip's doors that nothing else on the sheet
 * draws, a consent, work to check and unread messages, as one short list. Nothing at all when none waits.
 */
export function AlsoWaiting({ data }: { data: DashData }) {
  const { t } = useLingui();
  const cards = todayCards(data).filter((c) => (BEYOND_THE_LOG as readonly string[]).includes(c.key));
  if (!cards.length) return null;
  return (
    <div data-also-waiting="">
      <h3 className="m-0 mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {t({ message: "Also waiting on you", context: "quest log: the part for consents, work to check and messages" })}
      </h3>
      <ul className="m-0 grid list-none gap-2 p-0 md:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
        {cards.map((c) => (
          <li key={c.key} className="flex">
            <Link
              href={c.href}
              className={`flex min-h-11 w-full flex-col gap-0.5 rounded-xl border bg-card px-3.5 py-2.5 text-foreground no-underline hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${TONE_EDGE[c.tone]}`}
            >
              <span className={`text-xs font-semibold uppercase tracking-widest ${TONE_TEXT[c.tone]}`}>{c.kicker}</span>
              <span className="font-medium">{c.title}</span>
              {c.meta ? <span className="text-sm text-muted-foreground">{c.meta}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function TodayStrip({ data, stepsWaiting = false, pathSpeaks = false }: { data: DashData; stepsWaiting?: boolean; pathSpeaks?: boolean }) {
  const { t } = useLingui(); // also redraws the card words when the language changes
  const cards = todayCards(data);
  const anyRead = data.consents !== null || data.tasks !== null || data.messages !== null || data.session !== null || data.asks !== null;
  if (!anyRead) return null;
  if (pathSpeaks && cards.length === 0) return null;
  const waiting =
    (data.asks?.waiting ?? 0) + (data.consents?.length ?? 0) + (data.tasks?.waiting ?? 0) + (data.messages && data.messages.unreadTotal > 0 ? 1 : 0);

  return (
    <section aria-labelledby="today-h" className="flex flex-col gap-2.5 sm:gap-3.5">
      <div className="flex flex-wrap items-baseline gap-3.5">
        <h2 id="today-h" className="m-0 font-display text-[28px] leading-tight sm:text-[34px]">
          <Trans context="TodayStrip, h2">Today
        </Trans></h2>
        <p className="m-0 hidden text-[15px] text-muted-foreground sm:block">
          {waiting === 0 ? t({ message: "Nothing is waiting on you", context: "today strip, count line: nothing waits" }) : t({ message: plural(waiting, { one: "# thing waiting on you", other: "# things waiting on you" }), context: "today strip, count line: how many things wait" })}
        </p>
      </div>
      {cards.length === 0 ? (
        <p className="m-0 rounded-[18px] border border-dash-edge bg-card p-[18px] text-[15px] text-muted-foreground">
          {stepsWaiting ? t({ message: "Your steps before your role starts are in the card above.", context: "today strip, empty state while steps wait" }) : t({ message: "Nothing waits on you today. Your tasks and roles are below.", context: "today strip, empty state" })}
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-2.5 p-0 sm:grid-cols-[repeat(auto-fit,minmax(250px,1fr))] sm:gap-4">
          {cards.map((c) => (
            <li key={c.key} className="flex">
              <Link
                href={c.href}
                className={`flex w-full flex-col gap-1 rounded-[14px] border bg-card p-3.5 text-foreground no-underline hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[130px] sm:gap-2 sm:rounded-[18px] sm:p-[18px] ${TONE_EDGE[c.tone]}`}
              >
                <span className={`text-[11px] font-semibold uppercase tracking-[0.12em] sm:text-xs ${TONE_TEXT[c.tone]}`}>{c.kicker}</span>
                <span className="text-[15px] font-medium sm:text-[17px]">{c.title}</span>
                {c.meta ? <span className="mt-auto hidden text-[13px] text-muted-foreground sm:block">{c.meta}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
