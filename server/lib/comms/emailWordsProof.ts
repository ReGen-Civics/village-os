/**
 * THE ENGLISH PROOF FOR EMAIL WORDS (the email-words work, PR 1; docs/I18N.md "Email words").
 *
 * Every later change to how a comms email is worded, translated or chosen by language must leave the English a
 * recipient reads exactly as it was. This module renders EVERY default email through the real path
 * (`renderTemplate`, which reads `readLiveWords`, which reads the repo and falls back to the platform default, then
 * `composeEmail`) with deterministic placeholder values, and reduces each result to a SHA-256. The committed fixture
 * (`emailWords.english.hashes.json`) holds those hashes. `emailWords.english.test.ts` renders again and fails, naming
 * the key, when one character of any English output differs.
 *
 * WHAT IS HASHED, per template key: the subject, the preheader, the text part, the HTML (so the footer, the postal
 * address line, the WHY line, the "Choose which emails you get" link and its text, and the document's `lang`), the
 * version and source the render reports, the kind, and the three lists of fields that rendered a fallback or nothing.
 * The footer is also hashed on its own, so a change to the frame names itself.
 *
 * WHICH WORDS: the platform default for every key, a village row that is an UNEDITED ADOPTED COPY of its default, a
 * village row a founder EDITED, and an adopted copy of an OLDER default. Those last three go through the very same
 * `readLiveWords`, with a stand-in for the one repository query it makes, so the edited path is proven byte for byte
 * as well. No database is read and no address, host or person is real: every value is a placeholder.
 *
 * Imported by tests only; nothing on the server's boot path reaches it.
 */
import crypto from "node:crypto";
import type { Pool } from "mysql2/promise";
import {
  DEFAULT_TEMPLATES,
  PATH_STEP_KEYS,
  WHY_YOU_GOT_THIS,
  genericPathTemplate,
  pathTemplateKey,
  whyKeyFor,
  type DefaultTemplate,
} from "../../../shared/comms/defaults/templates";
import type { EmailVillage } from "../../../shared/comms/letterHtml";
import { FRAME_WORDS } from "../../../shared/comms/frameWords";
import { gatheringWhen, gatheringWhenBoth, kindForTemplate, localizedValue, sampleValues, type MergeValues } from "../../../shared/comms/mergeFields";
import { weeklyLabel } from "../../../shared/comms/timePoll";
import { ES_TEMPLATES, type TemplateTranslation } from "../../../shared/comms/defaults/templatesEs";
import type { TranslationLookup } from "./translatedWords";
import { renderTemplate, type RenderContext, type RenderedEmail } from "./render";

/** The village every proof render is for: a seed, a logo, a postal address and a token name, all placeholders. */
export const PROOF_VILLAGE: EmailVillage = {
  name: "Sample Village",
  url: "https://sample.example.test",
  logoUrl: "https://sample.example.test/logo.png",
  seed: "#3b6e8f",
  character: "civic",
  postalAddress: "1 Sample Lane, Sampletown",
  tokenName: "Thanks",
};

/** A village with none of the optional frame parts: no logo, no seed, no address. The footer reads differently. */
export const PROOF_VILLAGE_BARE: EmailVillage = {
  name: "Bare Village",
  url: "https://bare.example.test",
  logoUrl: null,
  seed: null,
  character: null,
  postalAddress: "",
};

/** The pinned instant a preferences link would be signed at, if a context carried a contact. It carries none. */
export const PROOF_NOW = Date.UTC(2026, 11, 10, 12, 0, 0);

/** Every default key, plus the five generic path keys a fork's own path gets. Order is fixed. */
export function proofKeys(): string[] {
  return [...DEFAULT_TEMPLATES.map((t) => t.key), ...PATH_STEP_KEYS.map((s) => pathTemplateKey("beekeeper", s))];
}

/** The default words of a key (a generic path's included). */
export function proofDefault(key: string): DefaultTemplate {
  const own = DEFAULT_TEMPLATES.find((t) => t.key === key);
  const d = own ?? genericPathTemplate(key);
  if (!d) throw new Error(`no default words for ${key}`);
  return d;
}

