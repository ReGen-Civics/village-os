/**
 * /review: what a machine proposed, what a member finished, and what a
 * steward does about each.
 *
 * ── NOT /steward, AND THE REASON IS STRUCTURAL ───────────────────────────
 *
 * `/steward` is a public brochure page. The brand guard lists it on the
 * SHOPFRONT, where a fork replaces the page wholesale and its own village name
 * is not debt. Mounting product machinery there would force it off that list
 * and make every fork inherit somebody else's copy on a page they were meant
 * to rewrite.
 *
 * ── GATED BY CAPABILITY AND NEVER BY ROLE ────────────────────────────────
 *
 * A steward who is not an admin is who this page is for. The dead end it was
 * written against: the server accepted a non-admin holding `quest.consent` on
 * the consent routes long before any browser did, because the only client
 * surface sat behind `AdminGate` in Admin.tsx, and the submit bell rang those
 * stewards with a link to it. So the page asks the server what it may do and
 * renders that answer, one section per read:
 *
 *   - `GET /api/review/queue` answers `intake.moderate` with both halves and
 *     `quest.approve` alone with the quest half, and names them in `scope`.
 *   - `GET /api/admin/quest-claims` answers `quest.consent` with the claims
 *     waiting for a witness, rendered by `ConsentQueue`.
 *
 * A key somebody does not hold hides its section and never the page. The page
 * refuses as a whole only when both reads refused.
 *
 * ── A FAILED READ IS NEVER AN EMPTY QUEUE ────────────────────────────────
 *
 * Copied from the draft queue in Admin.tsx, which states the reasoning inline
 * and is right. A queue of proposals sitting on the server while the page says
 * positively that there is nothing to review is a governance failure and not a
 * cosmetic one. THREE states are told apart here and never collapsed: the read
 * failed, the person may not open it, and there is genuinely nothing waiting.
 * Each section keeps its own three.
 *
 * ── THE CARD BODY COPIES THE CALLS TAB ───────────────────────────────────
 *
 * That surface renders machine suggestions the right way round: the evidence
 * is a quoted verbatim string with a formatted time, and the number of records
 * dropped for failing the evidence rule is printed out loud. Both are here.
 * The drop count matters most on an empty queue, where it is the difference
 * between "nothing arrived" and "everything arrived and all of it was
 * refused".
 *
 * ── EDITING BEFORE ACCEPTING IS THE CENTRE OF THIS PAGE ──────────────────
 *
 * The server has re-validated an edited payload at accept since the draft
 * queue was written, and no client has ever sent one. It is the only path by
 * which a proposal naming a person can be redacted before it lands. The
 * textarea is the point of the screen.
 */
import { gardenGate } from "@/lib/gardenGate";
import Layout from "@/components/Layout";
import ConsentQueue, { useConsentClaims } from "@/components/review/ConsentQueue";
import OwedPostings from "@/components/review/OwedPostings";
import OwedCancels, { type OwedCancelsSummary } from "@/components/review/OwedCancels";
import { announceErasureRetry, type ErasureRetryAnswer } from "@/components/review/erasureRetry";
import ProposedSeatPreview from "@/components/power/ProposedSeatPreview";
import { blockedReasons, NOTHING_LEFT_OUT, notReadLines, type NotRead } from "@/components/review/draftNotes";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { authToken } from "@/lib/gameApi";
import { toast } from "sonner";
import { Inbox } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { Link } from "wouter";
import ApprovalsSection, { useApprovalsKey } from "@/components/governance/work/ApprovalsSection";
import AgentConfirmations from "@/components/governance/work/AgentConfirmations";
import GovernanceTabs from "@/components/governance/now/GovernanceTabs";
import QuestProposalCard, { type QuestCard, type QuestTyped } from "@/components/review/QuestProposalCard";
import type { Batch, ProposalCard, Queue, StuckDraft } from "@/components/review/queueTypes";
import { draftToBody, loadPayOptions } from "@/components/WorkValueEditor";
import { CHANGE_LIMIT_HREF, countWithEdits, limitSentence, readWithdrawRefusal } from "@/lib/reviewBatchLimit";
import { STRUCTURE_KINDS } from "@shared/structurePlan";
import { PROPOSE_QUEST_MODULE } from "@shared/questIdeas";
import { SeraFold, SeraMemberPage, SeraTop, useSeraOnReview } from "@/components/review/SeraOnReview";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, EYEBROW, FIELD, H1, HINT, LABEL, LEDE, LINK, TILE, WORLD } from "@/components/journey/look";
import { byArrival } from "@/components/governance/deciderOrder";
import { mayAsk } from "@/lib/myCapabilities";
import GrowingTextField from "@/components/form/GrowingTextField";

/** The kinds that change the chart, as the structure review reads them. */
const CHART_KINDS: readonly string[] = STRUCTURE_KINDS;

/**
 * A hand-kept map keyed by the server's own union, which is the shape
 * `check-mirror-annotations.mjs` asks for. A key added on the server without
 * a sentence here is a compile error and never an empty paragraph.
 */
const EVIDENCE_WORDS: Record<ProposalCard["evidence"], MessageDescriptor> = {
  quoted: msg({ message: "Quoted from the source, with an anchor", context: "review queue, how a proposal is backed" }),
  anchored: msg({ message: "Anchored to a source, with no verbatim quote", context: "review queue, how a proposal is backed" }),
  absent: msg({ message: "No quote and no source. Held to stewards, never shown to members", context: "review queue, how a proposal is backed" }),
};

