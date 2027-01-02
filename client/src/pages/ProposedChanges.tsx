/**
 * FOLDED INTO /admin/review (the accepted cut C8, 27 Nov 2026). This file holds the desk (`ProposalsDesk`), which
 * /admin/review draws as its Batches view, unchanged, and the old page's address, which now lands there (the default
 * export; client/src/lib/proposalsFold.ts). Everything below describes the desk as it was on its own page and as it
 * is now inside the review page.
 *
 * /admin/proposals: every change an agent proposed, on one page (the lead, 11 Nov 2026), as cards (16 Nov 2026:
 * "show more like role cards in that design to make it easier for me to understand the batching, what's
 * changing, what's being proposed").
 *
 * Each batch is a card in the role card's shape (BatchCard): its title, who proposed it, when, how many changes,
 * where they land, and Accept all or Discard all, asked once on the card. Inside, each change is a card of its own
 * (ChangeCard): its kind in plain words with an icon, where it lands with a door to see that page live, plain
 * flags, and the change as before and after, word by word. Accept, Edit words and Discard act on that one change.
 *
 * ACCEPTING IS UNCHANGED. Whatever is accepted (one change or a whole batch) is read first by each change's own
 * validator (the dry run), and a problem shows on its own field with nothing accepted. Then each change runs
 * through its own route as this person, in order; one that fails keeps its reason on its card and the rest land.
 * WHAT BECAME OF IT IS SAID WHERE IT WAS PRESSED (PressAnswer.tsx, 23 Dec 2026): on that card while it is there, else in its
 * place in the list, right above what comes next.
 * Edits save to the server as they type, so leaving and coming back keeps them.
 *
 * The filter row narrows by waiting or decided, by kind, by page and by who proposed. Waiting comes first, OLDEST
 * batch first and oldest change first inside it (the lead, 17 Nov 2026), so the list is accepted in the order it was
 * proposed. "Recently decided" stays newest first.
 *
 * CONFLICTS (shared/proposalConflicts.ts). Two waiting changes that write the same thing each name the other; a
 * waiting change drafted before a later accept that wrote the same thing says it would put back older words. A
 * summary at the top counts them. Accepting a change that a later waiting one also writes asks once on its card.
 * Nothing is blocked: the person decides. "Recently decided" is a history of the same cards: what went live (and what the reader changed
 * first), or what was put aside, who decided and when, and the reason a change did not land.
 *
 * PROPOSE PUTTING IT BACK. An accepted change keeps what was live just before it (0400). Its history card offers
 * "Propose putting it back", which files a NEW proposal carrying that value; it waits here like any other and moves
 * nothing until a person accepts it. A change accepted before that release, or one of a kind that is never put back,
 * says why in one plain line (shared/proposalPutBack.ts).
 */
import { gardenGate } from "@/lib/gardenGate";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { scrollBehavior } from "@/components/natural/scrollBehavior";
import { Link, useLocation, useSearch } from "wouter";
import { foldedProposalsAddress } from "@/lib/proposalsFold";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import { authToken } from "@/lib/gameApi";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { CARD, EYEBROW, FIELD, H1, HINT, LABEL, LEDE, LINK, WORLD } from "@/components/journey/look";
import { CHANGE_FACES, faceOf, type ChangeFace } from "@shared/proposalReview";
import { conflictCounts, oldestFirst, staleVersionOf, waitingConflicts } from "@shared/proposalConflicts";
import { matchesFind, normalizeCode } from "@shared/proposedChanges";
import BatchCard, { HistoryBatch } from "@/components/proposals/BatchCard";
import ChangeCard, { DecidedCard, faceWords } from "@/components/proposals/ChangeCard";
import PressAnswer, { type Answer } from "@/components/proposals/PressAnswer";
import { setAt } from "@/components/proposals/ProposalEditor";
import type { Batch, Decided, Problem, Proposal, ReviewPayload } from "@/components/proposals/reviewTypes";
import MicInput from "@/components/form/MicInput";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};
/** Save one proposal's edits as its draft. */
const putDraft = (id: string, body: Record<string, unknown>) =>
  fetch(`/api/admin/proposals/${encodeURIComponent(id)}/draft`, { method: "PUT", headers: headers(), body: JSON.stringify({ body }) });

