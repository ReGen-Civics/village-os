/**
 * The words of the "hidden" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "hidden.addPhoto": msg({ message: "Add a photo.", context: "server message: hidden map" }),
  "hidden.approvingCopyOpenMemberWho": msg({ message: "Approving a copy is for an open member who holds the power to approve one.", context: "server message: hidden map" }),
  "hidden.chooseHowExactly": msg({ message: "Choose how exactly: {PRECISIONS}.", context: "server message: hidden map" }),
  "hidden.copyNoLongerAvailable": msg({ message: "This copy is no longer available.", context: "server message: hidden map" }),
  "hidden.copyTakesTwoPeopleAsked": msg({ message: "A copy takes two people. You asked for this one.", context: "server message: hidden map" }),
  "hidden.copyWaitingSecondPerson": msg({ message: "This copy is waiting for a second person.", context: "server message: hidden map" }),
  "hidden.idAlreadyUsedTryAgain": msg({ message: "That id is already used. Try again.", context: "server message: hidden map" }),
  "hidden.lotPhotosOneHourTry": msg({ message: "That is a lot of photos for one hour. Try again a little later.", context: "server message: hidden map" }),
  "hidden.lotPinsOneHourRest": msg({ message: "That is a lot of pins for one hour. The rest can wait a little.", context: "server message: hidden map" }),
  "hidden.lotVouchesOneHour": msg({ message: "That is a lot of vouches for one hour.", context: "server message: hidden map" }),
  "hidden.noSuchPhoto": msg({ message: "No such photo.", context: "server message: hidden map" }),
  "hidden.noSuchPin": msg({ message: "No such pin.", context: "server message: hidden map" }),
  "hidden.noSuchPinAlreadyHidden": msg({ message: "No such pin, or it is already hidden.", context: "server message: hidden map" }),
  "hidden.noSuchPinYours": msg({ message: "No such pin of yours.", context: "server message: hidden map" }),
  "hidden.noSuchRequest": msg({ message: "No such request.", context: "server message: hidden map" }),
  "hidden.noSuchRequestYours": msg({ message: "No such request of yours.", context: "server message: hidden map" }),
  "hidden.noVouchPin": msg({ message: "You have no vouch on that pin.", context: "server message: hidden map" }),
  "hidden.opensMap": msg({ message: "This opens with your map.", context: "server message: hidden map" }),
  "hidden.pictureKeptHiddenDetailsThrough": msg({ message: "That picture kept hidden details through the re-encode, so it was not stored.", context: "server message: hidden map" }),
  "hidden.pinHoldsPhotosMost": msg({ message: "A pin holds {MAX_PHOTOS_PER_PIN} photos at most.", context: "server message: hidden map" }),
  "hidden.pinNotSavedTryAgain": msg({ message: "The pin was not saved. Try again.", context: "server message: hidden map" }),
  "hidden.returnVisitNeedsPhoto": msg({ message: "A return visit needs a photo.", context: "server message: hidden map" }),
  "hidden.sayHowSaw": msg({ message: "Say how you saw it: {ways}.", context: "server message: hidden map" }),
  "hidden.somebodyAlreadyAnsweredOneExpired": msg({ message: "Somebody already answered this one, or it expired.", context: "server message: hidden map" }),
  "hidden.stageSeedSproutSaplingTree": msg({ message: "The stage is seed, sprout, sapling, tree or lost.", context: "server message: hidden map" }),
  "hidden.threeAsksCopyDayMost": msg({ message: "Three asks for a copy a day is the most.", context: "server message: hidden map" }),
  "hidden.visitNeedsIdDeviceMade": msg({ message: "A visit needs the id the device made for it.", context: "server message: hidden map" }),
};
