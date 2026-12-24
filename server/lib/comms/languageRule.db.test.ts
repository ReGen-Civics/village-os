import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../../db/testDb";
import { contactById } from "../../repos/commsContacts";
import { loadVariables, setVariable } from "../variables";
import { crowdpoolLanguageOf } from "../crowdpoolMail";
import { languageOfMember } from "../mailLanguage";
import { ensureContact } from "./contacts";
import { knownLanguageOf } from "./agentSent";
import { pageLanguage } from "./pageLanguage";
import { drain, post, type CommsMode, type PostOfficeDeps } from "./postOffice";
import { askToConfirmLetters } from "./preferences";
import { renderLettersConfirm, withPageLanguage } from "./render";
import type { Transport, TransportMessage } from "./transport";

/**
 * THE LANGUAGE RULE, SENT FOR REAL. A Spanish letter's page links name the letter's language so the page they open speaks it; a village that
 * does not offer Spanish writes and shows its own language; and a village that turns Spanish off after Spanish letters went out opens the old
 * links in its own language. Every send goes through the real sender, the real address book, the real renderer and the real post office, and
 * reads what the provider was handed.
 */
const configured = testDbConfigured();
let db: TestDb;
let pool: Pool;
const ORIGIN = "https://village.example.test";
const LIVE: CommsMode = { lifecycle: "members", paused: false, rehearsalTo: [] };
const ES_OFFER = "village.offer_locale.es";

const sent: TransportMessage[] = [];
const transport: Transport = {
  name: "resend",
  async send(m) {
    sent.push(m);
    return { ok: true, providerId: `prov_${sent.length}` };
  },
};
const office = (): PostOfficeDeps => ({
  getPool: () => pool,
  transport,
  sender: () => "Test Village <hello@village.example.test>",
  hasApiKey: () => true,
  origin: () => ORIGIN,
  mode: async () => LIVE,
  dial: (k) => (k === "comms.send_rate_per_second" ? 50 : k === "comms.daily_cap" ? 50 : 120),
});

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 4 });
  await loadVariables(pool);
});
afterEach(async () => {
  if (configured) await setVariable(pool, ES_OFFER, "true");
});
afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

/** The letters confirmation to one address, sent the way the people route sends it. */
async function askLetters(email: string, locale: string | null): Promise<TransportMessage> {
  const made = await ensureContact({ getPool: () => pool }, { email, name: "Rowan Guest", source: "test", ...(locale ? { locale } : {}) });
  const contact = await contactById(pool, made!.id);
  const result = await askToConfirmLetters(
    {
      projectName: () => "Test Village",
      letters: {
        post: (e) => post(office(), e),
        origin: () => ORIGIN,
        projectName: () => "Test Village",
        render: (vars, contactId) => renderLettersConfirm(() => pool, ORIGIN, vars, contactId),
      },
    },
    contact!,
  );
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
  await drain(office());
  return sent.filter((m) => m.to === email).at(-1)!;
}

