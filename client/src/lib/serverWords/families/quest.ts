/**
 * The words of the "quest" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "quest.ageBandAlreadySetChange": msg({ message: "Your age band is already set. To change it, ask an admin to confirm the change.", context: "server message: quests" }),
  "quest.alreadyTurnedStewardReadingAsk": msg({ message: "You already turned this in, so a steward is reading it. Ask the steward if you want it handed back.", context: "server message: quests" }),
  "quest.batchItsCapProposedQuests": msg({ message: "This batch is at its cap of {batchCap} proposed quests. Decide on some before adding more.", context: "server message: quest proposals" }),
  "quest.cannotConsentOwnClaimSomeone": msg({ message: "You cannot consent to your own claim. Someone else has to witness the work.", context: "server message: quest claims" }),
  "quest.changeExampleSwitchItsOwn": msg({ message: "Change the example switch on its own, then save the quest's words separately.", context: "server message: quests" }),
  "quest.chooseFileFirst": msg({ message: "Choose a file first.", context: "server message: quest steps" }),
  "quest.chooseUnderOlder": msg({ message: "Choose under 16, 16 to 17, or 18 or older.", context: "server message: quests" }),
  "quest.chooseUnderPlus": msg({ message: "Choose under16, 16to17 or 18plus.", context: "server message: quests" }),
  "quest.claim.already": msg({ message: "Already claimed", context: "server message: quest claim" }),
  "quest.claim.closed": msg({ message: "This quest is closed, so it is not taking new claims. The board has others open.", context: "server message: quest claim" }),
  "quest.claim.role": msg({ message: "This quest is reserved for {role}. Ask a founder about joining.", context: "server message: quest claim" }),
  "quest.claim.stage": msg({ message: "This quest opens at the {stage} stage. Keep walking the path and it will unlock.", context: "server message: quest claim" }),
  "quest.claimResolvedItsPriceFinal": msg({ message: "This claim is resolved, so its price is final.", context: "server message: quest pay" }),
  "quest.confidenceMustTrackRiskStuck": msg({ message: "confidence must be on_track, at_risk, stuck, or empty", context: "server message: quest claims" }),
  "quest.crewFull": msg({ message: "That crew is full", context: "server message: quests" }),
  "quest.crewsQuestNotOpenYet": msg({ message: "This crew's quest is not open to you yet.", context: "server message: quests" }),
  "quest.didNotChange": msg({ message: "That did not change", context: "server message: quests" }),
  "quest.everyQuestSaysWhatWorth": msg({ message: "Every quest says what it is worth. Set a value before you publish it.", context: "server message: quests" }),
  "quest.everyoneQuestLeastBoardOther": msg({ message: "Everyone on this quest is at least {minAge}. The board has other quests open to you.", context: "server message: quests" }),
  "quest.everyoneQuestLeastSayAge": msg({ message: "Everyone on this quest is at least {minAge}. Say your age band once, then take it on.", context: "server message: quests" }),
  "quest.fileCouldNotReadTry": msg({ message: "That file could not be read. Try a JPEG, PNG or PDF.", context: "server message: quest steps" }),
  "quest.fileKeptItsHiddenData": msg({ message: "That file kept its hidden data through the strip, so it was not stored. Try another.", context: "server message: quest steps" }),
  "quest.fileOverMbSendSmaller": msg({ message: "That file is over {value} MB. Send a smaller one.", context: "server message: quest steps" }),
  "quest.giveCrewName": msg({ message: "Give the crew a name", context: "server message: quests" }),
  "quest.identifierProposalLongerThanCharacters": msg({ message: "An identifier on this proposal is longer than 64 characters, so nothing was stored.", context: "server message: quest proposals" }),
  "quest.inviteNoLongerOpen": msg({ message: "That invite is no longer open", context: "server message: quests" }),
  "quest.isexampleTrueFalse": msg({ message: "isExample is true or false.", context: "server message: quests" }),
  "quest.lotOnceWaitLittleAdd": msg({ message: "That is a lot at once. Wait a little and add the rest.", context: "server message: quest steps" }),
  "quest.memberLeftVillageNothingPaid": msg({ message: "That member has left the village, so nothing can be paid to them. Decline the claim to clear it.", context: "server message: quest claims" }),
  "quest.memberSQuestFlightConsent": msg({ message: "{count} member(s) have this quest in flight. Consent or decline those claims first. An example cannot take their work.", context: "server message: quests" }),
  "quest.memberSQuestFlightConsentDeclineThose": msg({ message: "{count} member(s) have this quest in flight. Consent or decline those claims first. Deleting it now would strand their work.", context: "server message: quests" }),
  "quest.missingTitle": msg({ message: "Missing title", context: "server message: quests" }),
  "quest.noClaimYoursQuest": msg({ message: "No claim of yours on this quest", context: "server message: quest steps" }),
  "quest.noOpenClaimYoursId": msg({ message: "No open claim of yours with that id", context: "server message: quest claims" }),
  "quest.noSuchQuest": msg({ message: "No such quest", context: "server message: quests" }),
  "quest.noSuchQuestProposal": msg({ message: "No such quest proposal", context: "server message: quest proposals" }),
  "quest.notCrew": msg({ message: "You are not in that crew", context: "server message: quests" }),
  "quest.notFound": msg({ message: "Quest not found", context: "server message: quest board" }),
  "quest.notPictureAddDocument": msg({ message: "That is not a picture. Add it as a document.", context: "server message: quest steps" }),
  "quest.onlyEarnedGrantedBadgeGate": msg({ message: "Only an earned or granted badge can gate a quest. A badge members give themselves gates nothing.", context: "server message: quests" }),
  "quest.onlyPersonDoingQuestTake": msg({ message: "Only the person doing the quest can take its new price.", context: "server message: quest pay" }),
  "quest.posterCouldNotMadeJust": msg({ message: "The poster could not be made just now. Try again shortly.", context: "server message: quests" }),
  "quest.proposalCarriedEmailAddressNone": msg({ message: "This proposal carried an email address, so none of it was stored.", context: "server message: quest proposals" }),
  "quest.proposedQuestNeedsTitle": msg({ message: "A proposed quest needs a title.", context: "server message: quest proposals" }),
  "quest.questAlreadyVillageSOwn": msg({ message: "This quest is already the village's own. Edit it with Save.", context: "server message: quests" }),
  "quest.questAskNoAgeAll": msg({ message: "A quest can ask 16 or 18, or no age at all.", context: "server message: quests" }),
  "quest.questAsksWhoeverGrantsGive": msg({ message: "This quest asks for {names}. Whoever grants it can give it to you, often at the site huddle.", context: "server message: quests" }),
  "quest.questNeedsTitle": msg({ message: "A quest needs a title.", context: "server message: quest proposals" }),
  "quest.questNotOpenYet": msg({ message: "This quest is not open to you yet.", context: "server message: quests" }),
  "quest.sayWhetherPhotoDocument": msg({ message: "Say whether it is a photo or a document.", context: "server message: quest steps" }),
  "quest.sendPdfPicturePage": msg({ message: "Send a PDF or a picture of the page.", context: "server message: quest steps" }),
  "quest.sendQuestSEffortEstimate": msg({ message: "Send the quest's effort estimate, so the figure is set beside a suggestion.", context: "server message: quest pay" }),
  "quest.stepNotQuest": msg({ message: "That step is not on this quest.", context: "server message: quest steps" }),
  "quest.stepneedsMustList": msg({ message: "stepNeeds must be a list", context: "server message: quest steps" }),
  "quest.stillCarriesEmailAddressTake": msg({ message: "This still carries an email address. Take it out before the quest goes on the board.", context: "server message: quest proposals" }),
  "quest.submit.evidence": msg({ message: "Share a link or a few words as evidence of your work", context: "server message: quest turn-in" }),
  "quest.submit.noClaim": msg({ message: "No active claim for this quest", context: "server message: quest turn-in" }),
  "quest.submit.stepOwed": msg({ message: "Step {step} needs something from you before you turn this in.", context: "server message: quest turn-in" }),
  "quest.submit.stepsOwed": msg({ message: "Steps {steps} need something from you before you turn this in.", context: "server message: quest turn-in" }),
  "quest.tooManyPosterRequestsTry": msg({ message: "Too many poster requests. Try again shortly.", context: "server message: quests" }),
  "quest.tooManyTriesHourTry": msg({ message: "Too many tries in an hour. Try again shortly.", context: "server message: quest pay" }),
  "quest.turnedTakeBackFirstChange": msg({ message: "You turned this in. Take it back first to change a step.", context: "server message: quest steps" }),
  "quest.workApprovedPaidCannotTaken": msg({ message: "This work was approved and paid, so it cannot be taken back.", context: "server message: quest steps" }),
  "quest.writeFewWordsFirst": msg({ message: "Write a few words first.", context: "server message: quest steps" }),
};
