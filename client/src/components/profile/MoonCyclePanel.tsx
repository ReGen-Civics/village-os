/**
 * THE MOON POPOVER'S DATES (B+, the lead's pick, 8 Dec 2026, decisions 29c and 29d), drawn inside the moon in the
 * corner (MoonDock.tsx) when it opens. One read, GET /api/me/cycle (shared/myCycle.ts), the member's own:
 *
 *   This moon   today, the moon's last day, the new moon that starts the next, and the halfway day
 *   Reviews     this moon's review (send by, prepare by, its status), the invoice's due day when there is one, and the
 *               earlier reviews, each a link straight into that moon in My moon
 *   Season      the season's days, its review window (the last week by default) and the season after it
 *
 * It asks only when the panel opens and only for a signed-in member. A part with nothing in it is left out; a read
 * that fails says so in one line, and the calendar under it still stands.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { authToken, gameFetch } from "@/lib/gameApi";
import { getFormattingLocale } from "@/i18n/i18n";
import { MY_CYCLE_ROUTE, type MyCycleResponse } from "@shared/myCycle";

/** "Mon 7 Dec" for a YYYY-MM-DD village day, in the reader's language. */
export function dayWords(day: string, locale: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  try {
    return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return day;
  }
}

export default function MoonCyclePanel() {
  const { t } = useLingui();
  const [cycle, setCycle] = useState<MyCycleResponse | null | "failed">(null);

  useEffect(() => {
    if (!authToken()) return;
    let live = true;
    gameFetch(MY_CYCLE_ROUTE)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: MyCycleResponse) => live && setCycle(d))
      .catch(() => live && setCycle("failed"));
    return () => {
      live = false;
    };
  }, []);

  if (cycle === null) return null;
  if (cycle === "failed") {
    return (
      <p role="status" className="mb-4 text-sm text-muted-foreground">
        {t({ message: "Your moon's dates did not load. My moon has them.", context: "moon popover: the dates read failed" })}
      </p>
    );
  }

  const locale = getFormattingLocale();
  const on = (day: string) => dayWords(day, locale);
  const { moon, season, past, today } = cycle;
  const asks = moon?.asks !== false;

  const head = "m-0 mb-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground";
  const row = (when: string, what: string, key: string, extra?: React.ReactNode) => (
    <li key={key} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 py-1 text-sm">
      <span className="text-muted-foreground">{when}</span>
      <span className="min-w-0 text-card-foreground">
        {what}
        {extra}
      </span>
    </li>
  );
  const link = (href: string, words: string) => (
    <Link href={href} className="block w-fit font-medium text-notice underline underline-offset-2">
      {words}
    </Link>
  );

  return (
    <div className="mb-4 flex flex-col gap-4" data-moon-cycle="">
      {moon ? (
        <section aria-label={t({ message: "This moon", context: "moon popover: a part" })}>
          <p className={head}>{t({ message: "This moon", context: "moon popover: a part" })}</p>
          <ul className="m-0 list-none p-0">
            {row(on(today), t({ message: "Today", context: "moon popover: today's row" }), "today")}
            {moon.halfwayDay && moon.halfwayDay >= today
              ? row(on(moon.halfwayDay), t({ message: "Full moon, halfway check-in", context: "moon popover: the halfway day" }), "half")
              : null}
            {row(on(moon.lastDay), t({ message: "Last day of this moon", context: "moon popover: the moon's last day" }), "last")}
            {row(on(moon.next.firstDay), t({ message: "New moon: the next moon begins", context: "moon popover: the next moon's first day" }), "next")}
          </ul>
        </section>
      ) : null}

      {moon ? (
        <section aria-label={t({ message: "Reviews", context: "moon popover: a part" })}>
          <p className={head}>{t({ message: "Reviews", context: "moon popover: a part" })}</p>
          <ul className="m-0 list-none p-0">
            {asks && row(on(moon.endOfMoonFriday), t({ message: "Prepare your review", context: "moon popover: the prepare-by day" }), "prep")}
            {asks && row(
              on(moon.sendBy),
              t({ message: "Your review of this moon is due", context: "moon popover: the review's send-by day" }),
              "review",
              <>
                {moon.review.statusWords ? <span className="block text-muted-foreground">{moon.review.statusWords}</span> : null}
                {link(moon.href, t({ message: "Open it", context: "moon popover: the door into this moon in My moon" }))}
              </>,
            )}
            {/* Once this moon's review day has gone by, or where this moon asks them for none, the next moon's is the one to plan for. */}
            {!asks || moon.sendBy < today
              ? row(on(moon.next.sendBy), t({ message: "The next moon's review is due", context: "moon popover: the next moon's review send-by day" }), "next-review")
              : null}
            {moon.invoice
              ? row(
                  on(moon.invoice.dueOn),
                  t({ message: "Your invoice is due", context: "moon popover: the invoice's due day" }),
                  "invoice",
                  moon.invoice.statusLine ? <span className="block text-muted-foreground">{moon.invoice.statusLine}</span> : null,
                )
              : null}
            {past.slice(0, 3).map((p) =>
              row(
                p.periodWords,
                p.statusWords,
                p.cycleId,
                link(p.href, t({ message: "Open it", context: "moon popover: the door into an earlier moon in My moon" })),
              ),
            )}
          </ul>
        </section>
      ) : null}

      {season ? (
        <section aria-label={t({ message: "Season", context: "moon popover: a part" })}>
          <p className={head}>{season.name}</p>
          <ul className="m-0 list-none p-0">
            {season.review
              ? row(
                  `${on(season.review.opensOn)}`,
                  t({ message: `Your season review, due ${on(season.review.dueOn)}`, context: "moon popover: the season review window, opens on the left, due in the words" }),
                  "season-review",
                )
              : null}
            {season.upcoming
              ? row(on(season.upcoming.startsOn), t({ message: `${season.upcoming.name} begins`, context: "moon popover: the next season's first day" }), "upcoming")
              : null}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
