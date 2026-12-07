/**
 * THE ACTS BLOCK ON A ROLE CARD, the same on the Map and in the Hall (the lead, 2 Dec 2026, on the one org chart):
 *
 *   - quick acts inside the card: seat someone, end a holding, change the role's power groups;
 *   - "Terms and history": each holder's term, and a small note when one ends within 30 days, shown only to a person
 *     who can act on it;
 *   - an action follows the power onto the Map too, and a person without the power sees exactly what they see today.
 *
 * WHO SEES WHAT is the server's answer, never this file's: `viewer.maySeat` and `viewer.mayAssignPower` are the one
 * capability gate's verdicts for the powers the routes behind each act ask (routes/orgChartRoute.ts). Absent reads as
 * no, so a payload from before this block, or a member with neither power, draws nothing here at all. The routes ask
 * again on every write.
 *
 * The power groups editor is the one the Hall's role page uses, moved beside the chart so a member page may reach it,
 * and loaded only when the reader may use it, so a member's map never downloads it.
 */
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { SeatSomebody } from "./SeatSomebody";
import { chartCall, useChartHost } from "./chartActs";
import { formatDay } from "@shared/roleSheet";
import { daysUntil, termEndingSoon, type PowerData, type PowerHolder, type PowerSeat } from "./types";

const RolePowerGroupsEditor = lazy(() => import("./RolePowerGroupsEditor"));

/** The note's window, in days: the map's own amber window (types.ts `termEndingSoon`). */
export const TERM_NOTE_DAYS = 30;

/** The card's own day ("20 Dec 2026", shared/roleSheet.ts `formatDay`), so the block and the card above it agree. */
const dateOf = (iso: string): string | null => formatDay(iso);

export default function RoleActs({ seat, data, now = new Date() }: { seat: PowerSeat; data: PowerData; now?: Date }) {
  const { t } = useLingui();
  const host = useChartHost();
  const [ending, setEnding] = useState<string | null>(null);
  const viewer = data.viewer;
  const maySeat = viewer.maySeat === true;
  const mayAssign = viewer.mayAssignPower === true;
  // Seating and unseating need the roster and the seating ids, sent only to a seater who can already read them.
  const seesRoster = maySeat && viewer.seesRoster === true;
  // Terms are about the holders, so they show where this reader already sees who holds the role.
  const seesTerms = maySeat && (viewer.viewPeople || seesRoster);
  const editHref = host?.roleHref ? host.roleHref(seat.id) : null;
  if (!host || seat.isExample || (!seesTerms && !seesRoster && !mayAssign && !editHref)) return null;

  const call = chartCall(host, (why) => toast.error(why));
  const holders = (seat.holders ?? []).filter((h): h is PowerHolder & { name: string } => !!h.name);
  const soon = holders.filter((h) => termEndingSoon(h.termEndsAt, now));

  const endHolding = async (h: PowerHolder) => {
    if (!h.assignmentId) return;
    const ok = await call(`/admin/org/seatings/${h.assignmentId}`, { reason: "" }, "DELETE");
    setEnding(null);
    if (ok) {
      toast.success(t({ message: "Holding ended", context: "the org chart's role card, after ending a holding" }));
      host.reload();
    }
  };

  return (
    <section data-role-acts className="mt-4 space-y-3 border-t border-dashed border-border pt-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-notice">
        <Trans context="the org chart's role card, the heading over what this reader may do">Your acts on this role</Trans>
      </h3>

      {seesTerms && (
        <div data-role-terms className="space-y-1.5">
          <h4 className="text-sm font-semibold text-foreground">
            <Trans context="the org chart's role card, a section heading">Terms and history</Trans>
          </h4>
          {soon.map((h) => {
            const days = daysUntil(h.termEndsAt, now) ?? 0;
            const name = h.name;
            return (
              <p key={`soon-${h.assignmentId ?? name}`} data-role-term-soon role="note" className="rounded-lg border border-notice/40 bg-notice/10 px-3 py-2 text-xs text-notice">
                {days === 0 ? (
                  <Trans context="the org chart's role card, a note: a holder's term ends today">{name}'s term ends today.</Trans>
                ) : (
                  <Trans context="the org chart's role card, a note: a holder's term ends within 30 days">{name}'s term ends in {days} days.</Trans>
                )}
              </p>
            );
          })}
          {holders.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              <Trans context="the org chart's role card, no holder to list terms for">Nobody holds this yet.</Trans>
            </p>
          ) : (
            <ul className="space-y-1.5">
              {holders.map((h) => {
                const name = h.name;
                const until = h.termEndsAt ? dateOf(h.termEndsAt) : null;
                return (
                  <li key={h.assignmentId ?? name} className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                    <span>
                      {until ? (
                        <Trans context="the org chart's role card, a holder and the day their term ends">{name} · term to {until}</Trans>
                      ) : (
                        <Trans context="the org chart's role card, a holder whose term ends with the season">{name} · term ends with the season</Trans>
                      )}
                    </span>
                    {h.assignmentId && ending !== h.assignmentId && (
                      <button
                        type="button"
                        onClick={() => setEnding(h.assignmentId!)}
                        className="min-h-11 rounded-lg border border-border px-3 text-xs text-foreground"
                      >
                        <Trans context="the org chart's role card, a button to end someone's holding">Unseat {name}</Trans>
                      </button>
                    )}
                    {h.assignmentId && ending === h.assignmentId && (
                      <span className="flex flex-wrap items-center gap-2" role="group" aria-label={t({ message: `End ${name}'s holding`, context: "the org chart's role card, the confirm step's label" })}>
                        <button type="button" onClick={() => void endHolding(h)} className="min-h-11 rounded-lg bg-destructive px-3 text-xs font-semibold text-background">
                          <Trans context="the org chart's role card, confirming the end of a holding">End {name}'s holding</Trans>
                        </button>
                        <button type="button" onClick={() => setEnding(null)} className="min-h-11 rounded-lg px-3 text-xs text-muted-foreground">
                          <Trans context="the org chart's role card, a button that changes nothing">Keep</Trans>
                        </button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {seesRoster && (
            <p className="text-xs text-muted-foreground">
              <Trans context="the org chart's role card, under the terms: the history is below">They stay in the record, and the role's history below shows every change.</Trans>
            </p>
          )}
        </div>
      )}

      {seesRoster && (
        <div data-role-seat>
          <SeatSomebody
            roleId={seat.id}
            members={viewer.seatCandidates ?? []}
            call={call}
            onSeated={(what) => {
              toast.success(what);
              host.reload();
            }}
            onFailed={(why) => toast.error(why)}
          />
        </div>
      )}

      {editHref && (
        <a href={editHref} data-role-edit className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-semibold text-foreground">
          <Trans context="the org chart's role card, a link to the role's full page where every word is edited">Edit the whole role</Trans>
        </a>
      )}

      {mayAssign && (
        <div data-role-power-groups>
          <Suspense fallback={null}>
            <RolePowerGroupsEditor role={{ id: seat.id, name: seat.name }} call={call} />
          </Suspense>
        </div>
      )}
    </section>
  );
}
