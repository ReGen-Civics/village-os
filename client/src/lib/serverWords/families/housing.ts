/**
 * The words of the "housing" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "housing.chooseOneHomeTypes": msg({ message: "Choose one of the home types", context: "server message: housing" }),
  "housing.describingHomesAppointment": msg({ message: "Describing the homes is an appointment", context: "server message: housing" }),
  "housing.emailAddressDoesNotLook": msg({ message: "That email address does not look right", context: "server message: housing" }),
  "housing.homeSDescriptionFeaturesText": msg({ message: "A home's description and features are text, or null to clear", context: "server message: housing" }),
  "housing.homeSNameSizePrice": msg({ message: "A home's name, size and price are text, or null to clear", context: "server message: housing" }),
  "housing.homesOpenHomesTakenMust": msg({ message: "Homes open and homes taken must be whole numbers from 0 to {MAX_HOMES}, or null to clear", context: "server message: housing" }),
  "housing.homesTakenCannotMoreThan": msg({ message: "Homes taken cannot be more than the total", context: "server message: housing" }),
  "housing.homesTakenCountedFounderReservations": msg({ message: "Homes taken is counted by the founder or by reservations", context: "server message: housing" }),
  "housing.noSuchReservation": msg({ message: "No such reservation", context: "server message: housing" }),
  "housing.notOneHomeTypes": msg({ message: "That is not one of the home types", context: "server message: housing" }),
  "housing.notStructureKey": msg({ message: "That is not a structure key", context: "server message: housing" }),
  "housing.readingReservationsAppointment": msg({ message: "Reading reservations is an appointment", context: "server message: housing" }),
  "housing.settingHousingNumbersAppointment": msg({ message: "Setting housing numbers is an appointment", context: "server message: housing" }),
  "housing.signDescribeHomes": msg({ message: "Sign in to describe the homes", context: "server message: housing" }),
  "housing.signSeeHomes": msg({ message: "Sign in to see the homes", context: "server message: housing" }),
  "housing.signSeeHousingNumbers": msg({ message: "Sign in to see housing numbers", context: "server message: housing" }),
  "housing.signSeeReservations": msg({ message: "Sign in to see reservations", context: "server message: housing" }),
  "housing.signSetHousingNumbers": msg({ message: "Sign in to set housing numbers", context: "server message: housing" }),
  "housing.signUpdateReservations": msg({ message: "Sign in to update reservations", context: "server message: housing" }),
  "housing.unknownStatus": msg({ message: "Unknown status", context: "server message: housing" }),
  "housing.updatingReservationsAppointment": msg({ message: "Updating reservations is an appointment", context: "server message: housing" }),
};
