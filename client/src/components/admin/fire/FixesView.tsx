/**
 * THE FIRE: FIXES & FEATURES (docs/FIX_DESK_SPEC.md section 7). Rye, 4 Dec 2026: "if not it waits in a fixes and
 * features queue in the fire in admin." And on 29 Nov, of every building: "We want to make ample use of high design
 * items (cards, Kanban boards, visuals, graphics, and more to quickly and easily tell the story) so that each building
 * opens up to a command center for that thing that's showing all it's vitals".
 *
 * So the board opens on its vitals (what waits on you, what is being built, what is live, and what the reporters said of
 * it), then four columns: Waiting on you, Being built, Live, Declined. A card's face says what it is in one look; one
 * press opens it at its own address (`&id=<report>`), where every act is (FixCard.tsx).
 *
 * EVERYTHING THE OLD FEEDBACK TAB DID IS HERE (rule 1, "equal or greater function"): the same read
 * (`GET /api/admin/feedback`), the relay's three states and where its switch lives, a read that failed said with Try
 * again, the empty line, the notice when the list stops at 300 (FeedbackCut), and on each card the kind, the title, the
 * words, the picture on a press (FeedbackShot), when and from whom, the page, the relay's line, the status and every
 * other status one press away. The old tab stays as it was for the old admin, which is dropped on 12 Dec.
 *
 * Every column is listed in full; nothing is ranked by software beyond the spec's order for Waiting on you (red first,
 * then how many reported it, then the oldest: fixesModel.ts).
 */
import "./fixes.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { gardenRead, ReadLine, type GardenRead } from "@/components/admin/gardenMount/gardenRead";
import FeedbackCut from "@/components/admin/FeedbackCut";
import { BTN_SECONDARY, EYEBROW, HINT } from "@/components/journey/look";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { fixBoardOf, cameBack, greenTally, peopleOn, readFixes, vitalsOf, watched, FIX_COLUMNS, type FixColumn, type FixesRead, type FixRow } from "./fixesModel";
import FixCard from "./FixCard";
import FixHelpers from "./FixHelpers";
import { DIAL_DOOR, KindWord, LaneMark, openInAdmin, WorkLine, type Said } from "./FixBits";

/** Which face the view shows: the board, or who helped (`&show=helpers`, docs/FIX_DESK_SPEC.md 7a). */
export type FixesShow = "board" | "helpers";

