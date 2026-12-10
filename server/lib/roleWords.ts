/**
 * THE ROLES A READER IS SHOWN, IN THEIR LANGUAGE (Nikita's review of the Spanish roles pages, 9 Dec 2026).
 *
 * The full card always laid its translation over itself (`GET /api/org/role-card/:id`,
 * server/lib/contentTranslationRead.ts), but the roles list reads `/api/org`, which translated only the circles
 * (server/lib/circleWords.ts). So a Spanish reader saw every role's name, aim, commitment and card parameters
 * in English on /roles while the opened card below said them in Spanish. This lays the same translations over
 * the seats `/api/org` ALREADY chose to show, by the rules circleWords.ts keeps:
 *
 *   - only translations a person accepted (status "approved"); a list cannot mark a machine's words;
 *   - only where the English it was written against is the English this seat carries, field by field and line
 *     by line, so a changed line reads its new English until somebody translates it;
 *   - only onto fields the seat already carries, so it can never add a word the viewer's tier was not sent.
 *
 * The words every card shares (the Nationality row, the first review, the shared lines) are the village's
 * "role-cards" document (shared/villageDocTranslation.ts), laid the same way. The names a card gives other things
 * by (the role that holds a conversation, the circle that consents a paid role) read that role's or circle's
 * accepted name, where the name given is the one it was translated from.
 */
import type { Pool } from "mysql2/promise";
import { translationTarget } from "../../shared/contentTranslation";
import { roleCardWordsDoc, type RoleCardWordsDoc } from "../../shared/roleCardShared";
import { RESERVED_ROLE_SLUGS, slugOfName } from "../../shared/roleSlug";
import { overlayVillageDoc, villageDocEnglishAt } from "../../shared/villageDocTranslation";
import { sourceHash, translationsFor } from "../repos/contentTranslations";
import { circlesInLanguage } from "./circleWords";
import { noSharedCache, placeRoleWords, readerLocale, roleFieldAt } from "./contentTranslationRead";
import { stringVar } from "./variables";

/** The two card settings that name a role and a circle by id (server/lib/roleCardProjection.ts `cardWordsFrom`). */
const FIRST_CONVERSATION_ROLE_VARIABLE = "org.first_conversation_role";
const PAID_CONSENT_CIRCLE_VARIABLE = "org.paid_consent_circle";

type Reader = Parameters<typeof readerLocale>[0];
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const idOf = (s: object): string => String((s as Obj).id);

/**
 * The shared card words as the "role-cards" document is addressed: a list of one row, "shared" (shared/villageDocTranslation.ts).
 * The row is open, so every word in `doc` is an address: the card's words, and the pay and application words
 * server/lib/journeyWords.ts adds to them.
 */
export function roleCardWordsVillageDoc<D extends RoleCardWordsDoc>(doc: D): { cards: Array<D & { id: string }> } {
  return { cards: [{ id: "shared", ...doc }] };
}

/** The village's shared card words in `locale`: each accepted, current translation laid over its line. */
export async function roleCardWordsInLanguage<D extends RoleCardWordsDoc>(pool: Pool, doc: D, locale: string | null): Promise<D> {
  if (!locale) return doc;
  const rows = await translationsFor(pool, "village_doc", ["role-cards"], locale).catch(() => []);
  const served = roleCardWordsVillageDoc(doc);
  const fields: Record<string, string> = {};
  for (const row of rows) {
    if (row.status !== "approved" || !translationTarget(row.kind, row.refKey, row.field).ok) continue;
    const english = villageDocEnglishAt("role-cards", served, row.field);
    if (english === null || sourceHash(english) !== row.sourceHash) continue;
    fields[row.field] = row.text;
  }
  if (!Object.keys(fields).length) return doc;
  const { id: _id, ...words } = overlayVillageDoc("role-cards", served, fields).cards[0];
  return words as unknown as D;
}

/** The village settings the card names things by, for the reader's own: shared words, and two ids (shared/roleCardShared.ts). */
export interface CardWordsSettings {
  /** The words every card shares, in English. */
  words: RoleCardWordsDoc;
  /** `org.first_conversation_role`: the role whose name the card gives as "first conversation with". */
  firstConversationRole: string;
  /** `org.paid_consent_circle`: the circle whose name a paid card gives as consenting. */
  paidConsentCircle: string;
}

/**
 * `seats` (as `/api/org` projects them) with each accepted, current translation laid over the words each one
 * carries: its own fields, its card's parameters and pay note, the shared Nationality and first-review lines, and
 * the names the card gives other things by (the role that holds each conversation and the first one, the circle
 * that consents a paid role). Pure apart from the reads.
 */
