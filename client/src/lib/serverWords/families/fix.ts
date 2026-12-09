/**
 * The words of the "fix" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "fix.agentsAccountNeverSendsDecides": msg({ message: "An agent's account never sends or decides thanks. Sign in as yourself to do it.", context: "server message: fix thanks" }),
  "fix.changeSizeBesideFixMean": msg({ message: "Change the size beside the fix you mean.", context: "server message: fix thanks" }),
  "fix.changedManyTimesHourWait": msg({ message: "You have changed this many times this hour. Wait a little, then try again.", context: "server message: fix desk changes" }),
  "fix.chooseSmallMediumLarge": msg({ message: "Choose small, medium or large.", context: "server message: fix thanks" }),
  "fix.fixNotLiveCannotConfirmed": msg({ message: "That fix is not live, so it cannot be confirmed yet. Read the list again.", context: "server message: fix thanks" }),
  "fix.oneAlreadySentWaitingSkipped": msg({ message: "This one is already sent, waiting or skipped. Read the list again.", context: "server message: fix thanks" }),
  "fix.oneNotOwedThanksNow": msg({ message: "This one is not owed thanks now, so there is nothing to skip. Read the list again.", context: "server message: fix thanks" }),
  "fix.oneNotSkippedThereNothing": msg({ message: "This one is not skipped, so there is nothing to undo. Read the list again.", context: "server message: fix thanks" }),
  "fix.oneNotStuckPartWay": msg({ message: "This one is not stuck part way. Read the list again.", context: "server message: fix thanks" }),
  "fix.onlyFounderConfirmsFixWorks": msg({ message: "Only a founder confirms that a fix works when nobody who reported it has answered.", context: "server message: fix thanks" }),
  "fix.openedManyTimesHourWait": msg({ message: "You have opened this many times this hour. Wait a little, then try again.", context: "server message: fix desk changes" }),
  "fix.pageListCouldNotFound": msg({ message: "That page of the list could not be found. Go back to the newest fixes and look again.", context: "server message: fix desk changes" }),
  "fix.pressCheckBesideItemMean": msg({ message: "Press Check it beside the item you mean.", context: "server message: fix thanks" }),
  "fix.pressConfirmWorksBesideFix": msg({ message: "Press Confirm it works beside the fix you mean.", context: "server message: fix thanks" }),
  "fix.pressSkipBesideItemMean": msg({ message: "Press Skip beside the item you mean.", context: "server message: fix thanks" }),
  "fix.pressUnSkipBesideItem": msg({ message: "Press Un-skip beside the item you mean.", context: "server message: fix thanks" }),
  "fix.pressedManyTimesHourWait": msg({ message: "You have pressed this many times this hour. Wait a little, then press again.", context: "server message: fix thanks" }),
  "fix.reportNotOneWhoseSize": msg({ message: "That report is not one whose size can be set: it is a repeat, a report of how something felt, or it is gone. Read the list again.", context: "server message: fix thanks" }),
  "fix.saySentenceWhyOneSkipped": msg({ message: "Say in a sentence why this one is skipped. The sentence is kept with it.", context: "server message: fix thanks" }),
  "fix.sayWhoseThanksSendPress": msg({ message: "Say whose thanks to send. Press Send beside their name in the list.", context: "server message: fix thanks" }),
  "fix.sendOneProgressTryAgain": msg({ message: "A send for this one is in progress. Try again in a few minutes.", context: "server message: fix thanks" }),
  "fix.someoneAlreadySaidWorksNeeds": msg({ message: "Someone already said this works, so it needs no confirming.", context: "server message: fix thanks" }),
  "fix.someoneConfirmedMomentAgoRead": msg({ message: "Someone confirmed this a moment ago. Read the list again.", context: "server message: fix thanks" }),
  "fix.someoneElseSetsSizeBecause": msg({ message: "Someone else sets the size, because you reported this fix or the same thing. Ask another person who holds the mint power.", context: "server message: fix thanks" }),
  "fix.thanksPressedPersonOpenStore": msg({ message: "Thanks are pressed by a person. Open the Store in your own browser and press it there.", context: "server message: fix thanks" }),
  "fix.thereNothingGiveOne": msg({ message: "There is nothing to give for this one.", context: "server message: fix thanks" }),
  "fix.thoseItemsCouldNotRead": msg({ message: "Those items could not be read. Press Send beside an item, or Send all, in the list.", context: "server message: fix thanks" }),
  "fix.turnSwitchOffThenTry": msg({ message: "Turn the switch on or off, then try again.", context: "server message: fix desk changes" }),
  "fix.villageBusyMomentThanksDid": msg({ message: "The village was busy for a moment, so this thanks did not go through. Nothing moved. Send it again.", context: "server message: fix thanks" }),
};
