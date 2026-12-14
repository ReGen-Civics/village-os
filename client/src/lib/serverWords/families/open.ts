/**
 * The words of the "open" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "open.applicationsClosedJustNowRecordings": msg({ message: "Applications are closed just now, so recordings can't be written down.", context: "server message: open proposal voice transcribe" }),
  "open.chooseOneServicesListed": msg({ message: "Choose one of the services listed.", context: "server message: open proposals" }),
  "open.couldntWriteRecordingDownJust": msg({ message: "We couldn't write this recording down just now. Your recording is still kept. Try again in a moment, or type what you said.", context: "server message: open proposal voice transcribe" }),
  "open.couldntWriteRecordingDownJustNowRecordin": msg({ message: "We couldn't write this recording down just now. The recording is still kept. Try again in a moment.", context: "server message: open proposal voice written" }),
  "open.fewRecordingsBeingWrittenDown": msg({ message: "A few recordings are being written down already. Try again in a moment.", context: "server message: open proposal voice transcribe" }),
  "open.letterChangedWhileReadingRead": msg({ message: "The letter changed while you were reading it. Read it again, then align.", context: "server message: open proposals" }),
  "open.letterCouldNotReadJust": msg({ message: "The letter could not be read just now, so there is nothing to align with yet. Try again in a moment.", context: "server message: open proposals" }),
  "open.notWebAddressTypeServers": msg({ message: "That is not a web address. Type the server's address, such as https://speech.example.org.", context: "server message: open proposals" }),
  "open.onlyTakesUpMinutesWritten": msg({ message: "Only takes up to 5 minutes can be written down.", context: "server message: open proposal voice transcribe" }),
  "open.orderConversationsListRoles": msg({ message: "The order of the conversations is a list of the roles that hold them.", context: "server message: open proposal decide" }),
  "open.orderNamesEachConversationOnce": msg({ message: "The order names each of this application's conversations once, and no other.", context: "server message: open proposal decide" }),
  "open.proposalBeenDecidedThereNothing": msg({ message: "This proposal has been decided, so there is nothing left to decide.", context: "server message: open proposal decide" }),
  "open.proposalsNextSeasonMoon": msg({ message: "Proposals are for next season or this moon.", context: "server message: open proposals" }),
  "open.receivingLotUploadsRightNow": msg({ message: "We're receiving a lot of uploads right now. Please try again in a minute.", context: "server message: open proposals" }),
  "open.recordingsAlreadyBeingWrittenDown": msg({ message: "Recordings are already being written down. They appear here as each one finishes.", context: "server message: open proposal voice written" }),
  "open.roleListsNoPriceYet": msg({ message: "This role lists no price yet, so choose to negotiate on the first call.", context: "server message: open proposals" }),
  "open.sayWhetherPublicLink": msg({ message: "Say whether the public link is on.", context: "server message: open proposals" }),
  "open.sayWhoLinkTellLinks": msg({ message: "Say who the link is for, so you can tell your links apart.", context: "server message: open proposals" }),
  "open.signWordsWrittenDown": msg({ message: "Sign in to have your words written down.", context: "server message: open proposal voice transcribe" }),
  "open.somebodyElseDecidedProposalMoment": msg({ message: "Somebody else decided this proposal a moment ago. Read it again.", context: "server message: open proposal decide" }),
  "open.somethingAttachedDidNotReach": msg({ message: "Something you attached did not reach us whole. Please send again.", context: "server message: open proposals" }),
  "open.thatsLotRecordingsWrittenDown": msg({ message: "That's a lot of recordings written down for one connection. Type what you said, or try again in an hour.", context: "server message: open proposal voice transcribe" }),
  "open.thereNoInvitationReplaceThey": msg({ message: "There is no invitation to replace: they already made their account, or this proposal was not accepted.", context: "server message: open proposal decide" }),
  "open.thereNoLinkIdStill": msg({ message: "There is no link by that id that is still on.", context: "server message: open proposals" }),
  "open.writingRecordingsDownIsntSwitched": msg({ message: "Writing recordings down isn't switched on here. Type what you said instead.", context: "server message: open proposal voice transcribe" }),
  "open.writingRecordingsDownIsntSwitchedAdminSw": msg({ message: "Writing recordings down isn't switched on. An admin can switch it on under Integrations.", context: "server message: open proposal voice written" }),
  "open.youveHadLotRecordingsWritten": msg({ message: "You've had a lot of recordings written down for now. Type what you said, or try again later.", context: "server message: open proposal voice transcribe" }),
};
