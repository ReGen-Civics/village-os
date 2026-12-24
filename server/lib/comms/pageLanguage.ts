/**
 * THE LANGUAGE OF A PAGE A RECIPIENT LANDS ON FROM AN EMAIL (the email-words work, PR 4, group 2; docs/I18N.md, "Email words").
 *
 * A one-click page (`/email/a`) and the unsubscribe answer are not emails: nobody composed them in a language, so the one decision of
 * a render does not apply. THE SERVER'S SENTENCE AND THE CLIENT'S PAGE AROUND IT MUST ALWAYS BE IN THE SAME LANGUAGE, so there is ONE source:
 * the page itself. The client sends the language it is drawing in (`?lang=`, client/src/pages/EmailPages.tsx, `i18n.locale`) and the server
 * answers in it. A language the platform has no words for (`fr`) is answered in English, the one the client's own catalog falls back to.
 *
 * Only when nothing is sent (a mail provider's one-click POST, a script, an older page already open) does the server work it out, by the
 * same rule the client follows, with the contact's language added as the last personal source. In order:
 *
 *   0. the `lang` the page sent;
 *   1. the choice saved in this browser (the `vos_locale` cookie the site writes), the same source the shell's `<html lang>` reads
 *      (server/lib/i18nShell.ts: `shellLocale`);
 *   2. the browser's own list (Accept-Language), first tag the platform has words for;
 *   3. the contact's language (a member's saved language, else the address book's), found from the link's own payload;
 *   4. the village's default language; 5. English.
 *
 * Only `en` and `es` have words (shared/mailLanguage.ts); `es-CR` reads as `es`. Never throws: a source that cannot be read is skipped.
 * The page's own chrome (buttons like "Send", "Loading...") is drawn by the client in the client's language, which follows steps 1,
 * 2 and 4 of this same list, so the two agree except when the browser says nothing the platform has words for and the contact's own
 * language decides this page (step 3).
 */
import type { Pool } from "mysql2/promise";
import { MAIL_LANGUAGES, isOffered, type MailLanguage } from "../../../shared/mailLanguage";
import { villageLanguage, villageOffered } from "../mailLanguage";
import { matchLocale } from "../../../shared/i18nResolve";
import { parseAcceptLanguage, savedSiteLocale } from "../i18nShell";
import { recipientLanguages, type RecipientHints } from "./recipientLanguage";

const matchOf = (tag: string | null | undefined): MailLanguage | null => (tag ? (matchLocale(tag, MAIL_LANGUAGES) as MailLanguage | null) : null);

/**
 * What the browser itself says: the saved site choice, else the first Accept-Language tag the platform has words for AND the village offers,
 * else null. `offered` is the village's list (absent: every language); the page the client draws is in an offered language, so the server
 * answers in one too.
 */
export function languageOfRequest(
  headers: { cookie?: string | undefined; acceptLanguage?: string | undefined },
  offered?: readonly string[] | null,
): MailLanguage | null {
  const ok = (tag: string | null | undefined): MailLanguage | null => {
    const hit = matchOf(tag);
    return hit && isOffered(hit, offered) ? hit : null;
  };
  const saved = ok(savedSiteLocale(headers.cookie));
  if (saved) return saved;
  for (const tag of parseAcceptLanguage(headers.acceptLanguage)) {
    const hit = ok(tag);
    if (hit) return hit;
  }
  return null;
}

/**
 * Who the link is about, as the hints the language reader wants, or a function that finds out. A function is called ONLY at the last step, inside
 * the same guard as the read it feeds, so a page that already knows its language never reads for it, and a read that fails cannot break it.
 */
export type PageHints = RecipientHints | (() => Promise<RecipientHints | null>) | null;

/** The language a page answers in. `hints` name the contact (or member) the link is about; they are asked for only when nothing else says. */
export async function pageLanguage(
  pool: Pool | null,
  headers: { cookie?: string | undefined; acceptLanguage?: string | undefined },
  hints: PageHints,
  sent?: unknown,
): Promise<MailLanguage> {
  // What the page says it is drawing in wins, always: a sentence in one language beside a page in another is the defect this prevents.
  // A language the village does not offer (an old letter's link after Spanish was switched off) is answered in the village's own language.
  const offered = villageOffered();
  if (typeof sent === "string" && sent.trim()) {
    const said = matchOf(sent.trim());
    return said && isOffered(said, offered) ? said : said ? villageLanguage() : "en";
  }
  const own = languageOfRequest(headers, offered);
  if (own) return own;
  try {
    const who = typeof hints === "function" ? await hints() : hints;
    return await recipientLanguages(pool).of(who ?? {});
  } catch (err) {
    console.warn("[comms] a page's language could not be read; English is used", err);
    return "en";
  }
}
