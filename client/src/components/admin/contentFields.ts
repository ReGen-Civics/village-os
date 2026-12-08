/**
 * What each written section of a village actually contains, as data.
 *
 * WHY THIS EXISTS. Admin, Content offered a raw JSON textarea for Legal &
 * Jurisdiction Notices and for the Love Letter Covenant. Rye, on both: "need
 * to improve the UI of this so non tech users can update this information".
 * Asking a founder to hand-edit a nested JSON document is asking them to know
 * which keys the public pages read, and to keep the braces balanced while
 * they do it.
 *
 * Every field below was established by reading the page that renders it, and
 * each `help` line carries what a reader sees AND what the page does when the
 * box is empty, because that is the question a founder actually has and the
 * answer is never the same twice: some fall back to platform wording, some
 * drop their sentence, and one drops an entire block of cards.
 *
 * A LEGAL CLAIM WITH NO SAFE DEFAULT IS MARKED. `landShareTransferNote` and
 * the membership notes are tax and entity claims about one jurisdiction. The
 * honest empty state for a village that has not taken advice is BLANK, and
 * the pages are written so blank reads correctly. `claim: true` puts that in
 * front of the founder instead of leaving them to inherit somebody else's
 * tax position by not noticing a field.
 *
 * The editor keeps the parsed document as ground truth and writes back
 * through these paths, so a key nothing here describes survives an edit
 * untouched. The raw JSON stays below as the advanced view.
 */

// A value import of the runtime: the build compiles the English of a file that imports it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/** A field's words in the reader's language; call it where they are drawn, so a language switch redraws them. */
export const fieldWords = (d: MessageDescriptor): string => i18n._(d);

export type FieldKind = "text" | "long";

export interface DocField {
  /** Key path from the document root, or from a repeat item. */
  path: string[];
  label: MessageDescriptor;
  help: MessageDescriptor;
  kind: FieldKind;
  rows?: number;
  /** A jurisdiction-specific claim. Blank is the safe state, and it says so. */
  claim?: boolean;
}

export interface RepeatGroup {
  path: string[];
  label: MessageDescriptor;
  help: MessageDescriptor;
  /** Label for the button that adds one. */
  addLabel: MessageDescriptor;
  /** Which field names the row in its header. */
  titlePath: string[];
  fields: DocField[];
}

export interface SectionSpec {
  intro: MessageDescriptor;
  fields: DocField[];
  groups?: RepeatGroup[];
}

