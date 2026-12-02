/**
 * AUTOMATIC (design/TOWER.md 2.5, step 7): every message the village sends by itself, by name, each with whether it is
 * on, what starts it, who gets it, a door to its words, and when its kind last went. Over the existing reads only:
 *
 *   journeys          `GET /api/admin/comms/journeys` (on or off, steps by timing, how many are on it now)
 *   the other emails  `GET /api/admin/comms/words` (every template no journey sends, grouped by what starts it)
 *   the weekly brief  `GET /api/admin/events/brief` (on or off, its evening)
 *   letters in code   `GET /api/admin/comms/letter-previews` (applicant letters, join answers, the footer)
 *   when it last went `GET /api/admin/comms/messages?origin=<origin>` (the newest email of each origin)
 *
 * A LETTER WRITTEN IN CODE can be seen as it arrives and sent to yourself here, as the Words room's samples allow (the
 * lead's audit, 2 Dec 2026): the same two routes (`GET` and `POST /api/admin/comms/letter-previews[/send]`), the
 * letter in a sandboxed frame with no permissions, and the test going only to the signed-in person's own address,
 * which the server reads itself.
 *
 * The one switch is a journey's, over today's route (`POST .../journeys/:key/state`). Turn on keeps the full panel
 * (what this does, who is told); Turn off is one line with "more". The village's other emails have no switch of their
 * own today, and the shelf says so. Words open in the Words room, where today's editor is, unchanged.
 */
import { useState } from "react";
import { BTN_NOTICE, BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, H2, HINT, LEDE, LINK, TILE } from "@/components/journey/look";
import { KitAct } from "@/components/kit/KitAct";
import { whenOf } from "@/components/admin/comms/commsSettingsApi";
import { setJourneyOn, type JourneySummary } from "@/components/admin/comms/journeysApi";
import { sendSampleLetters, type SampleLetter, type WordsList } from "@/components/admin/comms/wordsApi";
import TowerRefused from "./TowerRefused";
import { refusedRead, useRead } from "./towerReads";
import type { TowerWords } from "./towerWords";
import type { BriefSettings } from "./weekRows";

export interface AutomaticProps {
  password: string;
  words: TowerWords;
  onOpenTab: (tab: string) => void;
}

/** The newest email of one origin, as the record's own list answers it (epoch-free ISO, or null). */
function useLastOf(origin: string, password: string): string | null {
  const [read] = useRead<{ messages?: Array<{ createdAt: string }> }>(`/admin/comms/messages?origin=${encodeURIComponent(origin)}`, password);
  return read.phase === "ready" ? (read.body.messages?.[0]?.createdAt ?? null) : null;
}

function LastWent({ origin, password, words, shared = false }: { origin: string; password: string; words: TowerWords; shared?: boolean }) {
  const last = useLastOf(origin, password);
  return (
    <p className={HINT}>
      {last ? words.autoLast(whenOf(Date.parse(last) / 1000)) : words.autoNever}
      {shared && last ? ` ${words.autoLastShared}` : ""}
    </p>
  );
}

