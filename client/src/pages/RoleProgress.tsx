/**
 * `/admin/role-progress`: HOW ROLES ARE GOING, its own page (the lead, 27 Nov 2026: "this should just be it's own
 * page in admin that looks like this and is actively tracking things ... Let's also bring in some other key metrics
 * to track about this process").
 *
 * WHO SEES WHAT is the server's (server/routes/roleMeasures.ts): an administrator sees every circle, a circle's lead
 * sees their own circle (their live, kept lead seat), and anybody else is refused and sees one sentence. The
 * `/admin/` path names the page and gates nothing, as with /admin/review: a circle's lead who is not an admin opens it.
 *
 * ACTIVELY TRACKING. The page reads again every minute while it is in view, and whenever the window comes back into
 * focus, and says when it last read ("Updated 14:05").
 *
 * WHAT IT SHOWS, in the order a reader asks:
 *   1. Right now: how many applications stand at each stage today, with how long the oldest has waited. Counts only;
 *      each count links to the review queue that lists them by name, for those allowed to read it.
 *   2. Key measures for the season and circle picked: replies, conversations booked and held, references followed
 *      up, offers, counter-offers, how applications end, adoption to start, and who is still in the role.
 *   3. Days at each stage (shared/applicationStageTiming.ts, the one stage clock).
 *   4. Each circle, opening to its two chains.
 *
 * FOLDED INTO THE GATE'S BOARD (the lead, 2 Dec 2026): an admin or founder in the garden who opens this address lands
 * on the board with its "How roles are going" panel open, filtered to the circle named (shared/roleProgressHome.ts).
 * A circle's lead who is neither, and anyone in the old admin, keeps this page: nothing is lost.
 *
 * No names anywhere on the page. Every count shows, 1s and 2s included; "no data" only where nothing was recorded.
 * `?circle=<id>` filters to one circle (a circle's page links here that way); `#role-measures` lands on the title,
 * for the old addresses (/role-measures, /circles#role-measures).
 */
