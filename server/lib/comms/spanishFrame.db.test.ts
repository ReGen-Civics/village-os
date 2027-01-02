import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool, RowDataPacket } from "mysql2/promise";
import type { CommsTrigger } from "../../../shared/comms/contracts";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../../db/testDb";
import { usersRepo } from "../../repos/users";
import { commsSink } from "../commsSink";
import { createGathering, rsvp } from "../gatherings";
import { handleGatheringTrigger, isGatheringTrigger, type EventEmailDeps } from "./eventEmails";
import type { CommsMode, PostOfficeDeps } from "./postOffice";
import { saveWords } from "./templates";
import type { Transport, TransportMessage } from "./transport";

/**
 * THE SPANISH DEFAULT AND ITS FRAME, SENT FOR REAL (the email-words work, PR 2 and PR 3). The gathering emails now have platform Spanish
 * (shared/comms/defaults/esGatherings.ts), and an email is Spanish only when its body composed in Spanish. Through the real handler, the real
 * renderer and the real post office: a Spanish-preference member gets the Spanish default (body, frame and date together) while the template is
 * the platform's, and EXACTLY the English once the village has edited it (headers, preferences link and ledger row too); English readers
 * always get the English. All carry the unsubscribe headers and the preferences link, and the ledger key holds neither a subject nor a language.
 */
const configured = testDbConfigured();
let db: TestDb;
let pool: Pool;
const ORIGIN = "https://village.example.test";
const TZ = "America/Costa_Rica";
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
const deps = (): EventEmailDeps => ({ getPool: () => pool, postOffice: office(), timezone: () => TZ, reminderMinutes: () => [1440, 120] });

const fired: CommsTrigger[] = [];
async function deliver(): Promise<void> {
  await new Promise((r) => setTimeout(r, 30));
  for (const t of fired.splice(0)) if (isGatheringTrigger(t)) await handleGatheringTrigger(deps(), t);
}

async function member(id: string, name: string, locale: string | null): Promise<{ id: string; email: string }> {
  const email = `${id}@example.test`;
  await usersRepo(pool).add({ id, name, email, passwordHash: "x", paths: [], prefs: locale ? { locale } : {} });
  return { id, email };
}

const inDays = (d: number, h = 0) => new Date(Date.now() + d * 86_400_000 + h * 3_600_000).toISOString();

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 4 });
  commsSink.register(async (t) => {
    fired.push(t);
  });
  await usersRepo(pool).add({ id: "frame-host", name: "Hana Host", email: "frame-host@example.test", passwordHash: "x", paths: [], prefs: {} });
  await pool.query("INSERT INTO comms_journeys (village_id, journey_key, state, version) VALUES ('local', 'gathering.going', 'on', 1)"); // module-review-ok: seeding the scratch schema: the village turned the journey on
});

afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

