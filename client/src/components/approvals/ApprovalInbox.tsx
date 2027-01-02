/**
 * THE APPROVAL INBOX (role journey L13, part A): everything the connector
 * proposed and a person alone may do. Each card says who proposed it, when,
 * when it lapses, and what changes in plain words (before, after). Approve or
 * Decline one, or tick several and approve them together.
 *
 * ONE DESK, FOLDED BY KIND (the lead, 8 Dec 2026: option A). Cards sit in
 * groups by kind (roles and structure, settings and page words, seatings, the
 * map), each group folds, and each card folds to one line (title, who, when,
 * "Fix first" when it cannot be approved as it is) that opens to its words and
 * acts. Filters show what is ready, what needs a fix first, and what lapses
 * soon. Ticks stay inside one group, so one press never approves two kinds.
 * The shape is `./inboxGroups.ts`; who may approve is still the route's.
 *
 * Approving runs that thing's own admin route as THE PERSON PRESSING IT, so a
 * person without the power is told no by the route and the card stays. One
 * column, 44 pixel buttons, nothing that needs a wide screen: it is the page a
 * steward opens on a phone.
 *
 * WHERE IT LIVES (the lead, 27 Nov 2026: "/approvals becomes a view of Your work"). It is the Approvals section of
 * Your work (`/governance/work#approvals`), and the same component sits in Admin. Inside Your work a person the
 * inbox is not for sees no section at all (`hideRefused`), the way every other section of that page follows its
 * own key, and the page learns what the read found through `onRead`, so its summary can count what waits here.
 * Nothing about who may approve moved: the route still decides, as the person.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link } from "wouter";
import { ArrowRight, ChevronDown, ChevronRight } from "lucide-react";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, HINT, LINK, TICK, TILE } from "@/components/journey/look";
import { byArrival } from "@/components/governance/deciderOrder";
import { draftPageHref } from "@shared/orgDraftView";
import type { PlainChanges } from "@shared/approvalChanges";
import ApprovalChanges from "./ApprovalChanges";
import RoleIdsList from "@/components/RoleIdsList";
import type { RoleIdsView } from "@shared/roleIdsValue";
import { FILTERS, filterCounts, grouped, keeps, lapsesSoon, needsFix, tickable, type Filter, type GroupKey } from "./inboxGroups";

interface Card {
  id: string;
  kind: string;
  title: string;
  by: string;
  at: string | null;
  expiresAt: string | null;
  words: { what: string; before: string; after: string };
  canRevert: boolean;
  decision: { state: string; by: string | null; at: string } | null;
  state: string;
  /** A connector's role change (`draft:<id>`): how many changes its draft holds. */
  changes?: number;
  /** When a decided one left the list, for a close that writes no decision (done by hand, lapsed). */
  resolvedAt?: string | null;
  /** Page words: what it changes, field by field, in place of the stored block (6B item 9). */
  plain?: PlainChanges;
  /** Page words whose live words moved since filing: its own route would refuse it as it is. */
  moved?: boolean;
  /** When moved: what filing it again on today's words would change (empty: today already says it). */
  today?: PlainChanges | null;
  /** A proposal closed by filing it again: the one that took its place. */
  refiledAs?: string;
  /** A connector's role change that publishing would refuse as it is: why, in publishing's own words. */
  blocked?: string | null;
  /** A setting that holds role ids: each id with its name on the chart, or null when no role has it (8 Dec 2026). */
  roles?: { before: RoleIdsView; after: RoleIdsView };
}

const DRAFT_PREFIX = "draft:";
/** How long a refusal stays on screen. */
const REFUSAL_MS = 12_000;

/** What the read found, for the page around the inbox. `waiting` is 0 unless the read answered. */
export interface InboxRead {
  state: "ok" | "refused" | "failed";
  waiting: number;
}

