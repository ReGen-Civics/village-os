/**
 * /admin/review: everything waiting on the person reading it, in one list (docs/REVIEW_INBOX_PLAN.md, lane 4a).
 *
 * The lead could not find B-71 because they looked on /review and it was on /admin/proposals. This page answers it:
 * one find box that takes a code, and one list of what waits, from every queue.
 *
 * EVERY ROW SAYS WHAT IT IS AND WHAT DECIDING IT DOES (lane 4c, client/src/components/reviewInbox/sourceWords.ts), the
 * rows are grouped by kind with their counts, and a row that can be decided here carries its decision: the connector's
 * cards, and an org chart draft's Publish (OrgDraftRow). Every other row's door is named by its verb.
 *
 * THREE VIEWS (lane 4b), as links (`?view=`): Waiting, Held and Decided. Under Waiting the connector's changes are
 * decided here, on the same cards /admin/proposals draws, and changes that write the same thing are one card with
 * options (conflicts block, the lead, 25 Nov 2026). Every other queue keeps its door to the page it is decided on.
 * Held is what the engine held back, with its reason and its age; Decided is the connector's history, newest first.
 * Find also finds a decided code and says which view holds it.
 *
 * WHO SEES WHAT is the server's (server/routes/reviewInbox.ts): each section is that queue's own read, made as this
 * person, so the page can never show more than the queue's own page does. The `/admin/` path names the page and gates
 * nothing: a steward who is not an admin opens it.
 *
 * A failed read is never an empty one: a queue that did not load says so, by name, with a way to try again.
 *
 * THE HALL RELIEF (27 Nov 2026: the live list drew 185 rows with no paging, 159 of them Sera's). Sera's differences are
 * ONE row that opens their list in place (SeraListRow). Each kind shows its first rows and asks the server for more
 * (`showMore`). The order is said on the page: what lapses first, then oldest, then what carries no date. A row that
 * cannot be applied as the village stands says Blocked and why. A queue that did not load reads "unknown", never zero,
 * and the number at the top becomes "at least". No new act: nothing here decides more than it did.
 */
import { gardenGate } from "@/lib/gardenGate";
import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link, useLocation, useSearch } from "wouter";
import Layout from "@/components/Layout";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { BTN_SECONDARY, CHIP_SOFT, EYEBROW, FIELD, H1, H2, HINT, LABEL, LEDE, LINK, QUIET, WORLD } from "@/components/journey/look";
import { LISTED_NOT_COUNTED, orderInbox, type InboxItem } from "@shared/reviewInbox";
import { DECIDED_MAX, INBOX_PAGE, INBOX_ROWS_MAX, INBOX_SOURCES, type InboxSource } from "@shared/reviewInboxSources";
import { sourceText } from "@/components/reviewInbox/sourceWords";
import { matchesFind } from "@shared/proposedChanges";
import { DecidedCard } from "@/components/proposals/ChangeCard";
import ConnectorWaiting from "@/components/reviewInbox/ConnectorWaiting";
import { useConnectorDesk } from "@/components/reviewInbox/useConnectorDesk";
import InboxRow, { CHIP_BLOCKED } from "@/components/reviewInbox/InboxRow";
import OrgDraftRow from "@/components/reviewInbox/OrgDraftRow";
import SeraListRow from "@/components/reviewInbox/SeraListRow";
import DecisionsLine from "@/components/reviewInbox/DecisionsLine";
import { inboxHeaders as headers, searchWithTags, tagsOf, useReviewInbox, type InboxGroup } from "@/components/reviewInbox/useReviewInbox";

/**
 * THE BATCHES VIEW (the accepted cut C8, 27 Nov 2026): /admin/proposals is folded into this page. Its whole desk is
 * drawn here, unchanged: each batch as a card with Accept all and Discard all, its filters, and its history. The old
 * address lands on this view (client/src/lib/proposalsFold.ts). A chunk of its own, read only when the view is opened.
 */
const ProposalsDesk = lazy(() => import("@/pages/ProposedChanges").then((m) => ({ default: m.ProposalsDesk })));
/** As wide as the desk was on its own page, centred on this page's column. In a place (the Fire) it keeps the place's column, so its edges line up with every other block there. */
const WIDE = "relative left-1/2 w-[min(72rem,calc(100vw-2rem))] -translate-x-1/2";

