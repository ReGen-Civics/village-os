/**
 * The onboarding path on the profile, in the phases the village named.
 *
 * Opens when a holder is seated; the profile loads it lazily and it renders
 * nothing for anybody with no path to show. Items are ticked by whoever owns
 * them (the holder, the buddy, or the holder of the owning role); a check-in at
 * a check-in, where the village has set any, is filed by the holder and read by the holder, the buddy and
 * the onboarding role (server/lib/onboarding.ts decides, this only draws).
 *
 * Its own file because Profile.tsx sits under the file-lines ratchet.
 */
import { displayLocale } from "@/lib/displayLocale";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { gameFetch } from "@/lib/gameApi";
import { announceProfileChange } from "@/lib/profileRefresh";
import { useProfileRead } from "@/lib/useProfileRead";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  CARD,
  EYEBROW,
  FIELD as FIELD_LOOK,
  H2,
  HINT,
  LABEL,
  LINK,
  TILE,
} from "@/components/journey/look";
import { readLink, type CheckinAnswers, type PathItemState } from "@shared/onboardingPath";
import FirstFourteenDays, { StepLink } from "@/components/today/FirstFourteenDays";
import { showsStrip, splitSteps } from "@/components/today/fourteenDays";
import { useOnboardingPathWords } from "@/components/profile/onboardingPathWords";
import GrowingTextField from "@/components/form/GrowingTextField";

/** "2026-11-24" as "24 November". A date that does not read as one comes back as it was. */
export function humanDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(displayLocale("en-GB"), { day: "numeric", month: "long", timeZone: "UTC" });
}

export const ONBOARDING_WORDS = {
  heading: (role: string) => role,
  line: (day: number, due: string) =>
    `Day ${day}. The steps are due by ${due}.`, // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  days: (a: number, b: number) => (a === b ? `Day ${a}` : `Days ${a} to ${b}`), // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  holderOf: (role: string) => `A new holder in ${role}`, // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  buddy: (name: string) => `Your buddy is ${name}.`, // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  noBuddy: "No buddy is named yet. Ask the one who adopted you.", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  open: (n: number) => (n === 1 ? "1 step open" : `${n} steps open`), // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  allDone: "Every step is done.", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  tick: "Mark done", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  doneWhen: "Done when:", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  version: (v: string) => `Version: ${v}`, // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  readVersion: (v: string) => `You read version ${v}.`, // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  due: (d: number) => `by day ${d}`,
  withOwner: (name: string) => `With ${name}.`, // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  later: "After the first fourteen days", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  checkins: "Check-ins",
  checkinOpen: (d: number) => `File your day ${d} check-in`, // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  filed: (d: number) => `Day ${d} filed`, // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  clarity: "How clear is your role? (1 to 5)", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  overall: "How is it going overall? (1 to 5)", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  connection: "Who have you worked with? Who do you still want to meet?", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  culture: "What has surprised you about how we work together?", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  basics: "Do you have the access and tools you need? What is missing?", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  load: "How stretched or steady do we feel against the commitment we agreed?", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  oneThing: "One thing that would help most next moon", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  file: "File check-in", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  failed: "The onboarding path did not load.", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
  retry: "Retry", // i18n-ok: English source table, drawn through the mirror in onboardingPathWords.ts
} as const;

interface Served {
  id: string;
  roleName: string;
  title: string;
  openedOn: string;
  dueOn: string;
  day: number;
  buddyName: string;
  mine: boolean;
  /** `ownerName`: who a step waits on (server/lib/onboarding.ts); absent on an older server. */
  items: Array<PathItemState & { mayTick: boolean; ownerName?: string }>;
  openCount: number;
  checkinsDue: number[];
  checkins: Array<{
    day: number;
    answers: CheckinAnswers | null;
    filedAt: string;
  }> | null;
  mayFile: boolean;
}

const FIELD = `${FIELD_LOOK} mt-1 min-h-11`;

/** A step's link, read again here so only an https address ever becomes an href. */
const linkOf = (it: Pick<PathItemState, "link">) => readLink(it.link);

/** A step's version line: what the holder read once it is done (frozen at the tick), the current version until then. */
export const versionLine = (PW: { version: (v: string) => string; readVersion: (v: string) => string }, it: Pick<PathItemState, "version" | "doneAt" | "doneVersion">): string =>
  it.doneAt ? (it.doneVersion ? PW.readVersion(it.doneVersion) : "") : it.version ? PW.version(it.version) : "";