export default function FixesView({ token, open, onOpen, show = "board", onShow = () => {} }: { token: string; open: string | null; onOpen: (id: string | null) => void; show?: FixesShow; onShow?: (show: FixesShow) => void }) {
  const { t } = useLingui();
  const user = useOptionalAuth()?.user;
  const founder = user?.role === "founder";
  const [read, setRead] = useState<GardenRead<FixesRead>>({ phase: "loading" });
  const [said, setSaid] = useState<Record<string, Said>>({});
  /** On a phone each column folds; Waiting on you opens unfolded (CSS ignores the fold from 48rem up). */
  const [folded, setFolded] = useState<ReadonlySet<FixColumn>>(() => new Set<FixColumn>(["building", "live", "declined"]));

  const load = useCallback(async () => {
    setRead(await gardenRead(`${API_BASE}/admin/feedback`, authHeaders(token), readFixes));
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);

  const data = read.phase === "ready" ? read.data : null;
  const board = useMemo(() => fixBoardOf(data?.rows ?? []), [data]);
  const vitals = useMemo(() => vitalsOf(board), [board]);
  const tally = useMemo(() => greenTally(data?.rows ?? []), [data]);
  const opened = open ? board.byId.get(open) ?? null : null;

  const colName: Record<FixColumn, string> = {
    waiting: t({ message: "Waiting on you", context: "the Fire, fixes board: the column of reports nobody has decided" }),
    building: t({ message: "Being built", context: "the Fire, fixes board: the column of accepted reports" }),
    live: t({ message: "Live", context: "the Fire, fixes board: the column of fixes that are live" }),
    declined: t({ message: "Declined", context: "the Fire, fixes board: the column of declined reports" }),
  };

  const toggle = (c: FixColumn) =>
    setFolded((f) => {
      const next = new Set(f);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  return (
    <section className="fx" data-fixes-board="" aria-labelledby="fx-title">
      <header className="fx-head">
        <p className={EYEBROW}>
          <Trans context="the Fire, fixes board: the eyebrow over the title">The Fire</Trans>
        </p>
        <h2 id="fx-title" className="fx-title">
          <Trans context="the Fire, fixes board: the title">Fixes & features</Trans>
        </h2>
        <p className="fx-lede">
          <Trans context="the Fire, fixes board: what the board is">
            Every report of something that broke, every idea, and every note on how a page felt. Accept, decline or ask in one press. The reporter hears back in their notifications.
          </Trans>
        </p>
        {data ? <RelayLine data={data} /> : null}
        {data?.desk && !data.desk.on ? (
          <p className="fx-calm" data-fixes-desk-off="">
            <Trans context="the Fire, fixes board: the fix desk's dial is off">
              The fix desk is off. Reports still arrive and you decide them here by hand, and nothing becomes a work order.
            </Trans>{" "}
            <button type="button" className="fx-link fx-door" onClick={() => openInAdmin(DIAL_DOOR("feedback.fix_desk"))}>
              <Trans context="the Fire, fixes board: the door to the fix desk's dial">Turn it on in the Greenhouse's dials</Trans>
            </button>
          </p>
        ) : null}
      </header>

      <div className="fx-switch" role="group" aria-label={t({ message: "Show", context: "the Fire, fixes board: the switch between the board and who helped" })}>
        <button type="button" className="fx-switch-btn" aria-pressed={show === "board"} onClick={() => onShow("board")} data-fixes-show="board">
          <Trans context="the Fire, fixes board: the switch, the board">The board</Trans>
        </button>
        <button type="button" className="fx-switch-btn" aria-pressed={show === "helpers"} onClick={() => onShow("helpers")} data-fixes-show="helpers">
          <Trans context="the Fire, fixes board: the switch, who helped">Who helped</Trans>
        </button>
      </div>

      {show === "helpers" ? (
        <FixHelpers token={token} />
      ) : (
        <>

      {read.phase === "loading" ? (
        <p className={HINT} data-fixes-loading="">
          <Trans context="the Fire, fixes board: the list is loading">Loading the reports...</Trans>
        </p>
      ) : null}
      {read.phase === "refused" ? (
        // Who may read members' reports and pictures is the founder's word (the coordinator, 4 Dec 2026): until then, say
        // plainly why it is closed and whom to ask, never a bare "closed".
        <p className="fx-calm" data-fixes-closed="">
          <Trans context="the Fire, fixes board: closed to this reader, in plain words">
            Only an admin of this village can read these reports, because they hold people's own words and pictures. If you need to see them, ask a founder.
          </Trans>
        </p>
      ) : (
        <ReadLine read={read} thing={t({ message: "The reports", context: "the Fire, fixes board: what failed to load" })} onRetry={() => void load()} className="fx-calm" retryClassName={BTN_SECONDARY} />
      )}

      {data ? (
        <>
          <ul className="fx-vitals" aria-label={t({ message: "The board's vitals", context: "the Fire, fixes board: the row of counts" })}>
            <Vital n={vitals.waiting} label={colName.waiting} hint={t({ message: "Nobody has decided these yet, or they came back", context: "the Fire, fixes board vital: waiting" })} vital="waiting" />
            <Vital n={vitals.building} label={colName.building} hint={t({ message: "Accepted, and not live yet", context: "the Fire, fixes board vital: being built" })} vital="building" />
            <Vital n={vitals.liveRecent} label={colName.live} hint={t({ message: `Went live in the last 30 days. ${vitals.live} live in all.`, context: "the Fire, fixes board vital: live, the last 30 days and all" })} vital="live" />
            <li className="fx-vital" data-fixes-vital="verdicts">
              <span className="fx-vital-label">
                <Trans context="the Fire, fixes board vital: what reporters said of live fixes">Reporters say</Trans>
              </span>
              <span className="fx-vital-n">
                {vitals.fixed}
                <span className="fx-vital-of">
                  {" "}
                  <Trans context="the Fire, fixes board vital: fixed, after the count">fixed</Trans>
                </span>
              </span>
              <span className="fx-vital-hint">
                <Trans context="the Fire, fixes board vital: not yet fixed and unanswered counts">
                  {vitals.notFixed} not yet, {vitals.unsaid} not answered
                </Trans>
              </span>
            </li>
          </ul>

          {data.desk?.greenLane !== "auto" ? (
            <p className="fx-tally" data-fixes-tally="">
              {tally.decided === 0 ? (
                <Trans context="the Fire, fixes board: the green lane's tally with nothing decided yet">
                  The green lane holds: every report waits for a person. No report the judge read has been decided by a person yet.
                </Trans>
              ) : (
                <Trans context="the Fire, fixes board: the green lane's tally">
                  The green lane holds: every report waits for a person. Of the last {tally.decided} reports a person decided, {tally.green} were green and {tally.greenAccepted} of those were accepted.
                </Trans>
              )}
              {/* One dial note at a time: while the desk is off nothing is judged, so the green lane's dial waits behind the
                  desk's own, which the note above already opens. */}
              {data.desk && !data.desk.on ? null : (
                <>
                  {" "}
                  <button type="button" className="fx-link fx-door" onClick={() => openInAdmin(DIAL_DOOR("feedback.green_lane"))} data-fixes-green-dial="">
                    <Trans context="the Fire, fixes board: the door to the green lane's dial">The dial is in the Greenhouse</Trans>
                  </button>
                </>
              )}
            </p>
          ) : null}

          <FeedbackCut shown={data.rows.length} total={data.total} />

          {opened ? (
            <FixCard
              key={opened.id}
              row={opened}
              repeats={board.repeatsOf.get(opened.id) ?? []}
              root={opened.duplicateOf ? board.byId.get(opened.duplicateOf) ?? null : null}
              rows={data.rows}
              token={token}
              founder={founder}
              deskOn={data.desk?.on ?? false}
              relayOn={data.relayOn}
              said={said[opened.id] ?? null}
              onSaid={(s) => setSaid((m) => ({ ...m, [opened.id]: s }))}
              reload={load}
              onClose={() => onOpen(null)}
              onOpenOther={(id) => onOpen(id)}
            />
          ) : open ? (
            <p className="fx-calm" data-fixes-not-on-board="">
              <Trans context="the Fire, fixes board: an address names a report the board does not hold">
                That report is not on the board. It may be older than the newest the board reads.
              </Trans>{" "}
              <button type="button" className="fx-link fx-door" onClick={() => onOpen(null)}>
                <Trans context="the Fire, fixes board: back to the whole board">Show the whole board</Trans>
              </button>
            </p>
          ) : null}

          {data.rows.length === 0 ? (
            <p className="fx-calm" data-fixes-empty="">
              <Trans context="the Fire, fixes board: nothing reported yet">
                Nothing yet. Reports people send from the footer's button or the guide's panel land here.
              </Trans>
            </p>
          ) : (
            <ol className="fx-board" aria-label={t({ message: "The board", context: "the Fire, fixes board: the four columns" })}>
              {FIX_COLUMNS.map((c) => (
                <li key={c} className="fx-col" data-fixes-col={c} data-folded={folded.has(c) ? "" : undefined}>
                  <h3 className="fx-col-head">
                    <button type="button" className="fx-col-fold" aria-expanded={!folded.has(c)} onClick={() => toggle(c)}>
                      <span>{colName[c]}</span>
                      <span className="fx-count">{board.columns[c].length}</span>
                    </button>
                    <span className="fx-col-name">
                      <span>{colName[c]}</span>
                      <span className="fx-count">{board.columns[c].length}</span>
                    </span>
                  </h3>
                  {board.columns[c].length === 0 ? (
                    <p className="fx-col-empty">
                      <Trans context="the Fire, fixes board: an empty column">None.</Trans>
                    </p>
                  ) : (
                    <ul className="fx-cards">
                      {board.columns[c].map((r) => (
                        <li key={r.id}>
                          <Face row={r} on={r.id === open} said={said[r.id] ?? null} onOpen={() => onOpen(r.id)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          )}
        </>
      ) : null}
        </>
      )}
    </section>
  );
}

function Vital({ n, label, hint, vital }: { n: number; label: string; hint: string; vital: string }) {
  return (
    <li className="fx-vital" data-fixes-vital={vital}>
      <span className="fx-vital-label">{label}</span>
      <span className="fx-vital-n">{n}</span>
      <span className="fx-vital-hint">{hint}</span>
    </li>
  );
}

/** The relay's three states, word for word what the old tab said, and where its switch lives. */
function RelayLine({ data }: { data: FixesRead }) {
  const state = data.relayOn ? "on" : data.relayDialOn && !data.hubConfigured ? "no-hub" : "off";
  // Plain words first (Rye, 4 Dec 2026: "give a more helpful error to non-technical people"); the old tab's words, kept
  // word for word, behind "How to change this", so nothing is cut.
  return (
    <div className="fx-relay" data-fixes-relay={state}>
      <p className="fx-relay-lead">
        {state === "on" ? (
          <Trans context="the Fire, fixes board: the relay in plain words, on">A copy of each report's words goes to the platform's team, so a fix can reach every village. Never who sent it.</Trans>
        ) : (
          <Trans context="the Fire, fixes board: the relay in plain words, nothing leaves">Reports stay in this village. Nothing is sent to the platform's team.</Trans>
        )}
      </p>
      <details className="fx-more">
        <summary>
          <Trans context="the Fire, fixes board: open the relay's detail">How to change this</Trans>
        </summary>
        <p>
      {data.relayOn ? (
        <Trans context="the Fire, fixes board: the relay is on">
          The platform relay is ON: a copy of each item (content only, never who) also reaches the team who maintain this software, so a fix can ship to every village.
        </Trans>
      ) : data.relayDialOn && !data.hubConfigured ? (
        <Trans context="the Fire, fixes board: the relay is on with no hub">
          The platform relay is switched on and this server has no hub address, so nothing is being sent. Everything stays local to this village until FEEDBACK_HUB_URL is set.
        </Trans>
      ) : (
        <Trans context="the Fire, fixes board: the relay is off">The platform relay is OFF: everything stays local to this village.</Trans>
      )}{" "}
      <button type="button" className="fx-link fx-door" onClick={() => openInAdmin(DIAL_DOOR("platform.feedback_relay"))}>
        <Trans context="the Fire, fixes board: the door to the relay's dial">The switch is platform.feedback_relay</Trans>
      </button>
        </p>
      </details>
    </div>
  );
}

/** A card's face on the board: what it is in one look, and one press to open it. */
function Face({ row, on, said, onOpen }: { row: FixRow; on: boolean; said: Said | null; onOpen: () => void }) {
  const { t } = useLingui();
  const people = peopleOn(row);
  const age = ageOf(row.createdAt);
  return (
    <button type="button" className="fx-face" aria-current={on ? "true" : undefined} onClick={onOpen} data-fixes-card={row.id} data-fixes-lane={row.lane ?? "none"}>
      <span className="fx-face-top">
        <KindWord kind={row.kind} />
        <LaneMark lane={row.lane} />
      </span>
      <span className="fx-face-title">{row.title}</span>
      <span className="fx-face-line">
        {people > 1 ? (
          <Plural context="the Fire, fixes board: how many people reported the same thing" value={people} one="# person reported this" other="# people reported this" />
        ) : (
          t({ message: "One report", context: "the Fire, fixes board card face: one person reported it" })
        )}
        {age ? <> · {age}</> : null}
      </span>
      {row.reopenCount > 0 ? (
        <span className="fx-face-line fx-face-back">
          <Plural context="the Fire, fixes board: how many times a live fix came back as not fixed" value={row.reopenCount} one="Came back once" other="Came back # times" />
        </span>
      ) : null}
      {(row.status === "planned" || cameBack(row)) && row.workState ? <WorkLine row={row} /> : null}
      {watched(row) ? (
        <span className="fx-face-line fx-face-back" data-fixes-face-watch="">
          <Trans context="the Fire, fixes board card face: a live fix whose page had more errors after it went live">Live, and its page has more errors since</Trans>
        </span>
      ) : null}
      {said ? <span className="fx-face-line" data-fixes-said={said.ok ? "ok" : "no"}>{said.text}</span> : null}
    </button>
  );
}

/** The day it was reported, as a short date; empty for a date that cannot be read. */
function ageOf(iso: string): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
