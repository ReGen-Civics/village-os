import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../../db/testDb";
import { ensureContact } from "./contacts";
import { drain, post, type CommsMode, type PostOfficeDeps } from "./postOffice";
import { recipientLanguages } from "./recipientLanguage";
import { investorPacketEmail } from "../investorPacketMail";
import { loadEmailVillage, renderTemplate } from "./render";
import { saveWords } from "./templates";
import type { Transport, TransportMessage } from "./transport";

/**
 * THE INVESTOR PATH AND ITS PACKET IN SPANISH, SENT FOR REAL (the email-words work, PR 3, group 3). `path.investor.welcome`, `path.investor.first_step`
 * and the investor packet receipt have platform Spanish (shared/comms/defaults/esInvestors.ts). Through the real database, the real
 * recipient-language reader (the address book), the real renderer and the real post office plus its drain: a contact whose language is Spanish
 * gets the Spanish default (body, frame and `lang` together), an English contact gets exactly the English, and once the village has EDITED the
 * email a Spanish contact gets EXACTLY the English, frame and all. The packet receipt, rendered as the investor sender does (`investorPacketEmail`,
 * which takes the visitor's language when it knows it), is Spanish only when asked for Spanish, with its document links in Spanish too. Every
 * path email carries the unsubscribe headers and the preferences link, and the ledger key holds neither a subject nor a language.
 */
const configured = testDbConfigured();
let db: TestDb;
let pool: Pool;
const ORIGIN = "https://village.example.test";
const LIVE: CommsMode = { lifecycle: "members", paused: false, rehearsalTo: [] };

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
  dial: (k) => (k === "comms.send_rate_per_second" ? 50 : k === "comms.daily_cap" ? 5 : 120),
});

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 4 });
});
afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

/** Send one email to an address in a language, the way a journey step does, and answer what the provider was handed. */
async function sendWelcome(templateKey: string, email: string, locale: string | null): Promise<TransportMessage> {
  const contact = await ensureContact({ getPool: () => pool }, { email, name: "Rowan Guest", source: "test", ...(locale ? { locale } : {}) });
  expect(contact).not.toBeNull();
  const village = await loadEmailVillage(pool, ORIGIN);
  const rendered = await renderTemplate(
    templateKey,
    { "person.firstName": "Rowan", "person.name": "Rowan Guest", "nextGathering.title": "Seed swap", "nextGathering.when": "Sunday at 3:00 PM", "path.name": "Investor", "path.pageUrl": `${ORIGIN}/investor`, "path.nextStepLink": `${ORIGIN}/investor`, "path.contactName": "Welcome Host" },
    { getPool: () => pool, village, contactId: contact!.id, kind: "paths", languages: recipientLanguages(pool) },
  );
  const result = await post(office(), {
    idempotencyKey: `test-path:${templateKey}:${contact!.id}`,
    kind: "paths",
    origin: "journey",
    to: { email, name: "Rowan Guest", contactId: contact!.id },
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    preheader: rendered.preheader,
    source: { templateKey, ...(rendered.version !== null ? { templateVersion: rendered.version } : {}) },
  });
  // A path email is not urgent, so the post office queues it for the drain; the drain hands it to the provider.
  expect(["queued", "sent"]).toContain(result.status);
  await drain(office());
  const message = sent.filter((m) => m.to === email).at(-1);
  expect(message).toBeDefined();
  return message!;
}

const expectCarries = (m: TransportMessage) => {
  expect(m.listUnsubscribe?.url, m.to as string).toContain("/api/comms/unsubscribe?t=");
  expect(m.listUnsubscribe?.mailto, m.to as string).toBe("hello@village.example.test");
  expect(m.html).toContain(`${ORIGIN}/email/preferences?t=`);
  expect(m.text).toContain(`${ORIGIN}/email/preferences?t=`);
  expect(m.kind).toBe("paths");
};

