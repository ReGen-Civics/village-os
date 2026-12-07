/**
 * THE ROLE CARD PANELS' WORDS IN THE READER'S LANGUAGE: the mirror of `RC_WORDS` (./roleCardWords.ts), every fixed
 * word the panels for bringing a description in, designing a role with one's own AI and downloading the card draw.
 *
 * `RC_WORDS` stays the English source; the panels draw this mirror through `useRoleCardWords()`. Typed off
 * `RC_WORDS`, so a key added there and not here fails the compiler; roleCardWordsMirror.test.ts holds the English
 * equal and every entry to the catalog.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/components/roleCard/payBandWords.ts says the same).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { drawWords, useWords, type Drawn, type WordMirror } from "@/i18n/wordTable";
import type { RC_WORDS } from "./roleCardWords";

export type RoleCardWords = Drawn<typeof RC_WORDS>;

export const RC_MIRROR: WordMirror<typeof RC_WORDS> = {
  bringIn: msg({ message: "Bring in a description of your role", context: "role card panels: bringIn" }),
  bringInLede: msg({ message: "A document about your role, its words pasted here, or a Google Doc link. A role card fills your draft directly.", context: "role card panels: bringInLede" }),
  keepsNothing: (village) => msg({ message: `${village} reads your document and does not keep it.`, context: "role card panels: keepsNothing" }),
  how: msg({ message: "How to bring it in", context: "role card panels: how" }),
  fromFile: msg({ message: "A file", context: "role card panels: fromFile" }),
  fromPaste: msg({ message: "Paste", context: "role card panels: fromPaste" }),
  fromLink: msg({ message: "Google Doc", context: "role card panels: fromLink" }),
  chooseFile: msg({ message: "Choose a file", context: "role card panels: chooseFile" }),
  fileHint: msg({ message: ".docx, .pdf, .md or .txt, up to 5 MB.", context: "role card panels: fileHint" }),
  pasteLabel: msg({ message: "Your role description, or a role card", context: "role card panels: pasteLabel" }),
  read: msg({ message: "Read it", context: "role card panels: read" }),
  linkLabel: msg({ message: "Google Doc link", context: "role card panels: linkLabel" }),
  linkHint: msg({ message: "Shared as \"anyone with the link\".", context: "role card panels: linkHint" }),
  fetchLink: msg({ message: "Bring it in", context: "role card panels: fetchLink" }),
  reading: msg({ message: "Reading it", context: "role card panels: reading" }),
  fallback: (village) => msg({ message: `${village} reads the role card format directly. Paste your description into your own AI with the prompt below, then bring back what it gives you.`, context: "role card panels: fallback" }),
  copyBoth: msg({ message: "Copy the prompt with your words", context: "role card panels: copyBoth" }),
  guideReads: (guide) => msg({ message: `${guide} will read it, and suggest what to fill.`, context: "role card panels: guideReads" }),
  theGuide: msg({ message: "The village's guide", context: "role card panels: theGuide" }),
  whatFills: msg({ message: "What this card fills", context: "role card panels: whatFills" }),
  fillsLede: msg({ message: "Untick anything you want to keep as it is. What you keep shows in gold, as every change does.", context: "role card panels: fillsLede" }),
  nothingNew: msg({ message: "This card says what your draft says already. There is nothing to fill.", context: "role card panels: nothingNew" }),
  checkFirst: msg({ message: "Check these first", context: "role card panels: checkFirst" }),
  notRead: (headings) => msg({ message: `Not read, since a role card has no place for it: ${headings}.`, context: "role card panels: notRead" }),
  addsRole: msg({ message: "Adds this role to your proposal", context: "role card panels: addsRole" }),
  backToPosted: msg({ message: "Back to the posted words", context: "role card panels: backToPosted" }),
  pickCircle: msg({ message: "Pick its circle", context: "role card panels: pickCircle" }),
  fix: msg({ message: "Fix this in the card above, then read it again.", context: "role card panels: fix" }),
  keep: (label) => msg({ message: `Keep: ${label}`, context: "role card panels: keep" }),
  fill: msg({ message: "Fill my draft", context: "role card panels: fill" }),
  notNow: msg({ message: "Not now", context: "role card panels: notNow" }),
  filled: msg({ message: "Your draft is filled. Changed words show in gold below.", context: "role card panels: filled" }),
  ownAi: msg({ message: "Design my role with my own AI", context: "role card panels: ownAi" }),
  ownAiLede: msg({ message: "Copy this prompt into the AI you use. It asks about your role one question at a time, then gives you a role card. Paste that card into Bring in a description of your role, above.", context: "role card panels: ownAiLede" }),
  copyPrompt: msg({ message: "Copy the prompt", context: "role card panels: copyPrompt" }),
  copied: msg({ message: "Copied", context: "role card panels: copied" }),
  copyFailed: msg({ message: "Copy did not work. Open the prompt below, select it and copy it.", context: "role card panels: copyFailed" }),
  readPrompt: msg({ message: "Read the prompt", context: "role card panels: readPrompt" }),
  download: msg({ message: "Download my card as text", context: "role card panels: download" }),
  downloadLine: msg({ message: "Your card in the role card format, to keep, edit, or take to your own AI.", context: "role card panels: downloadLine" }),
  downloadFailed: msg({ message: "The card did not download. Try again.", context: "role card panels: downloadFailed" }),
};

let last: { i18n: I18n; locale: string; messages: unknown; words: RoleCardWords } | null = null;

/** The role card words in `i18n`'s language, for a helper outside a component. Drawn once per language. */
export function roleCardWords(i18n: I18n = appI18n): RoleCardWords {
  if (last && last.i18n === i18n && last.locale === i18n.locale && last.messages === i18n.messages) return last.words;
  const words = drawWords(RC_MIRROR, i18n);
  last = { i18n, locale: i18n.locale, messages: i18n.messages, words };
  return words;
}

/** The role card words in the reader's language. */
export function useRoleCardWords(): RoleCardWords {
  return useWords(RC_MIRROR);
}
