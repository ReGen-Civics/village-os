/**
 * The words of the "brand" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "brand.chooseSoundFileFirst": msg({ message: "Choose a sound file first.", context: "server message: brand sounds" }),
  "brand.couldNotReadNotStored": msg({ message: "\"{originalName}\" could not be read, so it was not stored.", context: "server message: brand uploads" }),
  "brand.couldNotSaveFont": msg({ message: "Could not save the font", context: "server message: brand" }),
  "brand.databaseDidNotAnswerWhat": msg({ message: "The database did not answer, so what you have saved could not be read.", context: "server message: brand preview" }),
  "brand.fontNameMustLettersDigits": msg({ message: "Font name must be letters, digits, spaces or hyphens (e.g. \"Village Hand\").", context: "server message: brand" }),
  "brand.howGuidePdfUploadedHere": msg({ message: "A how-to guide has to be a PDF you uploaded here. Use Upload PDF, then save.", context: "server message: brand" }),
  "brand.nameMomentSound": msg({ message: "Name the moment this sound is for: {SOUND_MOMENT_IDS}.", context: "server message: brand sounds" }),
  "brand.namedPdfItsContentsNot": msg({ message: "\"{originalName}\" is named as a PDF, and its contents are not a PDF, so it was not stored.", context: "server message: brand uploads" }),
  "brand.notRecognisableFontFileUpload": msg({ message: "Not a recognisable font file. Upload a .woff2 (best), .woff, .ttf or .otf.", context: "server message: brand" }),
  "brand.notSoundFileSitePlay": msg({ message: "Not a sound file this site can play. Upload an OGG (best) or an MP3.", context: "server message: brand sounds" }),
  "brand.savedSettingsStoredShapeServer": msg({ message: "Your saved settings are stored in a shape this server could not parse.", context: "server message: brand preview" }),
  "brand.soundShortOneShotKeep": msg({ message: "A sound is a short one-shot. Keep it under {value} KB.", context: "server message: brand sounds" }),
  "brand.thereNoSuchMoment": msg({ message: "There is no such moment.", context: "server message: brand sounds" }),
  "brand.volumeNumber": msg({ message: "The volume is a number from 0 to 1.", context: "server message: brand sounds" }),
};
