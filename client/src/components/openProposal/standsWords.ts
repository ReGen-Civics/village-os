/**
 * WHERE A PROPOSAL STANDS, in the reader's language: one line at the head of its page, in the decision and beside the circle's
 * answer. In English it is the record's own words, with whatever they add ("for the moon running now"). In another language it
 * is said from the key the server gives (`standsOf`, shared/openProposalDecide.ts), the day, and the role whose power accepted it.
 */
import { useLingui } from "@lingui/react/macro";
import type { ConsentState } from "@shared/roleProposalConsent";
import type { Stands } from "@shared/openProposalDecide";
import { useDecideWords } from "./decideWords";
import { useWhenWords } from "./whenWords";

export interface ServedStands {
  /** Absent from a server a version older, which says it in its own English. */
  stands?: Stands | null;
  statusWords: string;
  decidedOn: string | null;
  /** The role whose power accepted it, by name. */
  decidedBy?: string | null;
  consent: { state: ConsentState };
}

export function useStandsWords() {
  const { t, i18n } = useLingui();
  const DW = useDecideWords();
  const when = useWhenWords();
  return (p: ServedStands): string => {
    if (!p.stands || !i18n.locale || /^en\b/.test(i18n.locale)) return p.statusWords;
    const day = p.decidedOn ? when.day(p.decidedOn) : null;
    const role = p.decidedBy;
    switch (p.stands) {
      case "in_review":
        return DW.review.inReview;
      case "invited":
        return DW.review.invited;
      case "with_circle":
        return t({ message: "With the circle", context: "open proposal: where it stands, our yes sent it to the circle" });
      case "waiting":
        return DW.status.confirmed;
      case "accepted":
        if (!day) return DW.status.adopted;
        if (p.consent.state === "consented") return t({ message: `Accepted on ${day} after the circle consented`, context: "open proposal: where it stands, once decided" });
        return role
          ? t({ message: `Accepted on ${day} by the ${role}`, context: "open proposal: where it stands, once decided; the name is a role, never a person" })
          : t({ message: `Accepted on ${day}`, context: "open proposal: where it stands, once decided" });
      case "not_invited":
        return day ? t({ message: `Not invited, on ${day}`, context: "open proposal: where it stands, once decided" }) : DW.status.declined;
      case "declined":
        return day ? t({ message: `Declined on ${day}`, context: "open proposal: where it stands, once decided" }) : DW.status.declined;
      case "withdrawn":
        return day ? t({ message: `Withdrawn on ${day}`, context: "open proposal: where it stands, once decided" }) : DW.status.withdrawn;
    }
  };
}

/**
 * What an act answered, in the reader's language, when the answer is the plain one: the letter went, and nothing else to say.
 * Null for any other, which names a reason or a day, and is shown as the server said it.
 */
export function usePlainAnswer() {
  const { t, i18n } = useLingui();
  const DW = useDecideWords();
  return (act: string | undefined, answer: { emailed?: boolean; stage?: string }, hadTalks: boolean): string | null => {
    if (!answer.emailed || !i18n.locale || /^en\b/.test(i18n.locale)) return null;
    if (act === "decline") return DW.declinedEmailed;
    if (act === "not-invited") return DW.review.notInvitedEmailed;
    if (act !== "invite") return null;
    if (answer.stage === "agreement") return t({ message: "Sent to the circle. One letter went by email: we read their proposal with care, and the circle has it now.", context: "open proposal: our yes, on a role that names no conversations" });
    return hadTalks
      ? DW.review.invitedEmailed
      : t({ message: "Invited to talk. The letter went by email and says we write to them with times. Once you have talked, make them the link to the full proposal on this page.", context: "open proposal: our yes to somebody who asked only to talk" });
  };
}
