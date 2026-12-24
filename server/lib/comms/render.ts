/**
 * RENDERING: a template key, a person's values and the village, made into the
 * subject, preheader, HTML and plain text the post office sends (the comms
 * build spec 5.5).
 *
 * PREVIEW EQUALS SEND. The Words screen's preview calls `renderTemplate`, and
 * so does every lane that sends a templated email, with the same three
 * inputs. Nothing about a render depends on who asked or when, beyond what
 * those inputs carry (the one clock it reads is the signing time of a reader's
 * preferences link, which `ctx.now` pins), so the same inputs give the same
 * email byte for byte: what a founder approves is what goes.
 *
 * WHAT A RENDER READS. The words (the village's live row, else the platform's),
 * and nothing else from the database: the village itself arrives in the
 * context, read once by `loadEmailVillage` for a whole batch of sends, so a
 * letter to five hundred people reads the brand once and not five hundred
 * times.
 *
 * WHERE THE VALUES COME FROM, lowest first:
 *   1. facts the template's key implies: a path email knows its path's name
 *      and page from the path list in `shared/gameConfig.ts`;
 *   2. what the caller passes;
 *   3. the village's own name, site and postal address, which nothing can
 *      override (`composeEmail` puts them last).
 * The reader's preferences link is signed here from their contact id when the
 * caller has one and did not pass a link of its own.
 */
import type { Pool } from "mysql2/promise";
import { composeEmail, type EmailVillage } from "../../../shared/comms/letterHtml";
import type { EmailKind } from "../../../shared/comms/kinds";
import { kindForTemplate, resolveLocalized, type MergeValue, type MergeValues } from "../../../shared/comms/mergeFields";
import { GAME_CONFIG } from "../../../shared/gameConfig";
import { readConfigDocument } from "../../repos/appConfigDocs";
import { villagePaths } from "../villagePaths";
import { tokenDef } from "../ledger";
import type { MailLanguage } from "../../../shared/mailLanguage";
import { recipientLanguages, type RecipientLanguages } from "./recipientLanguage";
import { signLink } from "./links";
import { readLiveWords, type TemplateWords } from "./templates";
import { decideWords, type TranslationLookup } from "./translatedWords";

export type { EmailVillage } from "../../../shared/comms/letterHtml";

/** The recognition token's slug: `HEARTS` in server/lib/economy.ts, which is too wide an import for a renderer. */
const RECOGNITION_SLUG = "gratitude";

/** How long a preferences link in an email stays good: a year, because mail is read late. */
export const PREFERENCES_LINK_DAYS = 365;

export interface RenderContext {
  getPool(): Pool;
  /** The village, from `loadEmailVillage`. */
  village: EmailVillage;
  /** Words to render in place of the stored ones: the Words editor's unsaved draft. */
  words?: { subject: string; preheader: string | null; bodyMd: string } | null;
  /** The kind the email is posted as. Defaults to the template's own (`kindForTemplate`). */
  kind?: EmailKind;
  /** The reader's contact, for their own signed preferences link. */
  contactId?: string | null;
  /** Epoch milliseconds the preferences link is signed at. Tests pin it. */
  now?: number;
  /** The come-and-play block as an optional footer (`comeAndPlayFor` in server/lib/comms/villageLetter.ts). */
  comeAndPlay?: { html: string; text: string } | null;
  /**
   * The recipient's language (`recipientLanguages` in server/lib/comms/recipientLanguage.ts). Absent means English.
   *
   * It is the recipient's PREFERENCE, not the email's language. `decideWords` (server/lib/comms/translatedWords.ts) makes the one
   * decision per render: the email is Spanish only when the words composed are the platform's Spanish translation of this template
   * (an unedited default that has Spanish words); then the body, the frame (the footer's link, its reason line, the document's
   * `lang`, shared/comms/frameWords.ts) and every date and clock in a merge field are Spanish together. Otherwise the whole
   * email is English, a Spanish-preference reader included, so no email is ever half translated. No translation of the words
   * exists yet, so today every email is English.
   */
  lang?: MailLanguage;
  /**
   * A reader of recipients' languages for the batch this email belongs to. When `lang` is absent and the context carries a
   * `contactId`, the recipient's language is read once through it. A caller that cannot know the recipient passes neither and the
   * email is English, as it always was. A reader that fails answers English.
   */
  languages?: RecipientLanguages;
  /** Where a translation is looked up. The platform's own table by default; a test hands its own. */
  translations?: TranslationLookup;
}

export interface RenderedEmail {
  templateKey: string;
  subject: string;
  preheader: string;
  html: string;
  text: string;
  /** The version rendered, for `comms_messages.template_version`. Null for a draft. */
  version: number | null;
  source: TemplateWords["source"];
  kind: EmailKind;
  /**
   * The language this email was COMPOSED in: the one decision `decideWords` made (never the recipient's preference). A
   * calendar file or any other part that carries words of its own and is written after the render reads it, so it can never be in one
   * language beside a body in the other.
   */
  lang: MailLanguage;
  /** Fields with no value that rendered their fallback. */
  missing: string[];
  /** Optional fields with no value, whose lines were left out. */
  omitted: string[];
  /** Tokens naming no field. */
  unknown: string[];
}