/** A decided card's state as words. A state the page does not know shows nothing, never the raw word. */
const DECIDED_WORDS: Record<string, MessageDescriptor> = {
  approved: msg({ message: "Approved", context: "approval inbox: a decided proposal" }),
  declined: msg({ message: "Declined", context: "approval inbox: a decided proposal" }),
  expired: msg({ message: "Lapsed", context: "approval inbox: a decided proposal" }),
  reverted: msg({ message: "Put back", context: "approval inbox: a decided proposal" }),
  // A seating somebody filled by hand in Admin, closed with "Already seated by hand" (agentProposals.ts `/resolve`).
  taken: msg({ message: "Done by hand", context: "approval inbox: a decided proposal" }),
  dismissed: msg({ message: "Dismissed", context: "approval inbox: a decided proposal" }),
  // A draft published through another door: its own page, the role editor, the circles map, a vote.
  published: msg({ message: "Published", context: "approval inbox: a decided proposal" }),
};

/** Each group's name. */
const GROUP_WORDS: Record<GroupKey, MessageDescriptor> = {
  roles: msg({ message: "Roles and structure", context: "approval inbox: a group of proposals" }),
  settings: msg({ message: "Settings and page words", context: "approval inbox: a group of proposals" }),
  seatings: msg({ message: "Seatings", context: "approval inbox: a group of proposals" }),
  map: msg({ message: "The village map", context: "approval inbox: a group of proposals" }),
  other: msg({ message: "Other proposals", context: "approval inbox: a group of proposals" }),
};

/** Each filter's name. */
const FILTER_WORDS: Record<Filter, MessageDescriptor> = {
  all: msg({ message: "All", context: "approval inbox: a filter" }),
  ready: msg({ message: "Ready for you", context: "approval inbox: a filter" }),
  fix: msg({ message: "Fix first", context: "approval inbox: a filter" }),
  soon: msg({ message: "Lapses soon", context: "approval inbox: a filter" }),
};


/** Now and If you approve, set into the card's tile on the panel's own surface (a tile is never inside a tile). */
const INSET = "rounded-lg border border-border bg-card px-3 py-2";