const DROP_WORDS: Record<string, MessageDescriptor> = {
  contained_an_email: msg({ message: "carried an email address", context: "review queue, why records were refused, ends the sentence 'N from a source ...'" }),
  unknown_kind: msg({ message: "were a kind this village does not know", context: "review queue, why records were refused, ends the sentence 'N from a source ...'" }),
  unknown_trust_tier: msg({ message: "named a trust tier this village does not read", context: "review queue, why records were refused, ends the sentence 'N from a source ...'" }),
  empty_payload: msg({ message: "arrived with nothing in them", context: "review queue, why records were refused, ends the sentence 'N from a source ...'" }),
  identifier_too_long: msg({ message: "carried an identifier longer than 64 characters", context: "review queue, why records were refused, ends the sentence 'N from a source ...'" }),
  over_allowance: msg({ message: "were held back, because their sender already had as many ideas waiting as the queue takes", context: "review queue, why records were refused, ends the sentence 'N from a source ...'" }),
};

/** A time somebody can read, in the reader's own zone. */
function when(iso: string | null): string {
  if (!iso) return i18n._(msg({ message: "no time given", context: "review queue, when a batch arrived and no time came with it" }));
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return i18n._(msg({ message: "no time given", context: "review queue, when a batch arrived and no time came with it" }));
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Which stores are still owed from, as a sentence a steward can act on.
 * "saberra" gives them somebody to press; a bare count gives them nobody.
 */
function waitingSentence(waitingOn: Record<string, number>): string {
  const names = Object.keys(waitingOn).sort();
  if (names.length === 0) return i18n._(msg({ message: "A connected service", context: "review queue, who still owes a deletion when no service is named" }));
  if (names.length === 1) return names[0];
  const head = names.slice(0, -1).join(", ");
  const last = names[names.length - 1];
  return i18n._(msg({ message: `${head} and ${last}`, context: "review queue, a list of services that still owe a deletion" }));
}

/**
 * Where the stopped sweeps stopped, as a sentence a steward can act on.
 *
 * The step name is the handle. "It stopped at portraits" points somebody at a
 * volume that may be full or unwritable; a bare count points them nowhere.
 * "unknown" is its own answer and is spelled out: a sweep whose process was
 * killed never got to record a step, and that is worse news than a named
 * failure, so it may not read as one.
 */
function stoppedSentence(stoppedAt: Record<string, number>): string {
  const named = Object.keys(stoppedAt).filter((s) => s !== "unknown").sort();
  const unknown = stoppedAt.unknown ?? 0;
  const parts: string[] = [];
  const stoppedAtList = named.join(", ");
  if (named.length) parts.push(i18n._(msg({ message: `Stopped at ${stoppedAtList}`, context: "review queue, where a stopped sweep stopped" })));
  if (unknown) {
    parts.push(
      named.length
        ? i18n._(msg({ message: `${unknown} stopped somewhere nothing recorded`, context: "review queue, sweeps that stopped with no step recorded" }))
        : i18n._(msg({ message: `${unknown} stopped somewhere nothing recorded, which usually means the process was killed`, context: "review queue, sweeps that stopped with no step recorded" })),
    );
  }
  return parts.join(". ") || i18n._(msg({ message: "Started and never completed", context: "review queue, a sweep with no recorded stop" }));
}

/** How long the OLDEST obligation has been outstanding, in whole days. */
function agedFor(oldestSince: string | null): string {
  if (!oldestSince) return "";
  const days = Math.floor((Date.now() - new Date(oldestSince).getTime()) / 86400000);
  if (!Number.isFinite(days) || days < 1) return i18n._(msg({ message: ", asked today", context: "review queue, how long an erasure request has waited, follows a sentence" }));
  return days === 1 ? i18n._(msg({ message: ", asked one day ago", context: "review queue, how long an erasure request has waited, follows a sentence" })) : i18n._(msg({ message: `, the oldest ${days} days ago`, context: "review queue, how long an erasure request has waited, follows a sentence" }));
}

function Review() {
  const { t } = useLingui();
  const { user } = useAuth();
  const [queue, setQueue] = useState<Queue | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * The three failure states, told apart on purpose. See the header.
   * `loadError` is "the read failed". `forbidden` is "you may not open this".
   * Neither ever renders as an empty queue.
   */
  const [loadError, setLoadError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  // Every draft this queue made that cannot publish, by draft id, with the
  // reason for each blocked seat. Held so the steward has a way out of each
  // without leaving the page, because until they withdraw one it occupies one
  // of the village's open-draft slots. The reasons ride along because no other
  // screen shows them: the draft preview is an admin route nothing calls.
  // ONE ENTRY PER DRAFT. This was a single slot, so a second blocked accept
  // replaced the first draft's card and left that draft with no withdraw on
  // any screen. The queue read refills it, so a reload keeps every card too.
  const [stuck, setStuck] = useState<Record<string, StuckDraft>>({});
  // What the last accept left out of its draft, one line per proposal. The
  // server names every key it did not read, and a steward who is not told has
  // no way to know a vendor said more than the draft shows.
  const [notRead, setNotRead] = useState<NotRead>(NOTHING_LEFT_OUT);

  /**
   * Members whose erasure this village could not finish, because a connected
   * store never confirmed it deleted its copy. Kept state that nobody watches
   * is how "we still owe you a confirmation" becomes "kept forever".
   */
  const [owed, setOwed] = useState<{
    count: number;
    oldestSince: string | null;
    waitingOn: Record<string, number>;
    /**
     * The other way to be half-erased: the sweep in THIS database stopped part
     * way. Optional because a village running an older server answers without
     * it, and a missing key must read as "nothing outstanding" and never as a
     * crash on the queue screen.
     */
    local?: { count: number; oldestSince: string | null; stoppedAt: Record<string, number> };
    /** The third kind: a departed member's recurring payment a person still has to cancel. Optional for the same reason. */
    subscriptions?: OwedCancelsSummary;
  } | null>(null);
  const [asking, setAsking] = useState(false);

  const headers = useCallback((): Record<string, string> => {
    const t = authToken();
    return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
  }, []);
  const consent = useConsentClaims(headers);
  // The outside service's differences, one list (components/review/SeraDifferences.tsx).
  const sera = useSeraOnReview();
  // The Approvals section, once /approvals (the lead, 27 Nov 2026): whether this person holds a key that opens it.
  const approvals = useApprovalsKey(user?.id);

  /**
   * Ask every unconfirmed store again. This is the only thing that can finish
   * one of these, because nothing will erase these members a second time.
   */
  const askAgain = async () => {
    setAsking(true);
    try {
      const r = await fetch("/api/review/erasure/retry", { method: "POST", headers: headers() });
      const d = (await r.json().catch(() => ({}))) as ErasureRetryAnswer;
      if (!r.ok) {
        toast.error(d?.error ?? t({ message: "That did not go through", context: "review queue, toast when a request failed" }));
        return;
      }
      announceErasureRetry(d);
      await load();
    } catch {
      toast.error(t({ message: "Could not reach the server", context: "Review, toast" }));
    } finally {
      setAsking(false);
    }
  };

  /**
   * The proposal queue, and the erasure list behind it. Refused, failed and
   * answered are three different states, and none of them touches the claims.
   */
  const loadQueue = useCallback(async () => {
    // Signed out, this is the refused state without the round trip: the route
    // answers a stranger 401, and that request was logged as a failure on
    // every signed-out visit. useConsentClaims makes the same call for the claims.
    if (!authToken()) {
      setForbidden(true);
      setLoadError(null);
      setQueue(null);
      return;
    }
    // Either key opens the queue (server/routes/review.ts). Holding neither, the answer is already known.
    if (!(await mayAsk("intake.moderate", "quest.approve"))) {
      setForbidden(true);
      setLoadError(null);
      setQueue(null);
      return;
    }
    try {
      const r = await fetch("/api/review/queue", { headers: headers() });
      if (r.status === 401 || r.status === 403 || r.status === 409) {
        setForbidden(true);
        setLoadError(null);
        setQueue(null);
        return;
      }
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setForbidden(false);
        setLoadError((d as { error?: string })?.error ?? t({ message: "Could not read the queue", context: "review queue, error line when the queue would not load" }));
        return;
      }
      setForbidden(false);
      setLoadError(null);
      const q = (await r.json()) as Queue;
      setQueue(q);
      // The server's list is the whole truth when it sends one. An older server
      // sends none, and what the accepts on this page remembered stays.
      if (Array.isArray(q?.stuckDrafts)) {
        setStuck(
          Object.fromEntries(
            q.stuckDrafts.map((d) => [
              String(d.draftId),
              { blocked: Number(d.blocked ?? 0), lines: blockedReasons(d.blockedLines), unpreviewable: d.unpreviewable === true },
            ]),
          ),
        );
      }
      // A separate read, so a failure here can never empty the queue above it.
      try {
        const e = await fetch("/api/review/erasure", { headers: headers() });
        setOwed(e.ok ? await e.json() : null);
      } catch {
        setOwed(null);
      }
    } catch {
      setLoadError(t({ message: "Could not reach the server", context: "review queue, error line when the server did not answer" }));
    }
  }, [headers]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadQueue(), consent.load(), sera.load()]);
    } finally {
      setLoading(false);
    }
  }, [loadQueue, consent.load, sera.load]);

  useEffect(() => {
    void load();
  }, [load, user?.id]);

  // A link to a section (#approvals from /approvals, #witness from a bell) lands on it once the page has drawn it.
  const drawn = !loading && approvals.open !== null;
  useEffect(() => {
    if (!drawn) return;
    const id = window.location.hash.replace(/^#/, "");
    if (id) document.getElementById(id)?.scrollIntoView?.({ block: "start" });
  }, [drawn]);

  /**
   * The edited payload for one card, or a sentence saying why it cannot be
   * read. Nothing is sent while the text does not parse: a silent fallback to
   * the original would accept the version the steward was trying to correct,
   * which on a redaction is the whole harm.
   */
  const editedPayload = (id: string, original: Record<string, unknown>): Record<string, unknown> | string => {
    const raw = edits[id];
    if (raw === undefined) return original;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return t({ message: "An edited proposal is an object with named fields.", context: "review queue, editing a proposal as JSON: error" });
      }
      return parsed as Record<string, unknown>;
    } catch {
      return t({ message: "That edit is not valid JSON yet, so nothing was sent.", context: "review queue, editing a proposal as JSON: error" });
    }
  };

  /** The response body when the server said yes, and null after a refusal it has already reported. */
  const post = async (path: string, body: unknown): Promise<Record<string, unknown> | null> => {
    // The Response is held before anything says a change landed, which is what
    // `check-save-honesty.mjs` asks of every control that reports success.
    const res = await fetch(path, { method: "POST", headers: headers(), body: JSON.stringify(body) }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) {
      toast.error((d as { error?: string })?.error ?? t({ message: "That did not go through", context: "review queue, toast when a request failed" }));
      return null;
    }
    return (d ?? {}) as Record<string, unknown>;
  };

  const acceptOne = async (card: ProposalCard) => {
    const payload = editedPayload(card.id, card.payload);
    if (typeof payload === "string") {
      toast.error(payload);
      return;
    }
    setBusy(card.id);
    // The card describes the accept that just returned, so the last one's goes first.
    setNotRead(NOTHING_LEFT_OUT);
    try {
      const d = await post(`/api/review/proposals/${card.id}/accept`, { payload });
      if (d) {
        const draftId = typeof d.createdRef === "string" ? d.createdRef : null;
        setNotRead({ draftId, lines: notReadLines(d.ignored, (id) => (id === card.id ? payload : undefined)) });
        // READ `blocked` HERE TOO. This path used to say a flat "Accepted" for
        // a seat that could never publish, and offered no way to withdraw it.
        const blocked = Number(d.blocked ?? 0);
        if (blocked > 0 && draftId) {
          setStuck((s) => ({ ...s, [draftId]: { blocked, lines: blockedReasons(d.blockedLines) } }));
          toast.error(t({ message: "Accepted, and this role cannot apply yet. The reason is on this page, beside a way to withdraw it.", context: "Review, toast" }));
        } else {
          toast.success(t({ message: "Accepted", context: "Review, toast" }));
        }
        await load();
      }
    } finally {
      setBusy(null);
    }
  };

  const rejectOne = async (card: ProposalCard) => {
    setBusy(card.id);
    try {
      if (await post(`/api/review/proposals/${card.id}/reject`, { note: "" })) {
        toast.success(t({ message: "Rejected", context: "Review, toast" }));
        await load();
      }
    } finally {
      setBusy(null);
    }
  };

  /**
   * One decision for a whole batch, after per-item edits.
   *
   * The first import from an outside service is one screen and one decision.
   * Every edit the steward has made in this batch rides along, keyed by
   * proposal id, so accepting the batch accepts the corrected versions.
   */
  const withdraw = async (draftId: string) => {
    setBusy(draftId);
    try {
      const res = await fetch(`/api/review/drafts/${draftId}/withdraw`, {
        method: "POST",
        headers: headers(),
      }).catch(() => null);
      const d = res ? await res.json().catch(() => ({})) : {};
      // Both cards described that draft, which is no longer open. Every other
      // stuck draft keeps its own card.
      const dropStuck = () =>
        setStuck((s) => {
          const rest = { ...s };
          delete rest[draftId];
          return rest;
        });
      const forget = () => {
        dropStuck();
        setNotRead((r) => (r.draftId === draftId ? NOTHING_LEFT_OUT : r));
      };
      if (!res || !res.ok) {
        toast.error((d as { error?: string })?.error ?? t({ message: "That draft could not be withdrawn", context: "review queue, toast when a withdraw failed" }));
        // The server answered, so read the queue again. A 409 is three answers
        // (readWithdrawRefusal). The break-glass refusal changed nothing, so every
        // card stays. A published draft loses its withdraw and keeps the fields it
        // left out, which are true of what went live. A draft another steward
        // withdrew loses both cards, or its button moves onto the fields-left-out
        // card and 409s forever.
        const refusal = res ? readWithdrawRefusal(res.status, d) : "other";
        if (refusal === "closed") forget();
        if (refusal === "published") {
          dropStuck();
          setNotRead((r) => (r.draftId === draftId ? { ...r, published: true } : r));
        }
        if (res) await load();
        return;
      }
      const n = (d as { reopened?: number }).reopened ?? 0;
      toast.success(n > 0 ? t({ message: `Withdrawn, and ${n} proposal(s) are back in the queue`, context: "review queue, toast after a draft is withdrawn" }) : t({ message: "Withdrawn", context: "review queue, toast after a draft is withdrawn" }));
      forget();
      await load();
    } finally {
      setBusy(null);
    }
  };

  const acceptBatch = async (batch: Batch) => {
    const payloads: Record<string, unknown> = {};
    for (const item of batch.items) {
      const p = editedPayload(item.id, item.payload);
      if (typeof p === "string") {
        toast.error(t({ message: `${p} Look at the card above the button.`, context: "review queue, toast after an edit error; the error comes first" }));
        return;
      }
      if (edits[item.id] !== undefined) payloads[item.id] = p;
    }
    setBusy(batch.batchId);
    setNotRead(NOTHING_LEFT_OUT);
    try {
      const res = await fetch(`/api/review/batches/${batch.batchId}/accept`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ edits: payloads }),
      }).catch(() => null);
      const d = res ? await res.json().catch(() => ({})) : {};
      if (!res || !res.ok) {
        toast.error((d as { error?: string })?.error ?? t({ message: "That batch did not go through", context: "review queue, toast when accepting a batch failed" }));
        return;
      }
      // READ `blocked`, WHICH THE SERVER SENDS. This used to read `refused`,
      // a field no route has ever returned, so it was always 0 and the toast
      // always said a flat "N accepted". The server sends `blocked` and says
      // in its own comment that a blocked line means the draft cannot publish
      // until somebody deals with it. Swallowing that here produced exactly
      // the failure that comment was written to prevent: a steward told forty
      // seats were accepted, finding out at the publish button that none of
      // them can apply.
      const body = d as {
        accepted?: number;
        blocked?: number;
        noted?: number;
        draftId?: string;
        ignored?: unknown;
        blockedLines?: unknown;
      };
      setNotRead({
        draftId: body.draftId ?? null,
        lines: notReadLines(
          body.ignored,
          (id) =>
            (payloads[id] as Record<string, unknown> | undefined) ?? batch.items.find((i) => i.id === id)?.payload,
        ),
      });
      const blocked = body.blocked ?? 0;
      if (blocked > 0 && body.draftId) {
        const id = body.draftId;
        setStuck((s) => ({ ...s, [id]: { blocked, lines: blockedReasons(body.blockedLines) } }));
      }
      if (blocked > 0) {
        const accepted = body.accepted;
        toast.error(
          t({
            message: `${accepted} accepted, and ${blocked} of the roles cannot apply. This draft will not publish until those are dealt with. The reasons are on this page, beside a way to withdraw it and put these proposals back in the queue.`,
            context: "review queue, toast after accepting a batch with roles that cannot apply",
          }),
        );
      } else {
        const accepted = body.accepted;
        toast.success(t({ message: `${accepted} accepted`, context: "review queue, toast after accepting a batch" }));
      }
      await load();
    } finally {
      setBusy(null);
    }
  };

  const acceptQuest = async (q: QuestCard, typed: QuestTyped) => {
    // The value and its token amounts (0265). The server checks them again.
    const options = await loadPayOptions();
    const body = draftToBody(typed.pay, options?.quest ?? [], options?.currency ?? "", { required: true });
    if (!body.ok) {
      toast.error(body.error);
      return;
    }
    setBusy(q.id);
    try {
      const ok = await post(`/api/review/quests/${q.id}/accept`, {
        reward: {
          valueMinor: body.valueMinor,
          valueTokens: body.valueTokens,
          cashMinor: body.cashMinor,
          stayCreditReward: typed.stayCreditReward.trim() === "" ? null : Number(typed.stayCreditReward),
        },
        // The words as the steward left them: the one way a name typed into an idea comes out before the board.
        edits: { title: typed.title.trim(), description: typed.description.trim() || null },
      });
      if (ok) {
        // A quest leaves no field out, so "the last accept" is no longer the one the card named.
        setNotRead(NOTHING_LEFT_OUT);
        toast.success(t({ message: "On the board", context: "Review, toast" }));
        await load();
      }
    } finally {
      setBusy(null);
    }
  };

  const rejectQuest = async (q: QuestCard, reason: string) => {
    setBusy(q.id);
    try {
      if (await post(`/api/review/quests/${q.id}/reject`, { note: reason })) {
        toast.success(t({ message: "Rejected", context: "Review, toast" }));
        await load();
      }
    } finally {
      setBusy(null);
    }
  };

  // Decider calm: the sheet's panel, in the night world like every page a decider reads.
  const card = "rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6";
  const nothingReadYet =
    queue === null && consent.claims === null && !forbidden && !consent.refused && !loadError && !consent.error;

  if (loading && nothingReadYet) {
    return (
      <Layout>
        <div className={WORLD}>
        <div className="max-w-4xl mx-auto px-4 py-10">
          <p className="text-sm text-muted-foreground"><Trans context="Review, p">Reading what is waiting.</Trans></p>
        </div>
        </div>
      </Layout>
    );
  }

  // The whole page refuses only when every read did: the queue, the claims and
  // the approvals. Somebody refused one key and given another is shown the
  // section they hold. A member still sees how many of the service's changes
  // wait and who decides them (spec R38). While the approvals key is still
  // being asked, the page waits rather than refuse a person who holds it.
  if (forbidden && consent.refused && approvals.open === null) {
    return (
      <Layout>
        <div className={WORLD}>
        <div className="max-w-4xl mx-auto px-4 py-10">
          <p className="text-sm text-muted-foreground"><Trans context="Review, p">Reading what is waiting.</Trans></p>
        </div>
        </div>
      </Layout>
    );
  }
  // A reader Sera's list answered is never refused the page: the person who sets pay reads her pay rows here, the
  // queue's key or not (Rye, 28 Nov 2026: "Immediately the treasurer has the power to set role pay (or any founders)").
  if (forbidden && consent.refused && approvals.shut && sera.read.phase !== "listed") {
    return (
      <Layout>
        <div className={WORLD}>
        <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
          {/* Your own agent's waiting yes is yours whatever the queues say: the bell links here, and it lapses in an hour (the Macaw Nest audit, F4). */}
          <AgentConfirmations headers={headers} />
          {sera.read.phase === "member" ?<SeraMemberPage sera={sera} /> : <div className={card}>
            <h1 className="font-display text-2xl text-foreground"><Trans context="Review, h1">This queue is not open to you yet</Trans></h1>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li><Trans context="Review, a step">Reading what an outside service proposes, and witnessing finished quests, are jobs the village hands to somebody.</Trans></li>
              <li><Trans context="Review, a step">Ask whoever looks after the village queues to pass one on to you.</Trans></li>
            </ul>
          </div>}
        </div>
        </div>
      </Layout>
    );
  }

  const drops = queue?.drops ?? [];
  const totalDropped = drops.reduce((n, d) => n + d.dropped, 0);
  const readsProposals = queue?.scope?.proposals ?? true;
  const nothingWaiting =
    queue !== null && (queue.counts?.proposals ?? 0) === 0 && (queue.counts?.quests ?? 0) === 0 && sera.waits === 0 && approvals.waiting === 0;

  return (
    <Layout>
      <div className={WORLD}>
      <div className="max-w-4xl xl:max-w-[1200px] mx-auto px-4 py-8 sm:py-12 space-y-6">
        <div>
          <p className={`${EYEBROW} flex items-center gap-2`}>
            <Inbox className="size-4" aria-hidden="true" />
            <Trans context="governance now: eyebrow, the hub's name">Governance</Trans>
          </p>
          <h1 className={`${H1} mt-1`}><Trans context="Review, h1">Waiting on you</Trans></h1>
          {!forbidden && (
            <div className={`${LEDE} mt-2 space-y-1`}>
              <p><Trans context="Review, p">What an outside service proposes about this village. Nothing here is true yet.</Trans></p>
              <ol className="list-decimal space-y-1 pl-5">
                <li><Trans context="Review, a step">Read it.</Trans></li>
                <li><Trans context="Review, a step">Change anything you want.</Trans></li>
                <li><Trans context="Review, a step">Accept what the village agrees with.</Trans></li>
                <li><Trans context="Review, a step">Preview the draft it goes into, then publish it.</Trans></li>
              </ol>
            </div>
          )}
          <p className={`${HINT} mt-2`}>
            <Trans context="Review, a door to the one list">Looking for a code such as B-71, or for everything waiting in one list?</Trans>{" "}
            <Link href="/admin/review" className={LINK}><Trans context="Review, a door to the one list">Find it here</Trans></Link>
          </p>
        </div>
        <GovernanceTabs signedIn={!!authToken()} />

        <SeraTop sera={sera} queue={queue} witness={(consent.claims ?? []).filter((c) => c.status === "submitted").length} approvals={approvals.waiting} onReload={load} />
        {/* Everything below keeps the page's own measure; only the Sera list widens at 1280. */}
        <div className="max-w-4xl space-y-6">
        {/* Approvals, once /approvals (the lead, 27 Nov 2026); the connector's role changes and seatings are listed here, once. */}
        {/* What your own agent asked to make for you waits here for your yes (shared/agentWriteConfirm.ts). */}
        <AgentConfirmations headers={headers} />
        <ApprovalsSection approvals={approvals} headers={headers} />

        {/* Finished work, the summary line's other jump. Consent is the one step that
            releases value, and a claim sitting here is somebody's work going unpaid. */}
        <div id="witness" className="scroll-mt-24"><ConsentQueue
          claims={consent.claims}
          refused={consent.refused}
          error={consent.error}
          headers={headers}
          onChanged={consent.load}
          onRetry={() => void load()}
        /></div>
        <OwedPostings headers={headers} />

        {/* The queue's own failure, in a card of its own. It used to be the
            whole page, which was right while the queue was all the page held. */}
        {loadError && (
          <div className={card}>
            <h2 className="font-display text-xl text-foreground"><Trans context="Review, h2">The queue did not load</Trans></h2>
            <p className="text-sm text-muted-foreground mt-2">
              <Trans context="Review, p">{loadError}. There may be proposals waiting; this is not an empty queue.
            </Trans></p>
            <button
              onClick={() => void load()}
              className={`${BTN_SECONDARY} mt-4`}
            >
              <Trans context="Review, button">Try again
            </Trans></button>
          </div>
        )}

        {/* A sweep that stopped inside this database. Its own card, because it
            is a different problem from a vendor that will not answer: the work
            is here, it can be finished here, and until it is the member is
            partly erased in the village's own tables. */}
        {owed?.local && owed.local.count > 0 && (
          <div className={card}>
            <h2 className="text-sm font-semibold text-foreground">
              {t({ message: `${plural(owed.local.count, { one: "One erasure", other: "# erasures" })} started here and did not finish`, context: "Review, heading over the erasures that started here and did not finish" })}</h2>
            <p className="text-sm text-muted-foreground mt-2">
              <Trans context="Review, p">{stoppedSentence(owed.local.stoppedAt)}
              {agedFor(owed.local.oldestSince)}. Finishing runs the same steps again, and every step
              is safe to repeat, so pressing this twice costs nothing.
            </Trans></p>
            <button
              className={`${BTN_PRIMARY} mt-3`}
              disabled={asking}
              onClick={() => void askAgain()}
            >
              {asking ? t({ message: "Finishing", context: "review queue, erasure retry button while it works" }) : t({ message: "Finish them", context: "review queue, erasure retry button" })}
            </button>
          </div>
        )}

        {/* A recurring payment a departed member's erasure could not cancel. */}
        <OwedCancels summary={owed?.subscriptions} aged={agedFor(owed?.subscriptions?.oldestSince ?? null)} busy={asking}
          onFinish={() => void askAgain()} headers={headers} onChanged={() => void load()} />

        {/* What the village still owes somebody who left. The only item on
            this screen about a person already gone, and it is here because
            nothing else will ever ask about them again. */}
        {owed && owed.count > 0 && (
          <div className={card}>
            <h2 className="text-sm font-semibold text-foreground">
              {t({ message: `${plural(owed.count, { one: "One member", other: "# members" })} left, and this village is not finished on their behalf`, context: "Review, heading over the members who left and whose erasure is not finished" })}</h2>
            <p className="text-sm text-muted-foreground mt-2">
              <Trans context="Review, p">Their data is gone from here. {waitingSentence(owed.waitingOn)} has not confirmed deleting
              its own copy{agedFor(owed.oldestSince)}. Nothing asks again on its own, because the people
              this concerns have already left.
            </Trans></p>
            <button
              className={`${BTN_PRIMARY} mt-3`}
              disabled={asking}
              onClick={() => void askAgain()}
            >
              {asking ? t({ message: "Asking", context: "review queue, deletion confirmation button while it works" }) : t({ message: "Ask again", context: "review queue, deletion confirmation button" })}
            </button>
          </div>
        )}

        {/* The drop count, printed out loud. On an empty queue it is the whole
            story, and it is the one number that cannot come from the rows. */}
        {totalDropped > 0 && (
          <div className={card}>
            <h2 className="text-sm font-semibold text-foreground">
              <Trans context="Review, h2">{totalDropped} record(s) were refused on arrival in the last 30 days
            </Trans></h2>
            <ul className="text-sm text-muted-foreground mt-2 space-y-1">
              {drops.map((d) => {
                const dropped = d.dropped;
                const source = d.moduleId === PROPOSE_QUEST_MODULE ? t({ message: "the Propose a Quest form", context: "review queue, a refused record's source" }) : d.moduleId;
                const reasonWords = DROP_WORDS[d.reason] ? i18n._(DROP_WORDS[d.reason]) : t({ message: `were refused as ${d.reason}`, context: "review queue, why records were refused, ends the sentence 'N from a source ...'" });
                return (
                <li key={`${d.moduleId}:${d.reason}`}>
                  {/* A quest idea held back is still a stored submission; an outside service's refused record is not. */}
                  {t({ message: `${dropped} from ${source} ${reasonWords}.`, context: "review queue, one line about records refused on arrival" })}{" "}
                  {d.moduleId === PROPOSE_QUEST_MODULE
                    ? t({ message: "Each one is kept as a submission in the admin inbox, under Form Submissions.", context: "review queue, what happened to refused quest ideas" })
                    : t({ message: "None of it was stored.", context: "review queue, what happened to refused records" })}
                </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* What the last accept left out of its draft, one line per proposal.
            Outside the batch cards on purpose: an accepted batch leaves the
            queue, and a line inside its card would leave with it. */}
        {/* A draft that cannot publish, with each reason, beside the way out.
            Outside the batch cards for the same reason: a batch accepted whole
            leaves the queue, and this card used to leave with it. */}
        {Object.entries(stuck).map(([draftId, s]) => (
          <div key={draftId} className={card}>
            <h2 className="text-sm font-semibold text-foreground"><Trans context="Review, h2">A draft from this queue cannot publish</Trans></h2>
            <p className="text-sm text-muted-foreground mt-2">
              {s.unpreviewable
                ? t({ message: "This draft could not be checked. Withdrawing puts its proposals back in the queue, so you can accept them again.", context: "review queue, a draft that cannot publish" })
                : t({ message: `${s.blocked} of its roles are blocked. Withdrawing puts its proposals back in the queue, so you can accept fewer at a time or deal with the reasons below first.`, context: "review queue, a draft that cannot publish" })}
            </p>
            {s.lines.length > 0 && (
              <ul className="text-sm text-muted-foreground mt-2 space-y-1">
                {s.lines.map((line, i) => (
                  <li key={`${i}:${line}`}>{line}</li>
                ))}
              </ul>
            )}
            <button
              disabled={busy === draftId}
              onClick={() => void withdraw(draftId)}
              className={`${BTN_SECONDARY} mt-3`}
            >
              <Trans context="Review, button">Withdraw that draft
            </Trans></button>
          </div>
        ))}

        {/* An open draft from this queue, and where to finish it. An accepted
            batch leaves the queue, so without this card the draft it made could
            be found from no screen a steward uses. */}
        {(queue?.openDrafts ?? [])
          .filter((d) => d.batchId && !stuck[d.draftId])
          .map((d) => (
            <div key={d.draftId} className={card} data-testid={`open-draft-${d.draftId}`}>
              <h2 className="text-sm font-semibold text-foreground"><Trans context="Review, h2">A draft from this queue is waiting to publish</Trans></h2>
              <p className="text-sm text-muted-foreground mt-2">
                <Trans context="Review, p">{d.title}. {d.changes === 1 ? "1 change" : `${d.changes} changes`}. Nothing is live yet.
              </Trans></p>
              <Link
                href={`/review/structure/${encodeURIComponent(String(d.batchId))}`}
                className={`${BTN_PRIMARY} mt-3`}
              >
                <Trans context="Review, Link">Open the draft
              </Trans></Link>
            </div>
          ))}

        {notRead.lines.length > 0 && (
          <div className={card}>
            <h2 className="text-sm font-semibold text-foreground">
              <Trans context="Review, h2">The last accept left some fields out of the draft
            </Trans></h2>
            <p className="text-sm text-muted-foreground mt-2">
              {notRead.published
                // The Org Chart is an admin screen, and a steward is often no admin: same signal as the limit's button.
                ? (queue?.mayChangeProposalLimit === true
                  ? t({ message: "That draft is live now, so these fields cannot ride in on a withdraw. If one belongs on a role, write it onto that role in the Org Chart. If none of them belongs on a role, there is nothing to do.", context: "review queue, fields left out of a published draft" })
                  : t({ message: "That draft is live now, so these fields cannot ride in on a withdraw. If one belongs on a role, ask an admin to write it onto that role in the Org Chart. If none of them belongs on a role, there is nothing to do.", context: "review queue, fields left out of a published draft" }))
                : t({ message: "The draft publishes without them. If one belongs on a role, withdraw the draft, which puts its proposals back in the queue, then write that value as text under a field the role has and accept again. If none of them belongs on a role, there is nothing to do.", context: "review queue, fields left out of an unpublished draft" })}
            </p>
            <ul className="text-sm text-muted-foreground mt-2 space-y-1">
              {notRead.lines.map((n, i) => (
                <li key={`${i}:${n.label}`}>
                  <Trans context="Review, li">Not read from &ldquo;{n.label}&rdquo;: {n.keys.join(", ")}</Trans>
                </li>
              ))}
            </ul>
            {notRead.draftId && !notRead.published && !stuck[notRead.draftId] && (
              <button
                disabled={busy === notRead.draftId}
                onClick={() => void withdraw(String(notRead.draftId))}
                className={`${BTN_SECONDARY} mt-3`}
              >
                <Trans context="Review, button">Withdraw that draft
              </Trans></button>
            )}
          </div>
        )}

        {nothingWaiting && (
          <div className={card}>
            <h2 className="font-semibold text-foreground"><Trans context="Review, h2">Nothing waiting</Trans></h2>
            <p className="text-sm text-muted-foreground mt-1">
              {readsProposals
                ? t({ message: "Roles, circles and quests an outside service proposes land here for you to read before they exist. Nothing creates itself.", context: "review queue, empty state" })
                : t({ message: "Quests proposed for this village land here for you to read before they go on the board. Nothing creates itself.", context: "review queue, empty state" })}
            </p>
          </div>
        )}

        <SeraFold sera={sera} batches={queue?.batches ?? []} when={when} />
        {byArrival((queue?.batches ?? []).filter((b) => !sera.folds(b)), (b) => b.receivedAt).map((batch) => (
          <div key={batch.batchId} className={card}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xl text-foreground">
                {batch.moduleId
                  ? <Trans context="Review, h2">{batch.items.length} proposal(s) from {batch.moduleId}</Trans>
                  : <Trans context="Review, h2">{batch.items.length} proposal(s) from an integration</Trans>}
              </h2>
              <p className="text-xs text-muted-foreground"><Trans context="Review, p">Arrived {when(batch.receivedAt)}</Trans></p>
            </div>

            {/* A batch that changes the chart opens whole, as one change, on its
                own page: the map, the seats that already exist, and the draft. */}
            {batch.items.some((i) => CHART_KINDS.includes(i.kind)) && (
              <Link
                href={`/review/structure/${encodeURIComponent(batch.batchId)}`}
                className={`${BTN_PRIMARY} mt-3`}
              >
                <Trans context="Review, Link">Review it as one structure change
              </Trans></Link>
            )}

            {typeof batch.proposedChanges === "number" && typeof queue?.proposalChangeLimit === "number" && (
              <div className="mt-3">
                <p className="text-sm text-muted-foreground">
                  {limitSentence(
                    queue.proposalChangeLimit,
                    countWithEdits(batch.proposedChanges, batch.proposedChangesByItem, edits),
                    queue.mayChangeProposalLimit === true,
                  )}
                </p>
                {queue.mayChangeProposalLimit === true && (
                  <Link
                    href={CHANGE_LIMIT_HREF}
                    className={`${BTN_SECONDARY} mt-3`}
                  >
                    <Trans context="Review, Link">Change the limit
                  </Trans></Link>
                )}
              </div>
            )}

            <div className="mt-4 space-y-4">
              {batch.items.map((item) => (
                <div key={item.id} className={TILE}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">{item.kind}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.confidence === null
                        ? <Trans context="Review, p">{item.trustTier}, confidence not stated</Trans>
                        : <Trans context="Review, p">{item.trustTier}, confidence {item.confidence.toFixed(2)}</Trans>}
                    </p>
                  </div>

                  {/* The evidence, the way the Calls tab renders it: the quote
                      verbatim, in quotation marks, with a formatted time. */}
                  {item.quote ? (
                    <p className="text-xs text-muted-foreground mt-2 italic">
                      <Trans context="Review, p">&ldquo;{item.quote}&rdquo;, {when(item.sourceOccurredAt)}</Trans>
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground mt-2">{i18n._(EVIDENCE_WORDS[item.evidence])}</p>
                  )}
                  {item.sourceRef && (
                    <p className="text-xs text-muted-foreground mt-1"><Trans context="Review, p">Source: {item.sourceRef}</Trans></p>
                  )}
                  {item.kind === "role.proposed" && (
                    <ProposedSeatPreview text={edits[item.id] ?? JSON.stringify(item.payload, null, 2)} />
                  )}

                  {/* The textarea. This is the redaction path and the reason
                      the page exists. */}
                  <label className={`${LABEL} mt-3 block`} htmlFor={`edit-${item.id}`}>
                    <Trans context="Review, label">What it proposes. Change anything before you accept it.
                  </Trans></label>
                  <GrowingTextField
                    id={`edit-${item.id}`}
                    value={edits[item.id] ?? JSON.stringify(item.payload, null, 2)}
                    onChange={(e) => setEdits((s) => ({ ...s, [item.id]: e.target.value }))}
                    rows={8}
                    spellCheck={false}
                    className={`${FIELD} mt-1 text-xs font-mono`} // design-ok: the proposal is JSON, and a steward redacts it character by character
                  />

                  <div className="flex flex-wrap gap-2 mt-3">
                    <button
                      disabled={busy === item.id}
                      onClick={() => void acceptOne(item)}
                      className={BTN_NOTICE}
                    >
                      <Trans context="Review, button">Accept this one
                    </Trans></button>
                    <button
                      disabled={busy === item.id}
                      onClick={() => void rejectOne(item)}
                      className={BTN_SECONDARY}
                    >
                      <Trans context="Review, button">Reject
                    </Trans></button>
                  </div>
                </div>
              ))}
            </div>

            <button
              disabled={busy === batch.batchId}
              onClick={() => void acceptBatch(batch)}
              className={`${BTN_PRIMARY} mt-4`}
            >
              <Trans context="Review, button">Accept all {batch.items.length}, with my edits
            </Trans></button>
          </div>
        ))}

        {byArrival(queue?.quests ?? [], (q) => q.receivedAt).map((q) => (
          <QuestProposalCard
            key={q.id}
            q={q}
            arrived={when(q.receivedAt)}
            busy={busy === q.id}
            onAccept={(typed) => void acceptQuest(q, typed)}
            onReject={(reason) => void rejectQuest(q, reason)}
          />
        ))}
        </div>
      </div>
      </div>
    </Layout>
  );
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(Review);
