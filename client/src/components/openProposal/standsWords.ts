/**
 * WHERE A PROPOSAL STANDS, in the reader's language: one line at the head of its page and in the decision, from the key the
 * server gives (`standsOf`, shared/openProposalDecide.ts) and the day it was decided. Whose power decided it stays in the
 * record beside the circle's answer.
 */
import { useLingui } from "@lingui/react/macro";
import type { Stands } from "@shared/openProposalDecide";
import { useDecideWords } from "./decideWords";
import { useWhenWords } from "./whenWords";

export function useStandsWords() {
  const { t } = useLingui();
  const DW = useDecideWords();
  const when = useWhenWords();
  return (p: { stands?: Stands | null; statusWords: string; decidedOn: string | null }): string => {
    const day = p.decidedOn ? when.day(p.decidedOn) : null;
    switch (p.stands) {
      case "in_review":
        return DW.review.inReview;
      case "invited":
        return DW.review.invited;
      case "waiting":
        return DW.status.confirmed;
      case "accepted":
        return day ? t({ message: `Accepted on ${day}`, context: "open proposal: where it stands, once decided" }) : DW.status.adopted;
      case "not_invited":
        return day ? t({ message: `Not invited, on ${day}`, context: "open proposal: where it stands, once decided" }) : DW.status.declined;
      case "declined":
        return day ? t({ message: `Declined on ${day}`, context: "open proposal: where it stands, once decided" }) : DW.status.declined;
      case "withdrawn":
        return day ? t({ message: `Withdrawn on ${day}`, context: "open proposal: where it stands, once decided" }) : DW.status.withdrawn;
      default:
        // An answer from a server a version older says it in its own English.
        return p.statusWords;
    }
  };
}
