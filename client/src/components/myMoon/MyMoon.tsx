/**
 * MY MOON, on the profile's Roles tab under the player card (spec section 8,
 * with decisions 16 revised to 22 and addendum A1, A2, A4, A5, A7, B1).
 *
 * Phone first, one column, top to bottom:
 *   header           the moon on a golden spiral with its four chapters
 *                    (sow, tend, full moon, harvest) and the one next act
 *                    (MoonSpiral, Phase C lane C2), then the moon picker,
 *                    dates, walkthrough day, send-by day, the status line
 *                    naming the role it waits on, the moon load, the Room
 *                    view switch and the guide link when set
 *   gather           bring in my tasks, Ask Sera, Import from Claude, add by hand
 *   keep and tag     one card per item
 *   the score        the garden bed with its readings, member only
 *   role cards       one garden bed per role, season goals, Outside my roles
 *   role audit, who helped, moon goals, in my own words, Send my recap
 *   invoice          only when a role's terms carry money
 *
 * IN SOMEBODY'S FIRST DAYS (`firstRecapOn`, 23 Dec 2026) it is three things: the moon with its chapters, what they look
 * after, and the day their first recap opens. An hour after joining they met eighteen phone screens of it: an invoice
 * with a total, a tax declaration, a role audit. All of that waits in one fold until the recap is theirs to send.
 *
 * It loads as its own chunk (`MyMoonMount`). `MyMoonView` takes the payload
 * and draws it, so a test can render any moon without a server.
 */
import { moonFromSearch } from "@shared/myCycle";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import {
  dayWords,
  recapEditable,
  sendByLine,
  type ItemFields,
  type RoleAudit,
  type SeraState,
  type ThanksEntry,
} from "@shared/moonRecap";
import { guideSheetLink } from "@shared/moonRhythm";
import { dayInWords, pathLanguage } from "@shared/yourPath";
import { accomplishedPayLine } from "./accomplishedPayWords";
import * as api from "./moonApi";
import type { MyMoonData } from "./moonApi";
import ItemCard from "./ItemCard";
/** The member's own token pay from End of Moon (Rye, 15 Nov 2026). In this chunk: a chunk of its own costs a whole block of the dist budget. */
import MyTokenPay from "./MyTokenPay";
import GatherPanel from "./GatherPanel";
import InvoicePanel from "./InvoicePanel";
import { RoleCardsBlock, ScoreBlock } from "./CoverageAndScore";
import MoonSpiral from "./MoonSpiral";
import { localToday } from "./moonGarden";
import { GoalsPanel, RoleAuditPanel, ThanksPanel } from "./RecapParts";
import { ERROR, H2, INPUT, KICKER, LABEL, LINK, MemberOnly, MUTED, PANEL, RoomViewContext, Section, SMALL_BTN, SMALL_BTN_ON } from "./moonUi";
import VoiceArea from "@/components/voice/VoiceArea";
import { claimMoment } from "@/lib/celebrated";
import { onProfileRefresh } from "@/lib/profileRefresh";
import { useMoonWords } from "@/components/myMoon/moonWords";

const FernUnfurl = lazy(() => import("@/components/journey/nature/FernUnfurl"));

/**
 * The moment id for a sent recap. A fern unfurls once when a recap is sent
 * (batch 157, C2 Q2), claimed through `claimMoment` the way LevelUpMoment's
 * crossing is: once per recap, so a take back and a second send, a reload or
 * a second tab never plays it again.
 */
export const recapSentMoment = (recapId: string) => `moon-recap:${recapId}`;

export interface MyMoonViewProps {
  data: MyMoonData;
  villageRoles: ReadonlyArray<{ id: string; name: string }>;
  onCycle: (cycleId: string) => void;
  /** Read the moon again; resolves to the recap's Sera state. */
  reload: () => Promise<SeraState | null>;
  /** Room view to start in, for a test. */
  initialRoomView?: boolean;
  /** The member's civil date, for a test; the browser's own date otherwise. */
  today?: string;
}

