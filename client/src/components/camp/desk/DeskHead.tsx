/** The desk's first screen: who is around the fire, and which three days most people can make. */
import { useId } from "react";
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { bestRuns, comingOf, perDay, runsOf, totalsOf, type DeskView } from "@shared/camp";
import { CARD, HINT, LABEL } from "@/components/journey/look";
import { shortWeekday, weekday } from "../campDates";

type Kind = "coming" | "waiting" | "invite";
/** Coming is living green, invited is the warm gold of the fire, and somebody still to invite is an outline. */
const FIRE = "var(--pal-day-rule)";
const FILL: Record<Kind, string> = { coming: "var(--sheet-open)", waiting: FIRE, invite: "none" };
const EDGE: Record<Kind, string> = { coming: "none", waiting: "none", invite: "var(--border)" };

/** People around a campfire, one figure each: coming, invited, still to invite. A seat with nobody in it is a log. */
export function Campfire({ coming, waiting, toInvite }: { coming: number; waiting: number; toInvite: number }) {
  const { t } = useLingui();
  const glow = useId();
  const kinds: Kind[] = [...Array<Kind>(coming).fill("coming"), ...Array<Kind>(waiting).fill("waiting"), ...Array<Kind>(toInvite).fill("invite")];
  const n = Math.max(kinds.length, 12);
  // Evenly by distance along the ellipse, so nobody at the sides stands on a neighbour.
  const at = (a: number) => [260 + 205 * Math.cos(a), 150 + 72 * Math.sin(a)] as const;
  const steps = 720;
  const len = [0];
  for (let i = 1; i <= steps; i++) {
    const a = at(((i - 1) / steps) * 2 * Math.PI - Math.PI / 2);
    const b = at((i / steps) * 2 * Math.PI - Math.PI / 2);
    len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const seats = Array.from({ length: n }, (_, i) => {
    const k = len.findIndex((l) => l >= ((i + 0.5) / n) * len[steps]);
    const [x, y] = at((k / steps) * 2 * Math.PI - Math.PI / 2);
    return { x, y, kind: kinds[i] as Kind | undefined, size: (0.75 + (0.35 * (y - 78)) / 144) * Math.min(1, 26 / n) };
  }).sort((a, b) => a.y - b.y);
  const seat = (s: (typeof seats)[number], i: number) => (
    <g key={i} transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) scale(${s.size.toFixed(2)})`}>
      {s.kind ? (
        <>
          <path d="M-11 13c0-14 5-18 11-18s11 4 11 18z" fill={FILL[s.kind]} stroke={EDGE[s.kind]} strokeWidth="2.5" />
          <circle cy="-12" r="7" fill={FILL[s.kind]} stroke={EDGE[s.kind]} strokeWidth="2.5" />
        </>
      ) : (
        <ellipse cy="6" rx="10" ry="4.5" fill="none" stroke="var(--border)" strokeWidth="2" />
      )}
    </g>
  );
  return (
    <svg viewBox="0 0 520 260" className="h-auto w-full" role="img" aria-label={t({ message: `Around the campfire: ${coming} coming, ${waiting} invited, ${toInvite} to invite`, context: "camp desk" })}>
      <defs>
        <radialGradient id={glow}>
          <stop stopColor={FIRE} stopOpacity=".5" />
          <stop offset="1" stopColor={FIRE} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="260" cy="150" rx="238" ry="96" fill="var(--muted)" />
      {seats.filter((s) => s.y < 150).map(seat)}
      <ellipse cx="260" cy="152" rx="120" ry="54" fill={`url(#${glow})`} />
      <g stroke="var(--muted-foreground)" strokeWidth="7" strokeLinecap="round"><path d="M236 166l48-10M236 156l48 10" /></g>
      <path d="M260 96c5 20 22 26 20 45-1 12-10 19-20 19s-19-7-20-19c-1-13 8-16 11-26 3 4 5 7 6 10 3-9 4-18 3-29z" fill={FIRE} />
      <path d="M261 126c3 9 10 12 9 21-1 7-5 10-10 10s-10-4-10-10c0-6 4-8 5-12 2 2 3 3 4 5 1-4 2-9 2-14z" fill="var(--card)" />
      {seats.filter((s) => s.y >= 150).map(seat)}
    </svg>
  );
}

export default function DeskHead({ view }: { view: DeskView }) {
  const { t } = useLingui();
  const totals = totalsOf(view.people);
  const coming = comingOf(view.people);
  const runs = runsOf(view.days, coming);
  const best = bestRuns(runs);
  const each = perDay(view.days, coming);
  const chosen = runs.find((r) => r.from === view.coreFrom);
  const top = Math.max(1, ...runs.map((r) => r.count));
  const between = (r: { days: string[] }, name: (d: string) => string) => {
    const a = name(r.days[0]);
    const b = name(r.days[r.days.length - 1]);
    return t({ message: `${a} to ${b}`, context: "camp desk, three days in a row" });
  };
  const open = totals.waiting + totals.toInvite;
  const tiles: { n: number; label: string; kind?: Kind }[] = [
    { n: totals.total, label: t({ message: "in total", context: "camp desk, people in total" }) },
    { n: totals.coming, label: t({ message: "coming", context: "camp desk, people who said yes" }), kind: "coming" },
    { n: totals.waiting, label: t({ message: "invited, waiting", context: "camp desk, people who have not answered" }), kind: "waiting" },
    { n: totals.toInvite, label: t({ message: "to invite", context: "camp desk, people with a yes and no invite yet" }), kind: "invite" },
  ];
  return (
    <section className={`${CARD} grid gap-6 lg:grid-cols-2 lg:items-center`} aria-label={t({ message: "Who is coming", context: "camp desk" })}>
      <div>
        <Campfire coming={totals.coming} waiting={totals.waiting} toInvite={totals.toInvite} />
        <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {tiles.map((x) => (
            <li key={x.label}>
              <span className="flex items-center gap-2 font-display text-3xl tabular-nums text-foreground">
                {x.kind ? <svg aria-hidden="true" viewBox="0 0 14 14" className="size-3.5"><circle cx="7" cy="7" r="5.5" fill={FILL[x.kind]} stroke={EDGE[x.kind]} strokeWidth="2.5" /></svg> : null}
                {x.n}
              </span>
              <span className={HINT}>{x.label}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h2 className="font-display text-2xl leading-snug text-card-foreground">
          {chosen ? (
            <Trans context="camp desk">The core days are {between(chosen, weekday)}</Trans>
          ) : best.length === 1 ? (
            <Trans context="camp desk">Best core days so far: {between(best[0], weekday)}</Trans>
          ) : best.length > 1 ? (
            <Trans context="camp desk">Tied so far: {best.map((r) => between(r, shortWeekday)).join(", ")}</Trans>
          ) : (
            <Trans context="camp desk">Which three days can most people make?</Trans>
          )}
        </h2>
        <ul className="mt-4 grid gap-2">
          {runs.map((r) => {
            const lit = chosen ? chosen === r : best.includes(r);
            return (
              <li key={r.from} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3">
                <span className={lit ? LABEL : HINT}>{between(r, shortWeekday)}</span>
                <span aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-muted"><span className={`block h-full rounded-full ${lit ? "bg-open" : "bg-border"}`} style={{ width: `${(r.count / top) * 100}%` }} /></span>
                <span className="text-right font-semibold tabular-nums text-foreground">{r.count}</span>
              </li>
            );
          })}
        </ul>
        <p className={`${HINT} mt-2`}><Trans context="camp desk">People who can come for all three days.</Trans></p>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-foreground">{view.days.map((d) => <span key={d}>{shortWeekday(d)} <strong className="tabular-nums">{each[d]}</strong></span>)}</p>
        <p className={`${HINT} mt-2`}>
          {open ? t({ message: plural(open, { one: "# still to answer.", other: "# still to answer." }), context: "camp desk" }) : <Trans context="camp desk">Everyone has answered.</Trans>}
          {totals.daysOpen ? ` ${t({ message: plural(totals.daysOpen, { one: "# coming with days to confirm.", other: "# coming with days to confirm." }), context: "camp desk" })}` : ""}
        </p>
      </div>
    </section>
  );
}
