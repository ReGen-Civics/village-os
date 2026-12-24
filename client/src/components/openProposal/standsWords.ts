/**
 * WHERE A PROPOSAL STANDS, in the reader's language: one line at the head of its page, in the decision and beside the circle's
 * answer. In English it is the record's own words, with whatever they add ("for the moon running now"). In another language it
 * is said from the key the server gives (`standsOf`, shared/openProposalDecide.ts), the day, and the role whose power accepted it.
 */
import { useLingui } from "@lingui/react/macro";
import type { ConsentState } from "@shared/roleProposalConsent";
import type { Stands } from "@shared/openProposalDecide";
import { sayFrom, type Said } from "@shared/said";
import { useDecideWords, useNoTalksWords } from "./decideWords";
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

const inEnglish = (locale: string | undefined): boolean => !locale || /^en\b/.test(locale);

export function useStandsWords() {
  const { t, i18n } = useLingui();
  const DW = useDecideWords();
  const NW = useNoTalksWords();
  const when = useWhenWords();
  return (p: ServedStands): string => {
    if (!p.stands || inEnglish(i18n.locale)) return p.statusWords;
    const day = p.decidedOn ? when.day(p.decidedOn) : null;
    const role = p.decidedBy;
    switch (p.stands) {
      case "in_review":
        return DW.review.inReview;
      case "invited":
        return DW.review.invited;
      case "with_circle":
        return NW.toCircle.status;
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
 * What a press answered, in the reader's language: sentence by sentence, from the names the server gives them (shared/said.ts). Null in
 * English, and for a sentence this page does not hold: its own `message` is shown then.
 */
export function useAnswerWords() {
  const { i18n } = useLingui();
  const DW = useDecideWords();
  const NW = useNoTalksWords();
  const when = useWhenWords();
  return (said: readonly Said[] | undefined): string | null => (inEnglish(i18n.locale) ? null : sayFrom({ ...DW, ...NW }, said, when.day));
}
