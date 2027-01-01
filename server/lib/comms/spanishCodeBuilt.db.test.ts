import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import type { CommsTrigger } from "../../../shared/comms/contracts";
import { defaultJourney } from "../../../shared/comms/defaults/journeys";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../../db/testDb";
import { contactById } from "../../repos/commsContacts";
import { usersRepo } from "../../repos/users";
import { commsSink } from "../commsSink";
import { createGathering, rsvp, updateGathering } from "../gatherings";
import { handleGatheringTrigger, isGatheringTrigger, type EventEmailDeps } from "./eventEmails";
import { gatheringVarsBuilder } from "./gatheringJourney";
import { saveWords } from "./templates";
import { ensureContact } from "./contacts";
import { drain, post, type CommsMode, type PostOfficeDeps } from "./postOffice";
import { askToConfirmLetters } from "./preferences";
import { renderLettersConfirm } from "./render";
import type { Transport, TransportMessage } from "./transport";

/**
 * CODE-BUILT EMAIL TEXT, SENT FOR REAL (the email-words work, PR 4, group 1). Each test goes through the real sender, the real
 * recipient-language reader (the address book), the real renderer and the real post office, and reads what the provider was handed.
 *
 * The letters confirmation: `askToConfirmLetters` (server/lib/comms/preferences.ts) is the sender, `renderLettersConfirm` (render.ts)
 * is the words hook the route hands it (server/routes/commsPeople.ts). The platform has a Spanish default for `letters.confirm`
 * (esMembers.ts); a translation nobody can receive is no translation, so this test is the proof that a Spanish reader gets it.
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
  dial: (k) => (k === "comms.send_rate_per_second" ? 50 : k === "comms.daily_cap" ? 50 : 120),
});

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 4 });
  commsSink.register(async (t) => {
    fired.push(t);
  });
  await usersRepo(pool).add({ id: "cb-host", name: "Hana Host", email: "cb-host@example.test", passwordHash: "x", paths: [], prefs: {} });
  await pool.query("INSERT INTO comms_journeys (village_id, journey_key, state, version) VALUES ('local', 'gathering.going', 'on', 1)"); // module-review-ok: seeding the scratch schema
});
afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

/** The letters confirmation to one address, sent the way the people route sends it. */
async function askLetters(email: string, name: string | null, locale: string | null): Promise<TransportMessage> {
  const made = await ensureContact({ getPool: () => pool }, { email, name, source: "test", ...(locale ? { locale } : {}) });
  expect(made).not.toBeNull();
  const contact = await contactById(pool, made!.id);
  expect(contact).not.toBeNull();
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
  const message = sent.filter((m) => m.to === email).at(-1);
  expect(message, email).toBeDefined();
  return message!;
}

