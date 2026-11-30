/**
 * THE FIRE: TODAY (design/FIRE.md 2.4, 5.3 steps 2 and 3). Four answers, top to bottom, from one read:
 *
 *   1. Does anything need me?   the eyebrow, one sentence (how many places need you: places, never people), and the
 *                               review list's own count line (`DecisionsLine`, applications left out of it)
 *   2. What is the first of it? the Next card: what it is, its words, since when, its lapse line, where it is decided,
 *                               and one door to the thing itself
 *   3. What else needs me?      Needs you, every other row in the list's one order, each with its place and its door;
 *                               then what needs a hand first (blocked), then Applications, apart and never counted
 *   4. Everything else of Home  one door to Home, which keeps its device switches, tour, areas and connections
 *
 * The Fire decides nothing in place and moves nothing: every press opens the page where the thing is decided. It
 * ranks nobody: rows keep the server's order (fireList.ts). A queue that did not answer is said as unknown, never zero,
 * and the all clear is never said while anything is unknown.
 */
import { useState } from "react";
import { useLocation } from "wouter";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_SECONDARY, CARD_FEATURED, CHIP_SOFT, EYEBROW, HINT, QUIET, STATEMENT } from "@/components/journey/look";
import { GARDEN_PLACES } from "@/components/admin/garden";
import DecisionsLine from "@/components/reviewInbox/DecisionsLine";
import { BlockedChip, BlockedWhy } from "@/components/reviewInbox/InboxRow";
import { sourceText } from "@/components/reviewInbox/sourceWords";
import type { GardenPlaceKey } from "@shared/gardenArt";
import { opensInAdmin, WHOLE_LIST } from "./fireDoorOf";
import { fireList, type FireRow } from "./fireList";
import { useFireRead } from "./useFireRead";

/** How many rows of Needs you show before "Show the rest" (FIRE.md 2.4: 12 on a desktop). */
export const FIRST_ROWS = 12;

/** Open an address: one inside Admin through Admin's own address handling (it asks first over unsaved edits). */
function useOpen(): (address: string) => void {
  const [, navigate] = useLocation();
  return (address: string) => {
    if (opensInAdmin(address)) {
      window.history.pushState({}, "", address);
      window.dispatchEvent(new PopStateEvent("popstate"));
      return;
    }
    navigate(address);
  };
}

function DayPart() {
  const h = new Date().getHours();
  return (
    <p className={EYEBROW} data-fire-daypart="">
      {h < 12 ? (
        <Trans context="the Fire, the eyebrow before noon">This morning</Trans>
      ) : h < 18 ? (
        <Trans context="the Fire, the eyebrow in the afternoon">This afternoon</Trans>
      ) : (
        <Trans context="the Fire, the eyebrow in the evening">Tonight</Trans>
      )}
    </p>
  );
}

function usePlaceName(): (p: GardenPlaceKey) => string {
  const { i18n } = useLingui();
  return (p) => i18n._(GARDEN_PLACES[p].name);
}

/** Where a row is decided, in words: a place in the garden, or its own page. */
function Where({ row }: { row: FireRow }) {
  const name = usePlaceName();
  const inAdmin = opensInAdmin(row.door) || row.door === WHOLE_LIST;
  const place = name(row.place);
  return (
    <span className={HINT} data-fire-where={row.place}>
      {inAdmin ? (
        <Trans context="the Fire, where a waiting thing is decided">Decided in {place}</Trans>
      ) : (
        <Trans context="the Fire, a waiting thing decided on a page of its own, by place">On its own page, for {place}</Trans>
      )}
    </span>
  );
}

function When({ row }: { row: FireRow }) {
  const { i18n } = useLingui();
  const since = row.item.filedAt ? i18n.date(new Date(row.item.filedAt), { day: "numeric", month: "short" }) : null;
  const lapses = row.item.lapsesAt ? i18n.date(new Date(row.item.lapsesAt), { weekday: "long", day: "numeric", month: "short" }) : null;
  return (
    <>
      {since ? (
        <span className={HINT}>
          <Trans context="the Fire, how long a thing has waited">Waiting since {since}</Trans>
        </span>
      ) : null}
      {lapses ? (
        <span className="text-sm font-semibold text-notice" data-fire-lapses="">
          <Trans context="the Fire, a waiting thing that lapses undecided">Lapses on {lapses} if nobody decides it.</Trans>
        </span>
      ) : null}
    </>
  );
}

