/**
 * THIS WEEK (design/TOWER.md 2.5, step 6): everything going out by itself in the next 7 days, soonest first, each row
 * with its time, what it is, who it reaches and its acts. Over existing routes only:
 *
 *   reads   the Overview's `upcoming` (`GET /api/admin/comms/overview`) and the weekly brief's settings
 *           (`GET /api/admin/events/brief`)
 *   acts    a scheduled letter: Move (`POST .../letters/:id/reschedule`), Cancel (`POST .../letters/:id/cancel`),
 *           Change it (cancel, then the letter opens on the desk: Q17);
 *           a queued email: Cancel this email (`POST /api/admin/comms/messages/:id/cancel`)
 *
 * Every stop or change is asked in the page (AskInPage), never in a browser dialog. The weekly brief is shown with
 * its evening and a door to its switch on the Calendar, where it is saved today.
 */
import { useState } from "react";
import { ReadLine, type GardenRead } from "@/components/admin/gardenMount/gardenRead";
import { BTN_SECONDARY, CARD, FIELD, H2, HINT, LABEL, LEDE, TILE } from "@/components/journey/look";
import { refusal } from "@/components/admin/adminApi";
import { commsCall, whenOf, type OverviewPayload } from "@/components/admin/comms/commsSettingsApi";
import { cancelLetter, localToIso, momentLabel, rescheduleLetter } from "@/components/admin/comms/lettersApi";
import AskInPage from "./AskInPage";
import TowerRefused from "./TowerRefused";
import { refusedRead, useRead } from "./towerReads";
import type { TowerWords } from "./towerWords";
import { weekRows, type BriefSettings, type WeekRow } from "./weekRows";

export interface ThisWeekProps {
  password: string;
  words: TowerWords;
  onOpenTab: (tab: string) => void;
  /** Change it: the letter is already off the schedule; open it on the desk. */
  onChangeLetter: (id: string) => void;
}

type Asking = null | "cancel" | "change" | "move";

function LetterRow({ row, password, words, onDone, onChangeLetter }: { row: Extract<WeekRow, { kind: "letter" }>; password: string; words: TowerWords; onDone: (line: string) => void; onChangeLetter: (id: string) => void }) {
  const [asking, setAsking] = useState<Asking>(null);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await what();
    } finally {
      setBusy(false);
    }
  };
  const cancel = (thenChange: boolean) =>
    run(async () => {
      const a = await cancelLetter(password, row.id);
      if (!a.ok) return setError(a.error);
      setAsking(null);
      if (thenChange) onChangeLetter(row.id);
      else onDone(words.cancelled);
    });
  const move = () =>
    run(async () => {
      const iso = localToIso(when);
      if (!iso) return setError(words.whenPick);
      const a = await rescheduleLetter(password, row.id, iso);
      if (!a.ok) return setError(a.error);
      setAsking(null);
      onDone(words.moved(momentLabel(a.body.scheduledFor)));
    });
  return (
    <li className={`${TILE} space-y-3`} data-tower-week-row="letter">
      <div>
        <p className="text-sm text-muted-foreground">{whenOf(row.at)}</p>
        <p className="font-semibold text-foreground">{words.rowLetter(row.subject, row.count)}</p>
      </div>
      {asking === null && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setAsking("move")} className={BTN_SECONDARY}>{words.move}</button>
          <button type="button" onClick={() => setAsking("change")} className={BTN_SECONDARY}>{words.changeIt}</button>
          <button type="button" onClick={() => setAsking("cancel")} className={BTN_SECONDARY}>{words.cancel}</button>
        </div>
      )}
      {asking === "move" && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1">
            <label htmlFor={`tower-move-${row.id}`} className={LABEL}>{words.newTime}</label>
            <input id={`tower-move-${row.id}`} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={`${FIELD} sm:w-auto`} />
          </div>
          <button type="button" disabled={busy || !when} onClick={move} className={BTN_SECONDARY}>{words.moveIt}</button>
          <button type="button" disabled={busy} onClick={() => setAsking(null)} className={BTN_SECONDARY}>{words.keepIt}</button>
        </div>
      )}
      {asking === "cancel" && <AskInPage question={words.cancelAsk} yes={words.cancelYes} no={words.keepIt} busy={busy} onYes={() => cancel(false)} onNo={() => setAsking(null)} />}
      {asking === "change" && <AskInPage question={words.changeAsk} yes={words.changeYes} no={words.keepIt} busy={busy} onYes={() => cancel(true)} onNo={() => setAsking(null)} />}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

