/**
 * THE VILLAGE'S WORDS ON THE ROLES JOURNEY, IN THE READER'S LANGUAGE (Rye, 10 Dec 2026: "go with all suggestions").
 *
 * The roles walk in Spanish on 9 Dec 2026 found village settings with no translation address, so a Spanish reader
 * read them in English on every card and through the application:
 *
 *   - the pay shape every card shows: its share names (`org.pay_shape`), the at-risk line and the note under it;
 *   - the application's ways to get to know us and the note beside them, the first cycle, the first conversations,
 *     and the note under its title while the application changes;
 *   - the season goals the application's value step tags each item with.
 *
 * The first two are now words of the "role-cards" document (shared/villageDocTranslation.ts), whose row is open, so
 * this file adding a word to `roleJourneyWordsDoc` is what gives it an address. The season goals already had one
 * (the "season" document, `<seasonId>.goals.<n>`); the form now lays it.
 *
 * WORDS ARE MATCHED BY THEIR ENGLISH, never by place. Each route reads its setting its own way (the card collapses
 * spaces, the application trims), so a translation is found by the English it was written against, spaces folded,
 * and a word with none stays English. What the applicant sends stays English too: a ticked way is matched against
 * the village's English list (shared/openProposals.ts), so the reader's words travel beside it (`knowUsWords`).
 */
import type { Pool } from "mysql2/promise";
import { FOUNDING_KEYS, linesOf, payShapeOf, PAY_SHAPE_KEYS, UPDATED_NOTE_KEY, type FoundingSetup } from "../../shared/foundingApplication";
import { GAME_CONFIG } from "../../shared/gameConfig";
import { KNOW_US_MAX, KNOW_US_TEXT_MAX } from "../../shared/openProposals";
import { roleCardWordsDoc, type RoleCardWordsDoc } from "../../shared/roleCardShared";
import { readVillagePayShape, type VillagePay } from "../../shared/roleCardSections";
import { villageDocEnglishAt } from "../../shared/villageDocTranslation";
import { readConfigDocument } from "../repos/appConfigDocs";
import { villageDocTranslation } from "./contentTranslationRead";
import { roleCardWordsInLanguage } from "./roleWords";
import { normalizeSeasonConfig } from "./seasonCalendar";

/** Every word the cards and the application share: the card's own, the village's pay shape, and the application's. */
export interface RoleJourneyWordsDoc extends RoleCardWordsDoc {
  /** The pay shape's share names, in order ("Cash", "Equity"): never a percent. */
  payShares: string[];
  payAtRisk: string;
  payNote: string;
  knowUs: string[];
  knowUsNote: string;
  firstCycle: string;
  firstConversations: string[];
  /** The note under the application's title while it changes. */
  applicationNote: string;
}

/** The "role-cards" document from the village's settings, read through `get` (a setting's current value). */
export function roleJourneyWordsDoc(get: (key: string) => string): RoleJourneyWordsDoc {
  const shape = get(PAY_SHAPE_KEYS.shape);
  const shares = readVillagePayShape(shape);
  return {
    ...roleCardWordsDoc(get),
    payShares: (shares.length ? shares : payShapeOf(shape)).map((s) => s.label),
    payAtRisk: get(PAY_SHAPE_KEYS.atRisk).trim(),
    payNote: get(PAY_SHAPE_KEYS.note).trim(),
    // Every way the village wrote, before the tours pause hides some: a paused way keeps its translation for its return.
    knowUs: linesOf(get(FOUNDING_KEYS.knowUs), KNOW_US_MAX, KNOW_US_TEXT_MAX),
    knowUsNote: get(FOUNDING_KEYS.knowUsNote).trim(),
    firstCycle: get(FOUNDING_KEYS.firstCycle).trim(),
    firstConversations: linesOf(get(FOUNDING_KEYS.firstConversations)),
    applicationNote: get(UPDATED_NOTE_KEY).trim(),
  };
}

const fold = (t: string): string => t.replace(/\s+/g, " ").trim();

/** The reader's words by the English they translate: each word and line of `en` that `mine` says differently. */
export function wordsByEnglish(en: object, mine: object): Map<string, string> {
  const out = new Map<string, string>();
  const a = en as Record<string, unknown>;
  const b = mine as Record<string, unknown>;
  const put = (x: unknown, y: unknown) => {
    if (typeof x === "string" && typeof y === "string" && fold(x) && y.trim() && y !== x) out.set(fold(x), y);
  };
  for (const k of Object.keys(a)) {
    const x = a[k];
    const y = b[k];
    if (Array.isArray(x) && Array.isArray(y)) x.forEach((line, i) => put(line, y[i]));
    else put(x, y);
  }
  return out;
}

/** `text` in the reader's words, where a person translated the English it carries; otherwise as it is. */
export function inWords(said: ReadonlyMap<string, string>, text: string): string {
  return (text && said.get(fold(text))) || text;
}

/** The village's pay block with its share names, at-risk line and note in the reader's words. Percents never change. */
export function villagePayIn(pay: VillagePay, said: ReadonlyMap<string, string>): VillagePay {
  if (!said.size) return pay;
  return { ...pay, shape: pay.shape.map((s) => ({ ...s, label: inWords(said, s.label) })), atRisk: inWords(said, pay.atRisk), note: inWords(said, pay.note) };
}

/**
 * The application's village words in the reader's words. The ways to get to know us stay English, because a ticked
 * way is sent and matched by its English; `knowUsWords` carries what the reader reads, way by way.
 */
export function foundingSetupIn(setup: FoundingSetup, said: ReadonlyMap<string, string>): FoundingSetup {
  if (!said.size) return setup;
  const knowUsWords = setup.knowUs.map((w) => inWords(said, w));
  return {
    ...setup,
    ...(knowUsWords.some((w, i) => w !== setup.knowUs[i]) ? { knowUsWords } : {}),
    knowUsNote: inWords(said, setup.knowUsNote),
    shares: setup.shares.map((s) => ({ ...s, label: inWords(said, s.label) })),
    atRisk: inWords(said, setup.atRisk),
    footer: inWords(said, setup.footer),
    firstCycle: inWords(said, setup.firstCycle),
    firstConversations: setup.firstConversations.map((c) => inWords(said, c)),
    updatedNote: inWords(said, setup.updatedNote),
  };
}

/** The "role-cards" words a person translated into `locale`, by their English. Empty for English or none. */
export async function journeyWordsFor(pool: Pool, get: (key: string) => string, locale: string | null): Promise<Map<string, string>> {
  if (!locale) return new Map();
  const en = roleJourneyWordsDoc(get);
  return wordsByEnglish(en, await roleCardWordsInLanguage(pool, en, locale));
}

/** The season document as the "season" translation addresses it (the same read as the translation routes). */
export async function seasonDoc(pool: Pool): Promise<{ seasons: unknown[] }> {
  return { seasons: normalizeSeasonConfig((await readConfigDocument(pool, "season")) ?? GAME_CONFIG.season).seasons };
}

/** The season goals a person translated into `locale`, by their English. Empty for English, none, or a failed read. */
export async function seasonGoalWordsFor(pool: Pool, locale: string | null): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!locale) return out;
  const doc = await seasonDoc(pool).catch(() => null);
  const t = doc ? await villageDocTranslation(pool, "season", doc, locale).catch(() => null) : null;
  for (const [field, text] of Object.entries(t?.fields ?? {})) {
    if (!/^[^.]+\.goals\.\d+$/.test(field) || t?.machine.includes(field)) continue;
    const english = villageDocEnglishAt("season", doc, field);
    if (english) out.set(fold(english), text);
  }
  return out;
}
