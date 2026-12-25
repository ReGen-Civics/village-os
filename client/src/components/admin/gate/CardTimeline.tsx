/**
 * ONE APPLICANT'S STORY, ON THEIR CARD (the lead, 30 Nov 2026: "make sure we can see, track, interact, and engage with
 * applications and applicants in an easy way and track every point of interaction in this process").
 *
 * One press opens it. It reads `GET /api/admin/gate-cards/:ref/timeline` (server/lib/applicantTimeline.ts): every point
 * the platform recorded, in order, with who did it and when, and what became of each letter. Its readers are the card's
 * own; the server refuses an agent account before this is drawn. It holds no score, level, reason or note's words, and
 * nothing here ranks or judges anyone.
 *
 * Its head says who the application waits on and since when, in plain words, from the card's own "whose move" and the
 * story's last entry. Its foot carries the common acts, one press each: open the application, move it on (the card's
 * own Move to, beside it), note (the card's comment box, beside it) and decide (the application's decide panel).
 */
import type { SkippableStep } from "@shared/openProposalDecide";
import "./gate.css";
import { useCallback, useState, type MouseEvent } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import type { ApplicantTimeline, LetterKind, TimelineEntry, TimelineEvent } from "@shared/applicantTimeline";
import type { CalendarFlag } from "@shared/calendarBooking";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { TRACK, type TrackStage } from "@shared/applicantOnboarding";
import type { GuideActKind } from "@shared/guideActs";

type Door = { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void };

const DAY = 86_400_000;

/**
 * On a card every part is drawn. On the one-application page (ApplicationPath) the page itself is the application and its
 * Next act panel already says whose move it is, so `waitingOn` and the doors are left out and only the story is drawn.
 */
