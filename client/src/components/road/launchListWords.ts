/** Words the founders' panel and the vote page both say about a line (ContributionsPanel, LaunchListOnVote). */
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ContributionLine } from "@shared/launchContributions";

export const STATE_WORDS: Record<ContributionLine["state"], MessageDescriptor | null> = {
  before: null,
  sending: msg({ message: "On its way", context: "launch contributions panel" }),
  sent: msg({ message: "Sent", context: "launch contributions panel" }),
  held: msg({ message: "Could not be sent", context: "launch contributions panel" }),
};
