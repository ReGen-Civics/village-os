/**
 * THE ONE-CLICK PAGES ANSWER IN THE READER'S LANGUAGE, OVER REAL HTTP, AGAINST A REAL DATABASE (the email-words work, PR 4, group 2).
 *
 * `/api/comms/action` and `/api/comms/unsubscribe` are not emails: nobody composed them in a language. They answer in the browser's saved
 * choice, then its Accept-Language, then the contact's own language, then the village's default (server/lib/comms/pageLanguage.ts). The
 * handlers are the real ones on a bare express app, the way server/routes/commsPeople.test.ts registers them. No TEST_DATABASE_URL and the
 * suite skips.
 */
import http from "node:http";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { registerAction } from "../lib/comms/actions";
import { cantMakeItAction } from "../lib/comms/cantMakeIt";
import { ensureContact } from "../lib/comms/contacts";
import { signLink } from "../lib/comms/links";
import type { TransportMessage } from "../lib/comms/transport";
import { createGathering, rsvp } from "../lib/gatherings";
import { usersRepo } from "../repos/users";
import { registerPublic, type PublicDeps } from "./commsPeople";

const configured = testDbConfigured();
let db: TestDb;
let pool: mysql.Pool;
let server: http.Server;
let base = "";
const sent: TransportMessage[] = [];

async function q(sql: string, params: unknown[] = []): Promise<any[]> {
  const [rows] = await pool.query<any[]>(sql, params); // module-review-ok: reading back the scratch schema this suite provisioned, which is the assertion
  return rows;
}

