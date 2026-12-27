/**
 * THE TERMS OF A ROLE, CARRIED INTO ITS NEXT TERM. PURE.
 *
 * "Propose my roles for next season" and the season plan's "Carry on" both
 * start from the terms the member holds the role on now, so what was agreed is
 * not written twice: the pay, the commitment, the gatherings, the words. THE
 * DAYS DO NOT TRAVEL. The end day in those terms is the end of the term that is
 * closing. Copied, it asked for a role that was over before next season began,
 * which the door refused at the very last press, or for a role of a few days
 * (a term that ran to the new moon), which it took without a word.
 *
 *   endsOn                  a written day becomes null, "until the season
 *                           ends", unless it is later than the new term's end
 *   lengthMoons, noticeDays kept: they are counted, never dated
 *   reviewOn, renewalOn     kept on or after the new term's first day
 *
 * Days are civil days, YYYY-MM-DD, so they compare as text.
 */
import type { SeatSettings, TermSettings } from "./seatSettings";

export interface NextTerm {
  /** The new term's first day. */
  firstDay: string;
  /** The day the new term ends, where that is known (a season's `endsOn`). */
  endsOn?: string | null;
}

/** The day itself when it falls in the new term or after it, else null. */
export function dayInTerm(day: string | null | undefined, firstDay: string): string | null {
  return day && day >= firstDay ? day : null;
}

/**
 * `endIsOld` false keeps the end day as it stands: for a draft whose writer
 * chose one for next season, where only a review day is over.
 */
export function carriedTerms(settings: SeatSettings, next: NextTerm, endIsOld = true): SeatSettings {
  const { term, ...agreed } = settings;
  if (!term) return settings;
  const { endsOn, reviewOn, renewalOn, ...counted } = term;
  const longer = typeof endsOn === "string" && !!next.endsOn && endsOn > next.endsOn;
  const review = dayInTerm(reviewOn, next.firstDay);
  const renewal = dayInTerm(renewalOn, next.firstDay);
  const kept: TermSettings = {
    ...counted,
    ...(endsOn === undefined ? {} : { endsOn: endIsOld && !longer ? null : endsOn }),
    ...(review ? { reviewOn: review } : {}),
    ...(renewal ? { renewalOn: renewal } : {}),
  };
  return Object.keys(kept).length > 0 ? { ...agreed, term: kept } : agreed;
}