export function MyMoonView({ data, villageRoles, onCycle, reload, initialRoomView = false, today = localToday() }: MyMoonViewProps) {
  const MW = useMoonWords();
  const { i18n, t } = useLingui();
  const [room, setRoom] = useState(initialRoomView);
  const recap = data.recap;
  const cycleId = data.moon.cycleId;
  const editable = recap ? recapEditable(recap.status) : true;
  const [ownWords, setOwnWords] = useState(recap?.ownWords ?? "");
  const [audit, setAudit] = useState<RoleAudit>(recap?.roleAudit ?? { roles: [], newRoles: [] });
  const [thanks, setThanks] = useState<ThanksEntry[]>(data.thanks ?? []);
  const [error, setError] = useState<string | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fern, setFern] = useState(false);
  // Reset from the server only when the recap itself changes hands (a send, a
  // take back, a return), so a reload after an item save keeps what is typed.
  useEffect(() => {
    setOwnWords(recap?.ownWords ?? "");
    setAudit(recap?.roleAudit ?? { roles: [], newRoles: [] });
    setThanks(data.thanks ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recap?.id, recap?.status]);

  const saveItem = async (id: string, fields: ItemFields): Promise<string | null> => {
    const r = await api.editItem(id, fields);
    if (!r.ok) return r.error;
    await reload();
    return null;
  };

  const send = async () => {
    setBusy(true);
    setError(null);
    setLine(null);
    const r = await api.sendRecap(cycleId, { ownWords: ownWords.trim() || null, roleAudit: audit, thanks });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setLine(MW.myMoon.sent);
    const sentId = r.data?.recap?.id;
    if (sentId && claimMoment(recapSentMoment(String(sentId)))) setFern(true);
    await reload();
  };
  const takeBack = async () => {
    setBusy(true);
    setError(null);
    const r = await api.takeBack(cycleId);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    await reload();
  };

  const guide = data.guideUrl ? guideSheetLink({ guideUrl: data.guideUrl }) : null;
  const items = [...data.items].sort((a, b) => a.position - b.position);
  const noRoles = data.roles.length === 0 && items.length === 0;
  // Said only to somebody in their first days here. A holder renewed this morning has a recap to send, and reads the whole moon.
  const recapOpens = data.firstRecapOn ?? "";
  const early = !noRoles && today < recapOpens;

  const roomSwitch = (
    <button type="button" aria-pressed={room} onClick={() => setRoom((v) => !v)} className={room ? SMALL_BTN_ON : SMALL_BTN}>
      {MW.moon.roomView}
    </button>
  );
  const top = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className={KICKER}>{MW.moon.thisMoon}</p>
        <h2 className={H2}>{MW.moon.heading}</h2>
      </div>
      {early ? null : roomSwitch}
    </div>
  );
  const spiral = <MoonSpiral moon={data.moon} today={today} editable={editable && !noRoles} early={early} />;

  /** Everything a moon asks and pays, under its header. */
  const whole = (
    <>
        <header className="flex flex-col gap-3">
          {early ? <div>{roomSwitch}</div> : top}
          {room ? <p className={MUTED} aria-live="polite">{MW.myMoon.roomViewOn}. {MW.moon.roomViewLine}</p> : null}
          <details className="rounded-lg border border-border bg-muted/40 px-3 py-2" data-testid="accomplished-pay">
            <summary className="-my-2 cursor-pointer py-2 text-sm font-medium text-foreground pointer-coarse:min-h-11">
              {accomplishedPayLine("title", i18n)} <span className="font-normal text-muted-foreground">{accomplishedPayLine("show", i18n)}</span>
            </summary>
            <div className="mt-2 flex flex-col gap-2">
              <p className={`${MUTED} m-0`}>{accomplishedPayLine("goals", i18n)}</p>
              <p className={`${MUTED} m-0`}>{accomplishedPayLine("review", i18n)}</p>
              <p className={`${MUTED} m-0`}>{accomplishedPayLine("confirm", i18n)}</p>
            </div>
          </details>
          {early ? null : spiral}
          {data.moons.length > 1 ? (
            <label className={LABEL}>
              {MW.myMoon.whichMoon}
              <select value={cycleId} onChange={(e) => onCycle(e.target.value)} className={INPUT}>
                {data.moons.map((m) => <option key={m.cycleId} value={m.cycleId}>{m.periodWords}: {m.statusWords}</option>)}
              </select>
            </label>
          ) : null}
          <dl className="m-0 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div><dt className={LABEL}>{MW.moon.period}</dt><dd className="m-0 text-foreground">{data.moon.periodWords}</dd></div>
            <div><dt className={LABEL}>{MW.myMoon.walkthrough}</dt><dd className="m-0 text-foreground">{dayWords(data.moon.endOfMoonFriday)}</dd></div>
            <div className="sm:col-span-2"><dt className={LABEL}>{MW.moon.sendBy}</dt><dd className="m-0 text-foreground">{sendByLine(data.moon.sendBy)}</dd></div>
            <MemberOnly>
              {data.moonLoad !== null ? (
                <div data-testid="moon-load"><dt className={LABEL}>{MW.myMoon.moonLoad}</dt><dd className="m-0 text-foreground">{MW.myMoon.moonLoadOf(data.moonLoad)}</dd></div>
              ) : null}
            </MemberOnly>
          </dl>
          <p className="m-0 text-sm font-semibold text-foreground" data-testid="moon-status">{recap?.statusLine ?? MW.myMoon.notStarted}</p>
          {recap?.returnedNote ? <p className="m-0 whitespace-pre-line text-sm text-foreground">{recap.returnedNote}</p> : null}
          {guide ? <a href={guide} target="_blank" rel="noreferrer" className={`${LINK} text-sm`}>{MW.guide.open}</a> : null}
        </header>

        {noRoles ? (
          <p className={MUTED}>{MW.moon.noRecapRoles}</p>
        ) : (
          <>
            <div id="moon-gather" className="scroll-mt-28">
              <GatherPanel cycleId={cycleId} editable={editable} sera={recap?.sera ?? null} reload={reload} />
            </div>

            <Section title={MW.myMoon.keepAndTag}>
              {items.length === 0 ? <p className={MUTED}>{MW.myMoon.noItems}</p> : null}
              <div className="flex flex-col gap-3">
                {items.map((i) => (
                  <ItemCard key={i.id} item={i} roles={data.roles} seasonGoals={data.seasonGoals} ownGoals={data.ownGoals} villageRoles={villageRoles} editable={editable} onSave={(f) => saveItem(i.id, f)} />
                ))}
              </div>
            </Section>

            <ScoreBlock data={data} />
            {early ? null : <RoleCardsBlock coverage={data.coverage} items={data.items} outsideRoles={data.outsideRoles} />}
            <RoleAuditPanel roles={data.roles} audit={audit} onChange={setAudit} outsideRoles={data.outsideRoles} villageRoles={villageRoles} editable={editable} />
            <ThanksPanel thanks={thanks} onChange={setThanks} editable={editable} />
            <GoalsPanel cycleId={cycleId} last={data.lastMoonGoals} goalScore={data.goalScore} next={data.nextMoonGoals} seasonGoals={data.seasonGoals} reload={reload} editable />

            <Section title={MW.moon.ownWords} id="moon-own-words">
              <label className={LABEL}>
                {MW.myMoon.ownWordsHint}
                <VoiceArea value={ownWords} onValue={setOwnWords} disabled={!editable}>
                <textarea value={ownWords} rows={4} maxLength={2000} readOnly={!editable} onChange={(e) => setOwnWords(e.target.value)} className={INPUT} />
                </VoiceArea>
              </label>
              {editable ? (
                <>
                  <button type="button" className={`${SMALL_BTN_ON} self-start`} disabled={busy} onClick={send}>{MW.moon.sendRecap}</button>
                  <p className={MUTED}>{MW.moon.sendRecapLine}</p>
                </>
              ) : recap?.status === "waiting" ? (
                <>
                  <button type="button" className={`${SMALL_BTN} self-start`} disabled={busy} onClick={takeBack}>{MW.moon.takeBack}</button>
                  <p className={MUTED}>{MW.moon.takeBackLine}</p>
                </>
              ) : null}
              {line ? (
                <div className="flex items-center gap-3">
                  {fern ? (
                    <span data-testid="recap-fern" className="shrink-0">
                      <Suspense fallback={null}>
                        <FernUnfurl size="sm" />
                      </Suspense>
                    </span>
                  ) : null}
                  <p className={MUTED} aria-live="polite">{line}</p>
                </div>
              ) : null}
              {error ? <p role="alert" className={ERROR}>{error}</p> : null}
            </Section>

            <InvoicePanel data={data} cycleId={cycleId} editable={editable} reload={reload} />
            <MyTokenPay />
          </>
        )}
    </>
  );

  const opens = dayInWords(recapOpens, pathLanguage(i18n.locale));
  return (
    <RoomViewContext.Provider value={room}>
      <div className={`${PANEL} flex flex-col gap-4 p-4 sm:p-6`} data-testid="my-moon">
        {early ? (
          <>
            {top}
            {spiral}
            <RoleCardsBlock coverage={data.coverage} items={data.items} outsideRoles={data.outsideRoles} early />
            <p className="m-0 text-base text-foreground" data-testid="first-recap">
              {t({ message: `Your first recap opens on ${opens}.`, context: "my moon, in somebody's first days: when the recap is theirs to write" })}
            </p>
            {/* Open again by itself once they have begun, so nothing they brought in is out of sight. */}
            <details className="rounded-lg border border-border bg-muted/40 px-3 py-2" open={!!recap || undefined} data-testid="whole-moon">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground">
                {t({ message: "See the whole moon", context: "my moon, in somebody's first days: the fold that holds the recap, the pay and the rest" })}
              </summary>
              <div className="mt-3 flex flex-col gap-4">{whole}</div>
            </details>
          </>
        ) : (
          whole
        )}
      </div>
    </RoomViewContext.Provider>
  );
}