function NextCard({ row, open }: { row: FireRow; open: (a: string) => void }) {
  const { i18n } = useLingui();
  const words = sourceText(row.item.source, i18n);
  return (
    <section aria-labelledby="fire-next" className={`${CARD_FEATURED} fire-next`} data-fire-next={row.item.key}>
      <h3 id="fire-next" className={EYEBROW}>
        <Trans context="the Fire, the card holding the first thing that needs you">Next</Trans>
      </h3>
      <p className="flex flex-wrap items-center gap-2">
        <span className={CHIP_SOFT}>{words.what}</span>
        {row.item.code ? <span className={CHIP_SOFT}>{row.item.code}</span> : null}
      </p>
      <p className="text-base text-foreground">{row.item.summary}</p>
      <p className="text-sm text-foreground">{words.does}</p>
      <p className="fire-facts">
        <When row={row} />
        <Where row={row} />
      </p>
      <button type="button" className={BTN_PRIMARY} onClick={() => open(row.door)} data-fire-door={row.door}>
        {words.door}
      </button>
    </section>
  );
}

function Row({ row, open }: { row: FireRow; open: (a: string) => void }) {
  const { i18n } = useLingui();
  const words = sourceText(row.item.source, i18n);
  return (
    <li className={`${QUIET} fire-row`} data-fire-row={row.item.key} data-fire-place={row.place}>
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className={CHIP_SOFT}>{words.what}</span>
          {row.item.code ? <span className={CHIP_SOFT}>{row.item.code}</span> : null}
          {row.item.blocked ? <BlockedChip /> : null}
        </p>
        <p className="text-base text-foreground">{row.item.summary}</p>
        {row.item.blocked ? <BlockedWhy blocked={row.item.blocked} /> : null}
        <p className="fire-facts">
          <When row={row} />
          <Where row={row} />
        </p>
      </div>
      <button type="button" className={`${BTN_SECONDARY} fire-row-door`} onClick={() => open(row.door)} data-fire-door={row.door}>
        {words.door}
      </button>
    </li>
  );
}

function Sentence({ lit, unknown }: { lit: GardenPlaceKey[]; unknown: GardenPlaceKey[] }) {
  const name = usePlaceName();
  if (unknown.length > 0) {
    const places = unknown.map(name).join(", ");
    return lit.length > 0 ? (
      <p className={STATEMENT} data-fire-sentence="partial">
        <Plural context="the Fire, the sentence: places that need you, while some queues did not load" value={lit.length} one="# place needs you, and some of what waits is not known." other="# places need you, and some of what waits is not known." />{" "}
        <span className="block text-base font-normal text-muted-foreground">
          <Trans context="the Fire, the queues that did not load, by place">What waits in {places} didn't load, so something may be waiting there.</Trans>
        </span>
      </p>
    ) : (
      <p className={STATEMENT} data-fire-sentence="unknown">
        <Trans context="the Fire, nothing that loaded waits, and some queues did not load">Nothing that loaded needs you.</Trans>{" "}
        <span className="block text-base font-normal text-muted-foreground">
          <Trans context="the Fire, the queues that did not load, by place">What waits in {places} didn't load, so something may be waiting there.</Trans>
        </span>
      </p>
    );
  }
  if (lit.length === 0) {
    return (
      <>
        <p className={STATEMENT} data-fire-sentence="clear">
          <Trans context="the Fire, the all clear">The village is quiet. Nothing needs you.</Trans>
        </p>
        {/* The lead, 30 Nov 2026: anyone opens the Fire, and with nothing for them "there could be a 'apply for admin or
            other powers if you want more to do here'". The raised-hand path on /powers is the existing way to ask. */}
        <p className="fire-ask" data-fire-ask="">
          <a href="/powers">
            <Trans context="the Fire, the door to ask for a power or a role when nothing waits">Want more to do here? Ask for a power or a role</Trans>
          </a>
        </p>
      </>
    );
  }
  return (
    <p className={STATEMENT} data-fire-sentence="lit">
      <Plural context="the Fire, the sentence: how many places need you (places, never people)" value={lit.length} one="# place needs you." other="# places need you." />
    </p>
  );
}

