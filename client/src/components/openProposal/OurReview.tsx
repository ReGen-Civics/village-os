/**
 * OUR REVIEW's panel, out of client/src/pages/OpenProposal.tsx (the file-line ratchet holds that page under 1000
 * lines): the conversations in the inviter's order (ConversationOrder), the note for the applicant, Invite, and the
 * not-invited letter with its language (GoodbyeLanguage). The page holds the state and the acts.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { Mail } from "lucide-react";
import GrowingTextField from "@/components/form/GrowingTextField";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/journey/look";
import { useDecideWords } from "@/components/openProposal/decideWords";
import { APPLICANT_NOTE_MAX, type ApplicantLanguage } from "@shared/applicantWords";
import { movableRoles, orderChanged } from "@shared/conversationOrder";
import { scrollBehavior } from "@/components/natural/scrollBehavior";
import { roleWithHolders } from "@shared/roleHolderLabel";
import ConversationOrder, { type OrderRow } from "./ConversationOrder";
import DecideDock from "./DecideDock";
import GoodbyeLanguage, { NoteCount } from "./GoodbyeLanguage";

/** Our review as the decider's page serves it: where it stands, and the conversations an invitation opens, in order. */
export interface ServedReview {
  stage: "review" | "invited" | "not_invited";
  /** `holders`: who holds the role now, by first name, for the people deciding. */
  conversations: Array<{ roleId?: string; role: string; holders?: string[]; minutes: number; booking?: boolean; final?: boolean }>;
}

/**
 * With no conversation ahead, our yes is the send: the proposal goes straight to the circle (server `inviteToConversations`),
 * so everything that names the act says so. Somebody who asked only to talk ("Start a conversation") has none for a circle yet.
 */
export const goesToCircle = (p: { kind?: string | null; review?: ServedReview | null }): boolean => !!p.review && !p.review.conversations.length && p.kind !== "conversation";

const PRIMARY = BTN_PRIMARY;
// The page's own secondary button (OpenProposal.tsx SECONDARY), the same classes.
const SECONDARY =
  "inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border px-5 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/**
 * OUR REVIEW (Phase A), in the founding register: quiet, a gold rule, one
 * primary act. A decider invites the applicant to the conversations, which
 * open in the order the role names them, or sends the not-invited letter,
 * which asks once before it goes. The note rides with either answer.
 */