type View = "waiting" | "decided" | "batches";
const viewOf = (search: string): View => {
  const v = new URLSearchParams(search).get("view");
  return v === "decided" || v === "batches" ? v : "waiting";
};
/**
 * Where Held lives now (the lead, 8 Dec 2026): the approvals desk's "The connector's changes" group, where its
 * suggestions are let through or cleared. An old `?view=held` address lands there.
 */
export const HELD_ON_THE_DESK = "/governance/work#group-connector";
const TAB = "inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-medium sm:px-4";
const TAB_ON = `${TAB} bg-notice text-background`;
const TAB_OFF = `${TAB} border border-border bg-card text-foreground hover:bg-muted`;
/** A tag that is on: the chip filled, with `aria-pressed` saying so in words. */
const TAG_ON = "inline-flex items-center gap-1 rounded-full border border-notice bg-notice py-0.5 font-semibold text-background";


/**
 * The review list itself, without the site's shell. `base` is the address it lives at: its own page, or the Hall's
 * place in the garden (`/admin?tab=hall`, components/admin/hall/HallPlace.tsx). Every view and tag it links to stays
 * at that address.
 *
 * `inPlace`: drawn inside the Hall (components/admin/hall/), whose own heading, row of views, rail (Find by code, the
 * ways in, the tags) and count line stand in for the list's: the body draws only the list itself, and no number
 * about applicants (the founder's rule for the Hall).
 */
/** How a place that draws the list arranges it (the Hall): which group each kind is in, the groups in order, and its Next card. */
export interface ReviewArrangement {
  groupOf: (source: InboxSource) => string;
  groups: readonly { key: string; title: ReactNode; line: ReactNode }[];
  /** The first thing waiting, in the list's own order, drawn by the place around the row the list would draw. */
  next?: (item: InboxItem, card: ReactNode) => ReactNode;
  /** The place's own card for an item it decides in place (the Hall's moon recap), or null for the list's own row. */
  card?: (item: InboxItem, onDone: () => void) => ReactNode;
}