import { gardenGate } from "@/lib/gardenGate";
import { useEffect, useMemo, useState } from "react";
import { Link, Redirect, useLocation, useSearch } from "wouter";
import { holdsAdminRole } from "@/lib/adminAccess";
import { roleProgressOnBoard } from "@shared/roleProgressHome";
import { useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import { BreathingLoader } from "@/components/natural";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { useSeason } from "@/lib/gameApi";
import { goToSection, holdSection } from "@/lib/sectionAnchor";
import { BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, FIELD, H1, H2, HINT, LABEL, LINK, NOTE, RING, TILE, WORLD } from "@/components/journey/look";
import { SeedOfLife } from "@/components/sacred/glyphs";
import { rowsFor, seasonsOf } from "@/components/roleMeasures/measuresView";
import { Chains, CircleRow } from "@/components/roleMeasures/parts";
import { KeyMeasures, RightNow, SEASON_ON, StageDays, useRoleProgress } from "@/components/roleMeasures/progressParts";

/** The title's id: the old addresses land here. */
export const MEASURES_ANCHOR = "role-measures";
// The reading and the parts live with the Gate board's panel of the same name (components/roleMeasures/progressParts.tsx).
export { READ_GAP_MS, REFRESH_MS, reviewHrefFor, useRoleProgress } from "@/components/roleMeasures/progressParts";

function RoleProgress() {
  const { t, i18n } = useLingui();
  const auth = useOptionalAuth();
  const signedIn = !!auth?.user;
  const search = useSearch();
  const [, navigate] = useLocation();
  const asked = new URLSearchParams(search).get("circle") || null;
  // In the garden (Admin draws this page at /admin), a reader of the Gate's board goes to the board instead.
  const toBoard = typeof window !== "undefined" && window.location.pathname === "/admin" && holdsAdminRole(auth?.user);
  const { load, read } = useRoleProgress(asked, signedIn && !toBoard);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const season = useSeason();

  const answer = load.phase === "ready" ? load.answer : null;
  // The circle the page shows: the one asked for, unless it is not this reader's to see.
  const circle = answer?.outside ? null : asked;
  const seasons = useMemo(() => seasonsOf(answer?.totals.map((r) => ({ ...r, circleName: null })) ?? [], season?.current?.id ?? null), [answer, season?.current?.id]);
  const shown = picked !== undefined && seasons.includes(picked) ? picked : (seasons[0] ?? null);
  const names = new Map((season?.seasons ?? []).map((s) => [s.id, s.name]));
  const seasonName = (id: string | null) => (id === null ? t({ message: "No season", context: "role measures, a season chip" }) : (names.get(id) ?? id));
  const total = answer?.totals.find((r) => r.seasonId === shown) ?? null;
  const here = answer && seasons.length ? seasonName(shown) : (season?.current?.name ?? null);
  const list = answer ? rowsFor(answer.rows, shown, circle ?? undefined) : [];
  // Every circle this reader may see, from every season, for the filter.
  const circles = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of answer?.rows ?? []) if (r.circleId) seen.set(r.circleId, r.circleName ?? r.circleId);
    for (const r of answer?.rightNow ?? []) if (r.circleId) seen.set(r.circleId, r.circleName ?? r.circleId);
    return Array.from(seen.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [answer]);
  const pick = (id: string | null) => navigate(id ? `/admin/role-progress?circle=${encodeURIComponent(id)}` : "/admin/role-progress", { replace: true });

  // Arriving on #role-measures (the old addresses): land on the title once the page has drawn.
  const ready = load.phase !== "loading";
  useEffect(() => {
    if (!ready || typeof window === "undefined" || window.location.hash !== `#${MEASURES_ANCHOR}`) return;
    let release = () => {};
    const frame = requestAnimationFrame(() => {
      if (goToSection(MEASURES_ANCHOR, { push: false })) release = holdSection(MEASURES_ANCHOR);
    });
    return () => {
      cancelAnimationFrame(frame);
      release();
    };
  }, [ready]);

  const updated = answer ? i18n.date(new Date(answer.at), { hour: "2-digit", minute: "2-digit" }) : null;

  if (toBoard) return <Redirect to={roleProgressOnBoard(asked)} replace />;

  return (
    <Layout>
      <div className={`${WORLD} py-8 sm:py-12`}>
        <div className="@container mx-auto max-w-5xl space-y-6 px-4">
          <header id={MEASURES_ANCHOR} className="scroll-mt-28">
            <div className="flex items-center gap-4">
              <span className={RING} aria-hidden="true">
                <SeedOfLife className="size-6" />
              </span>
              <div className="min-w-0">
                <p className={EYEBROW}>
                  {here
                    ? t({ message: `Roles · ${here}`, context: "role progress, where you are: roles and the season" })
                    : t({ message: "Roles", context: "role progress, where you are" })}
                </p>
                <h1 tabIndex={-1} data-section-focus="" className={`${H1} mt-1 outline-none`}>
                  {t`How roles are going`}
                </h1>
              </div>
            </div>
            {answer ? (
              <ul className={`${HINT} mt-3 list-disc space-y-1 pl-5`} data-testid="progress-how-to-read">
                <li>{t({ message: "Administrators see every circle; each lead sees their own.", context: "role progress, who sees it" })}</li>
                <li>{t({ message: "Counts and medians from stamped times. No names.", context: "role measures, how to read" })}</li>
                <li>{t({ message: "No data means nothing has been recorded yet. 0 means none.", context: "role measures, how to read" })}</li>
              </ul>
            ) : null}
            {updated ? (
              <p className={`${HINT} mt-2`} data-testid="progress-updated">
                {t({ message: `Updated ${updated}. It reads again every minute while open.`, context: "role progress, when it last read" })}
              </p>
            ) : null}
          </header>

          {!signedIn ? (
            <p className={NOTE}>
              {t({ message: "Sign in to see how roles are going.", context: "role progress, signed out" })}{" "}
              <Link href={`/login?next=${encodeURIComponent("/admin/role-progress")}`} className={LINK}>
                {t({ message: "Sign in", context: "role progress, signed out" })}
              </Link>
            </p>
          ) : load.phase === "refused" ? (
            <p className={NOTE} data-testid="progress-refused">
              {t({ message: "This page is for administrators and circle leads.", context: "role progress, refused" })}{" "}
              <Link href="/roles" className={LINK}>
                {t({ message: "See the roles", context: "role progress, refused: a door to the roles" })}
              </Link>
            </p>
          ) : load.phase === "loading" ? (
            <BreathingLoader />
          ) : load.phase === "failed" ? (
            <div role="alert" className={`${TILE} flex flex-wrap items-center justify-between gap-3`}>
              <p className="text-foreground">{load.message}</p>
              <button type="button" onClick={() => void read()} className={BTN_SECONDARY}>
                {t({ message: "Try again", context: "role measures, failed read" })}
              </button>
            </div>
          ) : (
            <>
              {circle && !answer!.known ? (
                <p className={`${TILE} ${NOTE}`} data-testid="progress-unknown-circle">
                  {t({ message: "No circle by that name.", context: "role progress, an unknown circle was asked for" })}{" "}
                  <button type="button" onClick={() => pick(null)} className={`${LINK} inline-flex min-h-11 items-center`}>
                    {t({ message: "Show every circle", context: "role progress, clear the circle filter" })}
                  </button>
                </p>
              ) : null}
              {circle && !answer!.known ? null : answer!.outside ? (
                <p className={`${TILE} ${NOTE}`} data-testid="progress-outside">
                  {t({ message: "You can see the circles you lead, so these are yours.", context: "role progress, a circle the reader does not lead was asked for" })}{" "}
                  <button type="button" onClick={() => pick(null)} className={`${LINK} inline-flex min-h-11 items-center`}>
                    {t({ message: "Show the circles you lead", context: "role progress, clear a circle the reader does not lead" })}
                  </button>
                </p>
              ) : null}
              {circle && !answer!.known ? null : <RightNow rows={answer!.rightNow} admin={answer!.scope === "village"} />}

              <section aria-label={t({ message: "Season and circle", context: "role progress, filters" })} className="flex flex-wrap items-end gap-x-6 gap-y-3">
                {seasons.length > 1 ? (
                  <div role="group" aria-label={t({ message: "Season", context: "role measures, season picker" })} className="flex flex-wrap gap-2">
                    {seasons.map((s) => (
                      <button key={s ?? "none"} type="button" aria-pressed={s === shown} onClick={() => setPicked(s)} className={s === shown ? SEASON_ON : BTN_SECONDARY}>
                        {seasonName(s)}
                      </button>
                    ))}
                  </div>
                ) : seasons.length === 1 ? (
                  <span className={CHIP_SOFT}>{seasonName(shown)}</span>
                ) : null}
                {circles.length > 1 || circle ? (
                  <label className="grid gap-1">
                    <span className={LABEL}>{t({ message: "Circle", context: "role progress, circle filter" })}</span>
                    <select value={circle ?? ""} onChange={(e) => pick(e.target.value || null)} className={`${FIELD} min-h-11 sm:w-64`}>
                      <option value="">
                        {answer!.scope === "village" ? t({ message: "Every circle", context: "role progress, circle filter" }) : t({ message: "Every circle you lead", context: "role progress, circle filter" })}
                      </option>
                      {circles.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </section>

              {circle && !answer!.known ? null : total ? <KeyMeasures row={total} season={seasonName(shown)} /> : <p className={HINT} data-testid="measures-empty">{t({ message: "Nothing has been stamped yet.", context: "role measures, empty" })}</p>}
              {total && !(circle && !answer!.known) ? <StageDays row={total} /> : null}

              {list.length ? (
                <section className={CARD} aria-labelledby="progress-circles">
                  <p className={EYEBROW}>{t({ message: "Circle by circle", context: "role progress, eyebrow" })}</p>
                  <h2 id="progress-circles" className={`${H2} mt-1`}>
                    {circle || (answer!.scope === "circles" && list.length === 1)
                      ? (list[0]?.circleName ?? circle)
                      : t({ message: "Each circle", context: "role progress, the circles section" })}
                  </h2>
                  {(circle || (answer!.scope === "circles" && list.length === 1)) && list[0] ? (
                    <Chains row={list[0]} />
                  ) : (
                    <ul className="mt-5 grid gap-3" data-testid="measures-circles">
                      {list.map((r) => (
                        <CircleRow key={r.circleId ?? "none"} row={r} onPick={pick} />
                      ))}
                    </ul>
                  )}
                  {circle ? (
                    <p className="mt-4">
                      <button type="button" onClick={() => pick(null)} className={`${LINK} inline-flex min-h-11 items-center`}>
                        {answer!.scope === "village" ? t({ message: "Show every circle", context: "role progress, clear the circle filter" }) : t({ message: "Show every circle you lead", context: "role progress, clear the circle filter" })}
                      </button>
                    </p>
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(RoleProgress);
