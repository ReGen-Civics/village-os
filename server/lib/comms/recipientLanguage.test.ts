import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import { recipientLanguages } from "./recipientLanguage";

/**
 * THE RECIPIENT'S LANGUAGE for the comms render path: the platform's own rule (shared/mailLanguage.ts) read by the platform's own
 * reader (languageForAddress), once per recipient, never throwing. A stand-in pool answers the address book's one query.
 */

interface Contact {
  id: string;
  email: string;
  locale: string | null;
  /** The account behind the address, when there is one, and its saved language. */
  user?: { id: string; locale: string | null };
}

/** A pool whose only table is the address book. Counts the statements it is asked. */
function bookPool(contacts: Contact[], fail = false): { pool: Pool; queries: () => number } {
  let n = 0;
  const query = async (sql: string, params: unknown[]) => {
    n += 1;
    if (fail) throw new Error("the address book is down");
    if (!/FROM comms_contacts/.test(sql)) {
      const owner = contacts.find((c) => c.user?.id === (params as string[])[0]);
      return [owner?.user ? [{ id: owner.user.id, name: "Member", email: owner.email, prefs: JSON.stringify(owner.user.locale ? { locale: owner.user.locale } : {}) }] : []];
    }
    const by = [params[1]].flat() as string[]; // an id, or an address in each way it may be filed
    const hit = contacts.find((c) => by.includes(c.id) || by.includes(c.email.toLowerCase()));
    return [hit ? [{ id: hit.id, email_key: hit.email.toLowerCase(), email: hit.email, name: null, first_source: "test", timezone: null, locale: hit.locale, user_id: hit.user?.id ?? null }] : []];
  };
  return { pool: { query } as unknown as Pool, queries: () => n };
}

afterEach(() => vi.restoreAllMocks());

describe("the language of a comms recipient", () => {
  it("is the member's saved language first, without reading the address book", async () => {
    const { pool, queries } = bookPool([{ id: "ct_1", email: "ada@example.test", locale: "en" }]);
    const langs = recipientLanguages(pool);
    expect(await langs.of({ email: "ada@example.test", member: { prefs: { locale: "es-CR" } } })).toBe("es");
    expect(queries()).toBe(0);
  });

  it("is the address book's language for a person with no account, and es-CR reads as es", async () => {
    const { pool } = bookPool([{ id: "ct_1", email: "sam@example.test", locale: "es-CR" }]);
    expect(await recipientLanguages(pool).of({ email: "sam@example.test" })).toBe("es");
  });

  it("is English when nothing says otherwise, or when the language is one we have no words for", async () => {
    const { pool } = bookPool([{ id: "ct_1", email: "fr@example.test", locale: "fr" }]);
    const langs = recipientLanguages(pool);
    expect(await langs.of({ email: "fr@example.test" })).toBe("en");
    expect(await langs.of({ email: "nobody@example.test" })).toBe("en");
    expect(await langs.of({})).toBe("en");
  });

  it("reads each recipient once, however many renders ask", async () => {
    const { pool, queries } = bookPool([{ id: "ct_1", email: "sam@example.test", locale: "es" }]);
    const langs = recipientLanguages(pool);
    const answers = await Promise.all([langs.of({ email: "sam@example.test" }), langs.of({ email: "Sam@Example.test" }), langs.of({ email: "sam@example.test" })]);
    expect(answers).toEqual(["es", "es", "es"]);
    expect(queries()).toBe(1);
    expect(langs.size).toBe(1);
    await langs.of({ email: "other@example.test" });
    expect(queries()).toBe(2);
    expect(langs.size).toBe(2);
  });

  it("finds a recipient by contact id when the sender has no address, once", async () => {
    const { pool, queries } = bookPool([{ id: "ct_9", email: "lu@example.test", locale: "es" }]);
    const langs = recipientLanguages(pool);
    expect(await langs.of({ contactId: "ct_9" })).toBe("es");
    const after = queries();
    expect(await langs.of({ contactId: "ct_9" })).toBe("es");
    expect(queries()).toBe(after);
  });

  it("reads the saved language of the account behind a contact id: the member's own choice outranks the address book's", async () => {
    const { pool } = bookPool([
      { id: "ct_1", email: "es@example.test", locale: "en", user: { id: "u_1", locale: "es" } },
      { id: "ct_2", email: "en@example.test", locale: "es", user: { id: "u_2", locale: "en" } },
      { id: "ct_3", email: "none@example.test", locale: "es", user: { id: "u_3", locale: null } },
    ]);
    const langs = recipientLanguages(pool);
    expect(await langs.of({ contactId: "ct_1" })).toBe("es");
    expect(await langs.of({ contactId: "ct_2" })).toBe("en");
    expect(await langs.of({ contactId: "ct_3" })).toBe("es");
  });

  it("never throws: an address book that cannot be read answers English with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { pool } = bookPool([], true);
    const langs = recipientLanguages(pool);
    await expect(langs.of({ email: "sam@example.test" })).resolves.toBe("en");
    await expect(langs.of({ contactId: "ct_1" })).resolves.toBe("en");
    expect(warn).toHaveBeenCalled();
    await expect(recipientLanguages(null).of({ email: "sam@example.test" })).resolves.toBe("en");
  });
});