/** The placeholder values every proof render is given. The reader's preferences link is passed whole, so nothing is signed. */
export function proofValues(village: EmailVillage = PROOF_VILLAGE): MergeValues {
  return {
    ...sampleValues({ villageUrl: village.url, firstName: "Ada", fullName: "Ada Lovelace", pathUrl: `${village.url}/path-page` }),
    "path.name": "Sample path",
    "path.pageUrl": `${village.url}/path-page`,
    "links.preferences": `${village.url}/email/preferences?t=PLACEHOLDER`,
  };
}

/** A row of `comms_templates` as the stand-in answers for one key. */
export interface ProofRow {
  version: number;
  subject: string;
  preheader: string | null;
  bodyMd: string;
  platformVersion: number | null;
  editedBy: string | null;
}

/**
 * A stand-in for the pool: `liveTemplateRow` (server/repos/commsTemplates.ts) asks it one question, "the live row of
 * this key", and it answers from a table. The real repo function, the real `readLiveWords` and the real renderer all run.
 */
export function standInPool(rows: Readonly<Record<string, ProofRow>> = {}): Pool {
  const query = async (_sql: string, params: unknown[]): Promise<[unknown[], unknown]> => {
    const key = String(params?.[1] ?? "");
    const r = rows[key];
    if (!r) return [[], undefined];
    return [
      [
        {
          template_key: key,
          version: r.version,
          subject: r.subject,
          preheader: r.preheader,
          body_md: r.bodyMd,
          layout: "plain",
          platform_version: r.platformVersion,
          state: "live",
          edited_by: r.editedBy,
          created_at: 1_700_000_000,
        },
      ],
      undefined,
    ];
  };
  return { query } as unknown as Pool;
}

/** A row that is an exact adopted copy of the default (`ensureAdopted`): the words are the default's, no person touched them. */
export const adoptedRow = (d: DefaultTemplate): ProofRow => ({
  version: 1,
  subject: d.subject,
  preheader: d.preheader,
  bodyMd: d.bodyMd,
  platformVersion: d.version,
  editedBy: null,
});

const sha = (s: string): string => crypto.createHash("sha256").update(s, "utf8").digest("hex");

/** The footer block of a rendered email, text and HTML, which is where the frame's own words live. */
export function footerOf(email: Pick<RenderedEmail, "html" | "text">): string {
  const html = email.html.slice(email.html.lastIndexOf('<tr><td style="padding:16px 28px 26px 28px;'));
  const text = email.text.slice(email.text.lastIndexOf("\n--\n"));
  return `${html}\n=====\n${text}`;
}

/** The whole of what one render says, as one string, field by field in a fixed order. */
export function outputOf(email: RenderedEmail): string {
  return JSON.stringify({
    templateKey: email.templateKey,
    subject: email.subject,
    preheader: email.preheader,
    text: email.text,
    html: email.html,
    version: email.version,
    source: email.source,
    kind: email.kind,
    missing: email.missing,
    omitted: email.omitted,
    unknown: email.unknown,
  });
}

/** The SHA-256 of one render's whole output: what the fixture holds per key. */
export const hashOutput = (email: RenderedEmail): string => sha(outputOf(email));

export async function renderProof(
  key: string,
  rows: Readonly<Record<string, ProofRow>> = {},
  village: EmailVillage = PROOF_VILLAGE,
  extra: Partial<Pick<RenderContext, "lang" | "translations" | "words">> = {},
): Promise<RenderedEmail> {
  const pool = standInPool(rows);
  return renderTemplate(key, proofValues(village), { getPool: () => pool, village, now: PROOF_NOW, ...extra });
}

export interface EnglishHashes {
  note: string;
  /** Per template key: the whole output, the footer alone, and the whole output for a village with no logo, seed or address. */
  templates: Record<string, { en: string; footer: string; bare: string }>;
  /** The footer's reason lines, by name, and which reason each key gets. */
  why: { lines: string; keyFor: string };
  /** The same renders through a village's own rows: an unedited adopted copy, an edited row, an adopted older default. */
  villageRows: Record<string, { case: "adopted-unedited" | "edited" | "adopted-older"; en: string }>;
}

