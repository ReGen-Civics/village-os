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
import { roleProgressOnBoard } from "@shared/roleProgressHome";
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
import { FIRE_BANDS, LIST_PLACES, bandOf, fireBands, roomsFor, type FireBand, type FirePointer, type FireRoom } from "./fireBands";
import { useFireRead } from "./useFireRead";
import FireAsk from "./FireAsk";
import { useFireTiles, type TileRead } from "./useFireTiles";
import { scrollBehavior } from "@/components/natural/scrollBehavior";
import { DECIDED_DOOR, WAITING_ON_OTHERS_DOOR } from "@shared/fireTiles";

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

/**
 * The sentence. `listedApart` says whether proposals are listed below (never counted, and never how many): under the
 * all clear they wait on others (one that waits on this person lights its place), and the clear says so, so it never
 * reads as an empty Fire above a list of proposals.
 */
function Sentence({ lit, unknown, listedApart = false }: { lit: GardenPlaceKey[]; unknown: GardenPlaceKey[]; listedApart?: boolean }) {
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
          {listedApart ? (
            <span className="block text-base font-normal text-muted-foreground" data-fire-apart="">
              <Trans context="the Fire, under the all clear: the proposals listed below wait on other people (no number, never counted)">The proposals listed below wait on others.</Trans>
            </span>
          ) : null}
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

function useChipWords(): Record<"all" | FireBand | "due", string> {
  const { t } = useLingui();
  return {
    all: t({ message: "All", context: "the Fire, a filter of the one list: everything" }),
    yours: t({ message: "Yours", context: "the Fire, a filter of the one list: a person's own tasks, tensions and handoffs" }),
    review: t({ message: "To review", context: "the Fire, a filter of the one list: changes, drafts, forms and reports" }),
    sign: t({ message: "To sign", context: "the Fire, a filter of the one list: approvals, votes and consents" }),
    due: t({ message: "Due soon", context: "the Fire, a filter of the one list: what lapses within 48 hours" }),
  };
}

function useBandWords(): Record<FireBand, { name: string; holds: string }> {
  const { t } = useLingui();
  return {
    yours: { name: t({ message: "Yours", context: "the Fire, a band of the one list" }), holds: t({ message: "tasks, tensions and handoffs", context: "the Fire, what the Yours band holds" }) },
    review: { name: t({ message: "To review", context: "the Fire, a band of the one list" }), holds: t({ message: "changes, drafts, forms and reports", context: "the Fire, what the To review band holds" }) },
    sign: { name: t({ message: "To sign or approve", context: "the Fire, a band of the one list" }), holds: t({ message: "approvals, votes and consents", context: "the Fire, what the To sign band holds" }) },
  };
}

/**
 * THE VITALS (6D's D1, the lead's answers of 30 Nov 2026). Each is a door. Waiting on you, by band, opens the list; what
 * is due within 48 hours (in place of "the oldest", which the lead asked to replace) filters it to those rows. Both read
 * the list's own rows. Waiting on others and Decided this week (6B item 5) each read what the member already reads on
 * their own pages (./useFireTiles.ts) and open where those things live.
 */
function Vitals({ needs, due, onDue, onWaiting, open }: { needs: readonly FireRow[]; due: readonly FireRow[]; onDue: () => void; onWaiting: () => void; open: (a: string) => void }) {
  const { t } = useLingui();
  const { others, decided } = useFireTiles();
  const mine = needs.filter((r) => LIST_PLACES.includes(r.place));
  const by = (b: FireBand) => mine.filter((r) => bandOf(r.item.source) === b).length;
  const yours = by("yours");
  const review = by("review");
  const sign = by("sign");
  return (
    <section className="fire-vitals" aria-label={t({ message: "What waits here, at a glance", context: "the Fire, the vitals' name for a screen reader" })} data-fire-vitals="">
      <button type="button" className="fire-tile" onClick={onWaiting} data-fire-vital="waiting">
        <span className="fire-tile-label">
          <Trans context="the Fire, a vital: how many wait on this person here">Waiting on you</Trans>
        </span>
        <span className="fire-tile-n">{mine.length}</span>
        <span className={HINT}>
          <Trans context="the Fire, the waiting vital split by band">{yours} yours, {review} to review, {sign} to sign</Trans>
        </span>
      </button>
      <button type="button" className="fire-tile" onClick={onDue} data-fire-vital="due">
        <span className="fire-tile-label">
          <Trans context="the Fire, a vital: what lapses within 48 hours">Due in the next 48 hours</Trans>
        </span>
        <span className="fire-tile-n">{due.length}</span>
        <span className={HINT}>
          {due.length > 0 ? (
            <Trans context="the Fire, the due vital's door">Show them</Trans>
          ) : (
            <Trans context="the Fire, the due vital when nothing lapses soon">Nothing lapses in the next two days.</Trans>
          )}
        </span>
      </button>
      <ReadTile read={others} vital="others" door={WAITING_ON_OTHERS_DOOR} open={open} label={t({ message: "Waiting on others", context: "the Fire, a vital: what this member brought that waits on somebody else" })} hint={t({ message: "What you brought, and where each stands", context: "the Fire, the waiting-on-others vital's door" })} />
      <ReadTile read={decided} vital="decided" door={DECIDED_DOOR} open={open} label={t({ message: "Decided this week", context: "the Fire, a vital: village votes closed in the last seven days" })} hint={t({ message: "What the village has decided", context: "the Fire, the decided-this-week vital's door" })} />
    </section>
  );
}

/** A vital read from another page's read: its number, or "didn't load"; drawn not at all when the read is not this person's. */
function ReadTile({ read, vital, door, open, label, hint }: { read: TileRead; vital: string; door: string; open: (a: string) => void; label: string; hint: string }) {
  if (read.state === "refused") return null;
  return (
    <button type="button" className="fire-tile" onClick={() => open(door)} data-fire-vital={vital} data-fire-vital-state={read.state}>
      <span className="fire-tile-label">{label}</span>
      <span className="fire-tile-n">{read.state === "ok" ? read.n : "-"}</span>
      <span className={HINT}>{read.state === "failed" ? <Trans context="the Fire, a vital whose read failed">Didn't load. Open it to see.</Trans> : hint}</span>
    </button>
  );
}

/** Another place's waiting work, as one row: it opens that place's first row where it is decided (the act stays home). */
function Pointer({ pointer, open }: { pointer: FirePointer; open: (a: string) => void }) {
  const name = usePlaceName();
  const place = name(pointer.place);
  const count = pointer.count ?? 0;
  return (
    <li className="fire-pointer" data-fire-pointer={pointer.place}>
      <span>
        <Trans context="the Fire, a pointer row: the place where the work waits">At {place}:</Trans>{" "}
        {pointer.count === null ? (
          <Trans context="the Fire, a pointer row to another place, with no number">something waits on your move.</Trans>
        ) : (
          <Plural context="the Fire, a pointer row to another place, with how many wait there" value={count} one="one thing waits on you." other="# things wait on you." />
        )}
      </span>
      <button type="button" className={BTN_SECONDARY} onClick={() => open(pointer.door)} data-fire-door={pointer.door}>
        <Trans context="the Fire, the pointer row's door">Open {place}</Trans>
      </button>
    </li>
  );
}

/** The Fire's rooms, each with what it is for, in the order a person works (the lead, 30 Nov 2026). */
function Rooms({ onOpenTab, onOpenView, shown }: { onOpenTab: (tab: string) => void; onOpenView?: (view: string) => void; shown: readonly FireRoom[] }) {
  const { t } = useLingui();
  const rooms: { key: FireRoom; name: string; line: string; go: () => void }[] = [
    { key: "held", name: t({ message: "Held", context: "the Fire, a room" }), line: t({ message: "Suggestions held before anyone saw them", context: "the Fire, what the Held room is for" }), go: () => onOpenView?.("held") },
    { key: "batches", name: t({ message: "Batches", context: "the Fire, a room" }), line: t({ message: "Changes the connector sent together", context: "the Fire, what the Batches room is for" }), go: () => onOpenView?.("batches") },
    { key: "approvals", name: t({ message: "Approvals", context: "the Fire, a room" }), line: t({ message: "Everything waiting for a signature", context: "the Fire, what the Approvals room is for" }), go: () => onOpenView?.("approvals") },
    { key: "decisions", name: t({ message: "Decisions", context: "the Fire, a room" }), line: t({ message: "The village's decisions and votes", context: "the Fire, what the Decisions room is for" }), go: () => onOpenView?.("decisions") },
    { key: "decided", name: t({ message: "Decided", context: "the Fire, a room" }), line: t({ message: "What was decided here", context: "the Fire, what the Decided room is for" }), go: () => onOpenView?.("decided") },
    { key: "home", name: t({ message: "Home", context: "the Fire, a room" }), line: t({ message: "This device's switches, the tour, areas and connections", context: "the Fire, what the Home room is for" }), go: () => onOpenTab("home") },
  ];
  // Only the rooms this person can act in (roomsFor, from the same read as the list); none, and the row is not drawn.
  const theirs = rooms.filter((r) => shown.includes(r.key) && (r.key === "home" || onOpenView));
  if (theirs.length === 0) return null;
  return (
    <nav aria-label={t({ message: "Rooms", context: "the Fire, its rooms" })} className="fire-rooms" data-fire-rooms="">
      {theirs.map((r) => (
        <button key={r.key} type="button" className="fire-room" onClick={r.go} data-fire-room={r.key} {...(r.key === "home" ? { "data-fire-home": "" } : {})}>
          <span className="fire-room-name">{r.name}</span>
          <span className="fire-room-line">{r.line}</span>
        </button>
      ))}
    </nav>
  );
}

export default function TodayView({ onOpenTab, onOpenView }: { onOpenTab: (tab: string) => void; onOpenView?: (view: string) => void }) {
  const { t } = useLingui();
  const { read, again } = useFireRead();
  const open = useOpen();
  const [all, setAll] = useState(false);
  const [band, setBand] = useState<"all" | FireBand | "due">("all");
  const list = fireList(read.lanterns, read.answer);
  const chipWords = useChipWords();
  const bandWords = useBandWords();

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

  const split = fireBands(list.needs, Date.now());
  const inBand = (row: FireRow): boolean => (band === "due" ? split.due.includes(row) : band !== "all" && LIST_PLACES.includes(row.place) && bandOf(row.item.source) === band);
  return (
    <div className="fire-today space-y-6" data-fire-today="ready" data-fire-agree={list.agrees ? "true" : "false"} data-fire-lit={list.lit.join(" ")}>
      <header className="space-y-2">
        <DayPart />
        <Sentence lit={list.lit} unknown={list.unknownPlaces} listedApart={list.applications.length > 0} />
        <p className="text-base text-foreground" data-fire-count="">
          <DecisionsLine counts={list.counts} listsApplications={false} />
        </p>
      </header>

      <Vitals
        needs={list.needs}
        due={split.due}
        onDue={() => setBand("due")}
        onWaiting={() => {
          setBand("all");
          document.getElementById("fire-needs")?.scrollIntoView?.({ behavior: scrollBehavior(), block: "start" });
        }}
        open={open}
      />

      {list.next && (band === "all" || inBand(list.next)) ? <NextCard row={list.next} open={open} /> : null}

      {list.needs.length > 0 ? (
        <section aria-labelledby="fire-needs" className="space-y-3" data-fire-needs="">
          <div className="fire-needs-head">
            <h3 id="fire-needs" className="font-display text-xl text-foreground">
              <Trans context="the Fire, the list of everything else that needs you">Needs you</Trans>
            </h3>
            <div className="fire-chips" role="group" aria-label={t({ message: "Show", context: "the Fire, the filters of the one list" })}>
              {(["all", "yours", "review", "sign", "due"] as const).map((b) => (
                <button key={b} type="button" className="fire-chip" aria-pressed={band === b} onClick={() => setBand(b)} data-fire-chip={b}>
                  {chipWords[b]}
                </button>
              ))}
            </div>
          </div>
          <p className={HINT}>
            <Trans context="the Fire, the list's lede">Everything else that waits on your press, in the list's one order. Each one opens where it is decided.</Trans>
          </p>
          {FIRE_BANDS.map((b) => {
            const rows = split.bands[b].filter((r) => r.item.key !== list.next?.item.key && (band === "all" || band === b || (band === "due" && split.due.includes(r))));
            if (rows.length === 0) return null;
            const shownRows = all ? rows : rows.slice(0, FIRST_ROWS);
            return (
              <div key={b} className="fire-band space-y-2" data-fire-band={b}>
                <h4 className="fire-band-head">
                  <span className={`fire-dot fire-dot-${b}`} aria-hidden="true" />
                  {bandWords[b].name} <span className={HINT}>{bandWords[b].holds}</span>
                </h4>
                <ul className="space-y-2">
                  {shownRows.map((row) => (
                    <Row key={row.item.key} row={row} open={open} />
                  ))}
                </ul>
                {!all && rows.length > shownRows.length ? (
                  <button type="button" className={BTN_SECONDARY} onClick={() => setAll(true)} data-fire-rest="">
                    <Trans context="the Fire, show the rows past the first twelve">Show the rest</Trans>
                  </button>
                ) : null}
              </div>
            );
          })}
          {band === "all" && split.pointers.length > 0 ? (
            <ul className="space-y-2" data-fire-pointers="">
              {split.pointers.map((p) => (
                <Pointer key={p.place} pointer={p} open={open} />
              ))}
            </ul>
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
              <Trans context="the Fire, applications listed apart">Proposals</Trans>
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
          {/* How roles are going lives on the Gate's board now (the lead, 2 Dec 2026), its panel open. */}
          <button type="button" className={BTN_SECONDARY} onClick={() => open(roleProgressOnBoard())}>
            <Trans context="the Fire, the door to how roles are going">See how roles are going</Trans>
          </button>
        </section>
      ) : null}

      <Rooms onOpenTab={onOpenTab} onOpenView={onOpenView} shown={roomsFor(read.answer?.sections ?? [])} />

      {/* For every member, whatever waits (the lead, 1 Dec 2026): ask the guide which power or role fits. */}
      <FireAsk />

      <nav aria-label={t({ message: "More at the Fire", context: "the Fire, the doors at the foot of Today" })} className="fire-foot" data-fire-foot="">
        <button type="button" className={BTN_SECONDARY} onClick={() => open(WHOLE_LIST)}>
          <Trans context="the Fire, the door to the whole review list">Open the whole review list</Trans>
        </button>
        <button type="button" className={BTN_SECONDARY} onClick={again} data-fire-again="">
          <Trans context="the Fire, read the list again">Read again</Trans>
        </button>
      </nav>
    </div>
  );
}