function EmailRow({ row, password, words, onDone }: { row: Extract<WeekRow, { kind: "email" }>; password: string; words: TowerWords; onDone: (line: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const yes = async () => {
    setBusy(true);
    setError("");
    const r = await commsCall(`/admin/comms/messages/${encodeURIComponent(row.id)}/cancel`, password, { method: "POST", body: {} });
    setBusy(false);
    if (!r.ok) return setError(refusal(r.data, words.notSaved));
    setAsking(false);
    onDone(words.emailCancelled);
  };
  return (
    <li className={`${TILE} space-y-3`} data-tower-week-row="email">
      <div>
        <p className="text-sm text-muted-foreground">{row.at === null ? words.rowAsap : whenOf(row.at)}</p>
        <p className="font-semibold text-foreground">{words.rowEmail(row.subject)}</p>
        <p className={HINT}>{words.rowEmailFor(row.type)}</p>
      </div>
      {asking ? (
        <AskInPage question={words.cancelEmailAsk} yes={words.cancelEmailYes} no={words.keepIt} busy={busy} onYes={() => void yes()} onNo={() => setAsking(false)} />
      ) : (
        <div>
          <button type="button" onClick={() => setAsking(true)} className={BTN_SECONDARY}>{words.cancelEmail}</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

function BriefRow({ brief, words, onOpenTab }: { brief: BriefSettings; words: TowerWords; onOpenTab: (tab: string) => void }) {
  // The brief's evening in the village's own time, as the Calendar sets it.
  const day = new Date(2026, 0, 4 + brief.day).toLocaleDateString(undefined, { weekday: "short" });
  const hour = `${String(brief.hour).padStart(2, "0")}:00`;
  return (
    <li className={`${TILE} space-y-3`} data-tower-week-row="brief">
      <div>
        {brief.enabled ? (
          <>
            <p className="text-sm text-muted-foreground">{words.briefAt(day, hour)}</p>
            <p className="font-semibold text-foreground">{words.rowBrief}</p>
          </>
        ) : (
          <p className="font-semibold text-foreground">{words.rowBriefOff}</p>
        )}
      </div>
      <div>
        <button type="button" onClick={() => onOpenTab("events-admin")} className={BTN_SECONDARY}>{words.briefDoor}</button>
      </div>
    </li>
  );
}

export default function ThisWeek({ password, words, onOpenTab, onChangeLetter }: ThisWeekProps) {
  const [overview, reload] = useRead<OverviewPayload>("/admin/comms/overview", password);
  const [briefRead, reloadBrief] = useRead<{ config?: BriefSettings }>("/admin/events/brief", password);
  const [line, setLine] = useState("");
  const brief = briefRead.phase === "ready" ? (briefRead.body.config ?? { enabled: true, day: 0, hour: 18 }) : null;
  const commsOff = overview.phase === "failed" && overview.status === 404;
  const refused = refusedRead(overview);
  const rows = weekRows(overview.phase === "ready" ? overview.body : null, brief, Date.now());
  // The brief is the Events module's: with it off its read answers 404 (requireModule), a state of the village and never a
  // failure, so the week has no brief in it and says nothing about one (phone pass, 7 Dec 2026). Same test as commsOff.
  const briefOff = briefRead.phase === "failed" && briefRead.status === 404;
  // "Nothing is waiting to go" is said only when both reads came back: a read that failed is said as failed (QA P4-B2).
  const bothRead = overview.phase === "ready" && (briefRead.phase === "ready" || briefOff);
  const briefLine: GardenRead<unknown> = briefRead.phase === "failed" && !briefOff ? { phase: refusedRead(briefRead) ? "refused" : "failed" } : { phase: "ready", data: null };
  const done = (said: string) => {
    setLine(said);
    reload();
  };
  return (
    <section aria-labelledby="tower-week" className={`${CARD} space-y-4`} data-tower-week="">
      <div className="space-y-1">
        <h2 id="tower-week" className={H2}>{words.weekHeading}</h2>
        <p className={LEDE}>{words.weekLede}</p>
      </div>
      {overview.phase === "loading" ? (
        <p className={HINT} role="status">{words.loading}</p>
      ) : (
        <>
          {refused && <TowerRefused words={words} onOpenTab={onOpenTab} />}
          {overview.phase === "failed" && !commsOff && !refused && <p role="alert" className="text-sm text-destructive">{words.weekFailed}</p>}
          {commsOff && <p className={HINT}>{words.weekCommsOff}</p>}
          <ReadLine read={briefLine} thing={words.briefThing} onRetry={reloadBrief} className="space-y-2 text-sm text-destructive" retryClassName={BTN_SECONDARY} />
          {rows.length === 0 ? (
            bothRead ? <p className={HINT}>{words.weekEmpty}</p> : null
          ) : (
            <ul className="space-y-3">
              {rows.map((r) =>
                r.kind === "letter" ? (
                  <LetterRow key={r.id} row={r} password={password} words={words} onDone={done} onChangeLetter={onChangeLetter} />
                ) : r.kind === "email" ? (
                  <EmailRow key={r.id} row={r} password={password} words={words} onDone={done} />
                ) : (
                  <BriefRow key="brief" brief={r.brief} words={words} onOpenTab={onOpenTab} />
                ),
              )}
            </ul>
          )}
          {/* Only the brief is listed: nothing else is waiting to go. */}
          {bothRead && rows.length > 0 && rows.every((r) => r.kind === "brief") && <p className={HINT}>{words.weekEmpty}</p>}
        </>
      )}
      <p role="status" aria-live="polite" className="text-sm text-foreground">{line}</p>
    </section>
  );
}
