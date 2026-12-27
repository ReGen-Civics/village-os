/**
 * WHAT A PATH ACTUALLY HOLDS, for a member who walks it.
 *
 * ── WHY THIS IS SEPARATE FROM THE LADDER ────────────────────────────────────
 *
 * `PathLadder` draws WHERE somebody stands: four rungs, some lit. It was the
 * whole of what the profile knew, and it left a member able to see that they
 * had reached "venture opened" and unable to see WHICH venture. The rows were
 * on the server the entire time; `laddersFor` narrows them to the two dated
 * fields a rung needs and drops the name, the summary, the link, the detail.
 *
 * So this reads the same rows for what they SAY. Both projections come off one
 * fetch and one set of queries, which is why the second half cost no round
 * trip: see the `paths` key in `server/routes/pathLadders.ts`.
 *
 * ── AN EMPTY PATH SAYS WHAT WOULD FILL IT ───────────────────────────────────
 *
 * A member who claims a path on Monday has nothing on it until somebody
 * records something. An empty box there reads as broken, and hiding the
 * section reads as the claim not having worked. Each one names the act that
 * would put a first row in it, which is the same posture the record band takes
 * while it is empty.
 *
 * ── NO DATE ARITHMETIC HAPPENS HERE ─────────────────────────────────────────
 *
 * Every instant arrives as a village moon, already resolved against the
 * village's own first moon, and `villageMoonLabel` is the one producer of the
 * words. `live` and `listed` arrive as booleans for the same reason: a client
 * that compares dates is a second opinion about when something ended. A role
 * arrives with its own days instead, civil and in village time, because the
 * moon it began in says two weeks it was not held.
 */
import { ExternalLink } from "lucide-react";
import { PATH_LADDERS, type PathParticulars } from "@shared/pathLadders";
import { villageMoonLabel } from "@shared/villageMoon";
import type { VillageMoon } from "@shared/villageMoon";
import { civilDayWords } from "@shared/civilDay";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { isRenewal } from "@shared/seatEndings";

const FACT_WORDS = {
  live: msg({ message: "Live", context: "profile path facts, a fact or role that is still in force" }),
  ended: msg({ message: "Ended", context: "profile path facts, a fact or role that ended" }),
  closed: msg({ message: "Closed", context: "profile path facts, a venture that closed" }),
  recorded: msg({ message: "Recorded", context: "profile path facts, the moon a fact was recorded" }),
  opened: msg({ message: "Opened", context: "profile path facts, the moon a venture opened" }),
  listed: msg({ message: "Listed for the village", context: "profile path facts, the moon a venture was listed" }),
  asked: msg({ message: "Asked", context: "profile path facts, the moon a stay was asked for" }),
  seated: msg({ message: "Seated", context: "profile path facts, the moon a role was taken up" }),
};

/**
 * A stored slug as a person would read it: "tiny-home" becomes "Tiny home".
 *
 * DERIVED, never a table. The home types are a varchar and not an enum exactly
 * so a village can add a fifth without a table rebuild, so any hand-kept map
 * here would go blank on the first village that used that freedom. This is
 * ugly for a slug nobody thought about and correct for every one of them.
 */
function humanize(slug: string): string {
  const words = slug.replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : slug;
}

/** A moon, or nothing at all. Never a guess and never an empty bracket. */
function Moon({ moon, prefix }: { moon: VillageMoon | null; prefix: MessageDescriptor }) {
  const { i18n } = useLingui();
  const label = villageMoonLabel(moon);
  if (!label) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {i18n._(prefix)} {label}
    </p>
  );
}