const LEGAL: SectionSpec = {
  intro:
    msg({ message: "What this village says about its own law, tax and entity. Every box is optional, and the pages are written so an empty box reads correctly. Leave anything you have not taken advice on blank.", context: "content editor, legal and tax section, introduction at the top" }),
  fields: [
    {
      path: ["jurisdictionOverview", "heading"],
      label: msg({ message: "Heading over the legal and tax section", context: "content editor, legal and tax section, label of the jurisdictionOverview heading box" }),
      help: msg({ message: "The big heading on your investor and resident pages. Fill this in, or the sentence below it, and the block publishes even with no points added yet.", context: "content editor, legal and tax section, help line of the jurisdictionOverview heading box" }),
      kind: "text",
    },
    {
      path: ["jurisdictionOverview", "intro"],
      label: msg({ message: "One sentence under that heading", context: "content editor, legal and tax section, label of the jurisdictionOverview intro box" }),
      help: msg({ message: "Sets up the points below it.", context: "content editor, legal and tax section, help line of the jurisdictionOverview intro box" }),
      kind: "long",
      rows: 2,
    },
    {
      path: ["landShareTransferNote"],
      label: msg({ message: "Passing a land share to your children", context: "content editor, legal and tax section, label of the landShareTransferNote box" }),
      help: msg({ message: 'A SHORT PHRASE dropped into the middle of a sentence on three pages, as in "pass your land share to your children YOUR PHRASE, keeping it in the family". No capital letter, no full stop. Leave it blank and the sentences read correctly with no tax claim in them.', context: "content editor, legal and tax section, help line of the landShareTransferNote box" }),
      kind: "text",
      claim: true,
    },
    {
      path: ["membership", "entityLabel"],
      label: msg({ message: "The legal entity a member joins", context: "content editor, legal and tax section, label of the membership entityLabel box" }),
      help: msg({ message: "Exactly as it appears on the paperwork. It is printed six times on the Love Letter, including the line above the signature. Left blank, the letter says the signer joins your village's community, and its heading, sign-up form and checkbox add that no legal entity is published yet.", context: "content editor, legal and tax section, help line of the membership entityLabel box" }),
      kind: "text",
      claim: true,
    },
    {
      path: ["membership", "contributionParagraph"],
      label: msg({ message: "What a monthly contribution supports", context: "content editor, legal and tax section, label of the membership contributionParagraph box" }),
      help: msg({ message: "The full paragraph in the body of the Love Letter.", context: "content editor, legal and tax section, help line of the membership contributionParagraph box" }),
      kind: "long",
      rows: 4,
      claim: true,
    },
    {
      path: ["membership", "contributionShortNote"],
      label: msg({ message: "Short note above the suggested amounts", context: "content editor, legal and tax section, label of the membership contributionShortNote box" }),
      help: msg({ message: "One line, printed just before the suggested contribution figures.", context: "content editor, legal and tax section, help line of the membership contributionShortNote box" }),
      kind: "text",
      claim: true,
    },
    {
      path: ["membership", "footerNote"],
      label: msg({ message: "Fine print under the submit button", context: "content editor, legal and tax section, label of the membership footerNote box" }),
      help: msg({ message: "Left blank, this does not go quiet: members are told to ask the community how contributions are structured. Read that sentence and decide whether it is true of you.", context: "content editor, legal and tax section, help line of the membership footerNote box" }),
      kind: "long",
      rows: 3,
      claim: true,
    },
    {
      path: ["membership", "backgroundCheckNote"],
      label: msg({ message: "Note on the background-check step", context: "content editor, legal and tax section, label of the membership backgroundCheckNote box" }),
      help: msg({ message: 'A SHORT PHRASE appended to that step on the resident path, as in "...the description, YOUR PHRASE." No leading comma, no full stop.', context: "content editor, legal and tax section, help line of the membership backgroundCheckNote box" }),
      kind: "text",
      claim: true,
    },
  ],
  groups: [
    {
      path: ["jurisdictionOverview", "points"],
      label: msg({ message: "The points under that heading", context: "content editor, legal and tax section, label of the jurisdictionOverview points list" }),
      help: msg({ message: "Each one is a card on your investor and resident pages, two to a row. A card needs BOTH a title and a body to appear at all, so a half-filled one is silently skipped. Icons cycle through a set of six, so a seventh card reuses the first icon.", context: "content editor, legal and tax section, help line of the jurisdictionOverview points list" }),
      addLabel: msg({ message: "Add a point", context: "content editor, legal and tax section, add button of the jurisdictionOverview points list" }),
      titlePath: ["title"],
      fields: [
        { path: ["title"], label: msg({ message: "Title", context: "content editor, legal and tax section, label of the title box" }), help: msg({ message: "A few words.", context: "content editor, legal and tax section, help line of the title box" }), kind: "text" },
        { path: ["body"], label: msg({ message: "Body", context: "content editor, legal and tax section, label of the body box" }), help: msg({ message: "A short paragraph.", context: "content editor, legal and tax section, help line of the body box" }), kind: "long", rows: 4 },
      ],
    },
  ],
};