describe.skipIf(!configured)("the letters confirmation, through the real sender", () => {
  it("keeps the reader's-language footer and the unsubscribe line in the FINAL html, the html post() hands to the provider", async () => {
    // `sent` records what the transport was handed: the finished message, after the renderer, the frame and the post office. Whatever frames an
    // email later (a house look, a new layout), the reason line, the preferences link and the unsubscribe header must still be in this one.
    const es = await askLetters("letters-final-es@example.test", "Rowan Guest", "es");
    const en = await askLetters("letters-final-en@example.test", "Rowan Guest", "en");
    const read = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ");
    const link = /<a [^>]*href="https:\/\/village\.example\.test\/email\/preferences\?t=[^"]+"[^>]*>\s*(Elija qué correos recibe|Choose which emails you get)\s*<\/a>/;

    expect(es.html).toContain('<html lang="es">');
    expect(read(es.html)).toContain("Usted recibe este correo porque alguien pidió cartas de Unnamed Village con esta dirección.");
    expect(es.html).toMatch(link);
    expect(es.html).toContain("Elija qué correos recibe");
    expect(es.html + es.text).not.toMatch(/You're getting this|Choose which emails you get/);
    expect(es.text).toContain("Usted recibe este correo porque alguien pidió cartas de Unnamed Village con esta dirección.");

    expect(en.html).toContain('<html lang="en">');
    expect(read(en.html)).toContain("You're getting this because someone asked for letters from Unnamed Village with this address.");
    expect(en.html).toMatch(link);
    expect(en.html + en.text).not.toMatch(/Usted recibe|Elija qué correos/);

    // (The letters confirmation is an essential, urgent email: it carries no List-Unsubscribe header by design. The gathering email below does.)
    for (const m of [es, en]) expect(m.text).toContain("https://village.example.test/email/preferences?t=");
  });

  it("writes a nameless reader's greeting in the email's own language, never an English 'there' inside a Spanish email", async () => {
    const es = await askLetters("letters-es-nameless@example.test", null, "es");
    const en = await askLetters("letters-en-nameless@example.test", null, "en");
    expect(es.text).toContain("Hola amiga o amigo,");
    expect(es.html + es.text).not.toMatch(/\bthere\b/);
    expect(en.text).toContain("Hi there,");
  });

  it("sends a Spanish-language contact the Spanish default, and an English or no-language one exactly the English", async () => {
    const es = await askLetters("letters-es@example.test", "Rowan Guest", "es");
    const en = await askLetters("letters-en@example.test", "Rowan Guest", "en");
    const none = await askLetters("letters-none@example.test", "Rowan Guest", null);

    expect(es.subject).toBe("Confirme sus cartas de Unnamed Village");
    expect(es.html).toContain('<html lang="es">');
    expect(es.text).toContain("Pulse el botón para empezar a recibir cartas de Unnamed Village");
    expect(es.html + es.text).not.toMatch(/Confirm your letters|Press the link|Press the button|You're getting this/);
    for (const m of [en, none]) {
      expect(m.subject).toBe("Confirm your letters from Unnamed Village");
      expect(m.html).toContain('<html lang="en">');
      expect(m.html + m.text).not.toMatch(/Confirme sus|Pulse el botón|Usted recibe/);
    }
  });
});

// ── The calendar file that rides with a gathering email ─────────────────────────────────────────────────────────────────────────────────

const TZ = "America/Costa_Rica";
const eventDeps = (): EventEmailDeps => ({ getPool: () => pool, postOffice: office(), timezone: () => TZ, reminderMinutes: () => [1440, 120] });
const fired: CommsTrigger[] = [];
async function deliver(): Promise<void> {
  await new Promise((r) => setTimeout(r, 30));
  for (const t of fired.splice(0)) if (isGatheringTrigger(t)) await handleGatheringTrigger(eventDeps(), t);
}
const inDays = (d: number, h = 0) => new Date(Date.now() + d * 86_400_000 + h * 3_600_000).toISOString();
let n = 0;
async function member(name: string, locale: string | null): Promise<{ id: string; email: string }> {
  n += 1;
  const id = `cb-member-${n}`;
  const email = `${id}@example.test`;
  await usersRepo(pool).add({ id, name, email, passwordHash: "x", paths: [], prefs: locale ? { locale } : {} });
  return { id, email };
}
/** The text of the calendar file attached to the mail, with its folded lines joined. */
function icsText(m: TransportMessage | undefined): string {
  const a = m?.attachments?.[0];
  expect(a, "the mail carries a calendar file").toBeDefined();
  return Buffer.from(a!.contentBase64, "base64").toString("utf8").replace(/\r\n[ \t]/g, "");
}

describe.skipIf(!configured)("the calendar file follows the email's one decided language", () => {
  it("writes the online room's label in Spanish only beside a Spanish email, and in English beside every other", async () => {
    const online = await createGathering(
      pool,
      { title: "Cena comunitaria", startsAt: inDays(3), endsAt: inDays(3, 2), status: "scheduled", locationText: "La casa comun", attendanceMode: "mixed", onlineUrl: "https://meet.example.test/room" } as any,
      "cb-host",
    );
    const es = await member("Rosa Reyes", "es");
    const en = await member("Ivy Moved", "en");
    const none = await member("Noor Nolang", null);
    for (const m of [es, en, none]) expect((await rsvp(pool, online.id, m.id, "going")).ok).toBe(true);
    await deliver();
    await updateGathering(pool, online.id, { startsAt: inDays(4), endsAt: inDays(4, 2) });
    await deliver();
    await drain(office());
    const changed = (email: string) => sent.filter((m) => m.to === email && m.attachments?.length).at(-1);

    const spanish = changed(es.email);
    expect(spanish, "the Spanish member got the changed email").toBeDefined();
    expect(spanish!.html).toContain('<html lang="es">');
    // The footer and the unsubscribe line of a gathering email, in the FINAL html the provider was handed, in both languages.
    expect(spanish!.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain("Usted recibe este correo porque dijo que sí a un encuentro en");
    expect(spanish!.html).toMatch(/<a [^>]*href="https:\/\/village\.example\.test\/email\/preferences\?t=[^"]+"[^>]*>\s*Elija qué correos recibe\s*<\/a>/);
    expect(spanish!.listUnsubscribe?.url).toContain("/api/comms/unsubscribe?t=");
    expect(spanish!.listUnsubscribe?.mailto).toBe("hello@village.example.test");
    expect(changed(en.email)!.html.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ")).toContain("You're getting this because you said yes to a gathering at");
    expect(changed(en.email)!.html).toMatch(/>\s*Choose which emails you get\s*<\/a>/);
    expect(changed(en.email)!.listUnsubscribe?.url).toContain("/api/comms/unsubscribe?t=");
    expect(icsText(spanish)).toContain("En línea: https://");
    expect(icsText(spanish)).not.toContain("Join online");
    for (const m of [en, none]) {
      const mail = changed(m.email);
      expect(mail!.html).toContain('<html lang="en">');
      expect(icsText(mail)).toContain("Join online: https://");
      expect(icsText(mail)).not.toContain("En línea");
    }

    // The village EDITS the email: a Spanish reader gets exactly the English, and so does the file beside it.
    await saveWords(pool, "gathering.changed", { subject: "Changed: {{gathering.title}}", preheader: null, bodyMd: "Hi {{person.firstName}}, the time moved." }, null);
    await updateGathering(pool, online.id, { startsAt: inDays(5), endsAt: inDays(5, 2) });
    await deliver();
    await drain(office());
    const edited = changed(es.email);
    expect(edited!.subject).toBe("Changed: Cena comunitaria");
    expect(edited!.html).toContain('<html lang="en">');
    expect(icsText(edited)).toContain("Join online: https://");
    expect(icsText(edited)).not.toContain("En línea");
  });

  it("hands the journey's calendar file the language the email was composed in", async () => {
    const online = await createGathering(
      pool,
      { title: "Cena comunitaria", startsAt: inDays(3), endsAt: inDays(3, 2), status: "scheduled", locationText: "La casa comun", attendanceMode: "mixed", onlineUrl: "https://meet.example.test/room" } as any,
      "cb-host",
    );
    const reader = await member("Rosa Reyes", "es");
    const build = gatheringVarsBuilder({ getPool: () => pool, postOffice: office() });
    const content = await build({
      getPool: () => pool,
      now: new Date(),
      villageZone: TZ,
      enrollment: { id: "e", journeyKey: "gathering.going", contactId: "c", subjectRef: `event:${online.id}:`, stored: {} },
      contact: { id: "c", email: reader.email, name: "Rosa Reyes", timezone: null },
      definition: defaultJourney("gathering.going")!,
      facts: { personKey: reader.id },
      village: { name: "Test Village", url: ORIGIN, logoUrl: null, seed: null, character: null, postalAddress: "" },
      step: { key: "confirm", templateKey: "gathering.confirm" },
    } as any);
    const attach = content.attachments?.[0];
    expect(typeof attach, "the file is written once the email's language is decided").toBe("function");
    const text = (a: any) => Buffer.from(a.contentBase64, "base64").toString("utf8").replace(/\r\n[ \t]/g, "");
    expect(text((attach as any)("es"))).toContain("En línea: https://");
    expect(text((attach as any)("en"))).toContain("Join online: https://");
  });
});