type StatusFilter = "all" | "waiting" | "decided";
type Result = { id: string; ok: boolean; error?: string; code?: string; field?: string | null; note?: string; stale?: Array<{ id: string; summary: string }> };
/** Where a press was made, so what became of it is said there. */
type From = Pick<Answer, "batchId" | "changeId" | "batchAt" | "changeAt" | "left">;

const faceOfDecided = (d: Decided) => faceOf(d.kind ?? "setting", d.route ?? { method: "PUT", path: "" });

/**
 * The desk. `embedded` draws it inside another page (the review page's Batches view): no page frame and no header of
 * its own. `onDecided` tells that page a decision was made, so its numbers follow.
 */
export function ProposalsDesk({ embedded = false, onDecided }: { embedded?: boolean; onDecided?: () => void } = {}) {
  const { t, i18n } = useLingui();
  const auth = useOptionalAuth();
  const signedOut = !!auth && !auth.loading && !auth.user;
  const [state, setState] = useState<"loading" | "ok" | "refused" | "failed">("loading");
  const [zone, setZone] = useState("UTC");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [changes, setChanges] = useState<Proposal[]>([]);
  const [decided, setDecided] = useState<Decided[]>([]);
  const [edits, setEdits] = useState<Record<string, Record<string, unknown>>>({});
  // A change whose last try may have landed is tried again only once the person ticks that they checked its page.
  const [checkedPage, setCheckedPage] = useState<Record<string, boolean>>({});
  // A stale change's version of what is live now, as the person saw it: its accept carries it (the lead, 25 Nov 2026).
  const [seen, setSeen] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<Record<string, Problem[]>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Record<string, "saving" | "saved" | "failed">>({});
  const [answer, setAnswer] = useState<Answer | null>(null);
  const answerBox = useRef<HTMLDivElement>(null);
  // Each answer takes the focus once, as it is drawn, so it is read out once; wherever a filter moves it later, it stays quiet.
  useLayoutEffect(() => {
    const box = answerBox.current;
    if (!answer || !box) return;
    box.focus({ preventScroll: true });
    // The page moves as little as it takes to show it whole. One that does not fit between the page's head and foot (300 px
    // at most, CLEAR) is shown from its first line.
    const long = box.offsetHeight > window.innerHeight - 300;
    box.scrollIntoView?.({ block: long ? "start" : "nearest", behavior: scrollBehavior() });
  }, [answer]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<StatusFilter>("all");
  const [kind, setKind] = useState<ChangeFace | "">("");
  const [page, setPage] = useState("");
  const [who, setWho] = useState("");
  // A code (B-27 or B-27.2) or an old long id: only what it names is shown, ringed, and scrolled to.
  // Opened from /admin/review with ?find=B-71, it starts searched for that code.
  const [find, setFind] = useState(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("find") ?? "").slice(0, 80));
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  /** The edits a timer is still holding, by proposal, so leaving the page can send them at once. */
  const unsent = useRef<Record<string, Record<string, unknown>>>({});
  /** False once the page has gone: a save that answers after that draws nothing. */
  const shown = useRef(true);

  const load = useCallback(async (): Promise<ReviewPayload | null> => {
    try {
      const r = await fetch("/api/admin/proposals", { headers: headers() });
      if (r.status === 401 || r.status === 403) {
        setState("refused");
        return null;
      }
      if (!r.ok) throw new Error("read failed");
      const d = (await r.json()) as ReviewPayload;
      setZone(d.timezone || "UTC");
      setBatches(d.batches);
      setChanges(d.changes);
      setDecided(d.decided ?? []);
      setEdits(Object.fromEntries(d.changes.map((c) => [c.id, c.draft ?? c.body])));
      setState("ok");
      return d;
    } catch {
      setState("failed");
      return null;
    }
  }, []);

  /** Read the page again and redraw a stale change against what is live now: that is what lets its Accept through. */
  const seeLive = async (id: string) => {
    const d = await load();
    const fresh = d?.changes.find((c) => c.id === id);
    if (fresh) setSeen((s) => ({ ...s, [id]: staleVersionOf(fresh.stale ?? []) }));
  };
  const seenNow = (c: Proposal) => seen[c.id] !== undefined && seen[c.id] === staleVersionOf(c.stale ?? []);

  useEffect(() => {
    if (auth?.loading || signedOut) return;
    void load();
  }, [auth?.loading, signedOut, load]);

  /** Save one proposal's edits as a draft, a moment after the last keystroke. */
  const saveDraft = useCallback((id: string, body: Record<string, unknown>) => {
    clearTimeout(timers.current[id]);
    unsent.current[id] = body;
    setSaved((s) => ({ ...s, [id]: "saving" }));
    timers.current[id] = setTimeout(async () => {
      delete unsent.current[id];
      let state: "saved" | "failed";
      try {
        state = (await putDraft(id, body)).ok ? "saved" : "failed";
      } catch {
        state = "failed";
      }
      if (shown.current) setSaved((s) => ({ ...s, [id]: state }));
    }, 700);
  }, []);

  /** Leaving the page sends any edit still waiting on its timer now, so the last words typed are kept, and nothing is
      drawn after the page has gone (a late save once drew into a torn-down page and failed a CI run). */
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      for (const [id, body] of Object.entries(unsent.current)) {
        clearTimeout(timers.current[id]);
        void putDraft(id, body).catch(() => {});
      }
      unsent.current = {};
    };
  }, []);

  const edit = (id: string, path: string, next: unknown) => {
    setEdits((all) => {
      const body = setAt(all[id] ?? {}, path ? path.split(".") : [], next) as Record<string, unknown>;
      saveDraft(id, body);
      return { ...all, [id]: body };
    });
    setProblems((p) => ({ ...p, [id]: [] }));
  };

  /** File a new proposal that puts an accepted change back. Nothing is applied: it joins the waiting list. */
  const putBack = async (d: Decided): Promise<string | null> => {
    try {
      const r = await fetch(`/api/admin/proposals/${encodeURIComponent(d.id)}/put-back`, { method: "POST", headers: headers() });
      const body = (await r.json().catch(() => ({}))) as { message?: string };
      if (!r.ok) return body.message || t({ message: "That could not be filed. Reload and try again.", context: "proposed changes" });
      await load();
      return null;
    } catch {
      return t({ message: "That could not be filed. Reload and try again.", context: "proposed changes" });
    }
  };

  const nameOf = (id: string) => changes.find((c) => c.id === id)?.summary ?? id;
  const reasonsOf = (rs: Result[]): Answer["failed"] => rs.map((r) => ({ id: r.id, summary: nameOf(r.id), why: r.error ?? "" }));

  /** Say what became of a press where it was made. A change that has gone leaves its answer in its batch, so the batch is open. */
  const tell = (from: From, a: Pick<Answer, "kind" | "said"> & Partial<Answer>) => {
    if (from.changeId) setOpen((o) => ({ ...o, [from.batchId]: true }));
    setAnswer({ ...from, landed: [], failed: [], older: [], ...a });
  };

  /**
   * Accept these changes: the dry run first, then each through its own route as this person, in order. `over` is the
   * person's choice of this one change over the others for the same thing, made on its own card.
   */
  const accept = async (list: Proposal[], from: From, choice?: { over?: string[] }) => {
    const nothing = t({ message: "Nothing was accepted.", context: "proposed changes, after a press" });
    // Every change of the batch waits on a choice of its own: nothing is sent, and that is said.
    if (!list.length) return tell(from, { kind: "accepted", said: nothing });
    setBusy(true);
    setAnswer(null);
    let trouble = t({ message: "The check could not run. Reload and try again.", context: "proposed changes" });
    try {
      const items = list.map((c) => ({
        id: c.id,
        body: edits[c.id] ?? c.body,
        ...(c.status === "unknown" && checkedPage[c.id] ? { checked: true } : {}),
        ...(list.length === 1 && choice?.over?.length ? { over: choice.over } : {}),
        ...(seenNow(c) && (c.stale ?? []).length ? { seen: seen[c.id] } : {}),
      }));
      const check = await fetch("/api/admin/proposals/check", { method: "POST", headers: headers(), body: JSON.stringify({ items }) });
      const cd = (await check.json().catch(() => ({}))) as { results?: Result[] };
      if (!check.ok) return tell(from, { kind: "trouble", said: trouble });
      const bad = (cd.results ?? []).filter((r) => !r.ok);
      if (bad.length) {
        setProblems(Object.fromEntries(bad.map((r) => [r.id, [{ error: r.error ?? "", field: r.field ?? null }]])));
        // A problem is on a change's own card, so the card is open to show it.
        setOpen((o) => ({ ...o, ...Object.fromEntries(list.map((c) => [c.batchId, true])) }));
        return tell(from, { kind: "accepted", said: nothing, failed: reasonsOf(bad) });
      }
      trouble = t({ message: "The accept did not finish. Reload to see which changes landed, then try the rest again.", context: "proposed changes" });
      const r = await fetch("/api/admin/proposals/accept", { method: "POST", headers: headers(), body: JSON.stringify({ items }) });
      const d = (await r.json().catch(() => ({}))) as { results?: Result[] };
      // An answer with no results is not "none landed": it is an accept that did not run. Say so, and reload what stands.
      if (!r.ok || !Array.isArray(d.results)) {
        await load();
        return tell(from, { kind: "trouble", said: trouble });
      }
      // A change that landed with a note (a role made whose value did not save, or made by an earlier try) shows the note beside it.
      const landed = d.results.filter((x) => x.ok).map((x) => {
        const summary = nameOf(x.id);
        const note = x.note;
        return note ? t({ message: `${summary} Applied, with a warning: ${note}`, context: "proposed changes" }) : summary;
      });
      const failed = d.results.filter((x) => !x.ok);
      // The accept read each change's staleness again as it ran: name any that went live over a newer accept.
      const older = d.results
        .filter((x) => x.ok && x.stale?.length)
        .map((x) => ({ summary: nameOf(x.id), by: x.stale![x.stale!.length - 1].summary }));
      setProblems(Object.fromEntries(failed.map((x) => [x.id, [{ error: x.error ?? "", field: x.field ?? null }]])));
      if (failed.length) setOpen((o) => ({ ...o, ...Object.fromEntries(list.map((c) => [c.batchId, true])) }));
      // Read again first, so the answer comes once, in the place where it stays.
      await load();
      // One the server could not tell about has not failed: it may be live already, and its reason says how to find out.
      const unsure = failed.filter((x) => x.code === "check_target").length;
      const down = failed.length - unsure;
      const up = landed.length;
      const says = [
        up ? t({ message: `${up} accepted.`, context: "proposed changes, after a press" }) : "",
        down ? t({ message: `${down} did not land.`, context: "proposed changes, after a press" }) : "",
        unsure ? t({ message: `${unsure} may have landed.`, context: "proposed changes, after a press" }) : "",
      ];
      tell(from, { kind: "accepted", said: up || unsure ? says.filter(Boolean).join(" ") : nothing, landed, failed: reasonsOf(failed), older });
      onDecided?.();
    } catch {
      // No answer came at all: the same words as for one that says nothing.
      tell(from, { kind: "trouble", said: trouble });
    } finally {
      setBusy(false);
    }
  };

  const discard = async (list: Proposal[], from: From) => {
    if (!list.length) return;
    setBusy(true);
    setAnswer(null);
    const trouble = t({ message: "Those could not be discarded. Reload and try again.", context: "proposed changes" });
    try {
      const r = await fetch("/api/admin/proposals/discard", { method: "POST", headers: headers(), body: JSON.stringify({ ids: list.map((c) => c.id) }) });
      const d = (await r.json().catch(() => ({}))) as { results?: Result[] };
      if (!r.ok || !Array.isArray(d.results)) return tell(from, { kind: "trouble", said: trouble });
      setProblems({});
      await load();
      // One that somebody else decided meanwhile is not put aside here, and the server says so of each.
      const kept = d.results.filter((x) => !x.ok);
      const m = kept.length;
      const n = d.results.length - m;
      const says = [
        n ? t({ message: `${n} discarded.`, context: "proposed changes, after a press" }) : "",
        m ? t({ message: `${m} not discarded.`, context: "proposed changes, after a press" }) : t({ message: "Nothing went live.", context: "proposed changes, after a press" }),
      ];
      tell(from, { kind: "discarded", said: says.filter(Boolean).join(" "), failed: reasonsOf(kept) });
      onDecided?.();
    } catch {
      tell(from, { kind: "trouble", said: trouble });
    } finally {
      setBusy(false);
    }
  };

  // ── What the filters offer, from what is on the page ─────────────────────
  const facesHere = useMemo(() => {
    const here = new Set<ChangeFace>([...changes.map((c) => faceOf(c.kind, c.route)), ...decided.map(faceOfDecided)]);
    return CHANGE_FACES.filter((f) => here.has(f));
  }, [changes, decided]);
  const pagesHere = useMemo(() => Array.from(new Set([...changes, ...decided].map((c) => c.where?.label ?? "").filter(Boolean))).sort(), [changes, decided]);
  const whoHere = useMemo(() => Array.from(new Set([...batches.map((b) => b.by), ...decided.map((d) => d.proposedBy ?? "")].filter(Boolean))).sort(), [batches, decided]);

  const named = (c: { id: string; code?: string | null; batchId?: string; batchCode?: string | null }) => matchesFind(find, c);
  const keep = (c: { id: string; code?: string | null; batchId?: string; batchCode?: string | null; kind?: Proposal["kind"]; route?: { method: string; path: string }; where?: { label: string } }, by: string) =>
    named(c) && (!kind || faceOf(c.kind ?? "setting", c.route ?? { method: "PUT", path: "" }) === kind) && (!page || c.where?.label === page) && (!who || by === who);

  // Waiting first, OLDEST first (the lead, 17 Nov 2026): batches by when they were proposed, and the changes in each
  // the same way, so accepting down the page accepts in the order things were proposed.
  const waiting = useMemo(
    () =>
      [...batches]
        .sort((a, b) => oldestFirst(a, b))
        .map((b) => ({ batch: b, items: changes.filter((c) => c.batchId === b.id && keep({ ...c, batchCode: c.batchCode ?? b.code }, b.by)).sort(oldestFirst) }))
        .filter((g) => g.items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [batches, changes, kind, page, who, find],
  );

  // The history, by batch, the batch decided most recently first.
  const history = useMemo(() => {
    const groups = new Map<string, Decided[]>();
    for (const d of decided) {
      if (!keep(d, d.proposedBy ?? "")) continue;
      const key = d.batchId ?? d.id;
      groups.set(key, [...(groups.get(key) ?? []), d]);
    }
    return Array.from(groups.entries()).map(([key, items]) => ({ key, items }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decided, kind, page, who, find]);

  // Which waiting changes write the same thing, read on what would be accepted (the reader's edits included), across
  // every batch and whatever the filters hide.
  const conflicts = useMemo(
    () => waitingConflicts(changes.map((c) => ({ id: c.id, at: c.at, position: c.position, kind: c.kind, target: c.target, route: c.route, body: edits[c.id] ?? c.body, summary: c.summary }))),
    [changes, edits],
  );
  const counts = useMemo(() => conflictCounts(conflicts, Object.fromEntries(changes.map((c) => [c.id, c.stale]))), [conflicts, changes]);

  // The oldest waiting batch opens by itself; the rest fold until asked.
  const firstWaiting = waiting[0]?.batch.id;
  // A search opens the batches it finds, so the card it names is in view.
  const searching = find.trim() !== "";
  const isOpen = (id: string) => open[id] ?? (searching || id === firstWaiting);

  // Which cards the search names exactly: one change when it gives a change code or a long id, else the batch.
  const foundChange = useMemo(() => {
    const q = find.trim();
    if (!q) return new Set<string>();
    const code = normalizeCode(q);
    if (code && !code.includes(".")) return new Set<string>();
    return new Set([...changes, ...decided].filter((c) => (code ? c.code === code : c.id.toLowerCase() === q.toLowerCase())).map((c) => c.id));
  }, [find, changes, decided]);
  const foundBatch = useMemo(() => {
    const q = find.trim();
    if (!q || foundChange.size) return new Set<string>();
    const code = normalizeCode(q);
    return new Set([...batches.map((b) => ({ id: b.id, code: b.code })), ...decided.map((d) => ({ id: d.batchId ?? "", code: d.batchCode }))].filter((b) => b.id && (code ? b.code === code : b.id.toLowerCase() === q.toLowerCase())).map((b) => b.id));
  }, [find, batches, decided, foundChange]);
  // Scroll to the first card the search names, once the cards have drawn. Never for a batch opened later, which would take the
  // page away from what a press was just answered.
  const firstFound = Array.from(foundChange)[0] ?? Array.from(foundBatch)[0] ?? "";
  useEffect(() => {
    if (!firstFound) return;
    const el = document.getElementById(`proposal-${firstFound}`) ?? document.getElementById(`decided-${firstFound}`) ?? document.getElementById(`batch-card-${firstFound}`);
    el?.scrollIntoView?.({ block: "center", behavior: scrollBehavior() });
  }, [firstFound, state]);

  const showWaiting = status !== "decided";
  const showDecided = status !== "waiting";
  const filtered = !!(kind || page || who || searching);

  // THE ANSWER STANDS WHERE THE PRESS WAS: on the pressed card while it is drawn, else in that card's place.
  const drawn = (id: string) => state === "ok" && waiting.some((g) => isOpen(g.batch.id) && g.items.some((c) => c.id === id));
  const told = answer ? <PressAnswer ref={answerBox} answer={answer} drawn={drawn} /> : null;
  const batchStands = !!answer && waiting.some((g) => g.batch.id === answer.batchId);
  const changeStands = !!answer?.changeId && drawn(answer.changeId);
  const batchGoneAt = answer && !batchStands ? answer.batchAt : -1;
  const lastly = batchGoneAt >= waiting.length ? told : null;

  const inner = (
        <div className={embedded ? "space-y-6" : "mx-auto max-w-6xl space-y-6 px-4"}>
          {!embedded && (
          <header className="space-y-3">
            <p className={EYEBROW}>
              <Trans context="proposed changes">Review</Trans>
            </p>
            <h1 className={H1}>
              <Trans context="proposed changes">Proposed changes</Trans>
            </h1>
            <p className={LEDE}>
              <Trans context="proposed changes">Nothing here is live until you accept it. Each batch shows what changes and where it lands. Edit any words first; your edits save as you type.</Trans>
            </p>
            <p className={HINT}>
              <Trans context="proposed changes, a door to the one list">These are the connector's changes. Everything waiting, from every queue, is on</Trans>{" "}
              <Link href="/admin/review" className={LINK}><Trans context="proposed changes, a door to the one list">one list</Trans></Link>.
            </p>
          </header>
          )}

          {signedOut && (
            <p className={HINT}>
              <Link href="/login" className={LINK}>
                <Trans context="proposed changes">Sign in to review proposed changes</Trans>
              </Link>
            </p>
          )}
          {state === "refused" && (
            <p className={HINT} data-testid="proposals-refused">
              <Trans context="proposed changes">This page is for admins and for the people who hold the powers these changes need.</Trans>
            </p>
          )}
          {/* The list could not be read again after a press: what became of it is still said. */}
          {state === "failed" && told}
          {state === "failed" && (
            <p className={HINT}>
              <Trans context="proposed changes">The proposed changes could not be read. Reload to try again.</Trans>
            </p>
          )}

          {state === "ok" && (changes.length > 0 || decided.length > 0) && (
            <section aria-label={t({ message: "Filter the changes", context: "proposed changes" })} className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:grid-cols-4" data-testid="filters">
              <label className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-4">
                <span className={LABEL}>
                  <Trans context="proposed changes: filter">Find a code</Trans>
                </span>
                <MicInput
                  type="search"
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  className={`${FIELD} min-h-11 tabular-nums tracking-wide`}
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  placeholder={t({ message: "B-27 or B-27.2, or an older long id", context: "proposed changes: filter" })}
                  data-testid="filter-find"
                />
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className={LABEL}>
                  <Trans context="proposed changes: filter">Show</Trans>
                </span>
                <select className={`${FIELD} min-h-11`} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} data-testid="filter-status">
                  <option value="all">{t({ message: "Waiting and decided", context: "proposed changes: filter" })}</option>
                  <option value="waiting">{t({ message: "Waiting", context: "proposed changes: filter" })}</option>
                  <option value="decided">{t({ message: "Decided", context: "proposed changes: filter" })}</option>
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className={LABEL}>
                  <Trans context="proposed changes: filter">Kind</Trans>
                </span>
                <select className={`${FIELD} min-h-11`} value={kind} onChange={(e) => setKind(e.target.value as ChangeFace | "")} data-testid="filter-kind">
                  <option value="">{t({ message: "Every kind", context: "proposed changes: filter" })}</option>
                  {facesHere.map((f) => (
                    <option key={f} value={f}>
                      {faceWords(i18n, f)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className={LABEL}>
                  <Trans context="proposed changes: filter">Page</Trans>
                </span>
                <select className={`${FIELD} min-h-11`} value={page} onChange={(e) => setPage(e.target.value)} data-testid="filter-page">
                  <option value="">{t({ message: "Every page", context: "proposed changes: filter" })}</option>
                  {pagesHere.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className={LABEL}>
                  <Trans context="proposed changes: filter">From</Trans>
                </span>
                <select className={`${FIELD} min-h-11`} value={who} onChange={(e) => setWho(e.target.value)} data-testid="filter-who">
                  <option value="">{t({ message: "Anyone", context: "proposed changes: filter" })}</option>
                  {whoHere.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          )}

          {showWaiting && state === "ok" && (
            <section className="space-y-5" aria-labelledby="waiting-heading">
              <h2 id="waiting-heading" className="sr-only">
                <Trans context="proposed changes">Waiting</Trans>
              </h2>
              {waiting.length > 0 && (
                <p className={HINT} data-testid="waiting-order">
                  <Trans context="proposed changes">Oldest first, so you accept in the order they were proposed.</Trans>
                </p>
              )}
              {(counts.pairs > 0 || counts.stale > 0) && (
                <div className="space-y-1 rounded-2xl border border-notice/50 bg-card p-4 shadow-sm" role="status" data-testid="conflict-summary">
                  {counts.pairs > 0 && (
                    <p className="font-semibold text-card-foreground">
                      <Plural context="proposed changes: conflict" value={counts.pairs} one="One pair of waiting changes writes the same thing." other="# pairs of waiting changes write the same thing." />
                    </p>
                  )}
                  {counts.stale > 0 && (
                    <p className="font-semibold text-card-foreground">
                      <Plural context="proposed changes: conflict" value={counts.stale} one="One waiting change was drafted before a later accept." other="# waiting changes were drafted before a later accept." />
                    </p>
                  )}
                  <p className={HINT}>
                    <Trans context="proposed changes: conflict">Each one is flagged on its card. Accept one, then look again.</Trans>
                  </p>
                </div>
              )}
              {waiting.length === 0 && lastly}
              {waiting.length === 0 && (
                <div className={CARD}>
                  <p className={HINT}>
                    {filtered ? (
                      <Trans context="proposed changes">Nothing waiting matches these filters.</Trans>
                    ) : (
                      <Trans context="proposed changes">Nothing is waiting. When an agent proposes a change, it appears here.</Trans>
                    )}
                  </p>
                </div>
              )}
              {waiting.map(({ batch, items }, i) => {
                const pressed = answer?.batchId === batch.id ? answer : null;
                const changeGoneAt = pressed?.changeId && !changeStands ? Math.min(pressed.changeAt, items.length) : -1;
                const free = items.filter((c) => !(conflicts[c.id] ?? []).length && !((c.stale ?? []).length && !seenNow(c)));
                const from = (c: Proposal | null, left = 0): From => ({ batchId: batch.id, changeId: c?.id ?? null, batchAt: i, changeAt: c ? items.indexOf(c) : 0, left });
                return (
                  <Fragment key={batch.id}>
                    {batchGoneAt === i ? told : null}
                    <BatchCard
                      answer={pressed && !pressed.changeId ? told : null}
                      batch={batch}
                      items={items}
                      zone={zone}
                      expanded={isOpen(batch.id)}
                      onToggle={() => setOpen((o) => ({ ...o, [batch.id]: !isOpen(batch.id) }))}
                      busy={busy}
                      // A change that waits on a choice, or on a look at what is live now, is decided on its own card.
                      onAcceptAll={() => void accept(free, from(null, items.length - free.length))}
                      onDiscardAll={() => void discard(items, from(null))}
                      found={foundBatch.has(batch.id)}
                      laterConflicts={items.length - free.length}
                      renderChange={(c) => (
                        <Fragment key={c.id}>
                          {changeGoneAt === items.indexOf(c) ? told : null}
                          <ChangeCard
                            answer={pressed?.changeId === c.id ? told : null}
                            change={c}
                            found={foundChange.has(c.id)}
                            conflicts={conflicts[c.id] ?? []}
                            body={edits[c.id] ?? c.body}
                            zone={zone}
                            problems={problems[c.id] ?? []}
                            saved={saved[c.id]}
                            busy={busy}
                            checkedPage={!!checkedPage[c.id]}
                            onCheckedPage={(v) => setCheckedPage((p) => ({ ...p, [c.id]: v }))}
                            onEdit={(path, next) => edit(c.id, path, next)}
                            onAccept={(choice) => void accept([c], from(c), choice)}
                            seenLive={seenNow(c)}
                            onSeeLive={() => void seeLive(c.id)}
                            onDiscard={() => void discard([c], from(c))}
                          />
                          {changeGoneAt === items.length && c === items[items.length - 1] ? told : null}
                        </Fragment>
                      )}
                    />
                  </Fragment>
                );
              })}
              {waiting.length > 0 && lastly}
            </section>
          )}

          {showDecided && state === "ok" && (decided.length > 0 || status === "decided") && (
            <section className="space-y-5 pt-4" aria-labelledby="decided-heading">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  <Trans context="proposed changes">History</Trans>
                </p>
                <h2 id="decided-heading" className="font-display text-2xl text-foreground">
                  <Trans context="proposed changes">Recently decided</Trans>
                </h2>
              </div>
              {history.length === 0 && (
                <p className={HINT}>
                  <Trans context="proposed changes">Nothing decided matches these filters.</Trans>
                </p>
              )}
              {history.map(({ key, items }) => (
                <HistoryBatch
                  key={key}
                  title={items[0]?.batchTitle ?? ""}
                  code={items[0]?.batchCode}
                  found={foundBatch.has(key)}
                  by={items[0]?.proposedBy}
                  byKind={items[0]?.proposedByKind}
                  items={items}
                  zone={zone}
                  renderDecided={(d) => <DecidedCard key={d.id} d={d} zone={zone} onPutBack={putBack} found={foundChange.has(d.id)} />}
                />
              ))}
            </section>
          )}
        </div>
  );
  return embedded ? (
    inner
  ) : (
    <Layout>
      <div className={`${WORLD} pb-16 pt-8 sm:pt-12`}>{inner}</div>
    </Layout>
  );
}

/**
 * The old page's address. It holds nothing of its own any more: it lands on the review page's Batches view, carrying
 * the search it came with, so every link ever sent to /admin/proposals still opens the control it was sent for.
 */
function ProposedChanges() {
  const [, navigate] = useLocation();
  const search = useSearch();
  useEffect(() => {
    navigate(foldedProposalsAddress(search, window.location.hash), { replace: true });
  }, [navigate, search]);
  return null;
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(ProposedChanges);
