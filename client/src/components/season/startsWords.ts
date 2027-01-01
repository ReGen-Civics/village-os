/**
 * WHEN WHAT A MEMBER ASKS FOR BEGINS, in one true line for every place that asks: "Carry on" in Your plan, the walk it
 * opens, and the last press of a role proposal. A season still to come sets the first day to its own; once a season has
 * begun there is no day to wait for, and the terms begin the day the village accepts them (`firstDay` null).
 */
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { civilDayWords } from "@shared/seasonPlans";

export function startsWords(firstDay: string | null, i18n: I18n = appI18n): string {
  if (!firstDay) return i18n._(msg({ message: "Your new terms start the day they are accepted.", context: "when the terms a member asks for begin: no day to wait for" }));
  const day = civilDayWords(firstDay, i18n.locale);
  return i18n._(msg({ message: `Your new terms start on ${day}, or the day they are accepted if that is later.`, context: "when the terms a member asks for begin: a first day still to come" }));
}

/**
 * What to say of a season that has no end day yet. A role that ends with its season then has no day to end on, and the
 * server refuses the terms at the last press; said while somebody is still writing, with the two ways on. Null where the
 * season has its day, or the terms name an end of their own.
 */
export function noEndWords(seasonEndsOn: string | null | undefined, term: { endsOn?: string | null; lengthMoons?: number } | null | undefined, i18n: I18n = appI18n): string | null {
  if (seasonEndsOn || term?.endsOn || term?.lengthMoons) return null;
  return i18n._(msg({ message: "This season has no end day yet. Write your proposal now, and send it once the village sets one, or once your terms name their own.", context: "a proposal for a season whose last day is not set" }));
}