const nonBlank = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** A site origin with no trailing slash. */
const bareOrigin = (origin: string): string => String(origin ?? "").trim().replace(/\/+$/, "");

/**
 * The reader's own preferences page, signed for their contact. The payload is
 * the contact id alone (`c`), the same key the post office's unsubscribe link
 * uses, and never an address.
 */
export function preferencesLink(origin: string, contactId: string, now?: number): string {
  const token = signLink("preferences", { c: contactId }, PREFERENCES_LINK_DAYS, now === undefined ? {} : { now });
  return `${bareOrigin(origin)}/email/preferences?t=${encodeURIComponent(token)}`;
}

/**
 * The path a template key belongs to, named the way this village names it
 * (Admin, Paths & Stages, server/lib/villagePaths.ts): the same words the
 * join form shows, read from the same cache.
 */
function pathOf(templateKey: string): { id: string; label: string; route: string } | null {
  const m = String(templateKey ?? "").match(/^path\.([a-z0-9-]+)\./);
  if (!m) return null;
  const path = villagePaths().find((p) => p.id === m[1]);
  return path ? { id: path.id, label: path.label, route: path.route } : { id: m[1], label: "", route: "" };
}

/** Facts a template's key implies: a path email knows its path's name and page. */
export function derivedValues(templateKey: string, villageUrl: string): MergeValues {
  const path = pathOf(templateKey);
  if (!path) return {};
  const site = bareOrigin(villageUrl);
  return {
    ...(path.label ? { "path.name": path.label } : {}),
    ...(path.route && site ? { "path.pageUrl": `${site}${path.route}` } : {}),
  };
}

/**
 * An address an email may load the logo from: https anywhere, or http only on
 * the village's own host (a development site). A path such as
 * `/api/uploads/brand-....webp` is made absolute against the village's site.
 */
function absoluteLogo(raw: string, site: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = site ? new URL(s, site) : new URL(s);
    if (u.protocol === "https:") return u.toString();
    if (u.protocol === "http:" && site && new URL(site).host === u.host) return u.toString();
    return null;
  } catch {
    return null;
  }
}

/**
 * The village as its emails show it, read fresh from the database: the brand
 * overlay for its name, logo and colours, and the comms settings document for
 * its postal address (5.18). A blank name inherits the platform's, the same
 * rule the site's merged config follows.
 *
 * The recognition token's name follows the merged config's rule too: the
 * token registry's name (Admin, Tokens), else the brand document's older
 * currency name, else the platform's.
 *
 * Read once per batch of sends and pass the answer in each render's context.
 * A read that fails answers the platform defaults rather than throwing, so a
 * hiccup costs an email its colours, never the email.
 */
export async function loadEmailVillage(pool: Pool, origin: string): Promise<EmailVillage> {
  const read = async (key: string): Promise<Record<string, any> | null> => {
    try {
      return await readConfigDocument<Record<string, any>>(pool, key);
    } catch (err) {
      console.error(`[comms] could not read the ${key} document for an email; using the defaults`, err);
      return null;
    }
  };
  const [brand, settings] = await Promise.all([read("brand"), read("comms-settings")]);
  const site = bareOrigin(origin);
  return {
    name: nonBlank(brand?.project?.name) || GAME_CONFIG.project.name,
    url: site,
    logoUrl: absoluteLogo(nonBlank(brand?.images?.logo) || GAME_CONFIG.images.logo, site),
    seed: nonBlank(brand?.theme?.seed) || null,
    character: nonBlank(brand?.theme?.character) || null,
    // Only a village that chose the dark scheme or its own colours carries the
    // rest of its look into letters (the key is absent otherwise), so every
    // other village's letters, and this object, are unchanged.
    ...(brand?.theme?.mode === "dark" || (brand?.theme?.overrides && Object.keys(brand.theme.overrides).length)
      ? { scheme: { accent: nonBlank(brand?.theme?.accent) || null, mode: nonBlank(brand?.theme?.mode) || null, overrides: brand?.theme?.overrides ?? null } }
      : {}),
    postalAddress: nonBlank(settings?.postalAddress),
    tokenName: nonBlank(tokenDef(RECOGNITION_SLUG)?.name) || nonBlank(brand?.currency?.name) || GAME_CONFIG.currency.name,
    // The village's own words for letters (gap G6), only when it set any.
    ...(() => {
      const words = {
        member: nonBlank(brand?.project?.memberName),
        catalyst: nonBlank(brand?.project?.catalystName),
        role: nonBlank(brand?.project?.roleName),
        commitment: nonBlank(brand?.project?.commitmentName),
      };
      const set = Object.fromEntries(Object.entries(words).filter(([, v]) => v));
      return Object.keys(set).length ? { words: set } : {};
    })(),
  };
}

/** The language a render is in: the context's own, else the recipient's when the batch can read it, else English. Never throws. */
async function languageOf(ctx: RenderContext): Promise<MailLanguage | undefined> {
  if (ctx.lang) return ctx.lang;
  if (!ctx.languages || !ctx.contactId) return undefined;
  try {
    return await ctx.languages.of({ contactId: ctx.contactId });
  } catch (err) {
    console.warn("[comms] a recipient's language could not be read; English is used", err);
    return undefined;
  }
}

