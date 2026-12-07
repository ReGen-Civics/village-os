/**
 * Every sentence the role card panels say: bringing a description in, the
 * own-AI prompt, and downloading the card as text (Rye, 2026-10-24). The
 * reader's own problems are shared/roleCardText.ts's and the server's
 * refusals are the server's, drawn as sent.
 *
 * Plain words, "role" for a role, and the village's own name where the
 * sentence names who reads the document.
 */
export const RC_WORDS = {
  // Bring in a description of your role.
  bringIn: "Bring in a description of your role", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  bringInLede: "A document about your role, its words pasted here, or a Google Doc link. A role card fills your draft directly.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  keepsNothing: (village: string) => `${village} reads your document and does not keep it.`, // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  how: "How to bring it in", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fromFile: "A file", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fromPaste: "Paste", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fromLink: "Google Doc", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  chooseFile: "Choose a file", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fileHint: ".docx, .pdf, .md or .txt, up to 5 MB.",
  pasteLabel: "Your role description, or a role card", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  read: "Read it", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  linkLabel: "Google Doc link", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  linkHint: 'Shared as "anyone with the link".', // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fetchLink: "Bring it in", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  reading: "Reading it", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fallback: (village: string) =>
    `${village} reads the role card format directly. Paste your description into your own AI with the prompt below, then bring back what it gives you.`, // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  copyBoth: "Copy the prompt with your words", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  guideReads: (guide: string) => `${guide} will read it, and suggest what to fill.`, // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  theGuide: "The village's guide", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  whatFills: "What this card fills", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fillsLede: "Untick anything you want to keep as it is. What you keep shows in gold, as every change does.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  nothingNew: "This card says what your draft says already. There is nothing to fill.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  checkFirst: "Check these first", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  notRead: (headings: string) => `Not read, since a role card has no place for it: ${headings}.`, // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  addsRole: "Adds this role to your proposal", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  backToPosted: "Back to the posted words", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  pickCircle: "Pick its circle", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fix: "Fix this in the card above, then read it again.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  keep: (label: string) => `Keep: ${label}`, // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  fill: "Fill my draft",
  notNow: "Not now", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  filled: "Your draft is filled. Changed words show in gold below.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts

  // Design my role with my own AI.
  ownAi: "Design my role with my own AI", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  ownAiLede: "Copy this prompt into the AI you use. It asks about your role one question at a time, then gives you a role card. Paste that card into Bring in a description of your role, above.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  copyPrompt: "Copy the prompt", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  copied: "Copied", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  copyFailed: "Copy did not work. Open the prompt below, select it and copy it.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  readPrompt: "Read the prompt", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts

  // Download my card as text.
  download: "Download my card as text", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  downloadLine: "Your card in the role card format, to keep, edit, or take to your own AI.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
  downloadFailed: "The card did not download. Try again.", // i18n-ok: English source, drawn in the reader's language by roleCardWordsMirror.ts
} as const;
