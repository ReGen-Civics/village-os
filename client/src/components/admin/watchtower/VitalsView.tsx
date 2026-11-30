/**
 * VITALS: the village's status at a glance, one screen of tiles (the lead, 29 Nov 2026: "a HUD YES but this should be
 * one of the buildings ... and they all link to their buildings to dig in deeper").
 *
 * Each tile is a plaque with its building's small painting, the vital's name, its value and one line, and the whole
 * plaque is the door to that building's view. It draws what `vitals.ts` worked out from the building's own read and
 * nothing else: a read that failed says "Not known" with "Try again" beside it, a read refused to this person says
 * "Closed to you". All click and touch; no keyboard shortcut of its own.
 *
 * No "Ask Scarlet" press yet: the guide's dock has no way to be opened with a question from a page (dock/GuideDock.tsx).
 */
import type { MouseEvent, ReactNode } from "react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import DecisionsLine from "@/components/reviewInbox/DecisionsLine";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { usePlaceNames } from "@/components/admin/garden";
import { amountText, dayText } from "@/components/admin/store/storeWords";
import { useSpringWords } from "@/components/admin/spring/springWords";
import { AGENT_ACTS_READ_LIMIT as ACTIONS_READ_LIMIT } from "./vitals";
import { GARDEN_SPRITE_HEIGHT, GARDEN_SPRITE_WIDTHS, gardenSpriteUrl } from "@shared/gardenArt";
import { VITAL_DOOR, VITAL_KEYS, type AgentsFact, type ApplicationsFact, type MailFact, type MoneyFact, type RoadFact, type SeasonFact, type Vital, type VitalKey } from "./vitals";
import type { InboxCounts } from "@/components/reviewInbox/useReviewInbox";
import type { Verdict } from "@/components/admin/spring/springFacts";

export interface VitalsFacts {
  needs: Vital<{ counts: InboxCounts }>;
  applications: Vital<ApplicationsFact>;
  money: Vital<MoneyFact>;
  season: Vital<SeasonFact>;
  road: Vital<RoadFact>;
  mail: Vital<MailFact>;
  health: Vital<{ verdict: Exclude<Verdict, { kind: "loading" }> }>;
  agents: Vital<AgentsFact>;
}

/** Open another building's view: inside Admin, through its own back-and-forward handling (the Spring's way). */
export function openAddress(address: string): void {
  window.history.pushState({}, "", address);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

const PAINT_H = 48;

function Tile({ k, name, value, line, state, place, onAgain }: { k: VitalKey; name: string; value: ReactNode; line?: ReactNode; state: Vital<unknown>["state"]; place: string; onAgain: () => void }) {
  const door = VITAL_DOOR[k];
  const href = viewAddress(door.place, door.view, door.params);
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    // A new tab, a copied address or a middle press stays the browser's own.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openAddress(href);
  };
  const w = Math.round((GARDEN_SPRITE_WIDTHS[door.place].built * PAINT_H) / GARDEN_SPRITE_HEIGHT);
  return (
    <li className="wt-tile" data-vital={k} data-state={state}>
      <a className="wt-door" href={href} onClick={open} data-vital-door={door.place}>
        <img className="wt-paint" src={gardenSpriteUrl(door.place)} alt="" width={w} height={PAINT_H} loading="lazy" decoding="async" />
        <span className="wt-words">
          <span className="wt-name">{name}</span>
          <span className="wt-value" data-vital-value="">{value}</span>
          {line ? <span className="wt-line">{line}</span> : null}
          <span className="wt-where">
            <Trans context="the Sun Watchtower, a tile's door: the building it opens">Open {place}</Trans>
          </span>
        </span>
      </a>
      {state === "unknown" ? (
        <button type="button" className="wt-again" onClick={onAgain} data-vital-again={k}>
          <Trans context="the Sun Watchtower, read a vital again after its read failed">Try again</Trans>
        </button>
      ) : null}
    </li>
  );
}

