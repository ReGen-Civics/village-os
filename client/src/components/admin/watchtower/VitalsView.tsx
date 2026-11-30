/**
 * VITALS: every total the garden knows, at a glance, grouped by building (the lead, 29 Nov 2026: "The Suntower has all
 * the counts and is the second place that all totals and information like that is found. Give a number.").
 *
 * Each vital is the kit's tile (kit/KitTile.tsx): its building's small painting, the vital's name, its value and one
 * line, how fresh it is, and the whole tile is the door to the room where you act on it. It draws only what the one
 * vitals read answered (or, for health, the Spring's own verdict): a read that failed says "Not known" with "Try again"
 * beside it, a read refused to this person says "Closed to you". All click and touch; no keyboard shortcut of its own.
 *
 * No "Ask Scarlet" press yet: the guide's dock has no way to be opened with a question from a page (dock/GuideDock.tsx).
 */
import type { ReactNode } from "react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import DecisionsLine from "@/components/reviewInbox/DecisionsLine";
import type { InboxCounts } from "@/components/reviewInbox/useReviewInbox";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { usePlaceNames } from "@/components/admin/garden";
import { amountText, dayText } from "@/components/admin/store/storeWords";
import { useSpringWords } from "@/components/admin/spring/springWords";
import { KitTile, KitTiles, type KitTileState } from "@/components/kit/KitTile";
import type { ClientVital, GardenVitals } from "@/components/admin/vitals/useGardenVitals";
import { GARDEN_SPRITE_HEIGHT, GARDEN_SPRITE_WIDTHS, gardenSpriteUrl, type GardenPlaceKey } from "@shared/gardenArt";
import { VITAL_OF, type CountFact, type MailKind, type ServerVitalId, type VitalId } from "@shared/gardenVitals";
import { AGENT_ACTS_READ_LIMIT, byBuilding, daysUntil, todayHere, type HealthVital } from "./vitals";