function CheckinForm({
  pathId,
  day,
  onFiled,
}: {
  pathId: string;
  day: number;
  onFiled: (paths: Served[]) => void;
}) {
  const PW = useOnboardingPathWords();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const body = Object.fromEntries(
      [
        "clarity",
        "overall",
        "connection",
        "culture",
        "basics",
        "load",
        "oneThing",
      ].map(k => [k, String(f.get(k) ?? "")])
    );
    const res = await gameFetch(
      `/api/onboarding/paths/${encodeURIComponent(pathId)}/checkins/${day}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );
    const out = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok && Array.isArray(out.paths)) onFiled(out.paths);
    else
      setError(
        typeof out.error === "string" ? out.error : PW.failed
      );
  }
  return (
    <form onSubmit={submit} className={`${TILE} mt-3 max-w-xl space-y-3`}>
      <p className={H2}>{PW.checkinOpen(day)}</p>
      {(["clarity", "overall"] as const).map(k => (
        <label key={k} className={`block ${LABEL}`}>
          {PW[k]}
          <select name={k} required defaultValue="" className={FIELD}>
            <option value="" disabled />
            {[1, 2, 3, 4, 5].map(n => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      ))}
      {(["connection", "culture", "basics", "load", "oneThing"] as const).map(
        k => (
          <label key={k} className={`block ${LABEL}`}>
            {PW[k]}
            <GrowingTextField name={k} rows={2} maxLength={1000} className={FIELD} />
          </label>
        )
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={BTN_PRIMARY}>
        {PW.file}
      </button>
    </form>
  );
}

/** The steps grouped by phase, in the order the path holds them. */
export function phasesOf<
  T extends { phase: string; phaseFrom: number; phaseTo: number },
>(
  items: readonly T[]
): Array<{ name: string; from: number; to: number; items: T[] }> {
  const out: Array<{ name: string; from: number; to: number; items: T[] }> = [];
  for (const it of items) {
    const at = out.find(g => g.name === it.phase);
    if (at) at.items.push(it);
    else
      out.push({
        name: it.phase,
        from: it.phaseFrom,
        to: it.phaseTo,
        items: [it],
      });
  }
  return out;
}

function PathCard({
  p,
  onPaths,
}: {
  p: Served;
  onPaths: (paths: Served[]) => void;
}) {
  const PW = useOnboardingPathWords();
  const [error, setError] = useState<string | null>(null);
  async function tick(key: string) {
    setError(null);
    const res = await gameFetch(
      `/api/onboarding/paths/${encodeURIComponent(p.id)}/items/${encodeURIComponent(key)}/done`,
      { method: "POST" }
    );
    const out = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(out.paths)) {
      onPaths(out.paths);
      // The step just done is the one the path card and the strip name as next: they move on with it.
      announceProfileChange();
    } else
      setError(
        typeof out.error === "string" ? out.error : PW.failed
      );
  }
  // Someone newly seated reads their first fourteen days as a strip of days;
  // the list below keeps only what comes after them (Phase B, decision 1).
  const strip = showsStrip(p);
  const listed = strip ? splitSteps(p.items).later : p.items;
  return (
    <section aria-labelledby={`onb-${p.id}`} className={CARD} data-onboarding-path="">
      <p className={EYEBROW}>{p.title}</p>
      <h2 id={`onb-${p.id}`} className={`${H2} mt-1`}>
        {p.mine
          ? PW.heading(p.roleName)
          : PW.holderOf(p.roleName)}
      </h2>
      {/* The strip says the day and each step's date itself. */}
      {!strip && (
        <p className="mt-2 text-foreground">
          {PW.line(p.day, humanDate(p.dueOn))}
        </p>
      )}
      <p className="mt-1 text-foreground">
        {p.buddyName
          ? PW.buddy(p.buddyName)
          : PW.noBuddy}
      </p>
      <p className={`${HINT} mt-1`}>
        {p.openCount > 0
          ? PW.open(p.openCount)
          : PW.allDone}
      </p>
      {strip && (
        <div className="mt-5">
          <FirstFourteenDays path={p} onTick={(key) => void tick(key)} linkOf={linkOf} />
        </div>
      )}
      {strip && listed.length > 0 && (
        <p className={`${EYEBROW} mt-6`}>{PW.later}</p>
      )}
      {phasesOf(listed).map(ph => (
        <div key={ph.name} className="mt-4">
          <h3 className="font-display text-lg font-bold text-card-foreground">
            {ph.name}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              ({PW.days(ph.from, ph.to)})
            </span>
          </h3>
          <ul className="mt-2 space-y-2">
            {ph.items.map(it => (
              <li
                key={it.key}
                className={`${TILE} flex flex-wrap items-center justify-between gap-2 py-3`}
              >
                <span
                  className={`flex items-start gap-3 ${it.doneAt ? "text-muted-foreground" : "font-medium text-card-foreground"}`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-notice ${it.doneAt ? "bg-notice text-background" : ""}`}
                  >
                    {it.doneAt && <Check className="size-3.5" />}
                  </span>
                  <span>
                    {it.title}
                    <span className="block text-sm font-normal text-muted-foreground">
                      {it.ownerName ? `${PW.withOwner(it.ownerName)} ` : ""}
                      {PW.doneWhen} {it.doneWhen} (
                      {PW.due(it.dueDay)})
                    </span>
                    {versionLine(PW, it) && (
                      <span className="block text-sm font-normal text-muted-foreground" data-step-version="">
                        {versionLine(PW, it)}
                      </span>
                    )}
                  </span>
                </span>
                {linkOf(it) && (
                  // A page of this site opens in place; an https address opens in a
                  // new tab with noopener and noreferrer (StepLink).
                  <StepLink link={linkOf(it)!} />
                )}
                {!it.doneAt && it.mayTick && (
                  <button
                    type="button"
                    onClick={() => void tick(it.key)}
                    className={BTN_SECONDARY}
                  >
                    {PW.tick}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {p.checkins && (p.checkins.length > 0 || p.checkinsDue.length > 0) && (
        <div className="mt-4">
          <h3 className="font-display text-lg font-bold text-card-foreground">
            {PW.checkins}
          </h3>
          <ul className="mt-1 text-sm text-foreground">
            {p.checkins.map(c => (
              <li key={c.day}>
                {PW.filed(c.day)}
                {c.answers
                  ? ` (${c.answers.clarity} and ${c.answers.overall} of 5)`
                  : ""}
              </li>
            ))}
          </ul>
          {p.mayFile &&
            p.checkinsDue.map(d => (
              <CheckinForm key={d} pathId={p.id} day={d} onFiled={onPaths} />
            ))}
        </div>
      )}
    </section>
  );
}

/** The day the reader's own path is on, or null when they have none. */
export function ownDay(paths: readonly Pick<Served, "mine" | "day">[]): number | null {
  const mine = paths.filter((p) => p.mine);
  return mine.length ? Math.min(...mine.map((p) => p.day)) : null;
}

/** `onBuddy` hands the page the line that names their buddy, for the Roles tab: the first person to ask in these days. */
export default function OnboardingPath({ onDay, onBuddy }: { onDay?: (day: number | null) => void; onBuddy?: (line: string) => void } = {}) {
  const PW = useOnboardingPathWords();
  const [paths, setPaths] = useState<Served[] | null>(null);
  const [failed, setFailed] = useState(false);
  const inHand = useRef(false);
  const load = useCallback((current: () => boolean) => {
    setFailed(false);
    const refused = () => {
      // A second read that fails leaves the days standing: they are still true.
      if (!current() || inHand.current) return;
      setFailed(true);
      onDay?.(null);
    };
    void gameFetch("/api/onboarding/me")
      .then(async res => {
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(out.paths)) return refused();
        if (!current()) return;
        inHand.current = true;
        setPaths(out.paths);
        onDay?.(ownDay(out.paths));
      })
      .catch(refused);
  }, [onDay]);
  const readAgain = useProfileRead(load);
  const buddy = paths?.find((p) => p.mine && p.buddyName)?.buddyName;
  const buddyLine = buddy ? PW.buddy(buddy) : "";
  useEffect(() => onBuddy?.(buddyLine), [onBuddy, buddyLine]);

  if (failed) {
    return (
      <p role="status" className="text-foreground">
        {PW.failed}{" "}
        <button type="button" onClick={readAgain} className={`${LINK} min-h-11`}>
          {PW.retry}
        </button>
      </p>
    );
  }
  if (!paths || paths.length === 0) return null;
  return (
    <div id="onboarding" className="scroll-mt-28 flex flex-col gap-6">
      {paths.map(p => (
        <PathCard key={p.id} p={p} onPaths={setPaths} />
      ))}
    </div>
  );
}