export default function OurReview({ review, toCircle, note, onNote, busy, asking, onAsk, onInvite, onNotInvite, lang, onLang }: {
  /** The not-invited letter's language (GoodbyeLanguage). */
  lang: ApplicantLanguage;
  onLang: (v: ApplicantLanguage) => void;
  review: ServedReview;
  /** `goesToCircle`, asked once by the page. */
  toCircle: boolean;
  note: string;
  onNote: (v: string) => void;
  busy: boolean;
  asking: boolean;
  onAsk: (v: boolean) => void;
  /** The inviter's order of the conversations, by role, when it is not the role card's (shared/conversationOrder.ts). */
  onInvite: (order: string[] | null) => void;
  onNotInvite: () => void;
}) {
  const DW = useDecideWords();
  const { t } = useLingui();
  // The role card's order to begin with; the inviter may put another first for this applicant (ConversationOrder).
  const rows: OrderRow[] = review.conversations.map((c, i) => ({ ...c, roleId: c.roleId ?? String(i) }));
  const cardOrder = movableRoles(rows);
  const [order, setOrder] = useState<OrderRow[]>(rows);
  // Asked from the row that floats on a phone, the question opens in this card, further down: the page goes to it.
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asking) return;
    question.current?.scrollIntoView?.({ block: "center", behavior: scrollBehavior() });
    question.current?.focus({ preventScroll: true });
  }, [asking]);
  const total = review.conversations.reduce((n, c) => n + c.minutes, 0);
  const mayOrder = review.stage === "review" && review.conversations.every((c) => !!c.roleId);
  return (
    <div className="mt-3 space-y-5" data-our-review={review.stage}>
      <p className="font-display text-xl leading-snug text-foreground">{DW.review.heading}</p>
      <p className="leading-relaxed text-muted-foreground">{DW.review.line}</p>
      <div className="border-t border-notice/40 pt-4">
        <p className="text-sm font-semibold text-foreground">{DW.review.conversations}</p>
        {review.conversations.length ? (
          mayOrder ? (
            <ConversationOrder list={order} cardOrder={cardOrder} onChange={setOrder} busy={busy} />
          ) : (
            <ol className="mt-2 grid gap-1.5 text-foreground" data-review-conversations="">
              {review.conversations.map((c, i) => (
                <li key={i} className="flex items-baseline justify-between gap-3">
                  <span>{i + 1}. {roleWithHolders(c.role, c.holders)}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{t({ message: `${c.minutes} minutes`, context: "open proposal: our review, a conversation's length" })}</span>
                </li>
              ))}
              <li className="text-sm text-muted-foreground">{t({ message: `${total} minutes in all`, context: "open proposal: our review, the conversations' total" })}</li>
            </ol>
          )
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">{toCircle ? DW.review.noConversations : t({ message: "They asked to talk first, and this role names no conversations. Once you have invited them, write to them with times.", context: "open proposal: our review, somebody who asked only to talk and a role that names no conversations" })}</p>
        )}
      </div>
      <div className="border-t border-notice/40 pt-4" data-applicant-note-field="">
        <label htmlFor="op-review-note" className="mb-2 block text-sm font-semibold text-card-foreground">
          {t`A note for the applicant (they will see this)`}
        </label>
        <GrowingTextField
          id="op-review-note"
          rows={3}
          maxLength={APPLICANT_NOTE_MAX}
          value={note}
          onChange={(e) => onNote(e.target.value)}
          className="w-full rounded-lg border border-border bg-background px-4 py-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <NoteCount length={note.length} max={APPLICANT_NOTE_MAX} />
      </div>
      {!asking ? (
        // Read, then press, without hunting (23 Dec 2026): on a phone the two answers stay within the thumb's reach while the
        // reader is still in the person's words, in a thumb's width of words, and rest here once the page reaches them.
        <DecideDock label={DW.review.heading}>
          {(floating) => (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => onInvite(mayOrder && orderChanged(order, cardOrder) ? movableRoles(order) : null)} className={BTN_PRIMARY} data-review-invite="">
                {/* Floating, "Send to the circle" and "Not this time" fit one row of a phone without it. */}
                {!(floating && toCircle) && <Mail className="h-4 w-4" aria-hidden="true" />}
                {toCircle
                  ? floating
                    ? t({ message: "Send to the circle", context: "open proposal: our review, no conversations ahead: the button while it floats on a phone" })
                    : t({ message: "Send it to the circle", context: "open proposal: our review, no conversations ahead: our yes sends the proposal to the circle" })
                  : floating
                    ? t({ message: "Invite", context: "open proposal: our review, the invite button while it floats on a phone" })
                    : DW.review.invite}
              </button>
              <button type="button" disabled={busy} onClick={() => onAsk(true)} className={BTN_SECONDARY} data-review-not-invite="">
                {floating ? t({ message: "Not this time", context: "open proposal: our review, the not-invited button while it floats on a phone; it asks once before any letter goes" }) : DW.review.notInvite}
              </button>
            </div>
          )}
        </DecideDock>
      ) : (
        <div ref={question} tabIndex={-1} role="group" aria-label={DW.review.notInvite} className="rounded-xl border border-border bg-card p-4 focus:outline-none">
          <p className="text-foreground">{DW.review.notInviteAsk}</p>
          <div className="mt-3"><GoodbyeLanguage name="op-not-invite-lang" value={lang} onChange={onLang} /></div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={onNotInvite} className={PRIMARY} data-review-not-invite-yes="">
              {DW.review.notInviteYes}
            </button>
            <button type="button" onClick={() => onAsk(false)} className={SECONDARY}>
              {DW.review.notInviteNo}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