export function AdminReviewBody({ base = "/admin/review", inPlace = false, arrange }: { base?: string; inPlace?: boolean; arrange?: ReviewArrangement }) {
  const { t, i18n } = useLingui();
  const basePath = base.split("?")[0];
  const here = (q: string) => (base.includes("?") ? `${base}${q ? `&${q.slice(1)}` : ""}` : `${base}${q}`);
  const auth = useOptionalAuth();
  const signedOut = !!auth && !auth.loading && !auth.user;
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; items: InboxItem[] | null; code: string | null; searched: number; decided?: { code: string; at: string | null } } | null>(null);
  const search = useSearch();
  const view = viewOf(search);
  // THE TAG FILTER (Rye, 28 Nov 2026: "With different tags for the source for filtering"). A row's tag is where it
  // came from. `?tags=form,invite` shows only those; `?kind=structure`, the door a count elsewhere (Admin's Today)
  // lands through, is one tag. Filtering changes what is shown and never what is counted: the count is the server's.
  const tags = tagsOf(search);
  const [, navigate] = useLocation();
  const setTags = (next: readonly InboxSource[]) => navigate(`${basePath}${searchWithTags(search, next)}`, { replace: true });
  // The Held room retired into the approvals desk (8 Dec 2026): an old Held address opens the desk's connector group.
  const askedHeld = new URLSearchParams(search).get("view") === "held";
  useEffect(() => {
    if (askedHeld) navigate(HELD_ON_THE_DESK, { replace: true });
  }, [askedHeld]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleTag = (s: InboxSource) => setTags(tags.includes(s) ? tags.filter((x) => x !== s) : [...tags, s]);

  const titles = Object.fromEntries(INBOX_SOURCES.map((s) => [s, sourceText(s, i18n).title])) as Record<InboxSource, string>;

  // Keyed on being signed in, never on the user object, which a context may hand out anew on every render.
  const signedIn = !!auth && !auth.loading && !!auth.user;
  const { load, answer, groups, counts, read, refresh, showMore, showAll } = useReviewInbox(signedIn);
  // What the last decision made on a row said, read out once: the row itself leaves the list when it is decided.
  const [notice, setNotice] = useState<string | null>(null);
  // The kind whose next rows are being read, so its button says so and cannot be pressed twice.
  const [reading, setReading] = useState<InboxSource | null>(null);

  // The connector's own read, made only when the inbox says this person may read it: the page never asks for more.
  // After a decision the list is read again BEHIND the page, so nothing a person has open is closed under them.
  const desk = useConnectorDesk(() => void refresh());
  const connectorState = load.phase === "ready" ? load.answer.sections.find((s) => s.source === "connector")?.state : undefined;
  const mayDecide = connectorState === "ok" || connectorState === "failed";
  useEffect(() => {
    if (mayDecide) void desk.loadAll();
  }, [mayDecide]); // eslint-disable-line react-hooks/exhaustive-deps
  // A view only a reader of the connector has (Held, Decided, Batches) is not kept in the address of one without it. The
  // page draws Waiting for that reader, and a reload or a shared link would carry a view they do not have (polish after
  // train 148, P9). Everything else in the address (a search, tags) stays.
  useEffect(() => {
    if (load.phase !== "ready" || mayDecide || view === "waiting") return;
    const rest = new URLSearchParams(search);
    rest.delete("view");
    navigate(`/admin/review${rest.toString() ? `?${rest.toString()}` : ""}`, { replace: true });
  }, [load.phase, mayDecide, view, search]); // eslint-disable-line react-hooks/exhaustive-deps

  const find = async (e: FormEvent) => {
    e.preventDefault();
    await findFor(query.trim());
  };
  // `?find=B-71.2` (or a draft id) lands with the search made: the door the old /admin/proposals links and the
  // connector's "find it here" links come in through.
  const findParam = new URLSearchParams(search).get("find")?.trim() ?? "";
  // Made once the page has read what waits and the history it was sent, so a decided code is found too.
  const readyToFind = load.phase === "ready" && (!mayDecide || desk.decided.length > 0 || desk.heldState !== "loading");
  useEffect(() => {
    if (!signedIn || !findParam || !readyToFind) return;
    setQuery(findParam);
    void findFor(findParam);
  }, [signedIn, findParam, readyToFind, desk.decided.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function findFor(q: string) {
    if (!q) return setFound(null);
    try {
      const r = await fetch(`/api/admin/review/find?q=${encodeURIComponent(q)}`, { headers: headers() });
      const body = (await r.json().catch(() => ({}))) as { items?: InboxItem[]; code?: string | null };
      const items = r.ok ? body.items ?? [] : [];
      // Nothing waiting has it: it may have been decided. The history the page was sent is searched first, and then, once,
      // further back (the most the server sends), so an old code is found and never called a code that does not exist.
      const among = (rows: typeof desk.decided) => rows.find((d) => d.code && matchesFind(q, { id: d.id, code: d.code, batchId: d.batchId, batchCode: d.batchCode }));
      let searched = desk.decided.length;
      let done = items.length ? undefined : among(desk.decided);
      if (!items.length && !done && mayDecide && desk.decidedDepth < DECIDED_MAX) {
        const deeper = await desk.loadDecided(DECIDED_MAX);
        if (deeper) {
          searched = deeper.length;
          done = among(deeper);
        }
      }
      setFound({ q, items, code: body.code ?? null, searched, ...(done ? { decided: { code: body.code ?? done.code!, at: done.at } } : {}) });
    } catch {
      setFound({ q, items: null, code: null, searched: 0 });
    }
  }

  const day = (iso: string | null) => (iso ? i18n.date(new Date(iso), { day: "numeric", month: "short" }) : null);

  const failed = (answer?.sections ?? []).filter((s) => s.state === "failed").map((s) => s.source);
  const readable = (answer?.sections ?? []).filter((s) => s.state === "ok" || s.state === "failed");
  const forbidden = !!answer && readable.length === 0;
  // Whether anything is listed at all. The number the page SAYS is the one count (DecisionsLine), the server's.
  const waiting = counts.waiting;
  const heldCount = desk.heldState === "ok" ? desk.held.length : 0;
  const foundIds = useMemo(() => new Set((found?.items ?? []).filter((i) => i.source === "connector").map((i) => i.key.slice(i.key.lastIndexOf(":") + 1))), [found]);
  const foundCode = found?.code ?? null;

  const failedNames = failed.map((s) => titles[s]).join(", ");

  const row = (item: InboxItem) =>
    arrange?.card?.(item, () => void refresh()) ??
    (item.source === "structure" ? (
      <OrgDraftRow
        key={item.key}
        item={item}
        onDone={(said) => {
          setNotice(said);
          void refresh();
        }}
      />
    ) : item.source === "sera" && item.holds ? (
      <SeraListRow key={item.key} item={item} onChanged={() => void refresh()} />
    ) : (
      <InboxRow key={item.key} item={item} />
    ));

  const more = async (source: InboxSource, all?: number) => {
    setReading(source);
    await (all ? showAll(source, all) : showMore(source));
    setReading(null);
  };
  const unknownWord = t({ context: "review inbox: a queue that did not load has no number", message: "unknown" });
  /** A kind's number as the page says it: the server's count, or "unknown" when its queue did not load. */
  const countOf = (g: InboxGroup) => (g.count === null ? unknownWord : String(g.count));

  /**
   * One kind's section of the list; inside an arrangement its heading sits one level under the group's, drawn smaller.
   * `alone`: the only kind in its group. A heading there that would carry no number (a kind listed apart, in a place)
   * says only what the group's own heading already says, so it is kept for a screen reader and not drawn.
   */
  const kind = (g: InboxGroup, alone = false) => {
    const KindHeading = arrange ? "h3" : "h2";
                  const { source: s, items } = g;
                  const quietHeading = !!arrange && alone && inPlace && LISTED_NOT_COUNTED.includes(s) && !g.blocked && g.count !== null;
                  const headingClass = quietHeading ? "sr-only" : arrange ? "font-display text-lg font-bold text-card-foreground" : H2;
                  // The connector's cards are its own read, whole: its number here is that read's when the list's is unknown.
                  if (s === "connector" && desk.state === "ok") return <ConnectorWaiting key={s} desk={desk} title={titles[s]} count={g.count ?? desk.changes.length} found={foundIds} />;
                  return (
                    <section key={s} className="space-y-3" aria-labelledby={`review-${s}`} data-testid={`kind-${s}`}>
                      <KindHeading id={`review-${s}`} className={headingClass} data-review-kind-heading={quietHeading ? "quiet" : "shown"}>
                        {titles[s]}
                        {" "}
                        {inPlace && LISTED_NOT_COUNTED.includes(s) ? null : <span className={`${CHIP_SOFT} ml-1 align-middle`} data-testid={`count-${s}`}>{countOf(g)}</span>}
                        {g.blocked ? (
                          <>
                            {" "}
                            <span className={`${CHIP_BLOCKED} align-middle`}>
                              <Plural context="review inbox: a kind's heading" value={g.blocked} one="# blocked" other="# blocked" />
                            </span>
                          </>
                        ) : null}
                      </KindHeading>
                      {g.count === null ? (
                        <p className={HINT} role="status" data-testid={`unknown-${s}`}>
                          {items.length ? (
                            <Trans context="review inbox: a queue that did not load">This queue did not load in full, so how many wait here is unknown. What did load is listed.</Trans>
                          ) : (
                            <Trans context="review inbox: a queue that did not load">This queue did not load, so how many wait here is unknown. It may hold something.</Trans>
                          )}
                        </p>
                      ) : null}
                      {items.length ? <ul className="space-y-2">{items.map(row)}</ul> : null}
                      {g.more ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <button type="button" className={BTN_SECONDARY} disabled={reading !== null} onClick={() => void more(s)} data-testid={`more-${s}`}>
                            {reading === s ? <Trans context="review inbox: more rows of one kind">Reading more</Trans> : <Trans context="review inbox: more rows of one kind">Show more</Trans>}
                          </button>
                          {g.count !== null && Math.min(g.atLeast, INBOX_ROWS_MAX) - items.length > INBOX_PAGE ? (
                            // What a press brings is what the read can send (`atLeast`, held to the most one read sends),
                            // which is below the queue's number when the queue is longer than that: say how many, never "all".
                            <button type="button" className={BTN_SECONDARY} disabled={reading !== null} onClick={() => void more(s, Math.min(g.atLeast, INBOX_ROWS_MAX))} data-testid={`all-${s}`}>
                              {g.count > Math.min(g.atLeast, INBOX_ROWS_MAX) ? <ShowFirst n={Math.min(g.atLeast, INBOX_ROWS_MAX)} /> : <ShowAll n={g.count} />}
                            </button>
                          ) : null}
                          <p className={HINT} data-testid={`showing-${s}`}>
                            <Showing shown={items.length} of={g.count ?? g.atLeast} />
                          </p>
                        </div>
                      ) : null}
                      {g.capped && items[0] ? (
                        <p className={HINT} data-testid={`capped-${s}`}>
                          <Showing shown={items.length} of={g.count ?? g.atLeast} />{" "}
                          <Trans context="review inbox: a queue too long to list here">This list stops here. The rest are on this queue's own page.</Trans>{" "}
                          <Link href={items[0].decideAt} className={LINK}>
                            {sourceText(s, i18n).door}
                          </Link>
                        </p>
                      ) : null}
                    </section>
                  );
  };

  /** The list arranged by the place that draws it (the Hall): its Next card, then its groups, each with its heading and line. */
  const arranged = (shown: InboxGroup[]) => {
    if (!arrange) return null;
    // Never an application: nobody who applied is put first (the founder's rule).
    const first = orderInbox(shown.flatMap((g) => g.items).filter((i) => !LISTED_NOT_COUNTED.includes(i.source)))[0];
    return (
      <>
        {first && arrange.next ? arrange.next(first, row(first)) : null}
        {arrange.groups.map((G) => {
          const inG = shown.filter((g) => arrange.groupOf(g.source) === G.key);
          if (!inG.length) return null;
          return (
            <section key={G.key} className="space-y-4" aria-labelledby={`review-group-${G.key}`} data-review-group={G.key}>
              <h2 id={`review-group-${G.key}`} className={H2}>{G.title}</h2>
              <p className={HINT}>{G.line}</p>
              {inG.map((g) => kind(g, inG.length === 1))}
            </section>
          );
        })}
      </>
    );
  };

  const foundBlock = found ? (
                <div aria-live="polite" className="space-y-2">
                  {found.items === null ? (
                    <p className={HINT}>
                      <Trans context="review inbox: find failed">The search did not run. Try again.</Trans>
                    </p>
                  ) : found.items.length === 0 && found.decided ? (
                    <p className={HINT} data-testid="found-decided">
                      <FoundDecided code={found.decided.code} day={day(found.decided.at)} />{" "}
                      <Link href={here("?view=decided")} className={LINK}>
                        <Trans context="review inbox: find">Open Decided</Trans>
                      </Link>
                    </p>
                  ) : found.items.length === 0 ? (
                    <p className={HINT}>
                      {foundCode ? (
                        // Says where it looked, so "nothing" is never read as "it never existed": what waits, and the decisions
                        // the page could search (a reader without the connector has no history, and says only what waits).
                        found.searched >= 2 ? (
                          <Trans context="review inbox: nothing found for a code">No {foundCode} that you may see, among what waits and the {found.searched} most recent decisions.</Trans>
                        ) : found.searched === 1 ? (
                          <Trans context="review inbox: nothing found for a code, one decision">No {foundCode} that you may see, among what waits and the most recent decision.</Trans>
                        ) : (
                          <Trans context="review inbox: nothing found for a code, no history">No {foundCode} that you may see, among what waits.</Trans>
                        )
                      ) : (
                        <Trans context="review inbox: nothing found">Nothing waiting matches that.</Trans>
                      )}
                    </p>
                  ) : (
                    <ul className="space-y-2">{found.items.map(row)}</ul>
                  )}
                </div>
  ) : null;

  return (
    <>
      <div className={inPlace ? "" : `${WORLD} py-8 sm:py-12`}>
        <div className={inPlace ? "space-y-8" : "mx-auto max-w-2xl space-y-8 px-4"}>
          {inPlace ? foundBlock : <header className="space-y-2">
            <p className={EYEBROW}>
              <Trans context="review inbox: eyebrow">Waiting on the people who decide</Trans>
            </p>
            <h1 className={H1}>
              <Trans context="review inbox: h1">Review</Trans>
            </h1>
            <p className={LEDE}>
              <Trans context="review inbox: lede">Everything waiting on you, from every queue, in one list. Decide what you can on its row. The rest opens where it is decided.</Trans>
            </p>
            {answer && !forbidden ? (
              <p className={HINT} role="status" aria-live="polite" data-testid="inbox-status">
                <DecisionsLine counts={counts} held={heldCount} />
              </p>
            ) : null}
          </header>}

          {signedOut ? (
            <p className={HINT}>
              <Trans context="review inbox">This page is for people who decide suggestions here.</Trans>{" "}
              <Link href="/login" className={LINK}>
                <Trans context="review inbox">Sign in to see it</Trans>
              </Link>
            </p>
          ) : null}

          {!signedOut && !forbidden && !inPlace ? (
            <form onSubmit={find} className="space-y-2" role="search">
              <label htmlFor="review-find" className={LABEL}>
                <Trans context="review inbox: find">Find by code</Trans>
              </label>
              <div className="flex gap-2">
                <input
                  id="review-find"
                  className={`${FIELD} min-w-0 flex-1`}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t({ context: "review inbox: find, an example code", message: "B-71" })}
                  autoCapitalize="characters"
                  autoComplete="off"
                />
                <button type="submit" className={BTN_SECONDARY}>
                  <Trans context="review inbox: find button">Find</Trans>
                </button>
              </div>
              {foundBlock}
            </form>
          ) : null}

          {!signedOut && load.phase === "loading" ? (
            <p className={HINT}>
              <Trans context="review inbox: loading">Reading what is waiting.</Trans>
            </p>
          ) : null}

          {!signedOut && load.phase === "failed" ? (
            <div className={`${QUIET} space-y-2`}>
              <p className="text-base text-foreground">
                <Trans context="review inbox: failed">This list did not load. Suggestions may be waiting.</Trans>
              </p>
              <button type="button" className={BTN_SECONDARY} onClick={() => void read()}>
                <Trans context="review inbox: try again">Try again</Trans>
              </button>
            </div>
          ) : null}

          {forbidden ? (
            <p className={HINT}>
              <Trans context="review inbox: forbidden">This page is for people who decide suggestions. What you sent waits on</Trans>{" "}
              <Link href="/governance/work" className={LINK}>
                <Trans context="review inbox: forbidden link">Review</Trans>
              </Link>
              .
            </p>
          ) : null}

          {answer && !forbidden && !inPlace ? (
            <nav aria-label={t({ context: "review inbox: views", message: "Views" })} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:gap-2">
              <Link href={here("")} className={view === "waiting" ? TAB_ON : TAB_OFF} aria-current={view === "waiting" ? "page" : undefined}>
                <Trans context="review inbox: views">Waiting</Trans>
              </Link>
              {mayDecide ? (
                <>
                  <Link href={here("?view=decided")} className={view === "decided" ? TAB_ON : TAB_OFF} aria-current={view === "decided" ? "page" : undefined} data-testid="tab-decided">
                    <Trans context="review inbox: views">Decided</Trans>
                  </Link>
                  <Link href={here("?view=batches")} className={view === "batches" ? TAB_ON : TAB_OFF} aria-current={view === "batches" ? "page" : undefined} data-testid="tab-batches">
                    <Trans context="review inbox: views">Batches</Trans>
                  </Link>
                </>
              ) : null}
            </nav>
          ) : null}


          {answer && !forbidden && view === "batches" && mayDecide ? (
            <div className={inPlace ? "min-w-0" : WIDE} data-testid="batches-view">
              <Suspense
                fallback={
                  <p className={HINT}>
                    <Trans context="review inbox: batches view">Reading the batches.</Trans>
                  </p>
                }
              >
                <ProposalsDesk embedded onDecided={() => void refresh()} />
              </Suspense>
            </div>
          ) : null}

          {answer && !forbidden && view === "decided" && mayDecide ? (
            desk.state === "ok" && desk.decided.length ? (
              <section className="space-y-4" aria-labelledby="review-decided">
                <h2 id="review-decided" className={H2}>
                  <Trans context="review inbox: decided">Decided, newest first</Trans>
                </h2>
                {desk.decided.map((d) => (
                  <DecidedCard key={d.id} d={d} zone={desk.zone} onPutBack={desk.putBack} found={!!found?.decided && matchesFind(found.q, { id: d.id, code: d.code, batchId: d.batchId, batchCode: d.batchCode })} />
                ))}
              </section>
            ) : desk.state === "failed" ? (
              <p className={HINT} role="alert">
                <Trans context="review inbox: decided">Decided did not load. Try again.</Trans>
              </p>
            ) : desk.state === "ok" ? (
              <p className={HINT}>
                <Trans context="review inbox: decided">Nothing has been decided here yet.</Trans>
              </p>
            ) : null
          ) : null}

          {answer && !forbidden && (view === "waiting" || !mayDecide) ? (
            <div className="space-y-8">
              {failed.length ? (
                <div className={`${QUIET} space-y-2`} role="alert">
                  <p className="text-base text-foreground">
                    <Trans context="review inbox: part failed">Some of what waits did not load: {failedNames}. Suggestions may be waiting there.</Trans>
                  </p>
                  <button type="button" className={BTN_SECONDARY} onClick={() => void read()}>
                    <Trans context="review inbox: try again">Try again</Trans>
                  </button>
                </div>
              ) : null}
              {waiting === 0 && !failed.length ? (
                <p className={HINT}>
                  <Trans context="review inbox: empty">Nothing is waiting on you.</Trans>
                </p>
              ) : inPlace ? null : (
                <p className={HINT} data-testid="inbox-order">
                  <Trans context="review inbox: the order of the list">In each kind: what is blocked comes first, then what lapses soonest, then the oldest. What carries no date comes last, in the order its own queue keeps.</Trans>
                </p>
              )}
              {!inPlace && (groups.length > 1 || tags.length) ? (
                // On a phone the tags are ONE row that scrolls sideways, like the views above (ten of them wrapped over the
                // whole first screen, QA 28 Nov 2026); from `sm` up they wrap as before.
                <div role="group" aria-label={t({ context: "review inbox: tags", message: "Show only where it came from" })} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" data-testid="kinds">
                  {groups.map((g) => {
                    const on = tags.includes(g.source);
                    return (
                      <button key={g.source} type="button" aria-pressed={on} onClick={() => toggleTag(g.source)} className={`${on ? TAG_ON : CHIP_SOFT} min-h-11 shrink-0 whitespace-nowrap px-3 text-sm sm:whitespace-normal`} data-testid={`tag-${g.source}`}>
                        {titles[g.source]} <span aria-hidden="true">·</span> {countOf(g)}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              {tags.length ? (
                <p className={HINT} data-testid="only-kind" role="status">
                  <OnlyKind title={tags.map((s) => titles[s]).join(", ")} />{" "}
                  <Trans context="review inbox: tags">The count above is of everything, whatever is shown.</Trans>{" "}
                  <button type="button" className={LINK} onClick={() => setTags([])} data-testid="tags-clear">
                    <Trans context="review inbox: one kind">Show everything</Trans>
                  </button>
                </p>
              ) : null}
              {tags.length && !groups.some((g) => tags.includes(g.source)) ? (
                <p className={HINT} data-testid="tags-empty">
                  <Trans context="review inbox: tags">Nothing of that kind is waiting on you.</Trans>
                </p>
              ) : null}
              {notice ? (
                <p className="text-sm text-foreground" role="status" data-testid="row-notice">
                  {notice}
                </p>
              ) : null}
              {arrange ? arranged(groups.filter((g) => !tags.length || tags.includes(g.source))) : groups.filter((g) => !tags.length || tags.includes(g.source)).map((g) => kind(g))}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** "B-71 was decided on 20 Nov. It is under Decided." A code decided on no known day says so without the day. */
function FoundDecided({ code, day }: { code: string; day: string | null }) {
  return day ? (
    <Trans context="review inbox: find a decided code">{code} was decided on {day}. It is under Decided.</Trans>
  ) : (
    <Trans context="review inbox: find a decided code">{code} was decided. It is under Decided.</Trans>
  );
}

/** "Show all 238" */
function ShowAll({ n }: { n: number }) {
  return <Trans context="review inbox: more rows of one kind">Show all {n}</Trans>;
}

/** "Show the first 1000": what a press brings from a queue longer than one read sends. */
function ShowFirst({ n }: { n: number }) {
  return <Trans context="review inbox: more rows of one kind">Show the first {n}</Trans>;
}

/** "Showing 10 of 23." */
function Showing({ shown, of }: { shown: number; of: number }) {
  return <Trans context="review inbox: more rows of one kind">Showing {shown} of {of}.</Trans>;
}

/** "Showing only Org chart drafts." */
function OnlyKind({ title }: { title: string }) {
  return <Trans context="review inbox: one kind">Showing only {title}.</Trans>;
}

/** The review list on its own page, in the site's shell. */
function AdminReview() {
  return (
    <Layout>
      <AdminReviewBody />
    </Layout>
  );
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(AdminReview);