/** The rows the village-row cases render from. Each is built from, or against, a real default. */
export function villageRowCases(): Array<{ key: string; label: "adopted-unedited" | "edited" | "adopted-older"; row: ProofRow }> {
  const confirm = proofDefault("gathering.confirm");
  const reminder = proofDefault("gathering.reminder_day");
  const welcome = proofDefault("member.welcome.day0");
  const resident = proofDefault("path.resident.welcome");
  return [
    { key: "gathering.confirm", label: "adopted-unedited", row: adoptedRow(confirm) },
    {
      key: "gathering.reminder_day",
      label: "edited",
      row: {
        version: 2,
        subject: "See you tomorrow at {{gathering.title}}",
        preheader: null,
        bodyMd: "Hi {{person.firstName}},\n\nSee you at {{gathering.title}} tomorrow, {{gathering.when}}.\n\n[See the gathering]({{gathering.url}})",
        platformVersion: reminder.version,
        editedBy: "user_placeholder",
      },
    },
    {
      key: "path.resident.welcome",
      label: "edited",
      row: {
        version: 3,
        subject: "Welcome to {{path.name}}, {{person.firstName}}",
        preheader: "A line of our own.",
        bodyMd: `${resident.bodyMd}\n\nOne line the village added itself.`,
        platformVersion: resident.version,
        editedBy: "user_placeholder",
      },
    },
    {
      key: "member.welcome.day0",
      label: "adopted-older",
      row: {
        version: 1,
        subject: "Welcome to {{village.name}}",
        preheader: null,
        bodyMd: "Hi {{person.firstName}},\n\nWelcome. We are glad you are here.\n\n[Take a first look]({{village.url}})",
        platformVersion: Math.max(1, welcome.version - 1),
        editedBy: null,
      },
    },
  ];
}

/** Render everything and reduce it to hashes. Pure of the clock and the network. */
export async function englishHashes(): Promise<EnglishHashes> {
  const templates: EnglishHashes["templates"] = {};
  for (const key of proofKeys()) {
    const full = await renderProof(key);
    const bare = await renderProof(key, {}, PROOF_VILLAGE_BARE);
    templates[key] = { en: sha(outputOf(full)), footer: sha(footerOf(full)), bare: sha(outputOf(bare)) };
  }
  const villageRows: EnglishHashes["villageRows"] = {};
  for (const c of villageRowCases()) {
    const email = await renderProof(c.key, { [c.key]: c.row });
    villageRows[c.key] = { case: c.label, en: sha(outputOf(email)) };
  }
  const reasons = Object.keys(WHY_YOU_GOT_THIS).sort();
  const keyFor = Object.fromEntries(proofKeys().map((k) => [k, whyKeyFor(k, kindForTemplate(k))]));
  return {
    note:
      "SHA-256 of the English output of every default email through the real render path, recorded before the email-words work changed anything (docs/I18N.md, Email words). A later pull request must reproduce every hash; a hash that moves is English that changed for a reader, and the pull request says why. Written by server/lib/comms/emailWordsProof.ts, read by emailWords.english.test.ts.",
    templates,
    why: {
      lines: sha(JSON.stringify(reasons.map((r) => [r, (WHY_YOU_GOT_THIS as Record<string, string>)[r]]))),
      keyFor: sha(JSON.stringify(keyFor)),
    },
    villageRows,
  };
}

/** Every name whose hash differs from the recorded one, or is missing from either side. */
export function hashDifferences(actual: EnglishHashes, recorded: EnglishHashes): string[] {
  const out: string[] = [];
  const keys = new Set([...Object.keys(actual.templates), ...Object.keys(recorded.templates)]);
  for (const k of Array.from(keys).sort()) {
    const a = actual.templates[k];
    const r = recorded.templates[k];
    if (!a || !r) out.push(`${k}: ${a ? "not in the fixture" : "no longer rendered"}`);
    else for (const part of ["en", "footer", "bare"] as const) if (a[part] !== r[part]) out.push(`${k}: ${part}`);
  }
  if (actual.why.lines !== recorded.why.lines) out.push("why: the reason lines");
  if (actual.why.keyFor !== recorded.why.keyFor) out.push("why: which reason each key gets");
  const rows = new Set([...Object.keys(actual.villageRows), ...Object.keys(recorded.villageRows)]);
  for (const k of Array.from(rows).sort()) {
    const a = actual.villageRows[k];
    const r = recorded.villageRows[k];
    if (!a || !r) out.push(`village row ${k}: ${a ? "not in the fixture" : "no longer rendered"}`);
    else if (a.en !== r.en) out.push(`village row ${k} (${a.case}): en`);
  }
  return out;
}

// ── The Spanish frame (the email-words work, PR 2) ──────────────────────────

