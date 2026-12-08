/**
 * The words of the "forum" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "forum.actionMustHideRestorePin": msg({ message: "action must be hide, restore, pin, unpin, lock or unlock", context: "server message: forum" }),
  "forum.alreadyReported": msg({ message: "You already reported this", context: "server message: forum" }),
  "forum.announcementsRequireFeedAnnounceCapabili": msg({ message: "Announcements require the feed.announce capability (a role grant)", context: "server message: forum" }),
  "forum.decisionAlreadyRecorded": msg({ message: "This decision was already recorded", context: "server message: forum" }),
  "forum.emptyPostDeletionAskModerator": msg({ message: "An empty post is a deletion. Ask a moderator to hide it instead", context: "server message: forum" }),
  "forum.lotEditingTakeBreath": msg({ message: "That is a lot of editing. Take a breath", context: "server message: forum" }),
  "forum.moderationRequiresForumModerateCapabilit": msg({ message: "Moderation requires the forum.moderate capability", context: "server message: forum" }),
  "forum.notOpenDecision": msg({ message: "That is not an open decision", context: "server message: forum" }),
  "forum.onlyAuthorEditsTheirOwn": msg({ message: "Only the author edits their own words. Moderators hide, they do not rewrite", context: "server message: forum" }),
  "forum.openingDecisionRequiresCoCreator": msg({ message: "Opening a decision requires the co-creator stage or a role that grants it", context: "server message: forum" }),
  "forum.pickCategoryThread": msg({ message: "Pick a category for this thread", context: "server message: forum" }),
  "forum.postingOpensMemberStage": msg({ message: "Posting opens at the member stage", context: "server message: forum" }),
  "forum.recordingDecisionRequiresProposalDecide": msg({ message: "Recording a decision requires the proposal.decide capability", context: "server message: forum" }),
  "forum.replyNotThread": msg({ message: "That reply is not in this thread", context: "server message: forum" }),
  "forum.replyingOpensMemberStage": msg({ message: "Replying opens at the member stage", context: "server message: forum" }),
  "forum.sayWhatDecided": msg({ message: "Say what was decided", context: "server message: forum" }),
  "forum.slowDownFiveThreadsTen": msg({ message: "Slow down. Five threads in ten minutes is plenty", context: "server message: forum" }),
  "forum.slowDownLittle": msg({ message: "Slow down a little", context: "server message: forum" }),
  "forum.threadHiddenModeration": msg({ message: "This thread was hidden by moderation", context: "server message: forum" }),
  "forum.threadLocked": msg({ message: "This thread is locked", context: "server message: forum" }),
  "forum.threadNotFound": msg({ message: "Thread not found", context: "server message: forum" }),
  "forum.titleRequiredMicropostsExcepted": msg({ message: "A title is required (microposts excepted)", context: "server message: forum" }),
  "forum.unknownCategory": msg({ message: "Unknown category \"{chosenCategory}\"", context: "server message: forum" }),
};
