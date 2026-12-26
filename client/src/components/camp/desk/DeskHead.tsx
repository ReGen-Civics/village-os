/** The desk's first screen: who is around the fire, and which three days most people can make. */
import { useId } from "react";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { bestRuns, type DeskView } from "@shared/camp";
import { CARD, HINT, LABEL } from "@/components/journey/look";
import { runName, shortWeekday, weekday } from "../campDates";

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
  const back = Math.ceil(n / 2);
  /** Half of them behind the fire and half before it, evenly from side to side, a little larger the nearer they are. */
  const seat = (i: number) => {
    const kind = kinds[i];
    const [at, of, side] = i < back ? [i, back, -72] : [n - 1 - i, n - back, 72];
    const u = ((at + 0.5) / of) * 2 - 1;
    const y = 150 + side * Math.sqrt(1 - u * u);
    const look = kind ? { fill: FILL[kind], stroke: EDGE[kind], strokeWidth: 2.5 } : { fill: "none", stroke: "var(--border)", strokeWidth: 2 };
    return (
      <g key={i} transform={`translate(${260 + 205 * u} ${y}) scale(${(0.56 + y / 411) * Math.min(1, 26 / n)})`} {...look}>
        {kind ? <><path d="M-11 13c0-14 5-18 11-18s11 4 11 18z" /><circle cy="-12" r="7" /></> : <ellipse cy="6" rx="10" ry="4.5" />}
      </g>
    );
  };
  const seats = Array.from({ length: n }, (_, i) => i);
  return (
    <svg viewBox="0 0 520 260" className="h-auto w-full" role="img" aria-label={t({ message: `Around the campfire: ${coming} coming, ${waiting} invited, ${toInvite} to invite`, context: "camp desk" })}>
      <defs>
        <radialGradient id={glow}>
          <stop stopColor={FIRE} stopOpacity=".5" />
          <stop offset="1" stopColor={FIRE} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="260" cy="150" rx="238" ry="96" fill="var(--muted)" />
      {seats.slice(0, back).map(seat)}
      <ellipse cx="260" cy="152" rx="120" ry="54" fill={`url(#${glow})`} />
      <g stroke="var(--muted-foreground)" strokeWidth="7" strokeLinecap="round"><path d="M236 166l48-10M236 156l48 10" /></g>
      <path d="M260 96c5 20 22 26 20 45-1 12-10 19-20 19s-19-7-20-19c-1-13 8-16 11-26 3 4 5 7 6 10 3-9 4-18 3-29z" fill={FIRE} />
      <path d="M261 126c3 9 10 12 9 21-1 7-5 10-10 10s-10-4-10-10c0-6 4-8 5-12 2 2 3 3 4 5 1-4 2-9 2-14z" fill="var(--card)" />
      {seats.slice(back).map(seat)}
    </svg>
  );
}

export default function DeskHead({ view }: { view: DeskView }) {
  const { t } = useLingui();
  const { totals, runs, perDay } = view;
  const best = bestRuns(runs);
  const chosen = runs.find((r) => r.from === view.coreFrom);
  const top = Math.max(1, ...runs.map((r) => r.count));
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
            t({ message: `The core days are ${runName(chosen, weekday)}`, context: "camp desk" })
          ) : best.length === 1 ? (
            t({ message: `Best core days so far: ${runName(best[0], weekday)}`, context: "camp desk" })
          ) : best.length > 1 ? (
            t({ message: `Tied so far: ${best.map((r) => runName(r, shortWeekday)).join(", ")}`, context: "camp desk" })
          ) : (
            t({ message: "Which three days can most people make?", context: "camp desk" })
          )}
        </h2>
        <ul className="mt-4 grid gap-2">
          {runs.map((r) => {
            const lit = chosen ? chosen === r : best.includes(r);
            return (
              <li key={r.from} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3">
                <span className={lit ? LABEL : HINT}>{runName(r, shortWeekday)}</span>
                <span className="flex items-center gap-3">
                  <span aria-hidden="true" className="h-3 flex-1 overflow-hidden rounded-full bg-muted"><span className={`block h-full rounded-full ${lit ? "bg-open" : "bg-border"}`} style={{ width: `${(r.count / top) * 100}%` }} /></span>
                  <span className="w-8 text-right font-semibold tabular-nums text-foreground">{r.count}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <p className={`${HINT} mt-2`}>{t({ message: "People who can come for all three days.", context: "camp desk" })}</p>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-foreground">{view.days.map((d) => <span key={d}>{shortWeekday(d)} <strong className="tabular-nums">{perDay[d]}</strong></span>)}</p>
        <p className={`${HINT} mt-2`}>
          {open ? t({ message: plural(open, { one: "# still to answer.", other: "# still to answer." }), context: "camp desk" }) : t({ message: "Everyone has answered.", context: "camp desk" })}
          {totals.daysOpen ? ` ${t({ message: plural(totals.daysOpen, { one: "# coming with days to confirm.", other: "# coming with days to confirm." }), context: "camp desk" })}` : ""}
        </p>
      </div>
    </section>
  );
}
