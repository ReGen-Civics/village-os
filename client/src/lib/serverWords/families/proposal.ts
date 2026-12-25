/**
 * The words of the "proposal" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
 * One message per code; the server's `refuse(...)` call names the code and carries the same English, and
 * serverWords.test.ts fails when the two differ. Appended by scripts/i18n-refuse-codemod.mjs; the English is edited
 * together with the server call, never alone.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it, and skips one that
// only has the type (words.ts says the same). "compiledBy" is what keeps the import a value; nothing reads it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const compiledBy = i18n;

export const words: Readonly<Record<string, MessageDescriptor>> = {
  "proposal.askAimGoalsStoryLine": msg({ message: "Ask for the aim, the goals or the story line.", context: "server message: proposal drafts" }),
  "proposal.askedGuideLotTodayRests": msg({ message: "You have asked the guide a lot today. It rests until tomorrow, and your form works without it.", context: "server message: proposal drafts" }),
  "proposal.fileKindNotTaken": msg({ message: "One of those files is a kind we can't take. Save it as a PDF and attach that. Its contents have to match its name.", context: "server message: proposal files" }),
  "proposal.attachUpFiles": msg({ message: "Attach up to 6 files.", context: "server message: proposal files" }),
  "proposal.draftDidNotSave": msg({ message: "The draft did not save", context: "server message: proposal drafts" }),
  "proposal.eachFileMbLess": msg({ message: "Each file has to be 30 MB or less.", context: "server message: proposal files" }),
  "proposal.holdingUnfinishedProposalsWhichLimit": msg({ message: "You are holding {length} unfinished proposals, which is the limit. Publish one or discard one to start another", context: "server message: proposal drafts" }),
  "proposal.lotAskingHourGuideRests": msg({ message: "That is a lot of asking in an hour. The guide rests for a little while, and your form works without it.", context: "server message: proposal drafts" }),
  "proposal.personSplitNotOneProposals": msg({ message: "A person in the split is not one of the proposals in Compare.", context: "server message: proposal compare" }),
  "proposal.pickRoleProposingFirst": msg({ message: "Pick the role you are proposing for first.", context: "server message: proposal drafts" }),
  "proposal.proposalSplitChangedMomentAgo": msg({ message: "A proposal in the split changed a moment ago. Read it again and save once more.", context: "server message: proposal compare" }),
  "proposal.proposalsCouldNotReadJust": msg({ message: "The proposals could not be read just now. Try again in a moment.", context: "server message: proposal compare" }),
};
