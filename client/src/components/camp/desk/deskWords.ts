/** The desk's vocabularies as a reader sees them, keyed by the unions in shared/camp.ts so a new value is a type error here. */
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import type { CampDecision, CampGroup, CampProposal, DeskStep, NextStep } from "@shared/camp";

export const say = (m: MessageDescriptor): string => i18n._(m);

export const GROUP_WORDS: Record<CampGroup, { name: MessageDescriptor; note: MessageDescriptor }> = {
  first: { name: msg({ message: "First round", context: "camp desk, a group of people" }), note: msg({ message: "The first people to invite.", context: "camp desk" }) },
  next: { name: msg({ message: "Next round", context: "camp desk, a group of people" }), note: msg({ message: "To explore alongside the first round.", context: "camp desk" }) },
  suggested: { name: msg({ message: "Suggested", context: "camp desk, a group of people" }), note: msg({ message: "Found along the way. Keep, move or remove.", context: "camp desk" }) },
  neighbours: { name: msg({ message: "Neighbours", context: "camp desk, a group of people" }), note: msg({ message: "People from around the village, often asked for one day.", context: "camp desk" }) },
  core: { name: msg({ message: "Core team", context: "camp desk, a group of people" }), note: msg({ message: "They already hold a place, so there is no vote. Each one says which days they can make.", context: "camp desk" }) },
};
/** The order the list is drawn in: the people being decided on first. */
export const GROUP_ORDER: readonly CampGroup[] = ["first", "next", "suggested", "neighbours", "core"];

export const STEP_WORDS: Record<DeskStep, { name: MessageDescriptor; how: MessageDescriptor; empty: MessageDescriptor }> = {
  all: { name: msg({ message: "Everyone", context: "camp desk, a step" }), how: msg({ message: "Open a name to see one person at a time.", context: "camp desk" }), empty: msg({ message: "No names yet. Add the first person.", context: "camp desk" }) },
  vote: { name: msg({ message: "Vote", context: "camp desk, a step" }), how: msg({ message: "Would you welcome this person at the camp? Sit out if you have a stake in the role. The team can see who voted what.", context: "camp desk" }), empty: msg({ message: "You have voted on everyone here.", context: "camp desk" }) },
  decide: { name: msg({ message: "Decide", context: "camp desk, a step" }), how: msg({ message: "The hosts decide. The votes are there to help.", context: "camp desk" }), empty: msg({ message: "Every name has a decision.", context: "camp desk" }) },
  invite: { name: msg({ message: "Invite", context: "camp desk, a step" }), how: msg({ message: "These people have a yes. Each one gets a personal message and the email with their own link.", context: "camp desk" }), empty: msg({ message: "No invites are waiting to go out.", context: "camp desk" }) },
  reply: { name: msg({ message: "Reply", context: "camp desk, a step" }), how: msg({ message: "Guests answer on their own page, and it shows here. Mark a day yourself when somebody tells you another way.", context: "camp desk" }), empty: msg({ message: "No replies are waiting.", context: "camp desk" }) },
  kind: { name: msg({ message: "Kind reply", context: "camp desk, a step" }), how: msg({ message: "These people heard about the camp, and are not being invited this time. Tick each one when a kind reply has gone out.", context: "camp desk" }), empty: msg({ message: "No kind replies are owed.", context: "camp desk" }) },
};

export const DECISION_WORDS: Record<CampDecision, MessageDescriptor> = {
  "": msg({ message: "Not decided", context: "camp desk, a decision" }),
  invite: msg({ message: "Invite", context: "camp desk, a decision" }),
  wait: msg({ message: "Later", context: "camp desk, a decision" }),
  no: msg({ message: "No", context: "camp desk, a decision" }),
};

export const PROPOSAL_WORDS: Record<CampProposal, MessageDescriptor> = {
  "": msg({ message: "None yet", context: "camp desk, a role proposal" }),
  promised: msg({ message: "Promised", context: "camp desk, a role proposal" }),
  received: msg({ message: "Received", context: "camp desk, a role proposal" }),
  agreed: msg({ message: "Agreed", context: "camp desk, a role proposal" }),
  na: msg({ message: "Not needed", context: "camp desk, a role proposal" }),
};

/** What is next for a person, and whether it is ours to do (`warn`), done (`good`) or waiting. */
export const NEXT_WORDS: Record<Exclude<NextStep, "coming_days">, { text: MessageDescriptor; tone: "good" | "warn" | "" }> = {
  coming_open: { text: msg({ message: "Coming. Days to confirm.", context: "camp desk" }), tone: "warn" },
  cant: { text: msg({ message: "Can't come", context: "camp desk" }), tone: "" },
  later_owed: { text: msg({ message: "Held for later. Owed a kind reply.", context: "camp desk" }), tone: "warn" },
  later_done: { text: msg({ message: "Held for later.", context: "camp desk" }), tone: "" },
  no_owed: { text: msg({ message: "Not inviting. Owed a kind reply.", context: "camp desk" }), tone: "warn" },
  no_done: { text: msg({ message: "Not inviting this time.", context: "camp desk" }), tone: "" },
  undecided_sent: { text: msg({ message: "Invite sent, and no decision recorded yet.", context: "camp desk" }), tone: "warn" },
  waiting: { text: msg({ message: "Invited. Waiting on their days.", context: "camp desk" }), tone: "" },
  email_next: { text: msg({ message: "Personal invite sent. The email is next.", context: "camp desk" }), tone: "" },
  personal_next: { text: msg({ message: "Email sent. A personal invite is next.", context: "camp desk" }), tone: "" },
  invite: { text: msg({ message: "Next: a personal invite", context: "camp desk" }), tone: "" },
  decide: { text: msg({ message: "Next: votes, then a decision", context: "camp desk" }), tone: "" },
};
