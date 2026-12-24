/**
 * THE LANGUAGE OF A PLATFORM EMAIL, read from where the rule says (shared/mailLanguage.ts): the member's saved
 * language, the address book, the request the letter answers, the village's default, English; a language the
 * village does not offer is skipped at every step.
 *
 * Reads only. A source that cannot be read is skipped with a warning, never an error: a letter in English is
 * always better than no letter.
 */
import type { Pool } from "mysql2/promise";
import { emailKeyOf } from "../../shared/comms/address";
import { offerLocaleKey, villageLocaleTags } from "../../shared/i18nLocales";
import { MAIL_LANGUAGES, mailLanguage, savedLanguage, type MailLanguage } from "../../shared/mailLanguage";
import { contactByEmailKey } from "../repos/commsContacts";
import { boolVar, stringVar } from "./variables";

/**
 * The mail languages this village offers: the ones its own switches leave on (Admin, Settings, Language; the same switches the site reads for
 * `offeredLocales`, so a letter and the page its link opens are drawn in languages from one list). Null when the switches cannot be read: no
 * filter, as before, because a letter in a language the reader knows beats a letter held back.
 */
export function villageOffered(): MailLanguage[] | null {
  try {
    const tags = villageLocaleTags((tag) => boolVar(offerLocaleKey(tag)));
    return MAIL_LANGUAGES.filter((l) => tags.includes(l));
  } catch {
    return null;
  }
}

function villageDefault(): string | null {
  try {
    const v = stringVar("village.default_locale");
    return typeof v === "string" && v ? v : null;
  } catch {
    return null;
  }
}

/** The village's own language for a letter or a page: its default when it offers it, else English. */
export function villageLanguage(): MailLanguage {
  return mailLanguage({ villageDefault: villageDefault(), offered: villageOffered() }).language;
}

/** A letter to a member: their saved language, then the village's default, then English. */
export function languageOfMember(member: object | null | undefined): MailLanguage {
  return mailLanguage({ member: savedLanguage(member as { prefs?: unknown } | null | undefined), villageDefault: villageDefault(), offered: villageOffered() }).language;
}

/**
 * A letter to an address that may or may not be a member's: the member's saved language, the address book's,
 * the language of the request this letter answers, the village's default, English.
 */
export async function languageForAddress(
  pool: Pool | null,
  email: string,
  i: { member?: { prefs?: unknown } | null; request?: string | null } = {},
): Promise<MailLanguage> {
  let contact: string | null = null;
  if (pool && !savedLanguage(i.member)) {
    try {
      contact = (await contactByEmailKey(pool, emailKeyOf(email)))?.locale ?? null;
    } catch (e) {
      console.warn("[mail-language] the address book's language could not be read", e);
    }
  }
  return mailLanguage({ member: savedLanguage(i.member), contact, request: i.request ?? null, villageDefault: villageDefault(), offered: villageOffered() }).language;
}