async function call(method: string, path: string, opts: { body?: unknown; headers?: Record<string, string> } = {}): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${base}${path}`, { method, headers, body }); // module-review-ok: the test client dialling its own in-process server on 127.0.0.1
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { status: res.status, body: parsed };
}
const t = (token: string) => `?t=${encodeURIComponent(token)}`;
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

let n = 0;
async function contact(locale: string | null): Promise<{ id: string; email: string }> {
  n += 1;
  const email = `page-lang-${n}@example.test`;
  const made = await ensureContact({ getPool: () => pool }, { email, name: "Rowan Reader", source: "resident", ...(locale ? { locale } : {}) });
  return { id: made!.id, email };
}

describe.skipIf(!configured)("the one-click pages answer in the reader's language", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const members = usersRepo(pool);
    const office = {
      getPool: () => pool,
      transport: {
        name: "recording",
        async send(m: TransportMessage) {
          sent.push(m);
          return { ok: true as const, providerId: `prov-${sent.length}` };
        },
      },
      sender: () => "Test Village <hello@village.example.test>",
      hasApiKey: () => true,
      origin: () => "https://village.example.test",
    } as unknown as PublicDeps["commsPostOffice"];
    await members.add({ id: "pl-host", name: "Hana Host", email: "pl-host@example.test", passwordHash: "x", paths: [], prefs: {} });
    await members.add({ id: "pl-es", name: "Rosa Reyes", email: "pl-es@example.test", passwordHash: "x", paths: [], prefs: { locale: "es" } });
    await members.add({ id: "pl-en", name: "Ivy Moved", email: "pl-en@example.test", passwordHash: "x", paths: [], prefs: { locale: "en" } });
    registerAction(cantMakeItAction({ getPool: () => pool, eventsOn: () => true, timezone: () => "America/Costa_Rica" }));
    const app = express();
    app.use(express.json());
    registerPublic(app, {
      overLimit: async () => false,
      clientIp: () => "127.0.0.1",
      authedUser: async () => null,
      getPool: () => pool,
      members,
      commsPostOffice: office,
      deploymentOrigin: () => "https://village.example.test",
      projectName: () => "Test Village",
    } as PublicDeps);
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await pool?.end();
    await db?.drop?.();
  });

  const lettersPage = async (token: string, headers: Record<string, string> = {}) => (await call("GET", `/api/comms/action${t(token)}`, { headers })).body.description;

  it("takes the browser's choice first, then the contact's own language, and English changes nothing", async () => {
    const es = await contact("es");
    const en = await contact("en");
    const esLink = signLink("letters_confirm", { c: es.id }, 7);
    const enLink = signLink("letters_confirm", { c: en.id }, 7);

    // No browser signal: the contact's own language.
    const spanish = await lettersPage(esLink);
    expect(spanish.title).toBe("Cartas de Test Village");
    expect(spanish.paragraphs[0]).toBe("Pulse el botón para empezar a recibir cartas de Test Village: noticias de la gente de aquí, enviadas solo a quienes las piden.");
    expect(spanish.choices.map((c: any) => c.label)).toEqual(["Sí, envíenme cartas", "No, gracias"]);
    const english = await lettersPage(enLink);
    expect(english.title).toBe("Letters from Test Village");
    expect(english.paragraphs).toEqual([
      "Press the button and you will get letters from Test Village: news from the people here, sent only to those who ask for it.",
      "If you did not ask for this, close this page. Nothing happens unless you press.",
    ]);
    expect(english.choices.map((c: any) => c.label)).toEqual(["Yes, send me letters", "No thanks"]);

    // The browser's saved choice outranks the contact; Accept-Language too; a language the platform has no words for says nothing.
    expect((await lettersPage(esLink, { Cookie: "vos_locale=en" })).title).toBe("Letters from Test Village");
    expect((await lettersPage(enLink, { Cookie: "vos_locale=es" })).title).toBe("Cartas de Test Village");
    expect((await lettersPage(enLink, { "Accept-Language": "es-CR,es;q=0.9" })).title).toBe("Cartas de Test Village");
    expect((await lettersPage(esLink, { "Accept-Language": "en-US,en;q=0.9" })).title).toBe("Letters from Test Village");
    expect((await lettersPage(esLink, { "Accept-Language": "de, fr;q=0.9" })).title).toBe("Cartas de Test Village");
  });

  it("a Spanish email opened in an English browser: the page and the sentence are ALWAYS in the one language the client draws in", async () => {
    // The client's own rule (client/src/i18n/LocaleProvider.tsx, shared/i18nResolve.ts): the saved choice, then the browser's list, then the
    // village's default, then English. It never reads the address book, so a contact whose language is Spanish, opened in a browser that says
    // English, is drawn in ENGLISH by the client, and the server's sentences must be English too. The page says which it is (`lang`).
    const es = await contact("es");
    const link = signLink("letters_confirm", { c: es.id }, 7);
    const en = { "Accept-Language": "en-US,en;q=0.9" };
    const inEnglish = (await call("GET", `/api/comms/action${t(link)}&lang=en`, { headers: en })).body.description;
    expect(inEnglish.title).toBe("Letters from Test Village");
    expect(inEnglish.choices.map((c: any) => c.label)).toEqual(["Yes, send me letters", "No thanks"]);
    // The same contact when the client IS drawing in Spanish (a Spanish browser, or a saved choice): all Spanish.
    const inSpanish = (await call("GET", `/api/comms/action${t(link)}&lang=es`, { headers: en })).body.description;
    expect(inSpanish.title).toBe("Cartas de Test Village");
    // Every route the page calls takes the same `lang`, so the unsubscribe sentence and the preferences notice agree with the page.
    const unsub = signLink("unsubscribe", { c: es.id, k: "letters" }, 365);
    expect((await call("POST", `/api/comms/unsubscribe${t(unsub)}&lang=en`, { body: {} })).body.sentence).toBe("Done. You will not get letters from Test Village.");
    expect((await call("POST", `/api/comms/unsubscribe${t(unsub)}&lang=es`, { body: {} })).body.sentence).toBe("Listo. Usted no recibirá cartas de Test Village.");
    expect((await call("GET", `/api/comms/unsubscribe${t(unsub)}&lang=en`)).body.view.label).toBe("Letters");
    // A language the platform has no words for (the client's catalog falls back to English too): English, never the contact's Spanish.
    expect((await call("GET", `/api/comms/action${t(link)}&lang=fr`)).body.description.title).toBe("Letters from Test Village");
    // The page's own language always wins over a stale cookie or the contact.
    expect((await call("GET", `/api/comms/action${t(link)}&lang=en`, { headers: { Cookie: "vos_locale=es" } })).body.description.title).toBe("Letters from Test Village");
  });

  it("a hints lookup that throws never breaks a page: it is not even asked when the page sent its language", async () => {
    let asked = 0;
    registerAction({
      purpose: "rsvp_next",
      describe: async (_payload, ctx) => ({ purpose: "rsvp_next", title: String(ctx.lang), paragraphs: [], choices: [], current: null }),
      act: async () => ({ ok: false, status: 400, error: "no" }),
      hints: async () => {
        asked += 1;
        throw new Error("the address book is down");
      },
    });
    const link = signLink("rsvp_next", { e: "ev-none", p: "someone" }, 30);
    expect((await call("GET", `/api/comms/action${t(link)}&lang=es`)).body.description.title).toBe("es");
    expect(asked, "the page said its language, so nobody was asked who the link is about").toBe(0);
    // Nothing sent, nothing in the browser: the lookup IS asked, it throws, and the page still answers (in English).
    const unsent = await call("GET", `/api/comms/action${t(link)}`);
    expect(unsent.status).toBe(200);
    expect(unsent.body.description.title).toBe("en");
    expect(asked).toBe(1);
  });

  it("records the words the person actually saw as the evidence of a yes, in the language of the page", async () => {
    const es = await contact("es");
    const link = signLink("letters_confirm", { c: es.id }, 7);
    const yes = await call("POST", `/api/comms/action${t(link)}`, { body: { choice: "yes" } });
    expect(yes.status, JSON.stringify(yes.body)).toBe(200);
    expect(yes.body.outcome.title).toBe("Sus cartas están activadas");
    expect(yes.body.outcome.paragraphs).toEqual(["Gracias. La próxima carta de Test Village le llegará."]);
    expect(yes.body.outcome.description.title).toBe("Usted recibe cartas de Test Village");
    const stored = JSON.stringify(await q("SELECT * FROM comms_permissions WHERE contact_id = ? AND kind = 'letters'", [es.id]));
    expect(stored).toContain("Pulse el botón para empezar a recibir cartas de Test Village");

    const en = await contact("en");
    const enYes = await call("POST", `/api/comms/action${t(signLink("letters_confirm", { c: en.id }, 7))}`, { body: { choice: "yes" } });
    expect(enYes.body.outcome).toMatchObject({ title: "Your letters are on", paragraphs: ["Thank you. The next letter from Test Village will reach you."] });
    expect(JSON.stringify(await q("SELECT * FROM comms_permissions WHERE contact_id = ? AND kind = 'letters'", [en.id]))).toContain("Press the button and you will get letters from Test Village");
  });

  it("says the unsubscribe answer in the page's language, and the English exactly as it was", async () => {
    const es = await contact("es");
    const link = signLink("unsubscribe", { c: es.id, k: "letters" }, 365);
    const view = await call("GET", `/api/comms/unsubscribe${t(link)}`);
    expect(view.body.view).toMatchObject({ kind: "letters", label: "Cartas", village: "Test Village" });
    const done = await call("POST", `/api/comms/unsubscribe${t(link)}`, { body: {} });
    expect(done.body.sentence).toBe("Listo. Usted no recibirá cartas de Test Village.");

    const en = await contact("en");
    const enLink = signLink("unsubscribe", { c: en.id, k: "letters" }, 365);
    expect((await call("GET", `/api/comms/unsubscribe${t(enLink)}`)).body.view).toMatchObject({ label: "Letters" });
    expect((await call("POST", `/api/comms/unsubscribe${t(enLink)}`, { body: {} })).body.sentence).toBe("Done. You will not get letters from Test Village.");
    // The browser's own choice wins here too.
    const other = await contact("en");
    const otherLink = signLink("unsubscribe", { c: other.id }, 365);
    expect((await call("POST", `/api/comms/unsubscribe${t(otherLink)}`, { body: {}, headers: { Cookie: "vos_locale=es" } })).body.sentence).toBe(
      "Listo. Test Village solo le enviará los correos que usted pida, como un enlace de contraseña.",
    );
  });

  it("answers the preferences page's own notices in the page's language", async () => {
    const es = await contact("es");
    const link = signLink("preferences", { c: es.id }, 365);
    const view = await call("GET", `/api/comms/preferences${t(link)}`);
    expect(view.body.view.kinds.find((k: any) => k.kind === "letters").note).toBe("Primero le enviamos un correo para confirmar.");
    const stop = await call("POST", `/api/comms/preferences${t(link)}`, { body: { stopEverything: true } });
    expect(stop.body.notice).toBe("Listo. Solo seguirán llegando los correos que usted pide, como un enlace de contraseña.");
    const refused = await call("POST", `/api/comms/preferences${t(link)}`, { body: { pause: true } });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("Usted nos pidió detener todo correo. Pulse Empezar de nuevo primero.");
    const again = await call("POST", `/api/comms/preferences${t(link)}`, { body: { startAgain: true } });
    expect(again.body.notice).toBe("El correo de la aldea puede volver a llegarle.");

    const en = await contact("en");
    const enLink = signLink("preferences", { c: en.id }, 365);
    expect((await call("GET", `/api/comms/preferences${t(enLink)}`)).body.view.kinds.find((k: any) => k.kind === "letters").note).toBe("We send you an email to confirm first.");
    expect((await call("POST", `/api/comms/preferences${t(enLink)}`, { body: { stopEverything: true } })).body.notice).toBe(
      "Done. The only email that still comes is the kind you ask for, like a password link.",
    );
  });

  it("gives a seat back in the member's own language, and says so on the second press", async () => {
    const g = await createGathering(
      pool,
      // A FIXED hour, never the clock's: 19:00 UTC is one o'clock in the village's zone (America/Costa_Rica), where Spanish says "a la 1:00", not "a las".
      { title: "Cena comunitaria", startsAt: "2099-01-15T19:00:00.000Z", endsAt: "2099-01-15T20:00:00.000Z", status: "scheduled", locationText: "La casa común" } as any,
      "pl-host",
    );
    for (const id of ["pl-es", "pl-en"]) expect((await rsvp(pool, g.id, id, "going")).ok).toBe(true);

    const esLink = signLink("cant_make_it", { e: g.id, p: "pl-es" }, 30);
    const page = (await call("GET", `/api/comms/action${t(esLink)}`)).body.description;
    expect(page.title).toBe("¿No puede asistir a Cena comunitaria?");
    expect(page.paragraphs[1]).toBe("Devuelva su lugar y pasa a la siguiente persona en espera.");
    expect(page.paragraphs[0]).toMatch(/^[A-ZÁÉÍÓÚ][a-záéíóú]+, 15 de enero a la 1:00 p\. m\.$/);
    expect(page.choices[0].label).toBe("Devolver mi lugar");
    const back = await call("POST", `/api/comms/action${t(esLink)}`, { body: { choice: "cant" } });
    expect(back.body.outcome.title).toBe("Lugar devuelto");
    expect(back.body.outcome.paragraphs[0]).toMatch(/^Su lugar en Cena comunitaria \(el [a-záéíóú]+, 15 de enero a la 1:00 p\. m\.\) pasa a la siguiente persona en espera\.$/);
    const again = (await call("GET", `/api/comms/action${t(esLink)}`)).body.description;
    expect(again.title).toBe("Sin lugar reservado");
    expect(again.paragraphs[1]).toBe("Si al final quiere asistir, diga que sí en el calendario.");

    const enLink = signLink("cant_make_it", { e: g.id, p: "pl-en" }, 30);
    const enPage = (await call("GET", `/api/comms/action${t(enLink)}`)).body.description;
    expect(enPage.title).toBe("Can't make it to Cena comunitaria?");
    expect(enPage.choices[0].label).toBe("Give my seat back");
    expect((await call("POST", `/api/comms/action${t(enLink)}`, { body: { choice: "cant" } })).body.outcome.title).toBe("Seat given back");
    expect((await call("GET", `/api/comms/action${t(enLink)}`)).body.description.title).toBe("No seat held");
  });
});
