/**
 * ONE APPLICANT'S TIMELINE, ASSEMBLED FROM WHAT IS ALREADY RECORDED (shared/applicantTimeline.ts).
 *
 * Read, never written: the application's own row, its review steps (`application_steps`), its conversations, the notes
 * and follow-ups' times, the circle's answers, the terms' revisions and replies, the invitation, the letters the post
 * office recorded, and people's votes and comments on its card. Each becomes one entry: what happened, who, when.
 *
 * Who sees it is decided before this runs (server/routes/gateCards.ts: the card's own readers, behind the applicant
 * doors' guard). One more rule here: a vote is shown with its direction only to a reader who sees vote totals (Rye,
 * 30 Nov 2026: a member who is not on the onboarding team sees only the order).
 */
import { SKIPPABLE_STEPS, type SkippableStep } from "../../shared/openProposalDecide";
import type { Pool } from "mysql2/promise";
import { CALENDAR_FLAGS, type CalendarFlag } from "../../shared/calendarBooking";
import { inOrder, LETTER_KINDS, letterKindOf, type ApplicantTimeline, type TimelineActor, type TimelineEntry } from "../../shared/applicantTimeline";
import { answerOfPost } from "../../shared/letterAnswer";
import { counterOfferOf } from "../../shared/counterOffer";
import { kindOfRef } from "../../shared/applicationReview";
import { formIdOf } from "../../shared/gateInbound";
import { readInbound } from "../repos/gateInbound";
import { OPEN_INVITE_PREFIX, openInviteId, proposalOfInvite } from "../../shared/openProposalDecide";
import { readOpenProposal } from "../repos/openProposals";
import * as review from "../repos/applicationReview";
import * as reads from "../repos/applicantTimeline";
import * as cards from "../repos/gateCards";

export interface TimelineDeps {
  getPool(): Pool;
  /** A member's name, for the first name an entry is signed with. */
  nameOf(userId: string): Promise<string | null>;
}

const iso = (d: Date) => d.toISOString();
const firstOf = (full: string | null | undefined): string | null => {
  const f = String(full ?? "").trim().split(/\s+/)[0];
  return f ? f : null;
};

/**
 * Build the timeline, or null when the ref names no application. `withVotes`: the reader sees vote directions.
 * A form's card (`sub-`, shared/gateInbound.ts) has a short story: when it arrived, then people's votes and comments.
 */
