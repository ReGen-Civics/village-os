/**
 * THE LANGUAGE OF A COMMS EMAIL'S RECIPIENT, READ ONCE PER RECIPIENT (the email-words work, PR 1; docs/I18N.md, "Email words").
 *
 * The comms render path takes `lang` (`RenderContext.lang`, server/lib/comms/render.ts). A sender that mails a batch asks this
 * once per person and passes the answer to every render for them, so a letter to five hundred people reads each address
 * book row once and never twice. The rule is the platform's own (shared/mailLanguage.ts), read by the platform's own reader
 * (`languageForAddress`, server/lib/mailLanguage.ts): the member's saved language (`users.prefs.locale`), the address book's
 * (`comms_contacts.locale`, for a person with no account), the language of the request this mail answers, the village's
 * default, then English. Only `en` and `es` have words. `es-CR` reads as `es`.
 *
 * A recipient found by contact id who has an account is read with that account's saved language (the member's own choice
 * outranks the language the address book recorded when the address was first given).
 *
 * NEVER THROWS. A source that cannot be read answers English with a warning: a letter in English beats no letter. Nothing here
 * writes, and nothing here is wired into a sender in this pull request: no recipient's language is read on any send yet, so no
 * recipient sees any change (a later pull request wires each sender where it already knows the member).
 */
import type { Pool } from "mysql2/promise";
import { emailKeyOf } from "../../../shared/comms/address";
import type { MailLanguage } from "../../../shared/mailLanguage";
import { contactById } from "../../repos/commsContacts";
import { usersRepo } from "../../repos/users";
import { languageForAddress } from "../mailLanguage";

/** What a sender knows about a recipient: any of these, the more the better. */
export interface RecipientHints {
  /** The address, when the sender has it. */
  email?: string | null;
  /** The address book row, when the sender has the id and not the address. */
  contactId?: string | null;
  /** The member, when the recipient has an account and the sender has read it (its `prefs.locale` is read). */
  member?: { prefs?: unknown } | null;
  /** The language of the request this mail answers (a sign-in code's page language). Rarely set for comms mail. */
  request?: string | null;
}

export interface RecipientLanguages {
  /** The language to render for this recipient. Asked twice for one recipient, read once. */
  of(hints: RecipientHints): Promise<MailLanguage>;
  /** How many distinct recipients have been read, for a test. */
  readonly size: number;
}

/** The memo key: the address when there is one (case and dots folded by `emailKeyOf`), else the contact id, else null (not memoised). */
function memoKey(h: RecipientHints): string | null {
  if (h.email) return `e:${emailKeyOf(h.email)}`;
  if (h.contactId) return `c:${h.contactId}`;
  return null;
}

async function read(pool: Pool | null, h: RecipientHints): Promise<MailLanguage> {
  try {
    let email = h.email ?? null;
    let member: { prefs?: unknown } | null = h.member ?? null;
    if (!email && h.contactId && pool) {
      const contact = await contactById(pool, h.contactId);
      email = contact?.email ?? null;
      if (!member && contact?.userId) member = (await usersRepo(pool).byId(contact.userId)) as { prefs?: unknown } | null;
    }
    if (!email) return await languageForAddress(null, "", { member, request: h.request ?? null });
    return await languageForAddress(pool, email, { member, request: h.request ?? null });
  } catch (err) {
    console.warn("[comms] a recipient's language could not be read; English is used", err);
    return "en";
  }
}

/** One reader for one batch of sends: asks each recipient once and remembers the answer for the life of the batch. */
export function recipientLanguages(pool: Pool | null): RecipientLanguages {
  const memo = new Map<string, Promise<MailLanguage>>();
  return {
    of(hints) {
      const key = memoKey(hints);
      if (key === null) return read(pool, hints);
      let answer = memo.get(key);
      if (!answer) {
        answer = read(pool, hints);
        memo.set(key, answer);
      }
      return answer;
    },
    get size() {
      return memo.size;
    },
  };
}