const COVENANT: SectionSpec = {
  intro:
    msg({ message: "The two paragraphs at the top of the Love Letter, which members read and sign. Both shipped describing one village's own land and its own plan, so these are the boxes where you say yours. Left blank, each falls back to the same words with the geography and the numbers taken out.", context: "content editor, love letter covenant section, introduction at the top" }),
  fields: [
    {
      path: ["opening"],
      label: msg({ message: "The invitation", context: "content editor, love letter covenant section, label of the opening box" }),
      help: msg({ message: "The first paragraph a member reads. This is where a village describes its own land.", context: "content editor, love letter covenant section, help line of the opening box" }),
      kind: "long",
      rows: 7,
    },
    {
      path: ["governance"],
      label: msg({ message: "How this village will govern itself", context: "content editor, love letter covenant section, label of the governance box" }),
      help: msg({ message: "How and when you form your governance, in your own words. This is the paragraph members are asked to sign, so it should say what you actually intend.", context: "content editor, love letter covenant section, help line of the governance box" }),
      kind: "long",
      rows: 7,
    },
  ],
};

/** The sections that have a field editor. Anything else gets raw JSON alone. */
/** The confidentiality agreement's words (role journey L7). The PDF is attached in the panel above them. */
const CONFIDENTIALITY: SectionSpec = {
  intro:
    msg({ message: "The words members align with before they read the village's private records, and before a role that needs them starts. Changing them asks everybody who aligned to align again.", context: "content editor, confidentiality agreement section, introduction at the top" }),
  fields: [
    { path: ["title"], label: msg({ message: "The agreement's name", context: "content editor, confidentiality agreement section, label of the title box" }), help: msg({ message: "What the alignment card calls it. Blank reads as Confidentiality agreement.", context: "content editor, confidentiality agreement section, help line of the title box" }), kind: "text" },
    { path: ["body"], label: msg({ message: "The agreement's words", context: "content editor, confidentiality agreement section, label of the body box" }), help: msg({ message: "Shown beside the Align button. With a document attached, a short line pointing to it is enough.", context: "content editor, confidentiality agreement section, help line of the body box" }), kind: "long", rows: 8 },
  ],
};

export const SECTION_FIELDS: Record<string, SectionSpec> = {
  legal: LEGAL,
  covenant: COVENANT,
  confidentiality: CONFIDENTIALITY,
};

/** Read a nested path, tolerating every missing level. */
export function readPath(doc: any, path: string[]): string {
  let cur = doc;
  for (const k of path) {
    if (cur === null || typeof cur !== "object") return "";
    cur = cur[k];
  }
  return cur === null || cur === undefined ? "" : String(cur);
}

/**
 * Write a nested path, creating the objects on the way down.
 *
 * An empty value DELETES the key rather than storing "". The pages branch on
 * absent-or-blank identically, but a document full of empty strings is a
 * document that looks answered, and the next person to read it cannot tell a
 * deliberate blank from a box nobody reached.
 */
export function writePath(doc: any, path: string[], value: string): any {
  const next = Array.isArray(doc) ? [...doc] : { ...(doc ?? {}) };
  let cur: any = next;
  for (let i = 0; i < path.length - 1; i += 1) {
    const k = path[i];
    const child = cur[k];
    cur[k] = child && typeof child === "object" && !Array.isArray(child) ? { ...child } : {};
    cur = cur[k];
  }
  const last = path[path.length - 1];
  if (value === "") delete cur[last];
  else cur[last] = value;
  return next;
}

/** The array at a repeat group's path, always a real array. */
export function readGroup(doc: any, path: string[]): any[] {
  let cur = doc;
  for (const k of path) {
    if (cur === null || typeof cur !== "object") return [];
    cur = cur[k];
  }
  return Array.isArray(cur) ? cur : [];
}

/** Replace a repeat group's array, creating the objects on the way down. */
export function writeGroup(doc: any, path: string[], rows: any[]): any {
  const next = { ...(doc ?? {}) };
  let cur: any = next;
  for (let i = 0; i < path.length - 1; i += 1) {
    const k = path[i];
    const child = cur[k];
    cur[k] = child && typeof child === "object" && !Array.isArray(child) ? { ...child } : {};
    cur = cur[k];
  }
  cur[path[path.length - 1]] = rows;
  return next;
}
