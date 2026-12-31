/**
 * The words of the "camp" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
 * One message per code; the server's `refuse(...)` call names the code and carries the same English, and
 * serverWords.test.ts fails when the two differ. The English is edited together with the server call, never alone.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it, and skips one that
// only has the type (words.ts says the same). "compiledBy" is what keeps the import a value; nothing reads it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const compiledBy = i18n;

export const words: Readonly<Record<string, MessageDescriptor>> = {
  "camp.alreadySent": msg({ message: "They have had this email. Press send again to send it once more.", context: "server message: camp" }),
  "camp.askHost": msg({ message: "We can't add that email here. Ask whoever invited you.", context: "server message: camp" }),
  "camp.badAddress": msg({ message: "That email address does not look right.", context: "server message: camp" }),
  "camp.badVote": msg({ message: "Up, down, or sit out.", context: "server message: camp" }),
  "camp.blockDay": msg({ message: "Choose one of the camp's days.", context: "server message: camp" }),
  "camp.blockGone": msg({ message: "That time is no longer on the schedule.", context: "server message: camp" }),
  "camp.blockTime": msg({ message: "The end has to come after the start.", context: "server message: camp" }),
  "camp.blockTitle": msg({ message: "Give it a name.", context: "server message: camp" }),
  "camp.calendarOver": msg({ message: "There are no days here any more. Open the camp's page and press the button again.", context: "server message: camp" }),
  "camp.campDates": msg({ message: "Choose a first and last day, two weeks apart at most.", context: "server message: camp" }),
  "camp.campTitle": msg({ message: "Give the camp a name.", context: "server message: camp" }),
  "camp.closed": msg({ message: "Open your private link, or ask for a code with the email you were invited at.", context: "server message: camp" }),
  "camp.codeShape": msg({ message: "The code is 6 digits.", context: "server message: camp" }),
  "camp.coreDays": msg({ message: "The core days have to fit inside the camp.", context: "server message: camp" }),
  "camp.deskDoor": msg({ message: "This desk is for the people planning the camp.", context: "server message: camp" }),
  "camp.hasAddress": msg({ message: "Your email is already here. Ask a host if it needs to change.", context: "server message: camp" }),
  "camp.hostsDoor": msg({ message: "That is for the people who host the camp.", context: "server message: camp" }),
  "camp.emptyList": msg({ message: "Nothing to bring in. Paste one person a line, as name, email.", context: "server message: camp" }),
  "camp.feedbackFull": msg({ message: "You have written a lot already. Take one down to add another.", context: "server message: camp" }),
  "camp.gone": msg({ message: "That one is already gone.", context: "server message: camp" }),
  "camp.hostsOnly": msg({ message: "Deciding, and changing somebody's email, is for the people who host the camp.", context: "server message: camp" }),
  "camp.joinClosed": msg({ message: "That link is closed now. If you are already on the guest list, type your email below. If not, ask whoever gave you the link.", context: "server message: camp" }),
  "camp.linkOver": msg({ message: "That link has run out or was replaced. Type your email below and we'll send you a new one.", context: "server message: camp" }),
  "camp.listFull": msg({ message: "A camp holds {count} names.", context: "server message: camp" }),
  "camp.noAddress": msg({ message: "There is no email for them yet.", context: "server message: camp" }),
  "camp.noCamp": msg({ message: "There is no camp to show yet.", context: "server message: camp" }),
  "camp.noEmailWords": msg({ message: "Write the email first, in Camp settings.", context: "server message: camp" }),
  "camp.noHarvest": msg({ message: "Write at least one line.", context: "server message: camp" }),
  "camp.noMail": msg({ message: "Email is not set up here yet.", context: "server message: camp" }),
  "camp.noMailForGuest": msg({ message: "Email is not set up here yet. Ask whoever invited you for your private link.", context: "server message: camp" }),
  "camp.noName": msg({ message: "Who is it?", context: "server message: camp" }),
  "camp.noQuestion": msg({ message: "Write what guests ask first.", context: "server message: camp" }),
  "camp.noWords": msg({ message: "Write a few words for the hosts first.", context: "server message: camp" }),
  "camp.noYes": msg({ message: "They have no yes yet, so there is nothing to open for them.", context: "server message: camp" }),
  "camp.notADay": msg({ message: "That is not one of the camp's days.", context: "server message: camp" }),
  "camp.notOpen": msg({ message: "Choose an open time.", context: "server message: camp" }),
  "camp.notSent": msg({ message: "The email did not go out. Try again in a minute.", context: "server message: camp" }),
  "camp.notTwo": msg({ message: "Choose two that are both on the board.", context: "server message: camp" }),
  "camp.offerGone": msg({ message: "That one is no longer on the board.", context: "server message: camp" }),
  "camp.offerTitle": msg({ message: "Give it a name, so people know what they are saying yes to.", context: "server message: camp" }),
  "camp.offersFull": msg({ message: "You have {count} on the board. Take one down to add another.", context: "server message: camp" }),
  "camp.over": msg({ message: "This camp is over, so nobody can come by a link.", context: "server message: camp" }),
  "camp.personGone": msg({ message: "They are no longer on the list.", context: "server message: camp" }),
  "camp.slowDown": msg({ message: "That's a lot at once. Try again in a little while.", context: "server message: camp" }),
  "camp.tooManyTries": msg({ message: "Too many tries from this connection. Try again in an hour.", context: "server message: camp" }),
  "camp.tooMuchMail": msg({ message: "That's a lot of email in an hour. Try again in a little while.", context: "server message: camp" }),
  "camp.wordsEmpty": msg({ message: "Say what {where} should read. Only a person empties a text. Nothing was changed.", context: "server message: camp" }),
  "camp.wordsLong": msg({ message: "That is too long for {where}. Nothing was changed.", context: "server message: camp" }),
  "camp.wordsMoved": msg({ message: "The words at {where} are not the ones you named. Read them again first. Nothing was changed.", context: "server message: camp" }),
  "camp.wordsNone": msg({ message: "Name the words to change, each with what it says and what it should say.", context: "server message: camp" }),
  "camp.wordsUnknown": msg({ message: "No words of the camp are called {where}. Nothing was changed.", context: "server message: camp" }),
  "camp.wrongCode": msg({ message: "That code didn't match. Check the newest email, or ask for a new code.", context: "server message: camp" }),
  "camp.addressTaken": msg({ message: "Somebody else on the list has that email.", context: "server message: camp" }),
  "camp.harvestFull": msg({ message: "You have written {count} already. Take one down to add another.", context: "server message: camp" }),
  "camp.running": msg({ message: "There is a camp already. Start the next one after its last day.", context: "server message: camp" }),
  "camp.stopped": msg({ message: "They asked this village for no email, or email to them came back. Reach them another way.", context: "server message: camp" }),
  "camp.tooFar": msg({ message: "Choose days within the next two years.", context: "server message: camp" }),
};