/** Live or ended, in the one place both branches can be read together. */
function Standing({ live, word }: { live: boolean; word: MessageDescriptor }) {
  const { i18n } = useLingui();
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
        live ? "bg-open/15 text-open" : "bg-muted text-muted-foreground"
      }`}
    >
      {i18n._(live ? FACT_WORDS.live : word)}
    </span>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <li className="rounded-xl border border-border px-4 py-3">{children}</li>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/**
 * The four bodies. Split out so each path's shape can be read on its own: an
 * investor's facts and a resident's reservations have nothing structural in
 * common, and one generic renderer over both would have to invent a shape
 * neither of them has.
 */
function InvestorFacts({ facts }: { facts: NonNullable<PathParticulars["investor"]>["facts"] }) {
  if (facts.length === 0) return <Empty><Trans context="PathFacts, Empty">Nothing recorded yet. Facts appear here as the village records them.</Trans></Empty>;
  // The words for each fact key already exist: the investor ladder in
  // `shared/pathLadders.ts` names all four, and its rung ids match
  // `INVESTOR_FACTS` exactly, held there by a test. A second table here would
  // be one more hand-kept map to drift.
  const nameOf = (key: string) =>
    PATH_LADDERS.investor.rungs.find((r) => r.id === key)?.name ?? key;
  return (
    <ul className="space-y-2">
      {facts.map((f) => (
        <Card key={f.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-medium text-card-foreground">{nameOf(f.fact)}</span>
            <Standing live={f.live} word={FACT_WORDS.ended} />
          </div>
          {f.detail ? <p className="mt-1 text-sm text-muted-foreground">{f.detail}</p> : null}
          <Moon moon={f.startedMoon} prefix={FACT_WORDS.recorded} />
          {f.live ? null : <Moon moon={f.endedMoon} prefix={FACT_WORDS.ended} />}
          {f.endedReason ? <p className="text-xs text-muted-foreground">{f.endedReason}</p> : null}
        </Card>
      ))}
    </ul>
  );
}

function Ventures({ ventures }: { ventures: NonNullable<PathParticulars["prosperity-creator"]>["ventures"] }) {
  if (ventures.length === 0) return <Empty><Trans context="PathFacts, Empty">No ventures open yet. The first one you open appears here.</Trans></Empty>;
  return (
    <ul className="space-y-2">
      {ventures.map((v) => (
        <Card key={v.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-medium text-card-foreground">{v.name}</span>
            <Standing live={v.live} word={FACT_WORDS.closed} />
          </div>
          {v.kind ? <p className="mt-0.5 text-xs uppercase tracking-wide text-muted-foreground">{v.kind}</p> : null}
          {v.summary ? <p className="mt-1 text-sm text-muted-foreground">{v.summary}</p> : null}
          <Moon moon={v.openedMoon} prefix={FACT_WORDS.opened} />
          {v.listed ? <Moon moon={v.listedMoon} prefix={FACT_WORDS.listed} /> : null}
          {v.live ? null : <Moon moon={v.closedMoon} prefix={FACT_WORDS.closed} />}
          {v.closedReason ? <p className="text-xs text-muted-foreground">{v.closedReason}</p> : null}
          {v.link ? (
            <a
              href={v.link}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-foreground underline underline-offset-2"
            >
              <Trans context="PathFacts, a">Visit
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></Trans>
            </a>
          ) : null}
        </Card>
      ))}
    </ul>
  );
}

function Reservations({ reservations }: { reservations: NonNullable<PathParticulars["resident"]>["reservations"] }) {
  if (reservations.length === 0) return <Empty><Trans context="PathFacts, Empty">Nothing reserved yet. A reservation you make appears here.</Trans></Empty>;
  return (
    <ul className="space-y-2">
      {reservations.map((r) => (
        <Card key={r.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-medium text-card-foreground">{humanize(r.homeType)}</span>
            {/* `standing`, never `status`. The stored word is the founders'
                pipeline, and "new" on your own profile reads as a label on
                you. The server resolves it against the union it owns. */}
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {r.standing}
            </span>
          </div>
          {r.structureKey ? (
            <p className="mt-0.5 text-sm text-muted-foreground"><Trans context="PathFacts, p">On the map as {r.structureKey}</Trans></p>
          ) : null}
          {/* "Asked", not "Reserved". The moon is `created_at`, the day they
              made the request, and a request sitting at "new" is not a
              reservation. Dating it "Reserved" told somebody they had a home
              held for them when nobody had answered them yet. */}
          <Moon moon={r.madeMoon} prefix={FACT_WORDS.asked} />
        </Card>
      ))}
    </ul>
  );
}

type Seat = NonNullable<PathParticulars["steward"]>["seats"][number];

/** The days a role was held: since when, and until when its term runs. An older server sends no days, and the moon stands in. */
function HeldDays({ seat }: { seat: Seat }) {
  const { t, i18n } = useLingui();
  if (!seat.startedOn) {
    return (
      <>
        <Moon moon={seat.startedMoon} prefix={FACT_WORDS.seated} />
        {seat.live ? null : <Moon moon={seat.endedMoon} prefix={FACT_WORDS.ended} />}
      </>
    );
  }
  const from = civilDayWords(seat.startedOn, i18n.locale);
  const last = seat.live ? seat.endsOn : seat.endedOn;
  const until = last ? civilDayWords(last, i18n.locale) : null;
  return (
    <p className="text-xs text-muted-foreground" data-seat-days="">
      {!until
        ? t({ message: `Held since ${from}`, context: "profile path facts, the day a role was taken up" })
        : seat.live
          ? t({ message: `Held since ${from}, until ${until}`, context: "profile path facts, the day a role was taken up and the day its term ends" })
          : t({ message: `Held from ${from} to ${until}`, context: "profile path facts, the first and last day of a role no longer held" })}
    </p>
  );
}

function Seats({ seats }: { seats: NonNullable<PathParticulars["steward"]>["seats"] }) {
  const { t } = useLingui();
  /** Why it ended, as the record says it: a renewal in words, with the role's name where the record keeps an application's id. */
  const endedBecause = (reason: string, role: string) =>
    isRenewal(reason) ? t({ message: `Renewed on new terms for ${role}.`, context: "a role's record: one term ended because the next began" }) : reason;
  if (seats.length === 0) return <Empty><Trans context="PathFacts, Empty">No roles held yet. A role the village gives you appears here.</Trans></Empty>;
  return (
    <ul className="space-y-2">
      {seats.map((s) => (
        <Card key={s.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-medium text-card-foreground">{s.roleName}</span>
            {/* "Ended", never "Stepped down". `ended_at` says a seating stopped
                and says nothing about who decided: a member the village
                unseated would have read their own profile telling them they
                stepped down. `endedReason` below carries the truth when
                somebody recorded one. */}
            <Standing live={s.live} word={FACT_WORDS.ended} />
          </div>
          {s.representsCircle ? (
            <p className="mt-0.5 text-sm text-muted-foreground"><Trans context="PathFacts, p">Speaks for a circle.</Trans></p>
          ) : null}
          <HeldDays seat={s} />
          {s.endedReason ? <p className="text-xs text-muted-foreground">{endedBecause(s.endedReason, s.roleName)}</p> : null}
        </Card>
      ))}
    </ul>
  );
}

/**
 * One path's particulars, or nothing.
 *
 * Nothing is the right answer in two different cases and they must not be
 * confused: the payload has not arrived (`particulars` is null), and this
 * member does not walk this path (the key is absent). Both draw nothing. A key
 * that IS present with an empty list is the third case, and that one draws the
 * section with its own sentence about what would fill it.
 */
export default function PathFacts({
  pathId,
  title,
  particulars,
  unavailable = false,
}: {
  pathId: string;
  /** The village's own label for this path, from the offer. */
  title: string;
  particulars: PathParticulars | null;
  /** The read came back unusable. Different from "not back yet". */
  unavailable?: boolean;
}) {
  /*
   * A READ THAT FAILED IS NOT AN EMPTY PATH. Claiming a path replaces its
   * quiet line with this section on the same render, so drawing nothing on a
   * refusal left a member who had just acted looking at the space where the
   * thing they claimed used to be, with nothing ever arriving. Saying so is
   * short, honest, and ends.
   */
  if (!particulars) {
    if (!unavailable) return null;
    return (
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <h2 className="font-display text-2xl font-bold text-card-foreground">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          <Trans context="PathFacts, p">This did not load just now. Reload the page to try again.
        </Trans></p>
      </section>
    );
  }

  let body: React.ReactNode = null;
  if (pathId === "investor" && particulars.investor) {
    body = <InvestorFacts facts={particulars.investor.facts} />;
  } else if (pathId === "prosperity-creator" && particulars["prosperity-creator"]) {
    body = <Ventures ventures={particulars["prosperity-creator"].ventures} />;
  } else if (pathId === "resident" && particulars.resident) {
    body = <Reservations reservations={particulars.resident.reservations} />;
  } else if (pathId === "steward" && particulars.steward) {
    body = <Seats seats={particulars.steward.seats} />;
  }
  if (!body) return null;

  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
      <h2 className="font-display text-2xl font-bold text-card-foreground">{title}</h2>
      <div className="mt-4">{body}</div>
    </section>
  );
}
