/**
 * THE CANVAS COMPANION'S LINES ABOUT SERA, as the extractor reads them. The server says them from the plain copy in
 * shared/companionLineMessages.ts; this file is the same messages as `msg()` calls, so `lingui extract` puts them in
 * the catalogs. No page imports it: it costs the bundle nothing. companionLineMessages.test.ts holds the copies equal.
 */
import { msg } from "@lingui/core/macro";

export const COMPANION_LINE_MESSAGES = {
  sera: msg({
    message: "{guide}, run by Saberra, answers here. Your messages here, and what the guide reads from the village's record for you, go to Saberra.",
    context: "canvas guide, the consent line when the member chose the outside agent as their guide",
  }),
  fellBack: msg({
    message: "{guide} can't answer right now, so the village's own guide is answering.",
    context: "canvas guide, said when the guide the member chose cannot be reached",
  }),
};