/** A link to one of the pages an email opens: the one-click answer, the preferences page, the unsubscribe page. */
const PAGE_LINK = /\/email\/(?:a|preferences|unsubscribe)\?t=/;

/** The same address with the language of the letter it is in, nothing else: `lang=es`. A link that already names one is left as it is. */
const spoken = (href: string): string => (PAGE_LINK.test(href) && !/[?&]lang=/.test(href) ? `${href}&lang=es` : href);

/**
 * A SPANISH LETTER'S PAGE LINKS NAME THE LETTER'S LANGUAGE, so the page they open speaks it for that visit (client/src/i18n/LocaleProvider.tsx:
 * used only when the browser holds no saved choice, never remembered, and only if the village offers the language). The parameter is the language
 * and nothing else: no token, address or name. An English letter's links are exactly what they were. Decided here, after the render has decided
 * the one language of the email, so no sender has to know it.
 */
export function withPageLanguage(values: MergeValues, lang: MailLanguage): MergeValues {
  if (lang !== "es") return values;
  const out: MergeValues = {};
  for (const [key, value] of Object.entries(values)) {
    const v: MergeValue = value;
    if (typeof v === "string") out[key] = spoken(v);
    else if (v && typeof v === "object" && "links" in v) out[key] = { links: v.links.map((l) => ({ ...l, href: spoken(l.href) })) };
    else out[key] = v;
  }
  return out;
}

/**
 * One email from a template: the village's live words for `templateKey` (or
 * the platform's, or `ctx.words` when the editor is previewing a draft), with
 * `vars` put in.
 *
 * Throws when the key has no words anywhere, because that is a caller's bug: a
 * journey that names a template nobody wrote must fail loudly, never send a
 * blank email.
 */
export async function renderTemplate(templateKey: string, vars: MergeValues, ctx: RenderContext): Promise<RenderedEmail> {
  const stored = ctx.words ? null : await readLiveWords(ctx.getPool(), templateKey);
  const english = ctx.words ?? stored;
  if (!english) throw new Error(`[comms] there are no words for the template "${templateKey}"`);
  // THE ONE DECISION: the words and the language of this whole email. Nothing below decides a language again.
  const decided = decideWords({ templateKey, lang: await languageOf(ctx), live: stored, english, ...(ctx.translations ? { lookup: ctx.translations } : {}) });
  const words = decided.words;
  const kind = ctx.kind ?? kindForTemplate(templateKey);
  const values: MergeValues = { ...derivedValues(templateKey, ctx.village.url), ...vars };
  if (!values["links.preferences"] && ctx.contactId && ctx.village.url) {
    values["links.preferences"] = preferencesLink(ctx.village.url, ctx.contactId, ctx.now);
  }
  const email = composeEmail({
    words: { subject: words.subject, preheader: words.preheader, bodyMd: words.bodyMd },
    values: withPageLanguage(resolveLocalized(values, decided.lang), decided.lang),
    village: ctx.village,
    kind,
    templateKey,
    comeAndPlay: ctx.comeAndPlay ?? null,
    lang: decided.lang,
  });
  return {
    templateKey,
    ...email,
    version: stored ? stored.version : null,
    source: stored ? stored.source : "draft",
    kind,
    lang: decided.lang,
  };
}

/**
 * The letters confirmation, shaped for the people lane's hook
 * (`LettersMailDeps.render` in server/lib/comms/preferences.ts). That lane
 * signs the double opt-in link and hands it over as `links.lettersConfirm`,
 * which these words carry as their one button. It reads the village and the
 * live words, so it answers a promise: the hook awaits it once wired.
 *
 * `contactId`, when the caller has it, gives the footer the reader's own
 * preferences link.
 */
export async function renderLettersConfirm(
  getPool: () => Pool,
  origin: string,
  vars: MergeValues,
  contactId?: string | null,
): Promise<{ subject: string; html: string; text: string; preheader: string }> {
  const village = await loadEmailVillage(getPool(), origin);
  // `languages`: the reader's language is read once from the address book (and the member's own choice), and the ONE decision of the
  // render (decideWords) makes the whole email Spanish only when the platform's Spanish default was what composed. Without it the
  // Spanish default of this email could never reach anybody.
  const email = await renderTemplate("letters.confirm", vars, { getPool, village, contactId: contactId ?? null, languages: recipientLanguages(getPool()) });
  return { subject: email.subject, html: email.html, text: email.text, preheader: email.preheader };
}

/**
 * One letter: its words set inside the village's `letter.layout` template,
 * posted as kind `letters` unless the context says otherwise. The letter's own
 * subject and preview line ride in `vars` as `letter.subject` and
 * `letter.preheader`.
 */
export function renderLetter(markdown: string, vars: MergeValues, ctx: RenderContext): Promise<RenderedEmail> {
  return renderTemplate("letter.layout", { ...vars, "letter.body": { markdown } }, { ...ctx, kind: ctx.kind ?? "letters" });
}