/**
 * A test-only Spanish translation of a default: the English's own words behind a "[es]" marker, with every `{{field}}` kept. It
 * stands in for the platform's Spanish table (which is empty until a later part writes the defaults' Spanish), so the render has a
 * Spanish BODY to compose and the frame, `lang` and dates can be seen switching with it. Nothing here is ever sent.
 */
export function stubSpanish(key: string): TemplateTranslation {
  const en = proofDefault(key);
  return { subject: `[es] ${en.subject}`, preheader: en.preheader === null ? null : `[es] ${en.preheader}`, bodyMd: `[es] ${en.bodyMd}` };
}

/** The stub as a lookup for every default key (and the generic path steps). */
export const stubLookup: TranslationLookup = (key) => (proofKeys().includes(key) ? stubSpanish(key) : null);

/**
 * The proof values with the times in BOTH languages (`{ localized }`), the way the senders now write them: a fixed instant, seen
 * in the village's zone and in a reader's. The same values give the English hash fixture nothing (it uses plain strings); here they
 * show the dates following the ONE decided language.
 */
export function spanishProofValues(village: EmailVillage = PROOF_VILLAGE): MergeValues {
  const at = new Date("2026-10-04T16:00:00Z");
  const both = gatheringWhenBoth(at, "America/Costa_Rica", "America/New_York");
  const optionLinks = (locale: string) => ({
    links: [
      { label: gatheringWhen(at, "America/Costa_Rica", null, locale).when, href: `${village.url}/vote/1` },
      { label: weeklyLabel({ weekday: 2, startMinute: 18 * 60 }, locale), href: `${village.url}/vote/2` },
    ],
  });
  return {
    ...proofValues(village),
    "gathering.when": both.when,
    "gathering.whenLocal": both.whenLocal,
    "nextGathering.when": both.when,
    "poll.closesAt": both.when,
    "poll.leading": localizedValue(weeklyLabel({ weekday: 2, startMinute: 18 * 60 }, "en-US"), weeklyLabel({ weekday: 2, startMinute: 18 * 60 }, "es")),
    "poll.options": localizedValue(optionLinks("en-US"), optionLinks("es")),
  };
}

/** Render with the stub Spanish table and the both-language times. `lang` is the recipient's PREFERENCE; the render decides. */
export async function renderWithStub(
  key: string,
  rows: Readonly<Record<string, ProofRow>> = {},
  lang: "en" | "es" = "es",
  village: EmailVillage = PROOF_VILLAGE,
): Promise<RenderedEmail> {
  const pool = standInPool(rows);
  return renderTemplate(key, spanishProofValues(village), { getPool: () => pool, village, now: PROOF_NOW, lang, translations: stubLookup });
}

export interface SpanishFrameHashes {
  note: string;
  /** Per template key: the whole output of a Spanish render whose BODY is the stub Spanish, and its footer alone. */
  templates: Record<string, { es: string; footer: string }>;
  /** The Spanish frame table itself: label, `lang` and the twelve reason lines. */
  frame: string;
  /** The four village rows with the stub table in place: only the unedited adopted copy may switch; the rest are English. */
  villageRows: Record<string, { case: "adopted-unedited" | "edited" | "adopted-older"; out: string }>;
}

/** Render every default through the stub Spanish body and reduce each to hashes. */
export async function spanishFrameHashes(): Promise<SpanishFrameHashes> {
  const templates: SpanishFrameHashes["templates"] = {};
  for (const key of proofKeys()) {
    const email = await renderWithStub(key);
    templates[key] = { es: sha(outputOf(email)), footer: sha(footerOf(email)) };
  }
  const villageRows: SpanishFrameHashes["villageRows"] = {};
  for (const c of villageRowCases()) {
    villageRows[c.key] = { case: c.label, out: sha(outputOf(await renderWithStub(c.key, { [c.key]: c.row }))) };
  }
  return {
    note:
      "SHA-256 of what a Spanish-language recipient gets when the BODY is Spanish: the one case in which the frame is Spanish (the footer's link, its reason line, the document's lang, and the dates and clocks in merge fields), because the renderer decides one language per email and Spanish only when the body composed in Spanish. Reached ONLY through a test-only Spanish table (stubSpanish in server/lib/comms/emailWordsProof.ts: the English behind a [es] marker), since the platform's own table is empty until the defaults are translated; with no Spanish body, a Spanish reader's email is exactly the English fixture (emailWords.english.hashes.json, unchanged). Recorded in the email-words work, PR 2. Read by emailWords.spanishFrame.test.ts.",
    templates,
    frame: sha(JSON.stringify(FRAME_WORDS.es)),
    villageRows,
  };
}

