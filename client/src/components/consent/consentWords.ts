/**
 * The words the consent pages show for each answer, status and kind, keyed by
 * the unions in shared/circleConsent.ts, so a new member of a union is a
 * compile error here and never an empty line on the page.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/components/modules/builderWords.ts says the same).
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ClearYesKind, ConsentAnswer, ProposalStatus, RoundOutcome } from "@shared/circleConsent";

export const ANSWER_WORDS: Record<ConsentAnswer, MessageDescriptor> = {
  consent: msg({ message: "Consent", context: "consent between meetings: an answer" }),
  advise: msg({ message: "Advise", context: "consent between meetings: an answer, a yes with advice" }),
  object: msg({ message: "Object", context: "consent between meetings: an answer" }),
  call: msg({ message: "Ask for a call", context: "consent between meetings: an answer that pauses the clock" }),
};

export const ANSWER_HINTS: Record<ConsentAnswer, MessageDescriptor> = {
  consent: msg({ message: "You can live with it and it is safe enough to try.", context: "consent between meetings: what consent means" }),
  advise: msg({ message: "A yes, with advice the proposer can take or leave. It does not block.", context: "consent between meetings: what advise means" }),
  object: msg({ message: "It would harm the village or its aim. Say why, so the proposer can amend.", context: "consent between meetings: what object means" }),
  call: msg({ message: "You want to talk it through first. The clock pauses until the call is held.", context: "consent between meetings: what asking for a call means" }),
};

export const STATUS_WORDS: Record<ProposalStatus, MessageDescriptor> = {
  open: msg({ message: "Open", context: "consent between meetings: status" }),
  objected: msg({ message: "Objection stands", context: "consent between meetings: status" }),
  consented: msg({ message: "Consented", context: "consent between meetings: status" }),
  withdrawn: msg({ message: "Withdrawn", context: "consent between meetings: status" }),
  lapsed: msg({ message: "Not settled", context: "consent between meetings: status" }),
};

export const OUTCOME_WORDS: Record<RoundOutcome, MessageDescriptor> = {
  consented: msg({ message: "Consented", context: "consent between meetings: a round's outcome" }),
  objected: msg({ message: "An objection stood", context: "consent between meetings: a round's outcome" }),
  amended: msg({ message: "Amended", context: "consent between meetings: a round's outcome" }),
  withdrawn: msg({ message: "Withdrawn", context: "consent between meetings: a round's outcome" }),
  lapsed: msg({ message: "Not settled in its window", context: "consent between meetings: a round's outcome" }),
};

export const KIND_WORDS: Record<ClearYesKind, MessageDescriptor> = {
  irreversible: msg({ message: "Irreversible", context: "consent between meetings: a kind that always needs a clear yes" }),
  money: msg({ message: "Money", context: "consent between meetings: a kind that always needs a clear yes" }),
  legal: msg({ message: "Legal", context: "consent between meetings: a kind that always needs a clear yes" }),
  children_safety: msg({ message: "Children's safety", context: "consent between meetings: a kind that always needs a clear yes" }),
  data_access: msg({ message: "New data access", context: "consent between meetings: a kind that always needs a clear yes" }),
};

/** One of these words in the reader's language. */
export const wordOf = (d: MessageDescriptor, i18n: I18n = appI18n): string => i18n._(d);
