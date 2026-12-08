/**
 * The words of the "auth" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "auth.accountNotFound": msg({ message: "Account not found", context: "server message: auth" }),
  "auth.couldNotStartSign": msg({ message: "Could not start sign-in.", context: "server message: auth google" }),
  "auth.emailAddressRequired": msg({ message: "An email address is required", context: "server message: auth recovery" }),
  "auth.googleSignNotSetUp": msg({ message: "Google sign-in is not set up on this village.", context: "server message: auth google" }),
  "auth.linkInvalidExpired": msg({ message: "This link is invalid or has expired", context: "server message: auth" }),
  "auth.login.invalid": msg({ message: "Invalid credentials", context: "server message: sign-in" }),
  "auth.login.missing": msg({ message: "Missing email or password", context: "server message: sign-in" }),
  "auth.name.long": msg({ message: "Keep your name under 120 characters.", context: "server message: sign-up" }),
  "auth.name.needed": msg({ message: "Add your name.", context: "server message: sign-up" }),
  "auth.password.long": msg({ message: "Choose a password under 200 characters.", context: "server message: sign-up" }),
  "auth.password.short": msg({ message: "Choose a password of at least 8 characters.", context: "server message: sign-up" }),
  "auth.register.badAddress": msg({ message: "That address cannot hold an account. Sign up with the address you read your mail at.", context: "server message: sign-up" }),
  "auth.register.exists": msg({ message: "Email already exists", context: "server message: sign-up" }),
  "auth.register.missing": msg({ message: "Missing required fields", context: "server message: sign-up" }),
  "auth.signAlreadyBeenUsedStart": msg({ message: "This sign-in has already been used. Start again.", context: "server message: auth google" }),
  "auth.signExpiredStartAgain": msg({ message: "This sign-in has expired. Start again.", context: "server message: auth google" }),
  "auth.tokenPasswordLeastCharactersRequired": msg({ message: "A token and a password of at least 8 characters are required", context: "server message: auth" }),
  "auth.tooMany": msg({ message: "Too many attempts. Try again in a few minutes.", context: "server message: sign-in and sign-up, too many tries" }),
};