/** Every name whose Spanish-frame hash differs from the recorded one. */
export function spanishFrameDifferences(actual: SpanishFrameHashes, recorded: SpanishFrameHashes): string[] {
  const out: string[] = [];
  const keys = new Set([...Object.keys(actual.templates), ...Object.keys(recorded.templates)]);
  for (const k of Array.from(keys).sort()) {
    const a = actual.templates[k];
    const r = recorded.templates[k];
    if (!a || !r) out.push(`${k}: ${a ? "not in the fixture" : "no longer rendered"}`);
    else for (const part of ["es", "footer"] as const) if (a[part] !== r[part]) out.push(`${k}: ${part}`);
  }
  if (actual.frame !== recorded.frame) out.push("the Spanish frame table");
  for (const k of Object.keys({ ...actual.villageRows, ...recorded.villageRows }).sort()) {
    if (actual.villageRows[k]?.out !== recorded.villageRows[k]?.out) out.push(`village row ${k}`);
  }
  return out;
}

// ── The platform's real Spanish (the email-words work, PR 3) ────────────────

/** The template keys that have platform Spanish today, sorted: the ones a Spanish reader gets in Spanish. */
export const translatedKeys = (): string[] => Object.keys(ES_TEMPLATES).sort();

/** The keys with no platform Spanish yet. */
export const untranslatedKeys = (): string[] => proofKeys().filter((k) => !Object.prototype.hasOwnProperty.call(ES_TEMPLATES, k));

/** Render for a Spanish reader through the platform's OWN table (no stub), with the times in both languages. */
export async function renderSpanish(
  key: string,
  rows: Readonly<Record<string, ProofRow>> = {},
  village: EmailVillage = PROOF_VILLAGE,
  lang: "en" | "es" = "es",
): Promise<RenderedEmail> {
  const pool = standInPool(rows);
  return renderTemplate(key, spanishProofValues(village), { getPool: () => pool, village, now: PROOF_NOW, lang });
}

export interface SpanishWordsHashes {
  note: string;
  /** Per translated template: the Spanish words themselves, and what a Spanish reader gets (the whole output, and the footer alone). */
  templates: Record<string, { words: string; es: string; footer: string }>;
}

/** What a Spanish reader gets from every template that has platform Spanish. Grows by a group in each part of the work; earlier entries never move. */
export async function spanishWordsHashes(): Promise<SpanishWordsHashes> {
  const templates: SpanishWordsHashes["templates"] = {};
  for (const key of translatedKeys()) {
    const email = await renderSpanish(key);
    templates[key] = { words: sha(JSON.stringify(ES_TEMPLATES[key])), es: sha(outputOf(email)), footer: sha(footerOf(email)) };
  }
  return {
    note:
      "SHA-256 of the platform's Spanish words for each translated default email, and of what a Spanish-language reader gets from it through the real render path (the whole output with times in both languages resolved to Spanish, and the footer alone). One entry per translated template; each part of the email-words work adds its group and never moves an earlier entry (a pull request that changes a Spanish word says which and why). The English a reader gets is emailWords.english.hashes.json, unchanged. Written by server/lib/comms/emailWordsProof.ts, read by emailWords.spanishWords.test.ts. Every Spanish word is needs-native-review.",
    templates,
  };
}

/** Every name whose Spanish hash differs from the recorded one, or is missing from either side. */
export function spanishWordsDifferences(actual: SpanishWordsHashes, recorded: SpanishWordsHashes): string[] {
  const out: string[] = [];
  const keys = new Set([...Object.keys(actual.templates), ...Object.keys(recorded.templates)]);
  for (const k of Array.from(keys).sort()) {
    const a = actual.templates[k];
    const r = recorded.templates[k];
    if (!a || !r) out.push(`${k}: ${a ? "not in the fixture" : "no longer translated"}`);
    else for (const part of ["words", "es", "footer"] as const) if (a[part] !== r[part]) out.push(`${k}: ${part}`);
  }
  return out;
}