/** Open another building's view: inside Admin, through its own back-and-forward handling (the Spring's way). */
export function openAddress(address: string): void {
  window.history.pushState({}, "", address);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

const PAINT_H = 48;

/** What a tile says: its value, an optional line, and an optional meter. */
type Told = { value: ReactNode; line?: ReactNode; meter?: { value: number; max: number } };

export default function VitalsView({ vitals, health, againHealth }: { vitals: GardenVitals; health: HealthVital; againHealth: () => void }) {
  const { t, i18n } = useLingui();
  const names = usePlaceNames();
  const spring = useSpringWords();
  const locale = i18n.locale;

  const notKnown = <Trans context="the Sun Watchtower, a vital whose read failed">Not known</Trans>;
  const notKnownLine = <Trans context="the Sun Watchtower, a vital whose read failed, its line">It could not be read just now.</Trans>;
  const closed = <Trans context="the Sun Watchtower, a vital this person may not read">Closed to you</Trans>;
  const closedLine = <Trans context="the Sun Watchtower, a vital this person may not read, its line">Its building opens it to the people who hold its power.</Trans>;
  const reading = <Trans context="the Sun Watchtower, a vital being read">Reading…</Trans>;
  const againLabel = <Trans context="the Sun Watchtower, read a vital again after its read failed">Try again</Trans>;

  const LABEL: Record<VitalId, string> = {
    "fire.needs": t({ message: "What needs you", context: "the Sun Watchtower, a vital: decisions waiting on you" }),
    "fire.waiting": t({ message: "Waiting at the Fire", context: "the Sun Watchtower, a vital: the Fire's lantern, decisions waiting there" }),
    "hall.waiting": t({ message: "Waiting in the Hall", context: "the Sun Watchtower, a vital: the Hall's lantern, decisions waiting there" }),
    "gate.applicants": t({ message: "Everyone applying", context: "the Sun Watchtower, a vital: every application in the process, the Gate board's total" }),
    "gate.yourMove": t({ message: "Applications", context: "the Sun Watchtower, a vital: applications waiting on you" }),
    "gate.waiting": t({ message: "Waiting at the Gate", context: "the Sun Watchtower, a vital: the Gate's lantern, decisions waiting there" }),
    "store.purse": t({ message: "Money", context: "the Sun Watchtower, a vital: this moon's purse" }),
    "store.waiting": t({ message: "Waiting in the Store", context: "the Sun Watchtower, a vital: the Store's lantern, decisions waiting there" }),
    "store.owed": t({ message: "Payouts waiting", context: "the Sun Watchtower, a vital: cash the village owes and has not paid" }),
    "store.invoices": t({ message: "Invoices waiting", context: "the Sun Watchtower, a vital: Moon invoices waiting for approval" }),
    "store.outstanding": t({ message: "Outstanding", context: "the Sun Watchtower, a vital: token lines not yet issued" }),
    "store.flow": t({ message: "This moon in and out", context: "the Sun Watchtower, a vital: money in and out this moon" }),
    "store.investors": t({ message: "Investors", context: "the Sun Watchtower, a vital: how many hold a key to the investor page" }),
    "tower.mail": t({ message: "Mail", context: "the Sun Watchtower, a vital: whether the village's mail is live" }),
    "tower.troubles": t({ message: "Mail troubles", context: "the Sun Watchtower, a vital: a broken connection or failed letters waiting on you" }),
    "tower.waiting": t({ message: "Waiting in the Tower", context: "the Sun Watchtower, a vital: the Tower's lantern, decisions waiting there" }),
    "greenhouse.season": t({ message: "The season", context: "the Sun Watchtower, a vital: the season that covers today" }),
    "greenhouse.waiting": t({ message: "Waiting in the Greenhouse", context: "the Sun Watchtower, a vital: the Greenhouse's lantern, decisions waiting there" }),
    "ceiba.road": t({ message: "The road to launch", context: "the Sun Watchtower, a vital: the stones walked" }),
    "spring.health": t({ message: "Health", context: "the Sun Watchtower, a vital: the Spring's verdict" }),
    "nest.agents": t({ message: "Agents", context: "the Sun Watchtower, a vital: what agents did" }),
  };

  /** The value and line for a tile in any state but known. */
  const plain = (state: KitTileState): Told | null =>
    state === "loading" ? { value: reading } : state === "unknown" ? { value: notKnown, line: notKnownLine } : state === "refused" ? { value: closed, line: closedLine } : null;

  /** A lantern's number: decisions waiting here, a floor while a queue of this building did not load. */
  const waitingHere = (f: CountFact): Told => {
    const n = f.count;
    if (f.atLeast && n === 0) return { value: <Trans context="the Sun Watchtower, a lantern: a queue here did not load and none that loaded holds a decision">How many wait here is unknown</Trans>, line: <Trans context="the Sun Watchtower, a lantern: a queue here did not load">A queue here did not load.</Trans> };
    if (f.atLeast) return { value: <Plural context="the Sun Watchtower, a lantern: a floor, a queue here did not load" value={n} one="At least # decision waits here" other="At least # decisions wait here" />, line: <Trans context="the Sun Watchtower, a lantern: a queue here did not load">A queue here did not load.</Trans> };
    if (n === 0) return { value: <Trans context="the Sun Watchtower, a lantern: no decision waits here">Nothing waits here</Trans> };
    return { value: <Plural context="the Sun Watchtower, a lantern: decisions waiting here" value={n} one="# decision waits here" other="# decisions wait here" /> };
  };

  /** Amounts in their currencies, never added: the first written out, the rest counted. */
  const money = (list: ReadonlyArray<{ currency: string; minor: number }>): string => {
    const first = amountText({ kind: "money", minor: list[0]!.minor, currency: list[0]!.currency }, locale);
    const more = list.length - 1;
    return more > 0 ? t({ message: `${first} and ${more} more`, context: "the Sun Watchtower, an amount and how many more currencies" }) : first;
  };

  /** A known server vital, in words. */
  function known(id: ServerVitalId, v: ClientVital<ServerVitalId>): Told {
    if (v.state !== "known") return { value: null };
    switch (id) {
      case "fire.needs": {
        const f = (v as ClientVital<"fire.needs"> & { state: "known" }).fact;
        return { value: <DecisionsLine counts={f as unknown as InboxCounts} /> };
      }
      case "fire.waiting":
      case "hall.waiting":
      case "gate.waiting":
      case "store.waiting":
      case "tower.waiting":
      case "greenhouse.waiting":
        return waitingHere((v as { fact: CountFact }).fact);
      case "gate.applicants": {
        const n = (v as ClientVital<"gate.applicants"> & { state: "known" }).fact.count;
        return n === 0
          ? { value: <Trans context="the Sun Watchtower, everyone applying: none in the process">Nobody is applying now</Trans> }
          : {
              value: <Plural context="the Sun Watchtower, everyone applying: the Gate board's total" value={n} one="# applying" other="# applying" />,
              line: <Trans context="the Sun Watchtower, everyone applying: its line">Everyone in the process, as the Gate's board counts them.</Trans>,
            };
      }
      case "gate.yourMove": {
        const f = (v as ClientVital<"gate.yourMove"> & { state: "known" }).fact;
        if (!f.waits) return { value: <Trans context="the Sun Watchtower, applications: nothing waits on this person">Nothing waits on you</Trans> };
        const waiting = f.count;
        const oldest = dayText(f.oldestOn, locale);
        return {
          value: <Plural value={waiting} one="# waits on you" other="# wait on you" context="the Sun Watchtower, applications: how many wait on this person" />,
          line: <Trans context="the Sun Watchtower, applications: the day the oldest one arrived">The oldest waiting arrived {oldest}.</Trans>,
        };
      }
      case "store.purse": {
        const f = (v as ClientVital<"store.purse"> & { state: "known" }).fact;
        if (!f.moon) return { value: <Trans context="the Sun Watchtower, money: no moon purse is set">No purse set for this moon</Trans> };
        const left = amountText({ kind: "money", minor: f.leftMinor, currency: f.currency }, locale);
        const planned = amountText({ kind: "money", minor: f.plannedMinor, currency: f.currency }, locale);
        return {
          value: <Trans context="the Sun Watchtower, money: what is left of this moon's purse">{left} left</Trans>,
          line: <Trans context="the Sun Watchtower, money: what this moon planned">Of {planned} planned this moon.</Trans>,
          meter: { value: f.leftMinor, max: f.plannedMinor },
        };
      }
      case "store.owed": {
        const f = (v as ClientVital<"store.owed"> & { state: "known" }).fact;
        if (f.lines === 0) return { value: <Trans context="the Sun Watchtower, payouts waiting: nothing owed">Nothing owed</Trans> };
        const first = money(f.amounts);
        const people = f.people;
        return {
          value: first,
          line: <Plural context="the Sun Watchtower, payouts waiting: how many people are owed" value={people} one="# person is owed cash." other="# people are owed cash." />,
        };
      }
      case "store.invoices": {
        const f = (v as ClientVital<"store.invoices"> & { state: "known" }).fact;
        const n = f.count;
        return {
          value: f.atLeast ? <Trans context="the Sun Watchtower, invoices waiting: a floor">At least {n}</Trans> : String(n),
          line: <Trans context="the Sun Watchtower, invoices waiting: its line">Moon invoices waiting for approval.</Trans>,
        };
      }
      case "store.outstanding": {
        const f = (v as ClientVital<"store.outstanding"> & { state: "known" }).fact;
        if (f.tokens.length === 0) return { value: <Trans context="the Sun Watchtower, outstanding: no token lines">Nothing outstanding</Trans> };
        const kinds = f.tokens.length;
        return {
          value: <Plural context="the Sun Watchtower, outstanding: how many tokens have lines not yet issued" value={kinds} one="Lines in # token" other="Lines in # tokens" />,
          line: <Trans context="the Sun Watchtower, outstanding: its line">Token lines approved or waiting, not yet issued.</Trans>,
        };
      }
      case "store.flow": {
        const f = (v as ClientVital<"store.flow"> & { state: "known" }).fact;
        const out = f.out.length ? money(f.out) : null;
        const inn = f.in.length ? money(f.in) : null;
        if (!out && !inn) return { value: <Trans context="the Sun Watchtower, this moon in and out: nothing moved">Nothing moved yet</Trans> };
        return {
          value: out ? <Trans context="the Sun Watchtower, this moon in and out: what went out">{out} out</Trans> : <Trans context="the Sun Watchtower, this moon in and out: nothing went out">Nothing out yet</Trans>,
          line: inn ? <Trans context="the Sun Watchtower, this moon in and out: what came in">In: {inn}.</Trans> : undefined,
        };
      }
      case "store.investors": {
        const { holders: n, waiting } = (v as ClientVital<"store.investors"> & { state: "known" }).fact;
        return {
          value: <Plural context="the Sun Watchtower, investors: how many hold a key" value={n} one="# holds a key" other="# hold a key" />,
          line: waiting > 0 ? (
            <Plural context="the Sun Watchtower, investors: how many investor answers wait for a decision" value={waiting} one="# investor waits for an answer." other="# investors wait for an answer." />
          ) : (
            <Trans context="the Sun Watchtower, investors: its line when no investor answer waits">To the investor page. No new interest waits.</Trans>
          ),
        };
      }
      case "tower.mail":
        return mailWords((v as ClientVital<"tower.mail"> & { state: "known" }).fact.kind);
      case "tower.troubles": {
        const n = (v as ClientVital<"tower.troubles"> & { state: "known" }).fact.count;
        return n === 0
          ? { value: <Trans context="the Sun Watchtower, mail troubles: none waits on this person">Nothing waits on you</Trans> }
          : {
              value: <Plural context="the Sun Watchtower, mail troubles: how many wait on this person" value={n} one="# waits on you" other="# wait on you" />,
              line: <Trans context="the Sun Watchtower, mail troubles: what they are">A broken connection or letters that failed.</Trans>,
            };
      }
      case "greenhouse.season": {
        const f = (v as ClientVital<"greenhouse.season"> & { state: "known" }).fact;
        if (!f.running) return { value: <Trans context="the Sun Watchtower, the season: none covers today">No season covers today</Trans> };
        const lastDay = f.endsOn ?? "";
        const daysLeft = f.endsOn ? daysUntil(f.endsOn, todayHere()) : null;
        return {
          value: f.name,
          line:
            lastDay && daysLeft !== null ? (
              <Plural context="the Sun Watchtower, the season: days left, then its last day" value={daysLeft} one={`# day left, to ${lastDay}.`} other={`# days left, to ${lastDay}.`} />
            ) : (
              <Trans context="the Sun Watchtower, the season: it has no last day set">It has no last day set.</Trans>
            ),
        };
      }
      case "ceiba.road": {
        const f = (v as ClientVital<"ceiba.road"> & { state: "known" }).fact;
        const walked = f.walked;
        const total = f.total;
        const holds = f.blocking ?? 0;
        return {
          value: <Trans context="the Sun Watchtower, the road: stones walked of the total">{walked} of {total} stones walked</Trans>,
          line: f.carried ? (
            <Trans context="the Sun Watchtower, the road: the vote carried">The vote carried. The Game has begun.</Trans>
          ) : f.blocking !== null && holds > 0 ? (
            <Plural context="the Sun Watchtower, the road: what still holds the vote back" value={holds} one="# thing still holds the vote back." other="# things still hold the vote back." />
          ) : undefined,
          meter: { value: walked, max: total },
        };
      }
      case "nest.agents": {
        const f = (v as ClientVital<"nest.agents"> & { state: "known" }).fact;
        const acts = f.acts;
        const refused = f.refused;
        const newest = AGENT_ACTS_READ_LIMIT;
        return {
          value: <Plural context="the Sun Watchtower, agents: acts in the record" value={acts} one="# act in the record" other="# acts in the record" />,
          line: (
            <>
              <Plural context="the Sun Watchtower, agents: acts a guard refused" value={refused} _0="None refused." one="# refused." other="# refused." />
              {acts >= AGENT_ACTS_READ_LIMIT ? (
                <>
                  {" "}
                  <Trans context="the Sun Watchtower, agents: the record's read holds only the newest acts">Counted from the newest {newest}.</Trans>
                </>
              ) : null}
            </>
          ),
        };
      }
    }
  }

  const time = (iso: string | null): ReactNode => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const at = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(d);
    return <Trans context="the Sun Watchtower, a tile: when its number was read">Read at {at}</Trans>;
  };

  const painting = (place: GardenPlaceKey) => <img src={gardenSpriteUrl(place)} alt="" width={Math.round((GARDEN_SPRITE_WIDTHS[place].built * PAINT_H) / GARDEN_SPRITE_HEIGHT)} height={PAINT_H} loading="lazy" decoding="async" />;

  const tileOf = (id: VitalId) => {
    const decl = VITAL_OF[id];
    const href = viewAddress(decl.door.place, decl.door.view, decl.door.params);
    const place = names.nameOf(decl.door.place);
    let state: KitTileState;
    let told: Told;
    let fresh: ReactNode = null;
    let again: () => void;
    if (id === "spring.health") {
      state = health.state;
      told = plain(state) ?? (health.state === "known" ? { value: spring.verdict(health.fact.verdict) } : { value: null });
      again = againHealth;
    } else {
      const v = vitals.of(id);
      state = v.state;
      told = plain(state) ?? known(id, v);
      fresh = v.state === "loading" ? null : time(v.at);
      again = () => vitals.again(id);
    }
    return (
      <KitTile
        key={id}
        id={id}
        name={LABEL[id]}
        value={told.value}
        line={told.line}
        meter={told.meter}
        state={state}
        href={href}
        onOpen={openAddress}
        where={<Trans context="the Sun Watchtower, a tile's door: the building it opens">Open {place}</Trans>}
        fresh={fresh}
        picture={painting(decl.door.place)}
        again={{ label: againLabel, onAgain: again }}
      />
    );
  };

  const shown: VitalId[] = [...vitals.ids, "spring.health"];
  return (
    <section className="wt-vitals" aria-labelledby="wt-vitals-title" data-watchtower-view="vitals">
      <header className="wt-head">
        <h2 id="wt-vitals-title" className="wt-title">
          <Trans context="the Sun Watchtower, the page's heading">The village's vitals</Trans>
        </h2>
        <p className="wt-lede">
          <Trans context="the Sun Watchtower, the page's lede, now with every total">Every total the garden keeps, by building. Each is read fresh from its own building. Press one to go there and act on it.</Trans>
        </p>
      </header>
      <div className="wt-buildings">
        {byBuilding(shown).map((g) => (
          <KitTiles key={g.place} id={`wt-building-${g.place}`} label={names.nameOf(g.place)}>
            {g.ids.map(tileOf)}
          </KitTiles>
        ))}
      </div>
    </section>
  );
}

