/**
 * TRANSLATED VILLAGE CONTENT: what may be translated, and what a translation
 * must look like (Rye, 15 Nov 2026).
 *
 * The catalog (client/src/locales/*.po) translates the words the code says.
 * It cannot translate what a village writes at run time: a role card's name and
 * aim, the founding sections of a card, a page's fields. Those are stored in
 * `content_translations` (migration 0387_content_translations.sql), one row per
 * (kind, ref_key, field, locale), and this file is the contract for that table.
 *
 * THE RULINGS IT KEEPS
 *   - Role cards and village content get translated. A machine draft is shown
 *     to readers marked as a machine translation until a person approves it
 *     (15 Nov).
 *   - Translations are crowdsourced: any member improves or flags a string;
 *     whoever holds the power to edit the source approves (6 Nov; act follows
 *     power, propose freely).
 *   - LEGAL AND BINDING TEXT IS PROTECTED. It is never machine-drafted, and the
 *     pages that ARE the binding text (the pledge, the rights pages, the good
 *     neighbor agreement) take no stored translation at all here: a village
 *     adopts a binding translation by its highest vote, which is a separate
 *     path, not this table.
 *
 * FIELD ADDRESSES
 *   role_card            ref_key = org_roles.id
 *                        field   = a text column ("aim") or a list line ("accountabilities.<n>")
 *                                  | a card parameter's line ("selection_criteria.<n>", "village_goals.<n>", "languages.<n>")
 *                                  | "pay_note" (the pay group's note a visitor reads, from the terms on offer)
 *   role_card_sections   ref_key = org_roles.id
 *                        field   = "aiSupport" | "payNote" | "paySplitNote" | "where" (never "aiCompanion": it names the card's animal)
 *                                  | "idealBackground.<n>" | "qualities.<n>" | "onboarding.<n>" | "payShape.<n>.label"
 *                                  | "deliverables.<n>.title" | "deliverables.<n>.workstream" | "deliverables.<n>.feeds"
 *   village_doc          ref_key = "brand" | "visit-config" | "paths" (shared/villageDocTranslation.ts)
 *   page_section         ref_key = "page-<id>"
 *                        field   = "<sectionId>.<fieldKey>"
 *                                  | "<sectionId>.<listKey>.<rowId or index>.<fieldKey>"
 *
 * A translation is of the ENGLISH THE READER WOULD OTHERWISE SEE. The server
 * stores the hash of that English beside it; when the English changes the
 * translation is stale and the reader falls back to the English.
 */
import { offeredLocaleTags, tierOf } from "./i18nLocales";
import { GOOD_NEIGHBOR_PAGE_ID } from "./pageContent/goodNeighborName";
import { pageSpecForSection, PAGE_SECTION_PREFIX } from "./pageContent";
import type { FieldSpec } from "./pageContent/types";
import { SECTION_LIMITS } from "./roleCardSections";
import { DELIVERABLE_LIMITS } from "./roleDeliverables";
import { isVillageDocRef, VILLAGE_DOC_FIELD_CHARS, villageDocFieldOk } from "./villageDocTranslation";