export default function TodayView({ onOpenTab }: { onOpenTab: (tab: string) => void }) {
  const { t } = useLingui();
  const { read, again } = useFireRead();
  const open = useOpen();
  const [all, setAll] = useState(false);
  const list = fireList(read.lanterns, read.answer);

  if (list.phase === "loading") {
    return (
      <p className={HINT} role="status" data-fire-today="loading">
        <Trans context="the Fire, while the list loads">Reading what needs you.</Trans>
      </p>
    );
  }
  if (list.phase === "failed") {
    return (
      <div className="space-y-3" data-fire-today="failed" role="alert">
        <p className="text-base text-foreground">
          <Trans context="the Fire, the read failed">What needs you didn't load. Try again.</Trans>
        </p>
        <button type="button" className={BTN_SECONDARY} onClick={again}>
          <Trans context="the Fire, read the list again">Try again</Trans>
        </button>
      </div>
    );
  }

  const rest = list.needs.slice(1);
  const shown = all ? rest : rest.slice(0, FIRST_ROWS - 1);
  return (
    <div className="fire-today space-y-6" data-fire-today="ready" data-fire-agree={list.agrees ? "true" : "false"} data-fire-lit={list.lit.join(" ")}>
      <header className="space-y-2">
        <DayPart />
        <Sentence lit={list.lit} unknown={list.unknownPlaces} />
        <p className="text-base text-foreground" data-fire-count="">
          <DecisionsLine counts={list.counts} listsApplications={false} />
        </p>
      </header>

      {list.next ? <NextCard row={list.next} open={open} /> : null}

      {rest.length > 0 ? (
        <section aria-labelledby="fire-needs" className="space-y-3" data-fire-needs="">
          <div>
            <h3 id="fire-needs" className="font-display text-xl text-foreground">
              <Trans context="the Fire, the list of everything else that needs you">Needs you</Trans>
            </h3>
            <p className={HINT}>
              <Trans context="the Fire, the list's lede">Everything else that waits on your press, in the list's one order. Each one opens where it is decided.</Trans>
            </p>
          </div>
          <ul className="space-y-2">
            {shown.map((row) => (
              <Row key={row.item.key} row={row} open={open} />
            ))}
          </ul>
          {!all && rest.length > shown.length ? (
            <button type="button" className={BTN_SECONDARY} onClick={() => setAll(true)} data-fire-rest="">
              <Trans context="the Fire, show the rows past the first twelve">Show the rest</Trans>
            </button>
          ) : null}
        </section>
      ) : null}

      {list.blocked.length > 0 ? (
        <section aria-labelledby="fire-blocked" className="space-y-3" data-fire-blocked="">
          <div>
            <h3 id="fire-blocked" className="font-display text-xl text-foreground">
              <Trans context="the Fire, rows that cannot be decided as the village stands">Needs a hand first</Trans>
            </h3>
            <p className={HINT}>
              <Trans context="the Fire, the blocked rows' lede">These cannot be applied as the village stands. Each one opens where the hand is given.</Trans>
            </p>
          </div>
          <ul className="space-y-2">
            {list.blocked.map((row) => (
              <Row key={row.item.key} row={row} open={open} />
            ))}
          </ul>
        </section>
      ) : null}

      {list.applications.length > 0 ? (
        <section aria-labelledby="fire-applications" className="space-y-3" data-fire-applications="">
          <div>
            <h3 id="fire-applications" className="font-display text-xl text-foreground">
              <Trans context="the Fire, applications listed apart">Applications</Trans>
            </h3>
            <p className={HINT}>
              <Trans context="the Fire, the applications' lede">Listed in the order they arrived. Nobody here is scored, ranked or counted. Each opens on its own page.</Trans>
            </p>
          </div>
          <ul className="space-y-2">
            {list.applications.map((row) => (
              <Row key={row.item.key} row={row} open={open} />
            ))}
          </ul>
          <button type="button" className={BTN_SECONDARY} onClick={() => open("/admin/role-progress")}>
            <Trans context="the Fire, the door to how roles are going">See how roles are going</Trans>
          </button>
        </section>
      ) : null}

      <nav aria-label={t({ message: "More at the Fire", context: "the Fire, the doors at the foot of Today" })} className="fire-foot" data-fire-foot="">
        <button type="button" className={BTN_SECONDARY} onClick={() => open(WHOLE_LIST)}>
          <Trans context="the Fire, the door to the whole review list">Open the whole review list</Trans>
        </button>
        <button type="button" className={BTN_SECONDARY} onClick={() => onOpenTab("home")} data-fire-home="">
          <Trans context="the Fire, the door to Home: device switches, tour, areas, connections">Home: switches, tour, areas and connections</Trans>
        </button>
        <button type="button" className={BTN_SECONDARY} onClick={again} data-fire-again="">
          <Trans context="the Fire, read the list again">Read again</Trans>
        </button>
      </nav>
    </div>
  );
}