/** Mail in the Tower's own states. */
function mailWords(kind: MailKind): Told {
  switch (kind) {
    case "live":
      return { value: <Trans context="the Sun Watchtower, mail: connected and sending">Live</Trans> };
    case "not-connected":
      return { value: <Trans context="the Sun Watchtower, mail: steps left before it is connected">Not connected yet</Trans> };
    case "test-failed":
      return { value: <Trans context="the Sun Watchtower, mail: the last test letter failed">The last test failed</Trans> };
    case "paused":
      return { value: <Trans context="the Sun Watchtower, mail: sending is paused">Paused</Trans> };
    case "rehearsing":
      return { value: <Trans context="the Sun Watchtower, mail: letters go to the rehearsal inbox only">Rehearsing</Trans>, line: <Trans context="the Sun Watchtower, mail: rehearsal's line">Letters go to the rehearsal inbox only.</Trans> };
    case "off-connected":
      return { value: <Trans context="the Sun Watchtower, mail: connected, the module not open to members">Connected, not switched on</Trans> };
    case "module-off":
      return { value: <Trans context="the Sun Watchtower, mail: the messages module is off">Off</Trans>, line: <Trans context="the Sun Watchtower, mail: the messages module is off, its line">The village's messages are switched off.</Trans> };
  }
}
