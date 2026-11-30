/**
 * WHAT A SEASON EDIT TAKES WITH IT, said before it lands (the Admin Garden overseer's Greenhouse design, C3,
 * 28 Nov 2026). Two pieces of the Season tab (pages/Admin.tsx `SeasonTab`), kept here because that page's length is
 * ratcheted.
 *
 * `SeasonSeatTerms`: saving the season list moves every running seat whose term ends with its season onto the list
 * as it now stands (`restampSeatsToCalendar`, server/lib/seatTermLanding.ts). Move a season's end earlier and those
 * terms end sooner; move it before today and they end at once. The tab said none of it. This runs the save's own
 * rule, `restampsFor` (shared/seatTerms.ts), over the seats the season read sends (`seatsFollowing`,
 * server/routes/seasons.ts) and the list as typed, and names each seat it would move, by role and never by person.
 * The save reads the list the server then holds, which is the typed list except where the tab was showing the
 * derived seasons and stores them as derived, and the derived ids and dates are the same ones the tab showed.
 *
 * `SeasonRemove`: Remove asks first and says what goes. A removed season moves no seat (`restampsFor` leaves a seat
 * whose season is gone on the date it has), and the question says so when seats end with it.
 *
 * Admin only, and it draws no icon.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { civilDateKey } from "@shared/lunar";
import { restampsFor, type CalendarSeason } from "@shared/seatTerms";
import AskFirst from "@/components/admin/AskFirst";

/** One running seat that follows its season, as `GET /api/admin/seasons` sends it. */
export interface FollowingSeat {
  id: string;
  roleName: string;
  seasonId: string;
  termEndsAt: string;
}

/** What saving `seasons` would do to one seat: end it at once, end it sooner, or let it run longer. */
export interface SeatMove {
  held: FollowingSeat;
  from: Date;
  to: Date;
  how: "ends-now" | "sooner" | "later";
}

/** The seats a save of this list would move, by the save's own rule. */
export function seatMoves(seats: readonly FollowingSeat[] | null | undefined, seasons: readonly CalendarSeason[], timezone: string, now: Date): SeatMove[] {
  if (!seats?.length) return [];
  const byId = new Map(seats.map((s) => [s.id, s]));
  const moves = restampsFor(
    seats.map((s) => ({ id: s.id, seasonId: s.seasonId, termEndsAt: s.termEndsAt, followsSeason: true })),
    { seasons, currentSeasonId: null, timezone: timezone || "UTC" },
    now,
  );
  return moves.map((m) => ({
    held: byId.get(m.id)!,
    from: m.from,
    to: m.to,
    how: m.to.getTime() <= now.getTime() ? "ends-now" : m.to.getTime() < m.from.getTime() ? "sooner" : "later",
  }));
}

/** The line above Save: which seat terms this save would end or move. Nothing when it moves none. */
export function SeasonSeatTerms({ seats, seasons, timezone, now = new Date() }: { seats: readonly FollowingSeat[] | null | undefined; seasons: readonly CalendarSeason[]; timezone: string; now?: Date }) {
  const { t } = useLingui();
  const moves = seatMoves(seats, seasons, timezone, now);
  if (moves.length === 0) return null;
  const day = (d: Date) => civilDateKey(d, timezone || "UTC");
  return (
    <div role="status" data-season-role-terms className="mt-4 rounded-xl border border-notice/40 bg-amber-light px-4 py-3 text-sm text-foreground">
      <p className="font-medium">
        {t({ message: plural(moves.length, { one: "Saving this moves the term of # role that ends with its season.", other: "Saving this moves the terms of # roles that end with their season." }), context: "Season tab: before Save, the role terms a save would move" })}
      </p>
      <ul className="mt-1 space-y-0.5">
        {moves.map((m) => (
          <li key={m.held.id} data-term-move={m.how}>
            {m.how === "ends-now"
              ? t({ message: `${m.held.roleName}: the term ends at once. It was due to end on ${day(m.from)}.`, context: "Season tab: a role term the save would end now" })
              : m.how === "sooner"
                ? t({ message: `${m.held.roleName}: the term ends on ${day(m.to)}, sooner than ${day(m.from)}.`, context: "Season tab: a role term the save would shorten" })
                : t({ message: `${m.held.roleName}: the term runs on to ${day(m.to)}, later than ${day(m.from)}.`, context: "Season tab: a role term the save would lengthen" })}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Remove, asked first: what goes with the season, and that its seats keep their dates. */
export function SeasonRemove({ name, goals, termsEndingWithIt, onRemove }: { name: string; goals: number; termsEndingWithIt: number; onRemove: () => void }) {
  const { t } = useLingui();
  const called = name.trim() || t({ message: "This season", context: "Season tab: a season with no name yet" });
  return (
    <AskFirst
      controlClass="font-medium text-destructive hover:underline"
      control={<Trans context="Admin, button">Remove</Trans>}
      title={<Trans context="Season tab: ask before removing a season">Remove {called}?</Trans>}
      body={
        <>
          {t({ message: plural(goals, { 0: `${called} comes off the list with its dates and what it is for.`, one: `${called} comes off the list with its dates, what it is for and its # goal.`, other: `${called} comes off the list with its dates, what it is for and its # goals.` }), context: "Season tab: what removing a season takes" })}{" "}
          {termsEndingWithIt > 0
            ? t({ message: plural(termsEndingWithIt, { one: "The term of # role ends with it and keeps the date it has.", other: "The terms of # roles end with it and keep the dates they have." }), context: "Season tab: removing a season moves no role term" })
            : ""}{" "}
          <Trans context="Season tab: a removal waits for Save">Nothing changes until you save, and Discard brings it back.</Trans>
        </>
      }
      keep={<Trans context="Season tab: keep the season">Keep it</Trans>}
      yes={<Trans context="Season tab: remove the season from the list">Remove it</Trans>}
      onYes={() => {
        onRemove();
        return null;
      }}
    />
  );
}