/** The loader: reads `/api/me/moon`, and draws nothing at all while the module is off. */
export default function MyMoon() {
  const MW = useMoonWords();
  // A link straight into one moon (/profile?moon=<cycle>#my-moon, shared/myCycle.ts) opens on it.
  const [cycle, setCycle] = useState<string | null>(() => (typeof window === "undefined" ? null : moonFromSearch(window.location.search)));
  const [data, setData] = useState<MyMoonData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "off" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);
  const [villageRoles, setVillageRoles] = useState<Array<{ id: string; name: string }>>([]);

  // Only the newest read is drawn. One sent before a role started can answer after the one sent once it had.
  const newest = useRef(0);
  // Whether the newest answer named a role. Known with the answer itself, before it is drawn, so a change announced in
  // between is judged by what is known by then.
  const holdsOne = useRef(false);
  const load = useCallback(async (): Promise<SeraState | null> => {
    const mine = ++newest.current;
    const r = await api.fetchMyMoon(cycle);
    if (mine !== newest.current) return r.ok ? r.data.recap?.sera ?? null : null;
    // A link to a moon this village does not know opens the moon My moon would have opened anyway.
    if (!r.ok && r.status === 404 && cycle) {
      setCycle(null);
      return null;
    }
    if (!r.ok) {
      // The module ships off, and an off module answers 404: then My moon is not here at all.
      if (r.status === 404 || r.status === 401) setState("off");
      else {
        setError(r.error);
        setState("failed");
      }
      return null;
    }
    holdsOne.current = r.data.roles.length > 0;
    setData(r.data);
    setState("ready");
    return r.data.recap?.sera ?? null;
  }, [cycle]);

  useEffect(() => { void load(); }, [load]);
  // A role can start while its holder looks at this page, with the last agreement they align with, and My moon said
  // they held none. It listens from its first read on, so a role that starts while that read is on its way is heard too,
  // and only until it holds one: after that a second read would drop goals typed and not saved.
  const off = state === "off";
  useEffect(() => (off ? undefined : onProfileRefresh(() => void (holdsOne.current || load()))), [off, load]);
  useEffect(() => {
    if (state !== "ready") return;
    let live = true;
    void api.fetchVillageRoles().then((r) => live && setVillageRoles(r));
    return () => { live = false; };
  }, [state]);

  if (state === "off") return null;
  if (state === "loading" || !data) {
    return state === "failed" ? <p className={ERROR}>{error}</p> : <p className={MUTED}>{MW.myMoon.loading}</p>;
  }
  return <MyMoonView key={data.moon.cycleId} data={data} villageRoles={villageRoles} onCycle={setCycle} reload={load} />;
}