export async function timelineFor(deps: TimelineDeps, ref: string, opts: { withVotes: boolean }): Promise<ApplicantTimeline | null> {
  const pool = deps.getPool();
  const kind = kindOfRef(ref);
  const formId = formIdOf(ref);
  if (!kind && !formId) return null;
  const out: TimelineEntry[] = [];
  /** People named by the records, resolved to first names once at the end. */
  const people = new Map<string, string | null>();
  const person = (id: string | null | undefined): { actor: TimelineActor; by: string | null; id?: string } => (id ? (people.set(id, null), { actor: "person", by: null, id }) : { actor: "unknown", by: null });
  const ids: Array<string | undefined> = [];
  const push = (e: TimelineEntry, who?: string) => {
    out.push(e);
    ids.push(who);
  };
  let first: string | null = null;
  /** The terms' revisions (who offered them) and the applicant's replies, from a counter offer kept on the application. */
  const terms = (raw: unknown) => {
    const co = counterOfferOf(raw);
    for (const r of co?.revisions ?? []) {
      if (!r.at || Number.isNaN(Date.parse(r.at))) continue;
      const who = person(r.byId || null);
      push({ at: new Date(r.at).toISOString(), event: "terms_offered", actor: who.actor, by: null, n: r.n }, who.id);
    }
    const replyTimes = Array.from(new Set(Object.values(co?.replies ?? {}).map((x) => x?.at).filter((a): a is string => !!a && !Number.isNaN(Date.parse(a)))));
    for (const a of replyTimes) push({ at: new Date(a).toISOString(), event: "terms_answered", actor: "applicant", by: null });
  };

  if (formId) {
    const f = await readInbound(pool, formId);
    if (!f) return null;
    first = firstOf(typeof f.data.name === "string" ? f.data.name : f.userName);
    if (f.submittedAt) push({ at: iso(f.submittedAt), event: "submitted", actor: "applicant", by: null });
  } else if (kind === "open") {
    const p = await readOpenProposal(pool, ref);
    if (!p) return null;
    first = firstOf(p.name);
    push({ at: iso(p.createdAt), event: "submitted", actor: "applicant", by: null });
    const body = p.body as unknown as Record<string, unknown>;
    // Each refinement keeps the earlier words with the time they were replaced (applicantOnboarding refineProposal).
    const versions = Array.isArray(body.proposalVersions) ? (body.proposalVersions as Array<{ at?: unknown }>) : [];
    for (const v of versions) if (typeof v?.at === "string" && !Number.isNaN(Date.parse(v.at))) push({ at: new Date(v.at).toISOString(), event: "refined", actor: "applicant", by: null });
    terms(body.counterOffer);
    for (const a of await reads.consentAnswersFor(pool, ref)) {
      const who = person(a.by);
      push({ at: iso(a.at), event: a.answer === "object" ? "objected" : "consented", actor: who.actor, by: null }, who.id);
    }
    const inv = await reads.invitationFor(pool, openInviteId(ref));
    if (inv) {
      const who = person(inv.by);
      push({ at: iso(inv.madeAt), event: "invitation_made", actor: who.actor, by: null }, who.id);
      if (inv.usedAt) push({ at: iso(inv.usedAt), event: "invitation_used", actor: "applicant", by: null });
      // Once a member, the same person's own applications for roles: the story carries on at their own card (U9).
      if (inv.usedAt && inv.usedBy) {
        for (const m of await reads.memberApplicationsOf(pool, inv.usedBy)) push({ at: iso(m.at), event: "applied_as_member", actor: "applicant", by: null, other: m.id });
      }
    }
  } else {
    const m = (await reads.memberApplicationFor(pool, ref)) ?? (await reads.memberApplicationFor(pool, ref.slice(3)));
    if (!m) return null;
    first = firstOf(await deps.nameOf(m.candidate));
    const byThem = m.proposedBy === m.candidate;
    const who = byThem ? { actor: "applicant" as const, id: undefined } : person(m.proposedBy);
    push({ at: iso(m.createdAt), event: "submitted", actor: who.actor, by: null }, who.id);
    terms(m.counterOffer);
    // Arrived through the open door: the proposal whose invitation this candidate used, where the story began (U9).
    const origin = await reads.openInvitationUsedBy(pool, m.candidate, OPEN_INVITE_PREFIX);
    const from = origin ? proposalOfInvite(origin.inviteId) : null;
    if (origin && from && kindOfRef(from) === "open" && (await readOpenProposal(pool, from))) {
      push({ at: iso(origin.usedAt), event: "came_by_proposal", actor: "applicant", by: null, other: from });
    }
    // Each seat as it began (U8). A seating renewed by this application began before it was written, and is left out.
    for (const b of await reads.seatsBegunFor(pool, m.id)) {
      if (b.at.getTime() >= m.createdAt.getTime()) push({ at: iso(b.at), event: "seat_began", actor: "applicant", by: null, ...(b.role ? { role: b.role } : {}) });
    }
    if (m.decidedAt) {
      const event = m.status === "adopted" ? "adopted" : m.status === "withdrawn" ? "withdrawn" : m.status === "not-adopted" ? "declined" : null;
      if (event) {
        const d = event === "adopted" && m.adoptedRef ? person(m.adoptedRef) : event === "withdrawn" ? { actor: "applicant" as const, id: undefined } : { actor: "unknown" as const, id: undefined };
        push({ at: iso(m.decidedAt), event, actor: d.actor, by: null }, d.id);
      }
    }
  }

  // ── The review's own steps ────────────────────────────────────────────────
  /** Conversations whose booking was stamped as a step: their saying is in the story, so the row's time is not added again. */
  const bookedSaid = new Set<number>();
  const interviews = await reads.interviewsFor(pool, ref);
  const roleNames = await review.roleNamesById(pool, Array.from(new Set(interviews.map((i) => i.roleId))));
  // Who the applicant talks with first, as the invitation went (the inviter may have put another first,
  // shared/conversationOrder.ts): the first conversation that is not the final one.
  const firstTalk = [...interviews].sort((a, b) => a.position - b.position).find((i) => !i.final);
  const firstRole = firstTalk ? roleNames.get(firstTalk.roleId) ?? undefined : undefined;
  for (const s of await review.stepsOf(pool, ref)) {
    const d = (s.detail ?? {}) as Record<string, unknown>;
    const at = iso(s.at);
    const by = person(s.actorUserId);
    switch (s.kind) {
      case "confirmed":
        push({ at, event: "confirmed", actor: "applicant", by: null });
        break;
      case "first_reply":
        // Marked, with nothing sent (shared/agentLetters.ts `mark_only`): the story says so, and names the day.
        if (d.outside === true) push({ at, event: "answered_outside", actor: by.actor, by: null, ...(typeof d.on === "string" ? { day: d.on } : {}) }, by.id);
        else push({ at, event: "first_reply", actor: by.actor, by: null }, by.id);
        break;
      case "review":
        push({ at, event: d.answer === "not_invited" ? "not_invited" : "invited", actor: by.actor, by: null, ...(d.answer !== "not_invited" && firstRole ? { role: firstRole } : {}) }, by.id);
        break;
      case "interview":
        // Done offline when a person moved it on (shared/moveOn.ts); skipped by itself when everyone holding the role stepped out.
        if (d.skipped && d.offline) push({ at, event: "conversation_offline", actor: by.actor, by: null, n: Number(s.subject) || undefined }, by.id);
        else if (d.skipped) push({ at, event: "conversation_skipped", actor: "system", by: null, n: Number(s.subject) || undefined });
        break;
      case "scores_in":
        // With no conversation set for the role, the step is stamped at arrival: say that, never "every one is written up".
        push({ at, event: interviews.length ? "conversations_done" : "no_conversations", actor: "system", by: null });
        break;
      case "consent":
        push({ at, event: "consent_asked", actor: "system", by: null });
        break;
      case "shortlist":
        push({ at, event: d.answer === "no" ? "not_shortlisted" : "shortlisted", actor: by.actor, by: null }, by.id);
        break;
      case "refs_asked":
        push({ at, event: "references_asked", actor: by.actor, by: null }, by.id);
        break;
      case "refs_given":
        push({ at, event: "references_given", actor: "applicant", by: null, ...(Number.isFinite(Number(d.count)) ? { count: Number(d.count) } : {}) });
        break;
      case "to_circle":
        push({ at, event: "sent_to_circle", actor: d.by === "applicant" ? "applicant" : by.actor, by: null }, d.by === "applicant" ? undefined : by.id);
        break;
      case "start_now":
        push({ at, event: "start_now", actor: by.actor, by: null }, by.id);
        break;
      case "decided": {
        const how = String(d.how ?? "");
        // Who decided: the step's actor, recorded from 30 Nov 2026 on; older steps name nobody.
        const decider = by;
        if (how === "withdrawn") push({ at, event: d.quiet ? "closed_quietly" : "withdrawn", actor: d.quiet ? "system" : d.byApplicant ? "applicant" : decider.actor, by: null }, d.quiet || d.byApplicant ? undefined : decider.id);
        else if (how === "adopted" || how === "declined") {
          // Accepted before every step (the lead, 30 Nov 2026): which were skipped, named in the story.
          const skipped = Array.isArray(d.skipped) ? (d.skipped as unknown[]).filter((x): x is SkippableStep => (SKIPPABLE_STEPS as readonly unknown[]).includes(x)) : [];
          push({ at, event: how, actor: decider.actor, by: null, ...(how === "adopted" && skipped.length ? { skipped } : {}) }, decider.id);
        }
        break;
      }
      case "cleared":
        push({ at, event: "cleared", actor: "system", by: null });
        break;
      case "booked":
      case "unbooked": {
        const n = Number(d.position) || undefined;
        const when = typeof d.at === "string" ? d.at : undefined;
        // From the village's booking calendar (server/lib/calendarBookings.ts): booked, moved or cancelled, with its flag.
        if (d.via === "calendar") {
          const event = s.kind === "unbooked" ? "calendar_cancelled" : d.action === "rescheduled" ? "calendar_rescheduled" : "calendar_booked";
          const flag = typeof d.flag === "string" && (CALENDAR_FLAGS as readonly string[]).includes(d.flag) ? (d.flag as CalendarFlag) : undefined;
          if (n && !flag) bookedSaid.add(n);
          push({ at, event, actor: "applicant", by: null, ...(n ? { n } : {}), ...(when ? { when } : {}), ...(flag ? { flag } : {}) });
          break;
        }
        if (s.kind === "unbooked") break;
        // Who said the conversation's time, and when they said it (stamped from 30 Nov 2026 on).
        if (n) bookedSaid.add(n);
        push({ at, event: "conversation_booked", actor: d.by === "applicant" ? "applicant" : by.actor, by: null, ...(n ? { n } : {}), ...(when ? { when } : {}) }, d.by === "applicant" ? undefined : by.id);
        break;
      }
      case "reopened":
        push({ at, event: "shortlist_reopened", actor: by.actor, by: null }, by.id);
        break;
      case "wrote":
        // A person's own letter (shared/applicantLetter.ts): who wrote it. Its post office row says what became of it.
        push({ at, event: "wrote_letter", actor: by.actor, by: null }, by.id);
        break;
      case "to_village":
        push({ at, event: "put_to_vote", actor: by.actor, by: null }, by.id);
        break;
      case "ref_claimed":
        push({ at, event: "reference_claimed", actor: by.actor, by: null }, by.id);
        break;
      case "reissued":
        push({ at, event: "invitation_remade", actor: by.actor, by: null }, by.id);
        break;
      case "offline_to":
        // Moved on, done offline: who, to which stage, and which stages it marked done. Nothing was sent.
        push({ at, event: "moved_offline", actor: by.actor, by: null, ...(typeof d.to === "string" ? { stage: d.to } : {}), ...(Array.isArray(d.skipped) ? { stages: (d.skipped as unknown[]).filter((x): x is string => typeof x === "string") } : {}) }, by.id);
        break;
      case "offline_undo":
        push({ at, event: "offline_undone", actor: by.actor, by: null }, by.id);
        break;
      case "moved_on":
        // Moved on to a later step: who, to which stage. The conversations it marked done offline say so each; its letter is in the post office's record.
        // A move the person's own agent made on their quoted approval says so, with the words it quoted.
        {
          const ag = d.agent && typeof d.agent === "object" ? (d.agent as Record<string, unknown>) : null;
          const agent = ag && typeof ag.approvedBy === "string" && typeof ag.approvalNote === "string" ? { approvedBy: ag.approvedBy, note: ag.approvalNote } : null;
          push({ at, event: "moved_on", actor: by.actor, by: null, ...(typeof d.to === "string" ? { stage: d.to } : {}), ...(agent ? { agent } : {}) }, by.id);
        }
        break;
      default:
        // stage_mail is a letter's attempt: the letter itself comes from the post office's record above.
        break;
    }
  }

  // ── The conversations, the notes, the follow-ups, the step-outs ───────────
  for (const i of interviews) {
    const role = roleNames.get(i.roleId) ?? undefined;
    if (i.openedAt) push({ at: iso(i.openedAt), event: "conversation_opened", actor: "system", by: null, n: i.position, ...(role ? { role } : {}) });
    // The record keeps the call's own time, not when it was said: the entry stands at the call.
    if (i.bookedAt && !bookedSaid.has(i.position)) push({ at: iso(i.bookedAt), event: "conversation_booked", actor: "unknown", by: null, n: i.position, when: iso(i.bookedAt), ...(role ? { role } : {}) });
    if (i.scoredAt) {
      const who = person(i.scorerUserId);
      push({ at: iso(i.scoredAt), event: "conversation_written", actor: who.actor, by: null, n: i.position, ...(role ? { role } : {}) }, who.id);
    }
  }
  for (const n of await reads.conversationNotesFor(pool, ref)) {
    const who = person(n.by);
    push({ at: iso(n.at), event: "conversation_note", actor: who.actor, by: null, ...(n.position ? { n: n.position } : {}) }, who.id);
  }
  for (const f of await reads.referenceFollowUpsFor(pool, ref)) {
    const who = person(f.by);
    push({ at: iso(f.at), event: "reference_followed_up", actor: who.actor, by: null }, who.id);
  }
  for (const r of await reads.recusalsFor(pool, ref)) {
    const who = person(r.by);
    push({ at: iso(r.at), event: "stepped_out", actor: who.actor, by: null }, who.id);
  }

  // ── The letters, after the acts that sent them (see `inOrder`: the post office keeps whole seconds) ──
  if (kind === "open") {
    // The post office keeps whole seconds and a random id, so two letters written in the same second are put in the
    // order a story sends them (LETTER_KINDS: the confirmation, then where the application is, then the first reply...).
    const rank = (k: string) => (LETTER_KINDS as readonly string[]).indexOf(k);
    const letters = (await reads.lettersFor(pool, ref))
      .map((l) => ({ l, k: letterKindOf(l.key) }))
      .sort((a, b) => Math.floor(a.l.at.getTime() / 1000) - Math.floor(b.l.at.getTime() / 1000) || rank(a.k.kind) - rank(b.k.kind));
    for (const { l } of letters) {
      const k = letterKindOf(l.key);
      const a = answerOfPost({ status: l.status, reason: l.reason });
      push({ at: iso(l.at), event: "letter", actor: "system", by: null, letter: k.kind, ...(k.stage ? { stage: k.stage } : {}), letterState: a.state, ...(a.why ? { letterWhy: a.why } : {}) });
    }
  }

  // ── The card: votes (with their direction, only for readers who see totals) and comments ──
  if (opts.withVotes) {
    // Each change to a vote, from its history (0451): cast, changed, withdrawn. A vote older than that history stands as
    // it is now, once, at its own time.
    const history = await cards.voteHistoryOf(pool, ref);
    const withHistory = new Set(history.map((h) => h.by));
    const dir = (v: number | null) => (v == null ? {} : { vote: v > 0 ? ("up" as const) : ("down" as const) });
    for (const h of history) {
      const who = person(h.by);
      const event = h.action === "cast" ? "voted" : h.action === "changed" ? "vote_changed" : "vote_withdrawn";
      push({ at: iso(h.at), event, actor: who.actor, by: null, ...(h.action === "withdrawn" ? {} : dir(h.vote)) }, who.id);
    }
    for (const v of await reads.votesFor(pool, ref)) {
      if (withHistory.has(v.by)) continue;
      const who = person(v.by);
      push({ at: iso(v.at), event: "voted", actor: who.actor, by: null, ...dir(v.vote) }, who.id);
    }
  }
  // A comment or a conversation note taken off: by whom and when, never what it said (0451).
  for (const r of await cards.removalsOf(pool, ref)) {
    const who = person(r.by);
    push({ at: iso(r.at), event: r.kind === "comment" ? "comment_removed" : "note_removed", actor: who.actor, by: null }, who.id);
  }
  for (const c of await reads.commentTimesFor(pool, ref)) {
    const who = person(c.by);
    push({ at: iso(c.at), event: "commented", actor: who.actor, by: null }, who.id);
  }
  // An act a person approved from Scarlet's card (Rye, 11 Dec 2026; server/lib/guideActs.ts): theirs, with her help.
  for (const h of await reads.guideHelpsFor(pool, ref)) {
    const who = person(h.by);
    push({ at: iso(h.at), event: "guide_helped", actor: who.actor, by: null, act: h.act, ...(h.guide ? { guide: h.guide } : {}) }, who.id);
  }

  // First names, once each.
  for (const id of Array.from(people.keys())) people.set(id, firstOf(await deps.nameOf(id).catch(() => null)));
  const named = out.map((e, i) => {
    const id = ids[i];
    return id ? { ...e, by: people.get(id) ?? null } : e;
  });
  // The submission opens every story. Its column keeps whole seconds and MySQL rounds a fraction to the nearest, so it
  // can read a moment after an act in the same second; it stands first whatever its rounding.
  const ordered = inOrder(named);
  const start = ordered.findIndex((e) => e.event === "submitted");
  if (start > 0) ordered.unshift(...ordered.splice(start, 1));
  // A member who came in by an open proposal: that is where the story began, before this application (U9).
  const began = ordered.findIndex((e) => e.event === "came_by_proposal");
  if (began > 0) ordered.unshift(...ordered.splice(began, 1));
  return { ref, first, entries: ordered };
}