/** Every address in a message that opens one of the email pages. */
const pageLinks = (m: TransportMessage): string[] =>
  [...(m.html + m.text).replace(/&amp;/g, "&").matchAll(/https:\/\/village\.example\.test\/email\/(?:a|preferences|unsubscribe)\?t=[^\s"<>)]+/g)].map((x) => x[0]);

describe("what a letter's links say about its language (no database)", () => {
  const link = "https://village.example.test/email/a?t=abc.def";
  it("adds the language, and only the language, to a Spanish letter's page links", () => {
    const out = withPageLanguage({ "gathering.cantMakeIt": link, "links.preferences": "https://village.example.test/email/preferences?t=x.y", "person.firstName": "Rosa" }, "es");
    expect(out["gathering.cantMakeIt"]).toBe(`${link}&lang=es`);
    expect(out["links.preferences"]).toBe("https://village.example.test/email/preferences?t=x.y&lang=es");
    expect(out["person.firstName"]).toBe("Rosa");
  });
  it("leaves an English letter's links exactly as they were", () => {
    const values = { "gathering.cantMakeIt": link, "gathering.url": "https://village.example.test/events?e=1", "links.x": { links: [{ label: "a", href: link }] } } as never;
    expect(withPageLanguage(values, "en")).toBe(values);
  });
  it("does not touch an address that opens something else, or one that already names a language", () => {
    const other = "https://village.example.test/events?e=1";
    const out = withPageLanguage({ a: other, b: `${link}&lang=en`, c: "https://calendar.example.test/render?action=TEMPLATE" }, "es");
    expect(out).toEqual({ a: other, b: `${link}&lang=en`, c: "https://calendar.example.test/render?action=TEMPLATE" });
  });
  it("adds it to every link of a list too", () => {
    const out = withPageLanguage({ list: { links: [{ label: "Yes", href: link }, { label: "Site", href: "https://village.example.test/" }] } }, "es");
    expect(out.list).toEqual({ links: [{ label: "Yes", href: `${link}&lang=es` }, { label: "Site", href: "https://village.example.test/" }] });
  });
});

describe.skipIf(!configured)("a letter and the page it opens, through the real sender", () => {
  it("names Spanish in the page links of a Spanish letter, and nothing in an English one", async () => {
    const es = await askLetters("rule-es@example.test", "es");
    const en = await askLetters("rule-en@example.test", "en");
    const none = await askLetters("rule-none@example.test", null);

    expect(es.html).toContain('<html lang="es">');
    const spanish = pageLinks(es);
    expect(spanish.length).toBeGreaterThanOrEqual(2);
    for (const href of spanish) expect(href, href).toMatch(/&lang=es$/);
    // Language only: the address after the token holds nothing but the language.
    for (const href of spanish) expect(href).toMatch(/^https:\/\/village\.example\.test\/email\/(?:a|preferences|unsubscribe)\?t=[^&\s]+&lang=es$/);

    for (const m of [en, none]) {
      expect(m.html).toContain('<html lang="en">');
      expect(pageLinks(m).length).toBeGreaterThanOrEqual(2);
      expect(m.html + m.text).not.toMatch(/lang=es|[?&]lang=/);
    }
  });

  it("sends a village without Spanish its own language, whatever the reader's address book says", async () => {
    await setVariable(pool, ES_OFFER, "false");
    const m = await askLetters("rule-off-es@example.test", "es");
    expect(m.html).toContain('<html lang="en">');
    expect(m.subject).toBe("Confirm your letters from Unnamed Village");
    expect(m.html + m.text).not.toMatch(/Confirme sus|Pulse el botón|Usted recibe|lang=es/);
  });

  it("a member's saved Spanish counts only while the village offers it", async () => {
    const member = { prefs: { locale: "es" } };
    expect(languageOfMember(member)).toBe("es");
    await setVariable(pool, ES_OFFER, "false");
    expect(languageOfMember(member)).toBe("en");
  });

  it("writes to a stranger in the one language a one-language village offers, not both", async () => {
    expect(await crowdpoolLanguageOf(pool, { email: "stranger@example.test" })).toBe("en+es");
    await setVariable(pool, ES_OFFER, "false");
    expect(await crowdpoolLanguageOf(pool, { email: "stranger@example.test" })).toBe("en");
  });

  it("an agent-sent letter's small print takes the language the village still offers", async () => {
    const made = await ensureContact({ getPool: () => pool }, { email: "agent-es@example.test", name: "Ana", source: "test", locale: "es" });
    expect(made).not.toBeNull();
    expect(await knownLanguageOf(pool, { email: "agent-es@example.test" } as never)).toBe("es");
    await setVariable(pool, ES_OFFER, "false");
    expect(await knownLanguageOf(pool, { email: "agent-es@example.test" } as never)).toBeNull();
  });
});

describe.skipIf(!configured)("a village that turns Spanish off after Spanish letters went out", () => {
  it("opens an old Spanish letter's link in the village's own language, and says nothing is missing", async () => {
    const es = await askLetters("rule-later@example.test", "es");
    expect(pageLinks(es).every((l) => /&lang=es$/.test(l))).toBe(true);

    await setVariable(pool, ES_OFFER, "false");
    // What the old link sends, a cookie from an earlier visit, a Spanish browser: none of them is a language this village offers now.
    expect(await pageLanguage(pool, {}, null, "es")).toBe("en");
    expect(await pageLanguage(pool, { cookie: "vos_locale=es" }, null)).toBe("en");
    expect(await pageLanguage(pool, { acceptLanguage: "es-CR,es;q=0.9" }, null)).toBe("en");
    expect(await pageLanguage(pool, {}, { email: "rule-later@example.test" })).toBe("en");
    // And while it is on, the same sources are read as before.
    await setVariable(pool, ES_OFFER, "true");
    expect(await pageLanguage(pool, {}, null, "es")).toBe("es");
    expect(await pageLanguage(pool, { cookie: "vos_locale=es" }, null)).toBe("es");
  });
});