export async function seatsInLanguage<S extends object>(pool: Pool, seats: S[], locale: string | null, settings?: CardWordsSettings): Promise<S[]> {
  if (!locale || !seats.length) return seats;
  const firstRole = settings?.firstConversationRole.trim() ?? "";
  const consentCircle = settings?.paidConsentCircle.trim() ?? "";
  const ids = Array.from(new Set([...seats.map(idOf), ...(firstRole ? [firstRole] : [])]));
  const [rows, circleRows, words] = await Promise.all([
    translationsFor(pool, "role_card", ids, locale).catch(() => []),
    consentCircle ? translationsFor(pool, "village_doc", ["circles"], locale).catch(() => []) : Promise.resolve([]),
    settings ? roleCardWordsInLanguage(pool, settings.words, locale) : Promise.resolve(null),
  ]);
  const accepted = rows.filter((r) => r.status === "approved");
  const byRole = new Map<string, typeof accepted>();
  for (const row of accepted) byRole.set(row.refKey, [...(byRole.get(row.refKey) ?? []), row]);
  // A name another card gives: translated only where the name it gives is the one the translation was made from.
  const nameRow = new Map(accepted.filter((r) => r.field === "name").map((r) => [r.refKey, r]));
  const roleNameIn = (id: unknown, english: unknown): string | null => {
    const row = typeof id === "string" ? nameRow.get(id) : undefined;
    return row && typeof english === "string" && english.trim() && sourceHash(english) === row.sourceHash ? row.text : null;
  };
  const circleRow = circleRows.find((r) => r.status === "approved" && r.field === `${consentCircle}.name`);
  const circleNameIn = (english: unknown): string | null =>
    circleRow && typeof english === "string" && english.trim() && sourceHash(english) === circleRow.sourceHash ? circleRow.text : null;
  const shared = settings?.words;

  return seats.map((seat) => {
    const own = byRole.get(idOf(seat)) ?? [];
    const card = obj((seat as Obj).card);
    const top: Record<string, string | string[]> = {};
    const inCard: Record<string, string | string[]> = {};
    for (const row of own) {
      if (!translationTarget(row.kind, row.refKey, row.field).ok) continue;
      const at = roleFieldAt(row.field);
      if (!at) continue;
      if (!at.inCard) {
        if (at.key in seat) placeRoleWords(top, at, (seat as Obj)[at.key], row);
        continue;
      }
      if (!card) continue;
      // The pay note sits on the public pay group, which only a listed open role's card carries.
      if (at.key === "payNote") placeRoleWords(inCard, at, obj(card.publicPay)?.note, row);
      else if (at.key in card) placeRoleWords(inCard, at, card[at.key], row);
    }
    // A role's address stays the one its English name gives (shared/roleSlug.ts), so `/roles/local-bookkeeper` still
    // finds the role for a Spanish reader and a link copied in one language opens in the other.
    if (typeof top.name === "string" && !(seat as Obj).slug) {
      const english = slugOfName(String((seat as Obj).name ?? ""));
      if (english && !RESERVED_ROLE_SLUGS.has(english)) top.slug = english;
    }
    let nextCard: Obj | null = card;
    if (card) {
      const { payNote, ...lists } = inCard;
      const pay = obj(card.publicPay);
      const change: Obj = { ...lists };
      if (typeof payNote === "string" && pay) change.publicPay = { ...pay, note: payNote };
      // The village's shared lines, only where this card carries the English they translate.
      if (words && shared && card.nationality === shared.nationality && words.nationality !== shared.nationality) change.nationality = words.nationality;
      if (words && shared && card.firstReview === shared.firstReview && words.firstReview !== shared.firstReview) change.firstReview = words.firstReview;
      const first = roleNameIn(firstRole, card.firstConversation);
      if (first) change.firstConversation = first;
      const circle = circleNameIn(card.consentCircle);
      if (circle) change.consentCircle = circle;
      if (Array.isArray(card.conversations)) {
        let renamed = false;
        const steps = (card.conversations as unknown[]).map((step) => {
          const st = obj(step);
          const name = st ? roleNameIn(st.roleId, st.roleName) : null;
          if (!st || !name) return step;
          renamed = true;
          return { ...st, roleName: name };
        });
        if (renamed) change.conversations = steps;
      }
      if (Object.keys(change).length) nextCard = { ...card, ...change };
    }
    return Object.keys(top).length || nextCard !== card ? ({ ...seat, ...top, ...(nextCard ? { card: nextCard } : {}) } as S) : seat;
  });
}

/**
 * The application form's roles (`offered` in server/routes/openProposals.ts) in `locale`: each role's accepted words,
 * and its circle's name. Only what the form shows changes; ids, and so what an application names, stay as they are.
 */