function JourneyRow({ j, password, words, onChanged, onOpenTab }: { j: JourneySummary; password: string; words: TowerWords; onChanged: (line: string) => void; onOpenTab: (tab: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Turn on starts email to people: its full panel and the confirm open on the press, in the row. */
  const [asking, setAsking] = useState(false);
  const flip = async (on: boolean) => {
    setBusy(true);
    setError("");
    const a = await setJourneyOn(password, j.key, on);
    setBusy(false);
    if (!a.ok) return setError(a.error);
    setAsking(false);
    onChanged(on ? words.turnedOn : words.turnedOff);
  };
  const on = j.state === "on";
  const door = `${LINK} inline-flex min-h-11 items-center text-sm`;
  return (
    <li className={`${TILE} space-y-1`} data-tower-auto="journey" data-tower-auto-state={j.state}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-foreground">{j.title}</p>
        <span className={CHIP_SOFT}>{on ? words.autoOn : words.autoOff}</span>
      </div>
      <p className="text-sm text-foreground">{words.autoRowLine(j.steps.map((s) => s.timing).join(" · "), words.whoKind(j.emailKind))}</p>
      {on && <p className={HINT}>{words.autoOnNow(j.active)}</p>}
      {on ? (
        <KitAct kind="everyday" does={words.offDoes} told={words.nobodyTold} line={words.offLine}>
          <button type="button" disabled={busy} onClick={() => void flip(false)} className={BTN_SECONDARY}>{words.turnOff}</button>
        </KitAct>
      ) : asking ? (
        <div className="space-y-2" role="group" aria-label={words.onAsk} data-tower-on-ask="">
          <p className="text-sm font-semibold text-foreground">{words.onAsk}</p>
          <KitAct kind="sends" does={words.onDoes} told={words.whoKind(j.emailKind)}>
            <button type="button" disabled={busy} onClick={() => void flip(true)} className={BTN_NOTICE}>{words.onYes}</button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={BTN_SECONDARY}>{words.keepOff}</button>
          </KitAct>
        </div>
      ) : (
        <div>
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className={BTN_NOTICE}>{words.turnOn}</button>
        </div>
      )}
      <div className="flex flex-wrap gap-x-4">
        <button type="button" onClick={() => onOpenTab("comms-journeys")} className={door}>{words.openJourney}</button>
        <button type="button" onClick={() => onOpenTab("comms-words")} className={door}>{words.editWords}</button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

/** One letter written in code: its name, its subject, the letter as it arrives, and a test to yourself. */
function CodeLetterRow({ l, password, words }: { l: SampleLetter; password: string; words: TowerWords }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const test = async () => {
    setBusy(true);
    setSaid("");
    const a = await sendSampleLetters(password, [l.id]);
    setBusy(false);
    if (!a.ok) return setSaid(a.error);
    setSaid(a.body.results.every((r) => r.status === "sent") ? words.testSent(a.body.sentTo) : words.testNotSent);
  };
  return (
    <li className={`${TILE} space-y-2`} data-tower-auto="code">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{l.label}</p>
          <p className={HINT}>{l.subject}</p>
        </div>
        <button type="button" disabled={busy} onClick={() => void test()} className={BTN_SECONDARY} data-tower-code-test={l.id}>{busy ? words.autoSending : words.autoSendMe}</button>
      </div>
      <details className="rounded-lg border border-border">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-foreground">{words.seeIt}</summary>
        <iframe title={l.label} sandbox="" srcDoc={l.html} loading="lazy" className="block h-96 w-full rounded-b-lg border-t border-border bg-card" />
      </details>
      <p role="status" aria-live="polite" className="text-sm text-foreground">{said}</p>
    </li>
  );
}

export default function Automatic({ password, words, onOpenTab }: AutomaticProps) {
  const [journeys, reloadJourneys] = useRead<{ journeys: JourneySummary[] }>("/admin/comms/journeys", password);
  const [list] = useRead<WordsList>("/admin/comms/words", password);
  const [brief] = useRead<{ config?: BriefSettings }>("/admin/events/brief", password);
  const [samples] = useRead<{ letters: SampleLetter[] }>("/admin/comms/letter-previews", password);
  const [line, setLine] = useState("");
  const commsOff = journeys.phase === "failed" && journeys.status === 404;
  const refused = refusedRead(journeys);
  // Read with care: an answer without its list draws as an empty group, never a crash.
  const arr = <T,>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : []);
  const journeyList = journeys.phase === "ready" ? arr(journeys.body.journeys) : [];
  const others = list.phase === "ready" ? arr(list.body.groups).filter((g) => !g.journeyKey && arr(g.items).length > 0) : [];
  const codeLetters = samples.phase === "ready" ? arr(samples.body.letters) : [];
  const b = brief.phase === "ready" ? (brief.body.config ?? { enabled: true, day: 0, hour: 18 }) : null;
  const day = b ? new Date(2026, 0, 4 + b.day).toLocaleDateString(undefined, { weekday: "short" }) : "";
  const section = "space-y-3";
  return (
    <section aria-labelledby="tower-auto" className={`${CARD} space-y-6`} data-tower-automatic="">
      <div className="space-y-1">
        <p className={EYEBROW}>{words.viewAutomatic}</p>
        <h2 id="tower-auto" className={H2}>{words.autoHeading}</h2>
        <p className={LEDE}>{words.autoLede}</p>
      </div>
      {commsOff && <p className={HINT}>{words.autoCommsOff}</p>}
      {refused && <TowerRefused words={words} onOpenTab={onOpenTab} />}
      {journeys.phase === "failed" && !commsOff && !refused && <p role="alert" className="text-sm text-destructive">{words.autoFailed}</p>}

      {journeys.phase === "ready" && (
        <div className={section}>
          <h3 className={EYEBROW}>{words.autoJourneys}</h3>
          <LastWent origin="journey" password={password} words={words} shared />
          <ul className="space-y-3">
            {journeyList.map((j) => (
              <JourneyRow key={j.key} j={j} password={password} words={words} onOpenTab={onOpenTab} onChanged={(said) => { setLine(said); reloadJourneys(); }} />
            ))}
          </ul>
        </div>
      )}

      {others.length > 0 && (
        <div className={section}>
          <h3 className={EYEBROW}>{words.autoOthers}</h3>
          <ul className="space-y-3">
            {others.map((g) => (
              <li key={g.id} className={`${TILE} space-y-2`} data-tower-auto="group">
                <p className="text-sm text-foreground">{words.autoTrigger(g.title)}</p>
                <ul className="space-y-2">
                  {g.items.map((it) => (
                    <li key={it.key} className="space-y-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-semibold text-foreground">{it.label}</p>
                        <span className={CHIP_SOFT}>{words.autoAlways}</span>
                      </div>
                      <p className={HINT}>{words.whoKind(it.kind)}</p>
                    </li>
                  ))}
                </ul>
                <p className={HINT}>{words.autoAlwaysLine}</p>
                <button type="button" onClick={() => onOpenTab("comms-words")} className={BTN_SECONDARY}>{words.editWords}</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {b && (
        <div className={section}>
          <h3 className={EYEBROW}>{words.autoBrief}</h3>
          <div className={`${TILE} space-y-2`} data-tower-auto="brief">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold text-foreground">{b.enabled ? words.briefAt(day, `${String(b.hour).padStart(2, "0")}:00`) : words.rowBriefOff}</p>
              <span className={CHIP_SOFT}>{b.enabled ? words.autoOn : words.autoOff}</span>
            </div>
            <p className={HINT}>{words.rowBrief}</p>
            <LastWent origin="notify.brief" password={password} words={words} />
            <button type="button" onClick={() => onOpenTab("events-admin")} className={BTN_SECONDARY}>{words.briefDoor}</button>
          </div>
        </div>
      )}

      {codeLetters.length > 0 && (
        <div className={section}>
          <h3 className={EYEBROW}>{words.autoCode}</h3>
          <p className={HINT}>{words.autoCodeLine}</p>
          <ul className="space-y-2">
            {codeLetters.map((l) => <CodeLetterRow key={l.id} l={l} password={password} words={words} />)}
          </ul>
          <button type="button" onClick={() => onOpenTab("comms-words")} className={BTN_SECONDARY}>{words.editWords}</button>
        </div>
      )}
      <p role="status" aria-live="polite" className="text-sm text-foreground">{line}</p>
    </section>
  );
}