describe.skipIf(!configured)("the Spanish default and the Spanish frame, through the post office", () => {
  const mail = (to: string) => sent.filter((m) => m.to === to && /Community supper/.test(m.subject));

  /** What every email carries, in either language: the unsubscribe headers and the preferences link, the same way. */
  const expectCarries = (m: TransportMessage) => {
    expect(m.listUnsubscribe?.url, m.to as string).toContain("/api/comms/unsubscribe?t=");
    expect(m.listUnsubscribe?.mailto, m.to as string).toBe("hello@village.example.test");
    expect(m.html).toContain(`${ORIGIN}/email/preferences?t=`);
    expect(m.text).toContain(`${ORIGIN}/email/preferences?t=`);
    expect(m.kind).toBe("events");
  };

  const expectEnglish = (m: TransportMessage) => {
    expect(m.html).toContain('<html lang="en">');
    expect(m.text).toContain("Choose which emails you get: ");
    expect(m.text).toContain("You're getting this because you said yes to a gathering at");
    expect(m.text).toMatch(/- When: (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Z][a-z]+ \d{1,2} at \d{1,2}:\d\d (AM|PM)/);
    expect(m.html + m.text).not.toMatch(/Usted recibe|Elija qué|Hola |\[es\]| a las? \d/);
    expectCarries(m);
  };

  const expectSpanish = (m: TransportMessage) => {
    expect(m.subject).toBe("Usted viene a Community supper");
    expect(m.html).toContain('<html lang="es">');
    expect(m.text).toContain("Su lugar en Community supper está guardado.");
    expect(m.text).toContain("Elija qué correos recibe: ");
    expect(m.text).toMatch(/Usted recibe este correo porque dijo que sí a un encuentro en /);
    expect(m.text).toMatch(/- Cuándo: (lunes|martes|miércoles|jueves|viernes|sábado|domingo), \d{1,2} de [a-zé]+ a las? \d{1,2}:\d\d [ap]\. m\./);
    expect(m.html + m.text).not.toMatch(/You're|Choose which|\bSeat\b| at \d/);
    expectCarries(m);
  };

  const ledger = async (emails: string[]) => {
    const [rows] = await pool.query<RowDataPacket[]>( // module-review-ok: reading back the scratch schema this suite provisioned
      "SELECT to_email, idempotency_key, status, kind, template_key FROM comms_messages WHERE origin = 'journey' AND template_key = 'gathering.confirm' ORDER BY to_email",
    );
    return rows.filter((r) => emails.includes(String(r.to_email)));
  };

  const expectLedgerShape = async (emails: string[]) => {
    const rows = await ledger(emails);
    expect(rows).toHaveLength(emails.length);
    for (const r of rows) {
      expect(r.status).toBe("sent");
      expect(r.kind).toBe("events");
      expect(r.idempotency_key).toMatch(/^j:gathering\.going:confirm:[A-Za-z0-9_-]+$/);
    }
  };

  it("sends a Spanish-preference member the Spanish default (body, frame and date together) and everyone else exactly the English", async () => {
    const g = await createGathering(pool, { title: "Community supper", startsAt: inDays(3), endsAt: inDays(3, 2), status: "scheduled", locationText: "The common house" } as any, "frame-host");
    await deliver();
    const ana = await member("frame-ana", "Ana Es", "es");
    const sam = await member("frame-sam", "Sam En", "en");
    const lu = await member("frame-lu", "Lu None", null);
    for (const m of [ana, sam, lu]) expect((await rsvp(pool, g.id, m.id, "going")).ok).toBe(true);
    await deliver();

    for (const m of [ana, sam, lu]) expect(mail(m.email), m.email).toHaveLength(1);
    expectSpanish(mail(ana.email)[0]);
    for (const m of [sam, lu]) expectEnglish(mail(m.email)[0]);
    await expectLedgerShape([ana.email, sam.email, lu.email]);
  });

  it("sends a Spanish-preference member EXACTLY the English once the village has edited the email (headers, ledger shape and all)", async () => {
    // The village saves its own words for the confirmation: from then on it is theirs, and the frame stays English with it.
    await saveWords(pool, "gathering.confirm", { subject: "You're coming to {{gathering.title}}", preheader: null, bodyMd: "Hi {{person.firstName}},\n\nSee you at {{gathering.title}}.\n\n- **When:** {{gathering.when}}" }, null);
    const g = await createGathering(pool, { title: "Community supper", startsAt: inDays(4), endsAt: inDays(4, 2), status: "scheduled", locationText: "The common house" } as any, "frame-host");
    await deliver();
    const ana = await member("frame-ana2", "Ana Dos", "es");
    const sam = await member("frame-sam2", "Sam Dos", "en");
    for (const m of [ana, sam]) expect((await rsvp(pool, g.id, m.id, "going")).ok).toBe(true);
    await deliver();

    for (const m of [ana, sam]) {
      expect(mail(m.email), m.email).toHaveLength(1);
      expect(mail(m.email)[0].text).toContain("See you at Community supper.");
      expectEnglish(mail(m.email)[0]);
    }
    // The Spanish member's email is the English member's, but for the name and the signed links.
    const norm = (m: TransportMessage, name: string) => (m.text ?? "").replace(new RegExp(`Hi ${name},`), "Hi X,").replace(/https:\/\/[^\s)]*\?t=[A-Za-z0-9_.-]+/g, "LINK");
    expect(norm(mail(ana.email)[0], "Ana")).toBe(norm(mail(sam.email)[0], "Sam"));
    expect(mail(ana.email)[0].subject).toBe(mail(sam.email)[0].subject);
    await expectLedgerShape([ana.email, sam.email]);
  });
});