export async function offeredInLanguage<R extends { id: string; circle?: string; circleId?: string }>(pool: Pool, roles: R[], locale: string | null): Promise<R[]> {
  if (!locale || !roles.length) return roles;
  const circleIds = Array.from(new Set(roles.map((r) => r.circleId).filter((c): c is string => typeof c === "string" && !!c)));
  const [seats, circles] = await Promise.all([
    seatsInLanguage(pool, roles, locale),
    circlesInLanguage(pool, circleIds.map((id) => ({ id, name: roles.find((r) => r.circleId === id)?.circle ?? "" })), locale),
  ]);
  const circleName = new Map(circles.map((c) => [c.id, c.name]));
  return seats.map((r) => {
    const name = r.circleId ? circleName.get(r.circleId) : undefined;
    return name && name !== r.circle ? { ...r, circle: name } : r;
  });
}

/** For a route: the reader's language from the request, and a response no shared cache keeps across languages. */
export async function seatsForReader<S extends object>(pool: Pool, req: Reader, res: { set: (k: string, v: string) => unknown }, seats: S[]): Promise<S[]> {
  const locale = readerLocale(req);
  if (!locale) return seats;
  noSharedCache(res);
  return seatsInLanguage(pool, seats, locale, {
    words: roleCardWordsDoc((k) => stringVar(k)),
    firstConversationRole: stringVar(FIRST_CONVERSATION_ROLE_VARIABLE),
    paidConsentCircle: stringVar(PAID_CONSENT_CIRCLE_VARIABLE),
  });
}

/** Each role's name in `locale`, where a person accepted a translation of the name it has now. */
export async function roleNamesInLanguage(pool: Pool, roles: ReadonlyArray<{ id: string; name: string }>, locale: string | null): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!locale || !roles.length) return out;
  const rows = await translationsFor(pool, "role_card", roles.map((r) => r.id), locale).catch(() => []);
  const english = new Map(roles.map((r) => [r.id, r.name]));
  for (const row of rows) {
    if (row.field !== "name" || row.status !== "approved") continue;
    const name = english.get(row.refKey);
    if (typeof name === "string" && name.trim() && sourceHash(name) === row.sourceHash) out.set(row.refKey, row.text);
  }
  return out;
}

/**
 * ROLE NAMES AS AN APPLICANT'S LETTER SAYS THEM (rehearsal village, finding 5, 10 Dec 2026). Every letter to an
 * applicant names roles by the English `org_roles.name`, so a Spanish letter read "aceptó su propuesta... Chef & Cafe
 * Lead" and named its interviewer "Human Operations & Onboarding Lead Steward" where the approved name is "Custodio
 * Líder de Operaciones Humanas e Incorporación". This reads each role's English name and lays the accepted name in
 * `lang` over it, by the same rule `/api/org` uses (`roleNamesInLanguage`): approved, and written against the name the
 * role carries now. English, or a role nobody translated, keeps its English name. An id with no role is left out.
 */
export async function roleNamesForLetter(pool: Pool, ids: readonly string[], lang: string | null): Promise<Map<string, string>> {
  const wanted = Array.from(new Set(ids.map((id) => String(id ?? "").trim()).filter(Boolean)));
  if (!wanted.length) return new Map();
  const [rows] = await pool.query("SELECT id, name FROM org_roles WHERE id IN (?)", [wanted]);
  const english = (rows as Array<{ id: unknown; name: unknown }>).map((r) => ({ id: String(r.id), name: String(r.name ?? r.id) }));
  const out = new Map(english.map((r) => [r.id, r.name]));
  if (!lang || lang === "en") return out;
  (await roleNamesInLanguage(pool, english, lang)).forEach((name, id) => out.set(id, name));
  return out;
}

/** The names of an application's roles in `lang`, in the application's order, for "your application to hold ...". */
export async function applicationRoleNames(pool: Pool, roleIds: readonly string[], lang: string | null): Promise<string[]> {
  const names = await roleNamesForLetter(pool, roleIds, lang);
  return roleIds.map((id) => names.get(id) ?? "").filter(Boolean);
}

/**
 * A letter's conversations with each holding role named in `lang`. A translated role takes its accepted name as its
 * label too: the short labels (`org.role_short_labels`) are written in English only, so "Human Ops" would undo it.
 */
export async function conversationsForLetter<C extends { roleId: string; role: string; label: string }>(pool: Pool, list: readonly C[], lang: string | null): Promise<C[]> {
  if (!lang || lang === "en" || !list.length) return [...list];
  const names = await roleNamesForLetter(pool, list.map((c) => c.roleId), lang);
  return list.map((c) => {
    const name = names.get(c.roleId);
    return name && name !== c.role ? { ...c, role: name, label: name } : c;
  });
}