export default function CardTimeline({ cardRef, first, waitingOn, yours = false, door, decide, form = false }: { cardRef: string; first: string; waitingOn?: string; yours?: boolean; door?: Door; decide?: Door; /** A form's card (shared/gateInbound.ts): its story starts with the form sent. */ form?: boolean }) {
  const { t } = useLingui();
  const stageWords = useTrackStageWords();
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<ApplicantTimeline | null | "failed" | "refused">(null);

  const load = useCallback(async () => {
    try {
      const res = await gameFetch(`/api/admin/gate-cards/${encodeURIComponent(cardRef)}/timeline`, { method: "GET", cache: "no-store" });
      if (res.status === 401 || res.status === 403) return setRead("refused");
      const body = res.ok ? await res.json() : null;
      setRead(body?.timeline && Array.isArray(body.timeline.entries) ? (body.timeline as ApplicantTimeline) : "failed");
    } catch {
      setRead("failed");
    }
  }, [cardRef]);

  const fmt = (iso: string) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const name = (read && typeof read === "object" && read.first) || first || t({ message: "the applicant", context: "admin gate story, the applicant when their name is not known or was taken off" });

  const LETTER: Record<LetterKind, string> = {
    personal: t({ message: "a letter in the team's own words", context: "admin gate story, the name of a letter to the applicant" }),
    confirm: t({ message: "confirm your address", context: "admin gate story, the name of a letter to the applicant" }),
    again: t({ message: "you proposed again", context: "admin gate story, the name of a letter to the applicant" }),
    status: t({ message: "where your proposal is", context: "admin gate story, the name of a letter to the applicant" }),
    first_reply: t({ message: "the first reply", context: "admin gate story, the name of a letter to the applicant" }),
    conversation: t({ message: "a conversation to book", context: "admin gate story, the name of a letter to the applicant" }),
    consent: t({ message: "the circle is asked", context: "admin gate story, the name of a letter to the applicant" }),
    terms: t({ message: "changed terms", context: "admin gate story, the name of a letter to the applicant" }),
    references: t({ message: "references", context: "admin gate story, the name of a letter to the applicant" }),
    stage: t({ message: "the next step", context: "admin gate story, the name of a letter to the applicant" }),
    nudge: t({ message: "a reminder to book", context: "admin gate story, the name of a letter to the applicant" }),
    to_circle_ready: t({ message: "ready to send it on", context: "admin gate story, the name of a letter to the applicant" }),
    invited: t({ message: "an invitation to talk", context: "admin gate story, the name of a letter to the applicant" }),
    not_invited: t({ message: "not invited", context: "admin gate story, the name of a letter to the applicant" }),
    declined: t({ message: "a kind no", context: "admin gate story, the name of a letter to the applicant" }),
    adopted: t({ message: "accepted", context: "admin gate story, the name of a letter to the applicant" }),
    closed: t({ message: "closed", context: "admin gate story, the name of a letter to the applicant" }),
    other: t({ message: "a letter", context: "admin gate story, the name of a letter to the applicant" }),
  };

  /** The act a person approved from the guide's card, as a few words (shared/guideActs.ts). */
  const guideActWord = (act: string | undefined): string => {
    const WORDS: Record<GuideActKind, string> = {
      invite: t({ message: "the invitation to the conversations", context: "admin gate story, an act approved from the guide's card" }),
      not_invited: t({ message: "the not-invited letter", context: "admin gate story, an act approved from the guide's card" }),
      decline: t({ message: "the decline", context: "admin gate story, an act approved from the guide's card" }),
      shortlist: t({ message: "the shortlist", context: "admin gate story, an act approved from the guide's card" }),
      ask_references: t({ message: "asking for references", context: "admin gate story, an act approved from the guide's card" }),
      letter: t({ message: "a letter", context: "admin gate story, an act approved from the guide's card" }),
      note: t({ message: "a note on the card", context: "admin gate story, an act approved from the guide's card" }),
    };
    return act && act in WORDS ? WORDS[act as GuideActKind] : t({ message: "an act", context: "admin gate story, an act approved from the guide's card" });
  };

  /** One entry in words. Keyed by the event union, so an event the server adds cannot draw an empty line. */
  const say = (e: TimelineEntry): string => {
    const by = e.by ?? t({ message: "Someone", context: "admin gate story, a person the record does not name" });
    const n = e.n ?? 0;
    const role = e.role ?? "";
    // A booking from the calendar that was flagged, never silently taken: why, in a sentence after it.
    const FLAG: Record<CalendarFlag, () => string> = {
      not_shortlisted: () => t({ message: "It came before a shortlist, so nothing was set: the team decides.", context: "admin gate story, a calendar booking flagged" }),
      email_mismatch: () => t({ message: "It was booked with another address, so nothing was set: the team checks it.", context: "admin gate story, a calendar booking flagged" }),
      no_conversation: () => t({ message: "No conversation was open for it, so nothing was set: the team decides.", context: "admin gate story, a calendar booking flagged" }),
      decided: () => t({ message: "The proposal was already decided, so nothing was set.", context: "admin gate story, a calendar booking flagged" }),
    };
    const flagSaid = () => (e.flag ? ` ${FLAG[e.flag]()}` : "");
    // Accepted before every step (the lead, 30 Nov 2026): which were skipped, in a sentence after it.
    const SKIP: Record<SkippableStep, string> = {
      review: t({ message: "our review", context: "admin gate story, a step an acceptance skipped" }),
      conversations: t({ message: "the conversations", context: "admin gate story, a step an acceptance skipped" }),
      anchor_circle: t({ message: "the anchor circle", context: "admin gate story, a step an acceptance skipped" }),
    };
    const skippedSaid = () => (e.skipped?.length ? ` ${t({ message: `Accepted before ${e.skipped.map((s) => SKIP[s]).join(", ")}.`, context: "admin gate story, the steps an acceptance skipped" })}` : "");
    const day = e.day ?? "";
    const SAY: Record<TimelineEvent, () => string> = {
      submitted: () => (form ? t({ message: `${name} sent the form.`, context: "admin gate story, a form's card" }) : t({ message: `${name} sent a proposal.`, context: "admin gate story" })),
      confirmed: () => t({ message: `${name} confirmed their address.`, context: "admin gate story" }),
      first_reply: () => t({ message: `${by} sent the first reply.`, context: "admin gate story" }),
      answered_outside: () => t({ message: `${by} marked ${name} answered elsewhere, on ${day}.`, context: "admin gate story, answered by a person outside the village's own mail" }),
      // With the role of the first conversation, which the inviter may have chosen (shared/conversationOrder.ts).
      invited: () => (role ? t({ message: `${by} invited ${name} to the conversations; first conversation: ${role}.`, context: "admin gate story, the invitation with the role of the first conversation" }) : t({ message: `${by} invited ${name} to the conversations.`, context: "admin gate story" })),
      not_invited: () => t({ message: `${by} answered our review: not invited.`, context: "admin gate story" }),
      conversation_opened: () => (role ? t({ message: `Conversation ${n} opened, with ${role}.`, context: "admin gate story" }) : t({ message: `Conversation ${n} opened.`, context: "admin gate story" })),
      wrote_letter: () => t({ message: `${by} wrote to ${name}.`, context: "admin gate story, a person's own letter to the applicant" }),
      calendar_booked: () => (e.when ? t({ message: `${name} booked a time on the calendar, for ${fmt(e.when)}.`, context: "admin gate story, a booking from the village's calendar" }) : t({ message: `${name} booked a time on the calendar.`, context: "admin gate story, a booking from the village's calendar" })) + flagSaid(),
      calendar_rescheduled: () => (e.when ? t({ message: `${name} moved their booking on the calendar, to ${fmt(e.when)}.`, context: "admin gate story, a booking moved on the village's calendar" }) : t({ message: `${name} moved their booking on the calendar.`, context: "admin gate story, a booking moved on the village's calendar" })) + flagSaid(),
      calendar_cancelled: () => t({ message: `${name} cancelled their booking on the calendar.`, context: "admin gate story, a booking cancelled on the village's calendar" }) + flagSaid(),
      conversation_booked: () => {
        const when = e.when ? fmt(e.when) : "";
        if (e.actor === "applicant") return t({ message: `${name} booked conversation ${n} for ${when}.`, context: "admin gate story" });
        if (e.actor === "person") return t({ message: `${by} set conversation ${n} for ${when}.`, context: "admin gate story" });
        return t({ message: `Conversation ${n} is booked for ${when}.`, context: "admin gate story" });
      },
      conversation_written: () => t({ message: `${by} wrote up conversation ${n}.`, context: "admin gate story" }),
      conversation_skipped: () => t({ message: `Conversation ${n} was skipped: everyone who holds its role stepped out.`, context: "admin gate story" }),
      conversations_done: () => t({ message: "Every conversation is written up.", context: "admin gate story" }),
      no_conversations: () => t({ message: "No conversation is set for this role, so the review went straight on.", context: "admin gate story" }),
      stepped_out: () => t({ message: `${by} stepped out of this review.`, context: "admin gate story" }),
      conversation_note: () => (n ? t({ message: `${by} added a note to conversation ${n}.`, context: "admin gate story" }) : t({ message: `${by} added a conversation note.`, context: "admin gate story" })),
      shortlisted: () => t({ message: `${by} shortlisted ${name}.`, context: "admin gate story" }),
      not_shortlisted: () => t({ message: `${by} answered the shortlist: not shortlisted.`, context: "admin gate story" }),
      shortlist_reopened: () => t({ message: `${by} reopened the shortlist. It waits for its answer again.`, context: "admin gate story" }),
      references_asked: () => t({ message: `${by} asked for references.`, context: "admin gate story" }),
      references_given: () => {
        const count = e.count ?? 0;
        return count ? t({ message: `${name} gave ${count} references.`, context: "admin gate story" }) : t({ message: `${name} gave their references.`, context: "admin gate story" });
      },
      reference_claimed: () => t({ message: `${by} took a reference to follow up.`, context: "admin gate story" }),
      reference_followed_up: () => t({ message: `${by} followed up a reference.`, context: "admin gate story" }),
      refined: () => t({ message: `${name} refined their proposal.`, context: "admin gate story" }),
      sent_to_circle: () => (e.actor === "applicant" ? t({ message: `${name} sent the proposal to the circle.`, context: "admin gate story" }) : t({ message: `${by} sent the proposal to the circle.`, context: "admin gate story" })),
      put_to_vote: () => t({ message: `${by} put the proposal to the village vote.`, context: "admin gate story" }),
      consent_asked: () => t({ message: "The circle was asked to consent.", context: "admin gate story" }),
      consented: () => t({ message: `${by} consented.`, context: "admin gate story" }),
      objected: () => t({ message: `${by} objected.`, context: "admin gate story" }),
      terms_offered: () => t({ message: `${by} offered changed terms (version ${n}).`, context: "admin gate story" }),
      terms_answered: () => t({ message: `${name} answered the terms.`, context: "admin gate story" }),
      start_now: () => t({ message: `${by} chose to start now.`, context: "admin gate story" }),
      adopted: () => (e.by ? t({ message: `${by} accepted ${name}.`, context: "admin gate story" }) : t({ message: `${name} was accepted.`, context: "admin gate story" })) + skippedSaid(),
      declined: () => (e.by ? t({ message: `${by} declined the proposal.`, context: "admin gate story" }) : t({ message: "The proposal was declined.", context: "admin gate story" })),
      withdrawn: () => (e.actor === "applicant" ? t({ message: `${name} withdrew.`, context: "admin gate story" }) : t({ message: "The proposal was withdrawn.", context: "admin gate story" })),
      closed_quietly: () => t({ message: "Closed after its days ran out with no decision.", context: "admin gate story" }),
      invitation_made: () => t({ message: `${by} made ${name}'s invitation.`, context: "admin gate story" }),
      invitation_remade: () => t({ message: `${by} made ${name}'s invitation again.`, context: "admin gate story" }),
      seat_began: () =>
        e.role
          ? t({ message: `${name} took up the ${e.role} role.`, context: "admin gate story, a role began on its first day" })
          : t({ message: `${name} took up a role.`, context: "admin gate story, a role began on its first day, role not known" }),
      applied_as_member: () => t({ message: `${name}, now a member, proposed for roles.`, context: "admin gate story, links to the member's own application" }),
      came_by_proposal: () => t({ message: `${name} came in through an open proposal, where this timeline began.`, context: "admin gate story, links to the open proposal the member arrived by" }),
      invitation_used: () => t({ message: `${name} used the invitation and made an account.`, context: "admin gate story" }),
      letter: () => {
        const kind = LETTER[e.letter ?? "other"];
        if (e.letterState === "sent") return t({ message: `Letter to ${name} (${kind}): sent.`, context: "admin gate story, a letter the post office took" });
        if (e.letterState === "queued") return t({ message: `Letter to ${name} (${kind}): waiting to be sent.`, context: "admin gate story, a letter waiting in the outbox" });
        if (e.letterWhy === "not_set_up") return t({ message: `Letter to ${name} (${kind}): not sent, because email is not connected.`, context: "admin gate story, a letter that did not go" });
        return t({ message: `Letter to ${name} (${kind}): not sent.`, context: "admin gate story, a letter that did not go" });
      },
      voted: () => (e.vote === "down" ? t({ message: `${by} voted down.`, context: "admin gate story" }) : t({ message: `${by} voted up.`, context: "admin gate story" })),
      vote_changed: () => (e.vote === "down" ? t({ message: `${by} changed their vote to down.`, context: "admin gate story" }) : t({ message: `${by} changed their vote to up.`, context: "admin gate story" })),
      vote_withdrawn: () => t({ message: `${by} took their vote off.`, context: "admin gate story" }),
      commented: () => t({ message: `${by} commented on the card.`, context: "admin gate story" }),
      guide_helped: () => {
        const guide = e.guide || t({ message: "the guide", context: "admin gate story, the village's AI guide when her name is not known" });
        return t({ message: `${by} approved ${guideActWord(e.act)}, with ${guide}'s help.`, context: "admin gate story, an act a person approved from the guide's prepared card" });
      },
      comment_removed: () => t({ message: `${by} removed a comment from the card.`, context: "admin gate story" }),
      note_removed: () => t({ message: `${by} removed a conversation note.`, context: "admin gate story" }),
      cleared: () => t({ message: "The review's notes and scorecards were cleared, as the village keeps them only so long.", context: "admin gate story" }),
      moved_offline: () => {
        const stage = (TRACK as readonly string[]).includes(e.stage ?? "") ? stageWords[e.stage as TrackStage] : "";
        const done = (e.stages ?? []).filter((x): x is TrackStage => (TRACK as readonly string[]).includes(x)).map((x) => stageWords[x]);
        const list = new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(done);
        return done.length
          ? t({ message: `${by} moved ${name} to ${stage}, marking ${list} as done offline. Nothing was sent.`, context: "admin gate story, an application moved on because the steps before were done offline" })
          : t({ message: `${by} moved ${name} to ${stage}, done offline. Nothing was sent.`, context: "admin gate story, an application moved on because the steps before were done offline" });
      },
      offline_undone: () => t({ message: `${by} undid the offline move. Nothing was sent.`, context: "admin gate story, an offline move undone" }),
      moved_on: () => {
        const stage = (TRACK as readonly string[]).includes(e.stage ?? "") ? stageWords[e.stage as TrackStage] : "";
        if (e.agent) {
          const quote = e.agent.note;
          const approvedBy = e.agent.approvedBy;
          return t({ message: `${by}'s agent moved ${name} on to ${stage}, on ${approvedBy}'s word as the agent quoted it: "${quote}". The step's letter went to them.`, context: "admin gate story, a person's own AI agent moved an application on with their approval quoted from the chat" });
        }
        return t({ message: `${by} moved ${name} on to ${stage}. The step's letter went to them.`, context: "admin gate story, a reviewer moved an application on to a later step and that step's letter went" });
      },
      conversation_offline: () => t({ message: `Conversation ${n} was marked done offline, with no scorecard.`, context: "admin gate story, a conversation jumped over when the application was moved on" }),
    };
    return SAY[e.event]();
  };

  // Who it waits on, and since the last thing that happened.
  const entries = read && typeof read === "object" ? read.entries : [];
  const last = entries.length ? entries[entries.length - 1] : null;
  const days = last ? Math.max(0, Math.floor((Date.now() - Date.parse(last.at)) / DAY)) : 0;
  const since = last ? fmt(last.at) : "";

  return (
    <details
      className="gate-comments gate-story"
      data-gate-story={cardRef}
      onToggle={(ev) => {
        const isOpen = (ev.currentTarget as HTMLDetailsElement).open;
        setOpen(isOpen);
        if (isOpen && read === null) void load();
      }}
    >
      <summary className="gate-open" data-gate-story-open="">
        <Trans context="admin gate card, open the applicant's whole timeline">Timeline</Trans>
      </summary>
      {open ? (
        <div className="gate-comments-body">
          {read === null ? (
            <p className="gate-note" role="status"><Trans context="admin gate story, loading">Loading…</Trans></p>
          ) : read === "refused" ? (
            <p className="gate-note"><Trans context="admin gate story, not for this reader">This timeline is for the people who see the cards.</Trans></p>
          ) : read === "failed" ? (
            <p className="gate-note" role="alert"><Trans context="admin gate story, did not load">The timeline did not load.</Trans></p>
          ) : (
            <>
              {waitingOn !== undefined ? (
              <p className="gate-card-line" data-gate-story-waiting="">
                {yours
                  ? days
                    ? t({ message: `It waits on you, ${days} days since the last step (${since}).`, context: "admin gate story, who the application waits on and for how long" })
                    : t({ message: `It waits on you, since today (${since}).`, context: "admin gate story, who the application waits on, today" })
                  : days
                  ? t({ message: `It waits on ${waitingOn}, ${days} days since the last step (${since}).`, context: "admin gate story, who the application waits on and for how long" })
                  : t({ message: `It waits on ${waitingOn}, since today (${since}).`, context: "admin gate story, who the application waits on, today" })}
              </p>
              ) : null}
              <ol className="gate-story-list" data-gate-story-list="">
                {entries.map((e, i) => (
                  <li key={`${e.event}-${e.at}-${i}`} className="gate-story-item" data-gate-story-event={e.event}>
                    <span className="gate-card-line">{fmt(e.at)}</span> <span>{say(e)}</span>
                    {e.other ? (
                      <>
                        {" "}
                        <a href={viewAddress("gate", "application", { id: e.other })} data-gate-story-other={e.other}>
                          <Trans context="admin gate story, opens the same person's other application">Open it</Trans>
                        </a>
                      </>
                    ) : null}
                  </li>
                ))}
              </ol>
              {door && decide ? (
              <p className="gate-card-acts" data-gate-story-acts="">
                <a className="gate-open" {...door} data-gate-story-act="open"><Trans context="admin gate story, open the application, one press">Open the proposal</Trans></a>
                <a className="gate-open" {...decide} data-gate-story-act="decide"><Trans context="admin gate story, go to the decision, one press">Decide</Trans></a>
              </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </details>
  );
}