export const CONTENT_KINDS = ["role_card", "role_card_sections", "page_section", "village_doc", "reading_copy"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

/** ai_draft: a machine wrote it, readers see it marked. approved: a person with the power stands behind it. */
export const TRANSLATION_STATUSES = ["ai_draft", "approved"] as const;
export type TranslationStatus = (typeof TRANSLATION_STATUSES)[number];

/**
 * open: any status. human_only: a person must write it (money and pay terms on a
 * card: a machine's wording of what someone is paid is not one we let stand,
 * even marked).
 */
export type Protection = "open" | "human_only";

/** The org_roles text columns a reader sees on a card. */
export const ROLE_CARD_TEXT_FIELDS = [
  "name",
  "aim",
  "domain",
  "why_it_matters",
  "authority",
  "first_year_outcomes",
  "first_90_day_outcomes",
  "location_expectations",
  "compensation_reality",
  "evidence_required",
  // 0268 and 0274: the handover and CCOS words the full card draws.
  "exists_while",
  "signs_stretched",
  "flows_back",
  "step_back",
  "time_commitment",
] as const;

/** The org_roles list columns, translated line by line ("authorities.2"). */
export const ROLE_CARD_LIST_FIELDS = ["accountabilities", "authorities", "responsibilities", "bring_me", "not_mine"] as const;

/**
 * THE CARD'S PARAMETERS A READER SEES, translated line by line ("selection_criteria.2"): org_roles JSON columns
 * (0362) that the projection serves inside `card` (server/lib/roleCardProjection.ts), so a Spanish reader read them
 * in English until 9 Dec 2026 (Nikita's review of Local Bookkeeper). Their English is `role.<apiKey>` on a role and
 * `seat.card.<apiKey>` on a seat.
 */
export const ROLE_CARD_PARAM_LIST_FIELDS = ["village_goals", "selection_criteria", "languages"] as const;

/** The pay group's note (`card.publicPay.note`, the terms on offer): pay words, so a person writes it. */
export const ROLE_CARD_PAY_NOTE = "pay_note";

/** Each role_card column's name in the API, where a role and a seat carry it (`card.<key>` for a parameter). */
export const ROLE_CARD_API_KEY: Readonly<Record<string, string>> = {
  name: "name", aim: "aim", domain: "domain", why_it_matters: "whyItMatters", authority: "authority",
  first_year_outcomes: "firstYearOutcomes", first_90_day_outcomes: "first90DayOutcomes",
  location_expectations: "locationExpectations", compensation_reality: "compensationReality",
  evidence_required: "evidenceRequired", exists_while: "existsWhile", signs_stretched: "signsStretched",
  flows_back: "flowsBack", step_back: "stepBack", time_commitment: "timeCommitment",
  accountabilities: "accountabilities", authorities: "authorities", responsibilities: "responsibilities",
  bring_me: "bringMe", not_mine: "notMine",
  village_goals: "villageGoals", selection_criteria: "selectionCriteria", languages: "languages",
  pay_note: "payNote",
};

/** Pay words. A person writes their translation; a machine never drafts one. */
const HUMAN_ONLY_FIELDS: ReadonlySet<string> = new Set(["compensation_reality", ROLE_CARD_PAY_NOTE, "payNote", "paySplitNote", "payShape.label"]);

/** A deliverable's words (shared/roleDeliverables.ts), each with the most its English may hold. Dates are never translated. */
const DELIVERABLE_WORD_CHARS: Readonly<Record<string, number>> = {
  title: DELIVERABLE_LIMITS.titleChars,
  workstream: DELIVERABLE_LIMITS.workstreamChars,
  feeds: DELIVERABLE_LIMITS.feedsChars,
};

/**
 * Pages that are themselves binding text. No stored translation here: a binding
 * translation is adopted by the village's highest vote (6 Nov), elsewhere.
 *
 * A READING COPY IS NOT A TRANSLATION OF RECORD (the lead, 26 Nov 2026). Kind `reading_copy` holds a
 * Spanish copy of a binding page for reading only, addressed like the page's own sections. The page shows it
 * under a note, in both languages, that the English text is the binding version, and one tap shows the
 * English. A person writes every line of it (`human_only`): a machine's wording of binding text never stands.
 */
export const PROTECTED_PAGES: readonly string[] = ["love-letter", "rights-resident", "rights-steward", GOOD_NEIGHBOR_PAGE_ID];

/** Role-card text columns have no layout limit of their own; this is the most a translation may hold. */
export const ROLE_CARD_FIELD_CHARS = 4000;

/** Spanish runs about a quarter longer than English; a translation may exceed the source field's limit by that much. */
export const TRANSLATION_SLACK = 1.25;

export const ROLE_ID_MAX = 64;

export type Target = { ok: true; cap: number; protection: Protection } | { ok: false; reason: string };

const INDEX = /^(0|[1-9]\d{0,2})$/;
const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

const slack = (n: number) => Math.ceil(n * TRANSLATION_SLACK);

/** May this field take a translation, and how long may it be? */
export function translationTarget(kind: string, refKey: string, field: string): Target {
  if (!(CONTENT_KINDS as readonly string[]).includes(kind)) return { ok: false, reason: `"${kind}" is not content that takes a translation.` };
  if (typeof refKey !== "string" || !refKey || refKey.length > 80) return { ok: false, reason: "Name what the translation is for." };
  if (typeof field !== "string" || !field || field.length > 120) return { ok: false, reason: "Name the field being translated." };
  const parts = field.split(".");

  if (kind === "role_card") {
    if (refKey.length > ROLE_ID_MAX) return { ok: false, reason: "That is not a role." };
    if (parts.length === 1 && ((ROLE_CARD_TEXT_FIELDS as readonly string[]).includes(field) || field === ROLE_CARD_PAY_NOTE)) {
      return { ok: true, cap: ROLE_CARD_FIELD_CHARS, protection: HUMAN_ONLY_FIELDS.has(field) ? "human_only" : "open" };
    }
    const lists: readonly string[] = [...ROLE_CARD_LIST_FIELDS, ...ROLE_CARD_PARAM_LIST_FIELDS];
    if (parts.length === 2 && lists.includes(parts[0]) && INDEX.test(parts[1])) {
      return { ok: true, cap: ROLE_CARD_FIELD_CHARS, protection: "open" };
    }
    return { ok: false, reason: `A role card has no translatable field "${field}".` };
  }

  if (kind === "role_card_sections") {
    if (refKey.length > ROLE_ID_MAX) return { ok: false, reason: "That is not a role." };
    if (parts.length === 1) {
      if (field === "aiSupport") return { ok: true, cap: slack(SECTION_LIMITS.aiSupportChars), protection: "open" };
      if (field === "where") return { ok: true, cap: slack(SECTION_LIMITS.whereChars), protection: "open" };
      if (field === "payNote" || field === "paySplitNote") return { ok: true, cap: slack(SECTION_LIMITS.payNoteChars), protection: "human_only" };
    }
    if (parts.length === 2 && (parts[0] === "idealBackground" || parts[0] === "qualities" || parts[0] === "onboarding") && INDEX.test(parts[1]) && Number(parts[1]) < SECTION_LIMITS.lines) {
      return { ok: true, cap: slack(SECTION_LIMITS.lineChars), protection: "open" };
    }
    if (parts.length === 3 && parts[0] === "payShape" && INDEX.test(parts[1]) && Number(parts[1]) < SECTION_LIMITS.shares && parts[2] === "label") {
      return { ok: true, cap: slack(SECTION_LIMITS.shareLabelChars), protection: "human_only" };
    }
    if (parts.length === 3 && parts[0] === "deliverables" && INDEX.test(parts[1]) && Number(parts[1]) < DELIVERABLE_LIMITS.rows && parts[2] in DELIVERABLE_WORD_CHARS) {
      return { ok: true, cap: slack(DELIVERABLE_WORD_CHARS[parts[2]]), protection: "open" };
    }
    return { ok: false, reason: `A role card's founding sections have no translatable field "${field}".` };
  }

  if (kind === "village_doc") {
    if (!isVillageDocRef(refKey)) return { ok: false, reason: `"${refKey}" is not one of the village's documents that take a translation.` };
    if (!villageDocFieldOk(refKey, field)) return { ok: false, reason: `That document has no translatable field "${field}".` };
    return { ok: true, cap: VILLAGE_DOC_FIELD_CHARS, protection: "open" };
  }

  if (kind === "reading_copy") {
    if (!refKey.startsWith(PAGE_SECTION_PREFIX) || !PROTECTED_PAGES.includes(refKey.slice(PAGE_SECTION_PREFIX.length))) {
      return { ok: false, reason: "A reading copy is only for a binding page." };
    }
    const t = pageFieldTarget(refKey, field);
    return t.ok ? { ...t, protection: "human_only" } : t;
  }

  // page_section
  if (!refKey.startsWith(PAGE_SECTION_PREFIX)) return { ok: false, reason: "Only a page's sections take a translation here." };
  if (PROTECTED_PAGES.includes(refKey.slice(PAGE_SECTION_PREFIX.length))) {
    return { ok: false, reason: "This page is binding text. Its translation is adopted by the village's vote, not stored here." };
  }
  return pageFieldTarget(refKey, field);
}

/** A page field's limit, by its address on the page (`<section>.<field>` or `<section>.<list>.<row>.<field>`). */
function pageFieldTarget(refKey: string, field: string): Target {
  const parts = field.split(".");
  const pageId = refKey.slice(PAGE_SECTION_PREFIX.length);
  const spec = pageSpecForSection(refKey);
  if (!spec) return { ok: false, reason: `There is no page called "${pageId}".` };
  const section = spec.sections.find((s) => s.id === parts[0]);
  if (!section) return { ok: false, reason: `That page has no section "${parts[0]}".` };
  let fieldSpec: FieldSpec | undefined;
  if (parts.length === 2) fieldSpec = section.fields.find((f) => f.key === parts[1]);
  else if (parts.length === 4) {
    const list = section.lists?.find((l) => l.key === parts[1]);
    if (list && (INDEX.test(parts[2]) ? Number(parts[2]) < list.maxItems : ID.test(parts[2]))) fieldSpec = list.fields.find((f) => f.key === parts[3]);
  }
  if (!fieldSpec) return { ok: false, reason: `That page has no translatable field "${field}".` };
  if (fieldSpec.kind === "link") return { ok: false, reason: "A link is not translated." };
  return { ok: true, cap: slack(fieldSpec.max), protection: "open" };
}

/** The locales a translation may be stored for: offered, and not the source. */
export function translatableLocales(): string[] {
  return offeredLocaleTags().filter((t) => tierOf(t) !== "source");
}

const placeholders = (s: string) => (s.match(/\{[a-zA-Z][a-zA-Z0-9_]*\}/g) ?? []).map((m) => m.slice(1, -1)).sort();
const bolds = (s: string) => (s.match(/\*\*/g) ?? []).length;
const MARKUP = /<\s*\/?\s*[a-z!]/i;
/** Every tag-like run, `<b>`, `</ b>`, `<a href=...>`, `<!--`, to its end or the text's. */
const TAGS = /<\s*\/?\s*[a-z!][^<>]*>?/gi;
/** A tag as compared: case and spacing do not make a different tag. */
const tagsOf = (s: string) => (s.match(TAGS) ?? []).map((t) => t.toLowerCase().replace(/\s+/g, "")).sort();

/**
 * Addresses a reader could follow: anything with a scheme (`https://`), the
 * schemes that need no slashes (`mailto:`, `javascript:`, `data:`, `tel:`),
 * `www.`, and a bare host with a path or on a name the web resolves
 * (`example.com`). Compared lowercased with trailing punctuation off, so
 * "example.com." and "Example.com" are one.
 */
const URLS =
  /\b(?:[a-z][a-z0-9+.-]*:\/\/|(?:mailto|javascript|data|vbscript|tel):|www\.)[^\s<>"'()]+|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\/[^\s<>"'()]*|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|net|io|co|app|dev|xyz|info|me|ly|gg|link|site|online|top|cr|es|mx|ru|cn|tk|biz|shop|club|live|click)\b/gi;
const urlsOf = (s: string) => new Set((s.match(URLS) ?? []).map((u) => u.toLowerCase().replace(/[.,;:!?]+$/, "")));
/** The addresses a translation holds that its English does not. */
export function addedUrls(text: string, source: string): string[] {
  const have = urlsOf(source);
  return Array.from(urlsOf(text)).filter((u) => !have.has(u));
}
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export interface TranslationInput {
  kind: string;
  refKey: string;
  field: string;
  locale: string;
  text: string;
  status: string;
  /** The English the reader would otherwise see. */
  source: string;
}

/** Why this translation may not be stored, or null. The same rules as the source field, plus the source's own words. */
export function contentTranslationProblem(t: TranslationInput): string | null {
  const target = translationTarget(t.kind, t.refKey, t.field);
  if (!target.ok) return target.reason;
  if (!translatableLocales().includes(t.locale)) return `"${t.locale}" is not a language this village offers a translation into.`;
  if (!(TRANSLATION_STATUSES as readonly string[]).includes(t.status)) return `"${t.status}" is not a translation status.`;
  if (t.status === "ai_draft" && target.protection === "human_only") {
    return t.kind === "reading_copy" ? "A binding page's reading copy is written by a person, never drafted by a machine." : "Pay words are translated by a person, never drafted by a machine.";
  }
  if (typeof t.source !== "string" || !t.source.trim()) return "There is no English here to translate.";
  if (typeof t.text !== "string") return "Write the translation.";
  const text = t.text.trim();
  if (!text) return "Write the translation, or leave the English.";
  if (text.length > target.cap) return `That is ${text.length} characters; this field holds ${target.cap}.`;
  if (CONTROL.test(text)) return "The translation holds a character that cannot be shown.";
  // Tags mirror the English exactly: the same tags, no more and no fewer. A
  // source that holds markup no longer opens the door to any markup at all.
  if ((MARKUP.test(text) || MARKUP.test(t.source)) && tagsOf(text).join("|") !== tagsOf(t.source).join("|")) {
    return MARKUP.test(t.source) ? "Keep the English's markup exactly as it is, and add none." : "A translation is plain words; it may not add markup.";
  }
  // A machine is steered by the words it reads, so a poisoned English could
  // ask it to add a link. Its draft may hold only the addresses the English
  // already holds; a person who adds one stands behind it in their own name.
  if (t.status === "ai_draft" && addedUrls(text, t.source).length) return "A machine draft may not add a web address the English does not have.";
  const want = placeholders(t.source);
  const got = placeholders(text);
  if (want.join(",") !== got.join(",")) {
    return want.length ? `Keep the words in braces exactly as they are: ${want.map((w) => `{${w}}`).join(", ")}.` : "The English has no words in braces, so the translation may not add any.";
  }
  if (bolds(text) !== bolds(t.source)) return "Keep the same **bold** words as the English.";
  return null;
}