export default function ApprovalInbox({
  headers,
  hideRefused = false,
  onRead,
}: {
  headers: () => Record<string, string>;
  /** Draw nothing for a person the inbox is not for (Your work), in place of the sentence Admin shows. */
  hideRefused?: boolean;
  /** Told after every read what it found. */
  onRead?: (read: InboxRead) => void;
}) {
  const { t, i18n } = useLingui();
  const [waiting, setWaiting] = useState<Card[] | null>(null);
  const [decided, setDecided] = useState<Card[]>([]);
  const [state, setState] = useState<"ok" | "refused" | "failed">("ok");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  /** The one group whose cards are ticked: approving several together never mixes kinds. */
  const [pickedGroup, setPickedGroup] = useState<GroupKey | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  /** Cards a person opened or closed; a card nobody touched is folded to its line. */
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  /** Groups a person folded; every group starts open. */
  const [folded, setFolded] = useState<Partial<Record<GroupKey, boolean>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  // Held in a ref, so a page passing a fresh function each render never makes the inbox read again.
  const told = useRef(onRead);
  told.current = onRead;
  const day = (iso: string | null) => (iso ? i18n.date(new Date(iso), { day: "numeric", month: "short" }) : "");

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/approval-inbox", { headers: headers() });
      if (r.status === 401 || r.status === 403) {
        setState("refused");
        told.current?.({ state: "refused", waiting: 0 });
        return;
      }
      if (!r.ok) throw new Error("read failed");
      const d = (await r.json()) as { waiting?: Card[]; decided?: Card[] };
      const rows = Array.isArray(d?.waiting) ? d.waiting : [];
      // Decider calm: oldest first, by arrival and nothing else (governance/deciderOrder.ts).
      setWaiting(byArrival(rows, (c) => c.at));
      setDecided(Array.isArray(d?.decided) ? d.decided : []);
      setPicked({});
      setPickedGroup(null);
      setState("ok");
      told.current?.({ state: "ok", waiting: rows.length });
    } catch {
      setState("failed");
      told.current?.({ state: "failed", waiting: 0 });
    }
  }, [headers]);

  useEffect(() => {
    void load();
  }, [load]);

  /** File page words again on today's words: a new waiting proposal with the same edits. Nothing is applied. */
  const refile = async (id: string) => {
    setBusy(id);
    try {
      const r = await fetch(`/api/approval-inbox/${encodeURIComponent(id)}/refile`, { method: "POST", headers: headers(), body: "{}" });
      const d = (await r.json().catch(() => ({}))) as { message?: string };
      if (!r.ok) toast.error(d.message ?? t`That could not be done`);
      else toast.success(t({ message: `Filed again on today's words. It waits here to be approved.`, context: "approval inbox" }));
    } finally {
      setBusy(null);
      void load();
    }
  };

  const post = async (id: string, action: "approve" | "decline" | "revert") => {
    setBusy(id);
    try {
      const r = await fetch(`/api/approval-inbox/${encodeURIComponent(id)}/${action}`, { method: "POST", headers: headers(), body: "{}" });
      const d = (await r.json().catch(() => ({}))) as { message?: string };
      // A refusal stays on screen until read: a toast that left in four seconds read as "nothing happened" (7 Dec 2026).
      if (!r.ok) toast.error(d.message ?? t`That could not be done`, { duration: REFUSAL_MS });
      else toast.success(action === "approve" ? t({ message: `Approved`, context: "approval inbox" }) : action === "decline" ? t({ message: `Declined`, context: "approval inbox" }) : t({ message: `Put back`, context: "approval inbox" }));
    } finally {
      setBusy(null);
      void load();
    }
  };

  /**
   * A seating a holder already made by hand in Admin. Approve would ask the holders route to seat the person a second
   * time and be refused, and Decline would record a no that is not true, so this closes it as done. It is the route
   * the connector card used (`POST /api/agent-proposals/:id/resolve`), with its own gate: an admin or a holder of
   * the power to fill roles.
   */
  const seatedByHand = async (id: string) => {
    setBusy(id);
    try {
      const r = await fetch(`/api/agent-proposals/${encodeURIComponent(id)}/resolve`, { method: "POST", headers: headers(), body: JSON.stringify({ status: "taken" }) });
      const d = (await r.json().catch(() => ({}))) as { message?: string };
      if (!r.ok) toast.error(d.message ?? t`That could not be done`);
      else toast.success(t({ message: `Marked done by hand`, context: "approval inbox: a seating made by hand" }));
    } finally {
      setBusy(null);
      void load();
    }
  };

  const approvePicked = async () => {
    const ids = Object.keys(picked).filter((id) => picked[id]);
    if (!ids.length) return;
    setBusy("batch");
    try {
      const r = await fetch("/api/approval-inbox/approve-batch", { method: "POST", headers: headers(), body: JSON.stringify({ ids }) });
      const d = (await r.json().catch(() => ({}))) as { results?: Array<{ id: string; ok: boolean; message?: string }> };
      const failed = (d.results ?? []).filter((x) => !x.ok);
      if (!r.ok) toast.error(t`That could not be done`);
      else if (failed.length > 1) {
        const n = failed.length;
        const first = failed[0].message || "";
        toast.error(t({ message: `${n} could not be approved. The first: ${first}`, context: "approval inbox: several refused at once" }), { duration: REFUSAL_MS });
      } else if (failed.length) toast.error(failed[0].message || t`Some could not be approved`, { duration: REFUSAL_MS });
      else toast.success(t({ message: `Approved`, context: "approval inbox" }));
    } finally {
      setBusy(null);
      void load();
    }
  };

  /** What a card shows when it is open: what changes, why it cannot be approved yet, and its acts. */
  const cardBody = (c: Card) => {
    const isDraft = c.id.startsWith(DRAFT_PREFIX);
    const changes = typeof c.changes === "number" ? c.changes : 0;
    return (
      <>
        {c.plain ? (
          <div className="space-y-3">
            <div className={INSET}>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                <Trans context="approval inbox: page words, field by field">What changes</Trans>
              </p>
              <ApprovalChanges plain={c.plain} testId={`plain-${c.id}`} />
            </div>
            {c.moved ? (
              <div className={`${INSET} border-notice/60`} data-testid={`moved-${c.id}`}>
                <p className="text-sm text-foreground">
                  <Trans context="approval inbox: page words moved since filing">The page's words changed after this was filed, so it cannot be approved as it is.</Trans>
                </p>
                {c.today && c.today.changes.length ? (
                  <>
                    <p className="mt-2 text-xs font-semibold uppercase tracking-widest text-notice">
                      <Trans context="approval inbox: page words moved since filing">Filed again on today's words, it would change</Trans>
                    </p>
                    <ApprovalChanges plain={c.today} testId={`today-${c.id}`} />
                    <p className={`${HINT} mt-2`}>
                      <Trans context="approval inbox: page words moved since filing">Filing again makes a new proposal that waits here. Nothing changes on the page until somebody approves it.</Trans>
                    </p>
                  </>
                ) : (
                  <p className={`${HINT} mt-2`}>
                    <Trans context="approval inbox: page words moved since filing">Today's words already say this. Decline it: nothing is left to change.</Trans>
                  </p>
                )}
              </div>
            ) : null}
          </div>
        ) : (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div className={INSET}>
              <dt className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                <Trans context="approval inbox">Now</Trans>
              </dt>
              <dd className="whitespace-pre-line break-words text-foreground">
                {c.roles ? <RoleIdsList view={c.roles.before} testId={`roles-before-${c.id}`} /> : c.words.before}
              </dd>
            </div>
            <div className={`${INSET} border-notice/60`}>
              <dt className="text-xs font-semibold uppercase tracking-widest text-notice">
                <Trans context="approval inbox">If you approve</Trans>
              </dt>
              <dd className="whitespace-pre-line break-words text-foreground">
                {c.roles ? <RoleIdsList view={c.roles.after} testId={`roles-after-${c.id}`} /> : c.words.after}
              </dd>
            </div>
          </dl>
        )}
        {c.blocked ? (
          <div className={`${INSET} mt-3 border-notice/60`} data-testid={`blocked-${c.id}`}>
            <p className="text-sm text-foreground">{c.blocked}</p>
          </div>
        ) : null}
        {isDraft ? (
          <p className={`${HINT} mt-2 flex flex-wrap items-center gap-x-3 gap-y-1`}>
            <span data-testid={`draft-changes-${c.id}`}>
              <Plural value={changes} one="# change" other="# changes" />
            </span>
            <Link href={draftPageHref(c.id.slice(DRAFT_PREFIX.length))} className={`${LINK} group inline-flex min-h-11 items-center gap-1`}>
              <Trans context="approval inbox: a connector's role change">Read the draft</Trans>
              <ArrowRight className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {/* A draft with no change in it has nothing to publish: only Decline, as the connector card had. */}
          {c.moved ? (
            c.today && c.today.changes.length ? (
              <button type="button" className={BTN_PRIMARY} disabled={busy !== null} onClick={() => void refile(c.id)} data-testid={`refile-${c.id}`}>
                <Trans context="approval inbox: page words moved since filing">File again on today's words</Trans>
              </button>
            ) : null
          ) : (isDraft && changes === 0) || c.blocked ? null : (
            <button type="button" className={(waiting?.length ?? 0) === 1 ? BTN_PRIMARY : BTN_NOTICE} disabled={busy !== null} onClick={() => void post(c.id, "approve")} data-testid={`approve-${c.id}`}>
              <Trans context="approval inbox">Approve</Trans>
            </button>
          )}
          {c.kind === "seating" ? (
            <button type="button" className={BTN_SECONDARY} disabled={busy !== null} onClick={() => void seatedByHand(c.id)}>
              <Trans context="approval inbox: a seating made by hand">Already seated by hand</Trans>
            </button>
          ) : null}
          <button type="button" className={BTN_SECONDARY} disabled={busy !== null} onClick={() => void post(c.id, "decline")} data-testid={`decline-${c.id}`}>
            <Trans context="approval inbox">Decline</Trans>
          </button>
        </div>
      </>
    );
  };

  if (state === "refused") {
    if (hideRefused) return null;
    return (
      <p className={HINT} data-testid="inbox-refused">
        <Trans>The approval inbox is for admins and for holders of the powers it covers.</Trans>
      </p>
    );
  }
  if (state === "failed") {
    return (
      <div className="space-y-2" data-testid="inbox-failed">
        <p className={HINT}>
          <Trans>The approval inbox could not be read. Reload to try again.</Trans>
        </p>
        <button type="button" className={BTN_SECONDARY} onClick={() => void load()}>
          <Trans context="approval inbox: retry a failed read">Try again</Trans>
        </button>
      </div>
    );
  }
  if (!waiting) return null;
  const now = Date.now();
  const counts = filterCounts(waiting, now);
  // The filter in force: a chosen filter whose last card left (declined, approved, lapsed) falls back to All, so the desk
  // never shows "nothing in this state" with its filter bar gone and no way back (Night QA 2, 8 Dec 2026).
  const active: Filter = filter !== "all" && counts[filter] === 0 ? "all" : filter;
  const shown = waiting.filter((c) => keeps(active, c, now));
  const groups = grouped(shown);
  // Alone, a card opens by itself: there is nothing to fold it away from.
  const isOpen = (id: string) => opened[id] ?? waiting.length === 1;
  const groupOpen = (k: GroupKey) => !folded[k];
  const pickedIds = Object.keys(picked).filter((id) => picked[id]);
  /** Tick a card. Ticks stay inside one group, so ticking in another group starts over there. */
  const tick = (g: GroupKey, id: string, on: boolean) => {
    if (pickedGroup !== g) {
      setPickedGroup(g);
      setPicked(on ? { [id]: true } : {});
    } else setPicked((p) => ({ ...p, [id]: on }));
  };

  return (
    <div className="space-y-4" data-testid="approval-inbox">
      <ul className={`${HINT} list-disc space-y-1 pl-5`}>
        <li>
          <Trans context="approval inbox: how it works">Nothing here is live yet.</Trans>
        </li>
        <li>
          <Trans context="approval inbox: how it works">Approve runs the change as you, so it works only where you hold the power.</Trans>
        </li>
        <li>
          <Trans context="approval inbox: how it works">A proposal lapses seven days after it was filed.</Trans>
        </li>
      </ul>
      {waiting.length === 0 && (
        <p className={`${TILE} ${HINT}`}>
          <Trans context="approval inbox">Nothing is waiting.</Trans>
        </p>
      )}
      {waiting.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t({ message: "Show", context: "approval inbox: the filters, as a group" })} data-testid="inbox-filters">
          {FILTERS.filter((f) => f === "all" || counts[f] > 0).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={active === f}
              data-testid={`filter-${f}`}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === f ? "border-notice bg-notice text-background" : "border-border bg-card text-foreground hover:bg-muted"}`}
              onClick={() => {
                setFilter(f);
                setPicked({});
              }}
            >
              {i18n._(FILTER_WORDS[f])}
              <span className="tabular-nums">{counts[f]}</span>
            </button>
          ))}
        </div>
      )}
      {groups.map((g) => {
        const open = groupOpen(g.key);
        const fixes = g.cards.filter(needsFix).length;
        const tickables = g.cards.filter(tickable);
        const mine = pickedGroup === g.key ? pickedIds.filter((id) => g.cards.some((c) => c.id === id)) : [];
        const headId = `inbox-group-${g.key}`;
        const count = mine.length;
        return (
          <section key={g.key} className="rounded-xl border border-border" aria-labelledby={headId} data-testid={`group-${g.key}`}>
            <h3 id={headId} className="m-0">
              <button
                type="button"
                aria-expanded={open}
                data-testid={`group-toggle-${g.key}`}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setFolded((f) => ({ ...f, [g.key]: open }))}
              >
                <ChevronRight className={`size-5 shrink-0 text-muted-foreground motion-safe:transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true" />
                <span className="flex-1 font-display text-lg font-bold text-card-foreground">{i18n._(GROUP_WORDS[g.key])}</span>
                {fixes > 0 ? (
                  <span className={`${CHIP_SOFT} border-notice/60 text-foreground`}>
                    <Plural context="approval inbox: a group's cards that cannot be approved as they are" value={fixes} one="# to fix first" other="# to fix first" />
                  </span>
                ) : null}
                <span className={CHIP_SOFT} data-testid={`group-count-${g.key}`}>
                  {g.cards.length}
                </span>
              </button>
            </h3>
            {open && (
              <div className="space-y-3 px-3 pb-3 sm:px-4 sm:pb-4">
                {/* Approving several together appears once one is ticked, and only for this group. */}
                {mine.length > 0 && (
                  <button type="button" className={BTN_PRIMARY} disabled={busy !== null} onClick={() => void approvePicked()} data-testid={`approve-picked-${g.key}`}>
                    <Trans context="approval inbox">Approve {count} selected</Trans>
                  </button>
                )}
                <ul className="space-y-3">
                  {g.cards.map((c) => {
                    const soon = lapsesSoon(c, now);
                    const fix = needsFix(c);
                    const cardOpen = isOpen(c.id);
                    const bodyId = `inbox-body-${c.id}`;
                    return (
                      <li key={c.id} className={`${TILE} p-3 sm:p-4 ${soon || fix ? "border-notice/60" : ""}`} data-testid={`inbox-${c.id}`}>
                        <div className="flex items-start gap-3">
                          {tickables.length > 1 && tickable(c) ? (
                            <input
                              type="checkbox"
                              className={`${TICK} mt-2.5`}
                              checked={pickedGroup === g.key && !!picked[c.id]}
                              onChange={(e) => tick(g.key, c.id, e.target.checked)}
                              aria-label={c.title}
                            />
                          ) : null}
                          <button
                            type="button"
                            aria-expanded={cardOpen}
                            aria-controls={bodyId}
                            data-testid={`open-${c.id}`}
                            className="flex min-h-11 min-w-0 flex-1 items-start gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={() => setOpened((o) => ({ ...o, [c.id]: !cardOpen }))}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block break-words font-display text-base font-bold text-card-foreground sm:text-lg">{c.title}</span>
                              <span className={`${HINT} block`}>
                                {c.at ? <Trans context="approval inbox: a folded card's line">By {c.by}, {day(c.at)}</Trans> : <Trans context="approval inbox: a folded card's line, no date">By {c.by}</Trans>}
                                {c.expiresAt ? (
                                  <span className={soon ? "font-semibold text-notice" : undefined}>
                                    {" · "}
                                    <Trans context="approval inbox: when an undecided proposal lapses">Lapses {day(c.expiresAt)}.</Trans>
                                  </span>
                                ) : null}
                              </span>
                            </span>
                            {fix ? (
                              <span className={`${CHIP_SOFT} shrink-0 border-notice/60 text-foreground`} data-testid={`fix-${c.id}`}>
                                <Trans context="approval inbox: a card that cannot be approved as it is">Fix first</Trans>
                              </span>
                            ) : null}
                            <ChevronDown className={`mt-1 size-5 shrink-0 text-muted-foreground motion-safe:transition-transform ${cardOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                          </button>
                        </div>
                        {cardOpen && (
                          <div id={bodyId} className="mt-2">
                            {cardBody(c)}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        );
      })}
      {decided.length > 0 && (
        <details className="group rounded-xl border border-border/60 px-4 py-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-display text-lg font-bold text-card-foreground">
            <Trans>Decided in the last 30 days</Trans>
          </summary>
          <ul className="mt-2 space-y-3" aria-label={t({ message: `Decided`, context: "approval inbox" })}>
            {decided.map((c) => (
              <li key={c.id} className="border-t border-border pt-3 text-sm" data-testid={`decided-${c.id}`}>
                <p className="text-foreground">{c.title}</p>
                <p className={`${HINT} flex flex-wrap items-center gap-2`}>
                  {c.refiledAs ? (
                    <span className={CHIP_SOFT}>
                      <Trans context="approval inbox: a decided proposal">Filed again on today's words</Trans>
                    </span>
                  ) : DECIDED_WORDS[c.state] ? (
                    <span className={CHIP_SOFT}>{i18n._(DECIDED_WORDS[c.state])}</span>
                  ) : null}
                  {c.decision ? <span>{day(c.decision.at)}</span> : c.resolvedAt ? <span>{day(c.resolvedAt)}</span> : null}
                </p>
                {c.state === "approved" && c.canRevert && (
                  <button type="button" className={`${BTN_SECONDARY} mt-2`} disabled={busy !== null} onClick={() => void post(c.id, "revert")}>
                    <Trans context="approval inbox">Put it back</Trans>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