describe.skipIf(!configured)("the investor path and its packet in Spanish, through the post office", () => {
  const welcome = "path.investor.welcome";
  const first = "path.investor.first_step";

  it("sends a Spanish-language contact the Spanish default, and an English one exactly the English", async () => {
    const es = await sendWelcome(welcome, "inv-es@example.test", "es");
    const en = await sendWelcome(welcome, "inv-en@example.test", "en");
    const none = await sendWelcome(welcome, "inv-none@example.test", null);

    expect(es.subject).toBe("Acerca del camino Investor");
    expect(es.html).toContain('<html lang="es">');
    expect(es.text).toContain("Hola Rowan,");
    expect(es.text).toContain("Leer, preguntar y conversar no le comprometen a nada.");
    expect(es.text).toContain("Usted recibe este correo porque eligió un camino con ");
    expect(es.html + es.text).not.toMatch(/About the|commit you to nothing|Choose which|You're getting this/);
    for (const m of [en, none]) {
      expect(m.subject).toBe("About the Investor path");
      expect(m.html).toContain('<html lang="en">');
      expect(m.text).toContain("commit you to nothing");
      expect(m.text).toContain("Choose which emails you get: ");
      expect(m.html + m.text).not.toMatch(/Usted recibe|Elija qué|Hola /);
    }
    for (const m of [es, en, none]) expectCarries(m);

    const step = await sendWelcome(first, "inv-es@example.test", "es");
    expect(step.subject).toBe("El paquete de información");
    expect(step.text).toContain("no hacen ninguna oferta");
    expectCarries(step);
    const stepEn = await sendWelcome(first, "inv-en@example.test", "en");
    expect(stepEn.text).toContain("make no offer");
    expect(stepEn.html).toContain('<html lang="en">');
  });

  it("sends the packet receipt in Spanish only when asked for Spanish, with its links in Spanish, and as before otherwise", async () => {
    const docs = [{ title: "Summary", href: "https://v.example/api/uploads/summary.pdf", pageHref: "https://v.example/investor" }];
    const es = await investorPacketEmail(() => pool, ORIGIN, { name: "Ivy Investor", documents: docs, lang: "es" });
    const none = await investorPacketEmail(() => pool, ORIGIN, { name: "Ivy Investor", documents: docs });
    const en = await investorPacketEmail(() => pool, ORIGIN, { name: "Ivy Investor", documents: docs, lang: "en" });
    expect(es.subject).toMatch(/^Su paquete para inversionistas de /);
    expect(es.html).toContain('<html lang="es">');
    expect(es.text).toContain("Summary, en el sitio: https://v.example/investor");
    expect(es.text).toContain("Alguien de nuestro equipo se pondrá en contacto para responder sus preguntas.");
    expect(es.text).not.toMatch(/on the site|Someone from our team/);
    for (const m of [none, en]) {
      expect(m.subject).toMatch(/^Your .* investor packet$/);
      expect(m.html).toContain('<html lang="en">');
      expect(m.text).toContain("Summary, on the site: https://v.example/investor");
      expect(m.text).not.toMatch(/Usted recibe|en el sitio|Hola /);
    }
    const empty = await investorPacketEmail(() => pool, ORIGIN, { name: "Ivy Investor", documents: [], lang: "es" });
    expect(empty.subject).toMatch(/^Gracias por su interés en /);
  });

  it("sends a Spanish-language contact EXACTLY the English once the village has edited the email", async () => {
    await saveWords(pool, welcome, { subject: "About our investor path", preheader: null, bodyMd: "Hi {{person.firstName}},\n\nWe are glad you are here." }, null);
    const es = await sendWelcome(welcome, "inv-es2@example.test", "es");
    const en = await sendWelcome(welcome, "inv-en2@example.test", "en");
    for (const m of [es, en]) {
      expect(m.subject).toBe("About our investor path");
      expect(m.html).toContain('<html lang="en">');
      expect(m.text).toContain("We are glad you are here.");
      expect(m.text).toContain("Choose which emails you get: ");
      expect(m.text).toContain("You're getting this because you chose a path with ");
      expect(m.html + m.text).not.toMatch(/Usted recibe|Elija qué|Hola /);
      expectCarries(m);
    }
    const norm = (m: TransportMessage) => (m.text ?? "").replace(/https:\/\/[^\s)]*\?t=[A-Za-z0-9_.-]+/g, "LINK");
    expect(norm(es)).toBe(norm(en));
  });

  it("writes one ledger row per path email, sent, kind paths, with a key made of ids", async () => {
    const [rows] = await pool.query<RowDataPacket[]>( // module-review-ok: reading back the scratch schema this suite provisioned
      "SELECT to_email, idempotency_key, status, kind, template_key FROM comms_messages WHERE origin = 'journey' ORDER BY to_email, template_key",
    );
    expect(rows).toHaveLength(7);
    for (const r of rows) {
      expect(r.status).toBe("sent");
      expect(r.kind).toBe("paths");
      expect([welcome, first]).toContain(r.template_key);
      expect(r.idempotency_key).toMatch(/^test-path:path\.investor\.(welcome|first_step):[A-Za-z0-9_-]+$/);
      expect(r.idempotency_key).not.toMatch(/Acerca|About|Hola/);
    }
  });
});