export default function VitalsView({ facts, again }: { facts: VitalsFacts; again: (k: VitalKey) => void }) {
  const { t, i18n } = useLingui();
  const names = usePlaceNames();
  const spring = useSpringWords();
  const locale = i18n.locale;

  const notKnown = <Trans context="the Sun Watchtower, a vital whose read failed">Not known</Trans>;
  const notKnownLine = <Trans context="the Sun Watchtower, a vital whose read failed, its line">It could not be read just now.</Trans>;
  const closed = <Trans context="the Sun Watchtower, a vital this person may not read">Closed to you</Trans>;
  const closedLine = <Trans context="the Sun Watchtower, a vital this person may not read, its line">Its building opens it to the people who hold its power.</Trans>;
  const reading = <Trans context="the Sun Watchtower, a vital being read">Reading…</Trans>;

  /** The value and line for a tile in any state but known. */
  const plain = (v: Vital<unknown>): { value: ReactNode; line?: ReactNode } | null =>
    v.state === "loading" ? { value: reading } : v.state === "unknown" ? { value: notKnown, line: notKnownLine } : v.state === "refused" ? { value: closed, line: closedLine } : null;

  // The facts a line names, as plain names, so each sentence's placeholders read as words to a translator.
  const oldest = facts.applications.state === "known" && facts.applications.fact.waits ? dayText(facts.applications.fact.oldestOn, locale) : "";
  const waiting = facts.applications.state === "known" && facts.applications.fact.waits ? facts.applications.fact.count : 0;
  const left = facts.money.state === "known" && facts.money.fact.moon ? amountText({ kind: "money", minor: facts.money.fact.leftMinor, currency: facts.money.fact.currency }, locale) : "";
  const planned = facts.money.state === "known" && facts.money.fact.moon ? amountText({ kind: "money", minor: facts.money.fact.plannedMinor, currency: facts.money.fact.currency }, locale) : "";
  const lastDay = facts.season.state === "known" && facts.season.fact.running ? (facts.season.fact.endsOn ?? "") : "";
  const daysLeft = facts.season.state === "known" && facts.season.fact.running ? facts.season.fact.daysLeft : null;
  const walked = facts.road.state === "known" ? facts.road.fact.walked : 0;
  const total = facts.road.state === "known" ? facts.road.fact.total : 0;
  const newest = ACTIONS_READ_LIMIT;
  const acts = facts.agents.state === "known" ? facts.agents.fact.acts : 0;
  const refused = facts.agents.state === "known" ? facts.agents.fact.refused : 0;

  const told: Record<VitalKey, { name: string; value: ReactNode; line?: ReactNode }> = {
    needs: {
      name: t({ message: "What needs you", context: "the Sun Watchtower, a vital: decisions waiting on you" }),
      ...(plain(facts.needs) ?? (facts.needs.state === "known" ? { value: <DecisionsLine counts={facts.needs.fact.counts} /> } : { value: null })),
    },
    applications: {
      name: t({ message: "Applications", context: "the Sun Watchtower, a vital: applications waiting on you" }),
      ...(plain(facts.applications) ??
        (facts.applications.state === "known"
          ? facts.applications.fact.waits
            ? {
                value: <Plural value={waiting} one="# waits on you" other="# wait on you" context="the Sun Watchtower, applications: how many wait on this person" />,
                line: <Trans context="the Sun Watchtower, applications: the day the oldest one arrived">The oldest waiting arrived {oldest}.</Trans>,
              }
            : { value: <Trans context="the Sun Watchtower, applications: nothing waits on this person">Nothing waits on you</Trans> }
          : { value: null })),
    },
    money: {
      name: t({ message: "Money", context: "the Sun Watchtower, a vital: this moon's purse" }),
      ...(plain(facts.money) ??
        (facts.money.state === "known"
          ? facts.money.fact.moon
            ? {
                value: <Trans context="the Sun Watchtower, money: what is left of this moon's purse">{left} left</Trans>,
                line: <Trans context="the Sun Watchtower, money: what this moon planned">Of {planned} planned this moon.</Trans>,
              }
            : { value: <Trans context="the Sun Watchtower, money: no moon purse is set">No purse set for this moon</Trans> }
          : { value: null })),
    },
    season: {
      name: t({ message: "The season", context: "the Sun Watchtower, a vital: the season that covers today" }),
      ...(plain(facts.season) ??
        (facts.season.state === "known"
          ? facts.season.fact.running
            ? {
                value: facts.season.fact.name,
                line:
                  lastDay && daysLeft !== null ? (
                    <Plural context="the Sun Watchtower, the season: days left, then its last day" value={daysLeft} one={`# day left, to ${lastDay}.`} other={`# days left, to ${lastDay}.`} />
                  ) : (
                    <Trans context="the Sun Watchtower, the season: it has no last day set">It has no last day set.</Trans>
                  ),
              }
            : { value: <Trans context="the Sun Watchtower, the season: none covers today">No season covers today</Trans> }
          : { value: null })),
    },
    road: {
      name: t({ message: "The road to launch", context: "the Sun Watchtower, a vital: the stones walked" }),
      ...(plain(facts.road) ??
        (facts.road.state === "known"
          ? {
              value: <Trans context="the Sun Watchtower, the road: stones walked of the total">{walked} of {total} stones walked</Trans>,
              ...(facts.road.fact.carried ? { line: <Trans context="the Sun Watchtower, the road: the vote carried">The vote carried. The Game has begun.</Trans> } : {}),
            }
          : { value: null })),
    },
    mail: {
      name: t({ message: "Mail", context: "the Sun Watchtower, a vital: whether the village's mail is live" }),
      ...(plain(facts.mail) ?? (facts.mail.state === "known" ? mailWords(facts.mail.fact) : { value: null })),
    },
    health: {
      name: t({ message: "Health", context: "the Sun Watchtower, a vital: the Spring's verdict" }),
      ...(plain(facts.health) ?? (facts.health.state === "known" ? { value: spring.verdict(facts.health.fact.verdict) } : { value: null })),
    },
    agents: {
      name: t({ message: "Agents", context: "the Sun Watchtower, a vital: what agents did" }),
      ...(plain(facts.agents) ??
        (facts.agents.state === "known"
          ? {
              value: <Plural context="the Sun Watchtower, agents: acts in the record" value={acts} one="# act in the record" other="# acts in the record" />,
              line: (
                <>
                  <Plural context="the Sun Watchtower, agents: acts a guard refused" value={refused} _0="None refused." one="# refused." other="# refused." />
                  {acts >= ACTIONS_READ_LIMIT ? (
                    <>
                      {" "}
                      <Trans context="the Sun Watchtower, agents: the record's read holds only the newest acts">Counted from the newest {newest}.</Trans>
                    </>
                  ) : null}
                </>
              ),
            }
          : { value: null })),
    },
  };

  return (
    <section className="wt-vitals" aria-labelledby="wt-vitals-title" data-watchtower-view="vitals">
      <header className="wt-head">
        <h2 id="wt-vitals-title" className="wt-title">
          <Trans context="the Sun Watchtower, the page's heading">The village's vitals</Trans>
        </h2>
        <p className="wt-lede">
          <Trans context="the Sun Watchtower, the page's lede">Each one is read fresh from its own building. Press one to go there and dig in.</Trans>
        </p>
      </header>
      <ul className="wt-tiles">
        {VITAL_KEYS.map((k) => (
          <Tile key={k} k={k} name={told[k].name} value={told[k].value} line={told[k].line} state={facts[k].state} place={names.nameOf(VITAL_DOOR[k].place)} onAgain={() => again(k)} />
        ))}
      </ul>
    </section>
  );
}

/** Mail in the Tower's own states. */
function mailWords(f: MailFact): { value: ReactNode; line?: ReactNode } {
  switch (f.kind) {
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
