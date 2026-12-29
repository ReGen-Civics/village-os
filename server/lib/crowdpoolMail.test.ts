/**
 * The crowdpool's letters (tasks.md ENGINE-7): one stable key per letter, a retried send is a duplicate, the
 * shortlist letter names the preference, every letter carries the disclaimer.
 *
 * The fake post office below keeps the one property of the real one these tests lean on: a second row under a key
 * it already holds answers `duplicate` and sends nothing (server/lib/comms/postOffice.ts, `ledgerKey` and the
 * unique index on `comms_messages`). Everything else about the post office is its own suite's.
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { addInterest, campaignById, insertCampaign } from "../repos/crowdpool";
import { insertOffer, moveOffer, offerById, offerValueVersion, type OfferBody } from "../repos/crowdpoolOffers";
import { addAgreementVersion } from "../repos/crowdpool";
import { defaultCampaignSettings, emptyValueTable, type OfferPart } from "../../shared/crowdpool";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import {
  CROWDPOOL_DISCLAIMER_DEFAULT,
  CROWDPOOL_LETTERS,
  DEFAULT_CROWDPOOL_DISCLAIMER,
  LETTER_WORDS,
  crowdpoolLanguageOf,
  crowdpoolLetterHandler,
  crowdpoolLetterListener,
  crowdpoolLetter,
  campaignLetterBase,
  crowdpoolMailKey,
  sendCrowdpoolLetter,
  valueChangeMark,
  valueLetterMark,
  addOnAnswerMark,
  WRAP_LONG_WORDS,
  deliveryPlanLines,
  letterMoney,
  letterPartsOf,
  villageDay,
  villageMoment,
  zoneWords,
  type CrowdpoolLetterInput,
  type LetterDetails,
  type LetterPart,
} from "./crowdpoolMail";
import { TEST_LINE, TEST_SUBJECT } from "./crowdpoolTestMark";

function fakePostOffice() {
  const sent: OutgoingEmail[] = [];
  const keys = new Set<string>();
  return {
    sent,
    async postEmail(e: OutgoingEmail): Promise<PostResult> {
      if (keys.has(e.idempotencyKey)) return { status: "duplicate", messageId: null };
      keys.add(e.idempotencyKey);
      sent.push(e);
      return { status: "sent", messageId: `m-${sent.length}` };
    },
  };
}

const CONFIRM_BY = new Date("2027-03-15T20:00:00Z");

/** Walk 3's offer: a role, $50,000 of cash and a small tractor, as the letters name them. */
const TRACTOR: LetterPart = { kind: "equipment", name: "small tractor", quantity: 1, mode: "give", valueMinor: 1_800_000 };
const PARTS: LetterPart[] = [
  { kind: "role", name: "Permaculture Steward", commitmentPct: 50, years: 7, valueMinor: 30_302_900 },
  { kind: "cash", name: null, valueMinor: 5_000_000 },
  TRACTOR,
];
const ACCEPTED: LetterDetails = { event: "accepted", confirmBy: CONFIRM_BY, lotLabel: "Studio home S03", parts: PARTS, currency: "USD" };
const CONFIRMED: Extract<LetterDetails, { event: "confirmed" }> = {
  event: "confirmed",
  place: "lot",
  lotLabel: "Studio home S03",
  parts: PARTS,
  currency: "USD",
  plan: [
    { part: PARTS[0] as LetterPart, firstOn: "2027-01-14", lastOn: "2033-12-14", count: 84 },
    { part: PARTS[1] as LetterPart, firstOn: "2028-01-14", lastOn: "2028-01-14", count: 1 },
    { part: TRACTOR, firstOn: null, lastOn: null, count: 0 },
  ],
  agreement: { version: 1, title: "Acuerdo", body: "Uno.\r\n\r\nDos.\n\n\n" },
};

const base = (details: LetterDetails, over: Partial<CrowdpoolLetterInput> = {}): CrowdpoolLetterInput => ({
  scope: "off-1",
  details,
  to: { email: "someone@examples.invalid", name: "Ada Person" },
  villageName: "Test Village",
  campaignTitle: "Founding",
  link: "https://village.example/crowdpool/offer/off-1",
  timeZone: "America/Costa_Rica",
  disclaimer: { text: "Crowdpooling here is for co-founders. Investors use the investor route.", investorUrl: "https://village.example/invest" },
  test: false,
  ...over,
});

const EVERY: LetterDetails[] = [
  { event: "receipt", editableUntil: "2027-02-01" },
  { event: "shortlisted", lotLabel: "C1", preferenceRank: 2 },
  { event: "waitlisted", position: 3, reason: "Two offers ranked this lot first." },
  { event: "declined", reason: "The role is already filled.", alternative: "Offer the kitchen role instead." },
  ACCEPTED,
  { event: "reminder", mark: "7", confirmBy: CONFIRM_BY },
  { event: "lapsed", closedAt: CONFIRM_BY },
  { event: "place-offered", confirmBy: CONFIRM_BY },
  { event: "reconfirm", changes: ["Your lot's minimum changed."] },
  { event: "behind", deliveryId: "dl-9", part: { kind: "equipment", unit: "tractor" }, dueOn: "2027-04-01" },
  { event: "offers-open", emailKey: "ek-1" },
  { event: "holder-confirm", mark: "a1b2c3" },
  { event: "value-changed", mark: "f00d1234", change: { part: TRACTOR, fromMinor: 1_800_000, toMinor: 1_500_000 }, currency: "USD" },
  { event: "add-on-answered", mark: "g2.accepted", answer: "accepted", part: { kind: "equipment", unit: "tractor" } },
  CONFIRMED,
  { event: "left", named: null, lastDay: "2027-06-16", reason: "Moving home.", rule: "kept", running: [{ name: "Permaculture Steward", whose: null, startOn: "2027-06-11", daysWorked: 5, daysInPeriod: 30, countedMinor: 250_00, paused: false }], notDone: [], payments: [], currency: "USD" },
];

describe("K63: the letter to somebody who left after confirming", () => {
  const period = { name: null, whose: null, startOn: "2027-06-11", daysWorked: 5, daysInPeriod: 30, countedMinor: 250_00, paused: false };
  const line = (kind: string, name: string | null, whose: string | null = null) => ({ kind, name, whose, dueOn: "2027-05-20", valueMinor: 300_00 });
  const letter = (over: Partial<Extract<LetterDetails, { event: "left" }>> = {}, lang: "en" | "es" = "en", test = false) =>
    crowdpoolLetter(base({ event: "left", named: null, lastDay: "2027-06-16", reason: "Moving home.", rule: "kept", running: [period], notDone: [], payments: [], currency: "USD", ...over }, { lang, test }));

  it("says the last day, the reason, the part counted, and that what was delivered before stays, in both languages", () => {
    const en = letter({ running: [{ ...period, name: "Permaculture Steward" }] });
    expect([en.idempotencyKey, en.origin, en.subject]).toEqual(["cp:off-1:left", "crowdpool.left", "Your leaving is recorded: Founding"]);
    expect(en.text).toContain("A steward recorded that you are leaving Founding. Your last day: 16 June 2027.\n\nThe steward's reason: Moving home.\n\nYour role period (Permaculture Steward) that began on 11 June 2027: 5 of its 30 days were worked. That part is counted: $250.\n\nEverything you delivered before keeps what it earned.");
    const es = letter({}, "es");
    expect(es.subject).toBe("Su salida quedó registrada: Founding");
    for (const words of ["Su último día: 16 de junio de 2027.", "El motivo del custodio: Moving home.", `El período de su rol que empezó el 11 de junio de 2027: 5 de sus 30 días se trabajaron. Esa parte se cuenta: ${letterMoney(250_00, "USD", "es")}.`, "Todo lo que entregó antes conserva lo que ganó."]) expect(es.text, words).toContain(words);
  });

  it("says when nothing is counted: the campaign counts no unfinished period, the period was paused, or no day of it was worked", () => {
    const lost = { rule: "lost" as const, running: [{ ...period, countedMinor: 0 }] };
    expect(letter(lost).text).toContain("was left unfinished, and this campaign does not count an unfinished period.");
    expect(letter(lost, "es").text).toContain("quedó sin terminar, y esta campaña no cuenta un período sin terminar.");
    const paused = { running: [{ ...period, paused: true, daysWorked: 0, countedMinor: 0 }] };
    expect(letter(paused).text).toContain("was paused, so no days in it are counted.");
    expect(letter(paused, "es").text).toContain("estaba en pausa, así que no se cuenta ningún día de él.");
    expect(letter({ running: [{ ...period, daysWorked: 0, countedMinor: 0 }] }).text).not.toContain("role period");
  });

  it("K65.4 and K66.4: names each thing not done or with no arrival recorded, never as not received, and says a recorded payment goes on and may still need their yes", () => {
    const over = { notDone: [line("role", "Host"), line("cash", null), line("equipment", "small tractor")], payments: [line("cash", null), line("materials", null)] };
    const en = letter(over).text;
    for (const words of [
      "Your role period (Host) due 20 May 2027 was recorded as not done.",
      "Your payment of $300, due 20 May 2027: no arrival recorded.",
      "Your small tractor, due 20 May 2027: no arrival recorded.",
      "Your payment of $300: already recorded, and it goes on. It may still need your yes, on the page linked below.",
      "Your materials: already recorded, and it goes on.",
    ]) expect(en, words).toContain(words);
    const es = letter(over, "es").text;
    for (const words of [
      "El período de su rol (Host) con fecha 20 de mayo de 2027 quedó registrado como no hecho.",
      `Su pago de ${letterMoney(300_00, "USD", "es")}, con fecha 20 de mayo de 2027: sin llegada registrada.`,
      "Su aporte (small tractor), con fecha 20 de mayo de 2027: sin llegada registrada.",
      `Su pago de ${letterMoney(300_00, "USD", "es")}: ya está registrado y sigue su curso. Es posible que aún necesite su sí, en la página enlazada abajo.`,
    ]) expect(es, words).toContain(words);
    expect(`${en} ${es}`).not.toMatch(/not received|no recibid/);
    // With neither, the letter says neither.
    expect(letter().text).not.toMatch(/recorded as|already recorded/);
  });

  it("K65.7: says whose each line is when it is somebody else's, and a named person's letter is about their own part, without the reason", () => {
    const theirs = letter({ running: [{ ...period, name: "Host", whose: "Pia" }], notDone: [line("role", "Host", "Pia")], payments: [line("cash", null, "Pia")] }).text;
    for (const words of ["The role period (Host, Pia) that began on 11 June 2027", "The role period (Host, Pia) due 20 May 2027 was recorded as not done.", "From Pia: payment of $300. Already recorded, and it goes on."]) expect(theirs, words).toContain(words);
    expect(theirs).not.toContain("your yes");
    const [en, es] = [letter({ named: "h2" }), letter({ named: "h2" }, "es")];
    expect([en.idempotencyKey, en.subject, es.subject]).toEqual(["cp:off-1:left:h2", "An offer that names you has ended: Founding", "Terminó una oferta que le nombra: Founding"]);
    expect(en.text).toContain("Your last day: 16 June 2027. This letter is about your own part of it.");
    for (const l of [en, es]) expect(l.text).not.toContain("Moving home.");
    // A ref no key may hold still makes one letter a person.
    expect(letter({ named: "h 2:x" }).idempotencyKey).toMatch(/^cp:off-1:left:[0-9a-f]{32}$/);
  });

  it("K46: says TEST where it is one, and never says that anything can be sold", () => {
    expect([letter({}, "en", true).subject, letter({}, "es", true).subject]).toEqual(["TEST: Your leaving is recorded: Founding", "PRUEBA: Su salida quedó registrada: Founding"]);
    for (const l of [letter(), letter({}, "es")]) expect(l.text).not.toMatch(/\b(sell|sold|vend\w+|transfer\w*)\b/i);
  });
});

describe("the letters listener returns at once (ADV at the integration head)", () => {
  const base = { postEmail: async (): Promise<PostResult> => ({ status: "sent", messageId: "m1" }), villageName: () => "V", timeZone: () => "UTC", origin: () => "https://village.example" };

  it("an act's request never waits on its letters: the work goes on in the background", async () => {
    // A store that never answers: awaited, the act's request would hang with it.
    const stuck = { query: () => new Promise(() => {}) } as unknown as mysql.Pool;
    const work: Array<Promise<void>> = [];
    const listen = crowdpoolLetterListener({ ...base, pool: stuck, inBackground: (w) => void work.push(w) });
    const answer = await Promise.race([listen({ kind: "campaign-opened", campaignId: "camp-1" }).then(() => "returned"), new Promise((r) => setTimeout(() => r("waited"), 200))]);
    expect(answer).toBe("returned");
    expect(work).toHaveLength(1);
  });

  it("a letter that fails is logged and never thrown, at the act or later", async () => {
    const broken = { query: () => Promise.reject(new Error("the store is gone")) } as unknown as mysql.Pool;
    const work: Array<Promise<void>> = [];
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const listen = crowdpoolLetterListener({ ...base, pool: broken, inBackground: (w) => void work.push(w) });
      await expect(listen({ kind: "campaign-opened", campaignId: "camp-1" })).resolves.toBeUndefined();
      await expect(Promise.all(work)).resolves.toBeDefined();
      expect(logged).toHaveBeenCalledTimes(1);
      expect(String(logged.mock.calls[0][0])).toContain("campaign-opened");
    } finally {
      logged.mockRestore();
    }
  });
});

describe("a crowdpool letter's key", () => {
  it("is cp:<offer>:<event>, with the mark after when one offer can hold more than one", () => {
    expect(crowdpoolMailKey("off-1", "accepted")).toBe("cp:off-1:accepted");
    expect(crowdpoolMailKey("off-1", "reminder", "12")).toBe("cp:off-1:reminder:12");
    expect(crowdpoolLetter(base({ event: "behind", deliveryId: "dl-9", part: { kind: "other", unit: null }, dueOn: "2027-04-01" })).idempotencyKey).toBe("cp:off-1:behind:dl-9");
  });

  it("refuses an id that could forge another key, so no two letters can share one by accident", () => {
    expect(() => crowdpoolMailKey("off:1", "accepted")).toThrow();
    expect(() => crowdpoolMailKey("off-1", "reminder", "7:x")).toThrow();
    expect(() => crowdpoolMailKey("", "accepted")).toThrow();
  });

  it("is the same for the same facts and different for every event, so each letter sends once and only once", () => {
    const keys = EVERY.map((d) => crowdpoolLetter(base(d)).idempotencyKey);
    expect(new Set(keys).size).toBe(EVERY.length);
    // Built again from the same facts, at another moment: the same keys.
    expect(EVERY.map((d) => crowdpoolLetter(base(d)).idempotencyKey)).toEqual(keys);
    // Every event the module knows is covered by this table.
    expect(new Set(EVERY.map((d) => d.event))).toEqual(new Set(CROWDPOOL_LETTERS));
  });

  it("K35 a: a value change's mark is the offer's value version, so the dedupe is the offer and its version", () => {
    const v1 = "val-0123456789abcdef0123456789abcdef";
    const v2 = "val-fedcba9876543210fedcba9876543210";
    expect(valueChangeMark(v1)).toBe(v1);
    const key = (version: string) => crowdpoolLetter(base({ event: "value-changed", mark: valueChangeMark(version), change: null, currency: "USD" })).idempotencyKey;
    expect(key(v1)).toBe(`cp:off-1:value-changed:${v1}`);
    expect(key(v1)).toBe(key(` ${v1} `));
    expect(key(v1)).not.toBe(key(v2));
    // A version that is not a plain id still makes a key that cannot forge another.
    expect(valueChangeMark("v:1/2")).toMatch(/^[0-9a-f]{32}$/);
    expect(() => key("v:1/2")).not.toThrow();
  });

  it("K35 a: the value-change letter asks the person to read their offer again before they confirm, in English and in Spanish", () => {
    const en = crowdpoolLetter(base({ event: "value-changed", mark: "f00d1234", change: null, currency: "USD" }));
    expect(en.subject).toBe("A value in your offer changed: Founding");
    expect(en.text).toContain("A steward changed a value in your offer to Founding.");
    expect(en.text).toContain("Please read your offer again before you confirm.");
    const es = crowdpoolLetter(base({ event: "value-changed", mark: "f00d1234", change: null, currency: "USD" }, { lang: "es" }));
    expect(es.subject).toBe("Cambió un valor en su oferta: Founding");
    expect(es.text).toContain("Un custodio cambió un valor en su oferta para Founding.");
    expect(es.idempotencyKey).toBe(en.idempotencyKey);
  });

  it("K39 b: a value letter is keyed by the move's act id, so a figure that moves back to an earlier one is still told", () => {
    const v8 = "val-00000000000000000000000000000008";
    const v6 = "val-00000000000000000000000000000006";
    const key = (actId: unknown, version: string) => crowdpoolLetter(base({ event: "value-changed", mark: valueLetterMark(actId, version), change: null, currency: "EUR" })).idempotencyKey;
    // ADV's W21a: 8,000, then 6,000, then 8,000 again. The versions repeat; the moves do not, so three letters.
    const keys = [key("act-1", v8), key("act-2", v6), key("act-3", v8)];
    expect(new Set(keys).size).toBe(3);
    expect(keys[0]).toBe("cp:off-1:value-changed:act-1");
    // The same move told twice is one letter.
    expect(key("act-3", v8)).toBe(keys[2]);
    // No act id (an older act): the version, as before.
    expect(key(undefined, v8)).toBe(`cp:off-1:value-changed:${v8}`);
    expect(key("  ", v8)).toBe(`cp:off-1:value-changed:${v8}`);
    // An act id that is not a plain id still makes a key that cannot forge another.
    expect(valueLetterMark("act:1/2", v8)).toMatch(/^[0-9a-f]{32}$/);
  });

  it("an add-on's answer is one letter per add-on and answer: accepted and declined, or two add-ons, never share a key", () => {
    expect(addOnAnswerMark("g2", "accepted")).toBe("g2.accepted");
    const key = (partId: string, answer: "accepted" | "declined") => crowdpoolLetter(base({ event: "add-on-answered", mark: addOnAnswerMark(partId, answer), answer, part: { kind: "land", unit: null } })).idempotencyKey;
    expect(key("g2", "accepted")).toBe("cp:off-1:add-on-answered:g2.accepted");
    expect(new Set([key("g2", "accepted"), key("g2", "declined"), key("g3", "accepted")]).size).toBe(3);
    // A part id that is not a plain id still makes a key that cannot forge another.
    expect(addOnAnswerMark("g:2", "declined")).toMatch(/^[0-9a-f]{32}$/);
    expect(() => key("g:2", "declined")).not.toThrow();
  });

  it("an add-on's letter says accepted or declined, names the part in the person's own word, and carries no figure, in English and Spanish", () => {
    const letter = (answer: "accepted" | "declined", lang?: "es", part = { kind: "equipment", unit: "tractor" as string | null }) =>
      crowdpoolLetter(base({ event: "add-on-answered", mark: addOnAnswerMark("g2", answer), answer, part }, lang ? { lang } : {}));
    const yes = letter("accepted");
    expect(yes.subject).toBe("Your add-on was accepted: Founding");
    expect(yes.text).toContain("A steward accepted what you added to your offer to Founding (tractor). It now counts toward your offer.");
    const no = letter("declined");
    expect(no.subject).toBe("About your add-on: Founding");
    expect(no.text).toContain("A steward declined what you added to your offer to Founding (tractor). It counts toward nothing, and the rest of your offer stays as it is.");
    expect(letter("accepted", "es").subject).toBe("Su añadido fue aceptado: Founding");
    expect(letter("accepted", "es").text).toContain("Un custodio aceptó lo que usted añadió a su oferta para Founding (tractor).");
    expect(letter("declined", "es").text).toContain("Un custodio rechazó lo que usted añadió a su oferta para Founding (tractor). No cuenta para nada");
    // With no unit word, the part's kind in the letter's own language.
    expect(letter("accepted", undefined, { kind: "cash", unit: null }).text).toContain("(a payment)");
    expect(letter("declined", "es", { kind: "land", unit: null }).text).toContain("(terreno)");
    // The link to the offer, and no figure anywhere in the words the steward's answer adds.
    for (const e of [yes, no, letter("accepted", "es"), letter("declined", "es")]) {
      expect(e.text).toContain("https://village.example/crowdpool/offer/off-1");
      expect(e.subject + e.text.split("\n\n").slice(0, 3).join(" ")).not.toMatch(/\d/);
    }
  });

  it("tells the three reminders apart", () => {
    const k = (mark: "7" | "12" | "last") => crowdpoolLetter(base({ event: "reminder", mark, confirmBy: CONFIRM_BY })).idempotencyKey;
    expect(new Set([k("7"), k("12"), k("last")]).size).toBe(3);
  });
});

describe("sending a letter", () => {
  it("sends once: a retried send is the post office's duplicate and nothing goes twice", async () => {
    const po = fakePostOffice();
    const first = await sendCrowdpoolLetter(po, base(ACCEPTED));
    const again = await sendCrowdpoolLetter(po, base(ACCEPTED));
    expect(first.status).toBe("sent");
    expect(again.status).toBe("duplicate");
    expect(po.sent).toHaveLength(1);
  });

  it("sends nothing to a blank address and says so", async () => {
    const po = fakePostOffice();
    const r = await sendCrowdpoolLetter(po, base(ACCEPTED, { to: { email: "   " } }));
    expect(r.status).toBe("skipped");
    expect(po.sent).toHaveLength(0);
  });

  it("is essential mail about the person's own offer, with the crowdpool as its origin", () => {
    const e = crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" }));
    expect(e.kind).toBe("essential");
    expect(e.origin).toBe("crowdpool.receipt");
  });
});

describe("walk 3, fix wave 5: the lot, the offer, the figures and the time, as a person says them", () => {
  /** A figure in Spanish keeps its number and currency together with a no-break space (or ICU's narrow one); read as a space here. */
  const flat = (t: string) => t.replace(/[\u00a0\u202f]/g, " ");
  it("W22: the zone is its place's time in each language; a zone with no place in its name is written as it is", () => {
    expect(zoneWords("America/Costa_Rica")).toBe("Costa Rica time");
    expect(zoneWords("America/Costa_Rica", "es")).toBe("hora de Costa Rica");
    expect(zoneWords("America/Argentina/Buenos_Aires")).toBe("Buenos Aires time");
    expect(zoneWords("UTC")).toBe("UTC");
    expect(zoneWords("Etc/GMT+5")).toBe("Etc/GMT+5");
    expect(zoneWords(" ")).toBe("UTC");
    expect(villageMoment(CONFIRM_BY, "America/Costa_Rica")).toMatch(/14:00 \(Costa Rica time\)$/);
    expect(villageMoment(CONFIRM_BY, "America/Costa_Rica", "es")).toMatch(/14:00 \(hora de Costa Rica\)$/);
  });

  it("W29: every figure is in whole units rounded down, MEMBER's rule, in the campaign's currency", () => {
    expect(letterMoney(1_800_000, "USD")).toBe("$18,000");
    // Walk 4's role: $207,791.31 reads $207,791, never more than counts; 99 cents never round a figure up.
    expect(letterMoney(20_779_131, "USD")).toBe("$207,791");
    expect(letterMoney(6_183_499, "USD")).toBe("$61,834");
    // K44 b: above 0 and under one unit, its cents: nothing that counts reads "$0".
    expect(letterMoney(99, "USD")).toBe("$0.99");
    expect(letterMoney(50, "EUR")).toBe("€0.50");
    expect(letterMoney(0, "USD")).toBe("$0");
    expect(letterMoney(150, "USD")).toBe("$1");
    expect(letterMoney(1_800_000, "USD", "es")).toMatch(/^18\.000\sUS\$$/);
    expect(letterMoney(1_800_000, "JPY")).toBe("¥1,800,000");
    expect(letterMoney(20_779_131, "USD", "es")).toMatch(/^207\.791\sUS\$$/);
  });

  it("W22: the accepted letter names the lot and the offer, each part with its figure, beside the deadline in Costa Rica time", () => {
    const en = crowdpoolLetter(base(ACCEPTED)).text;
    expect(en).toContain("Your offer to Founding has been accepted. Your lot: Studio home S03.");
    expect(en).toContain("Your offer:\n- Permaculture Steward, 50% for 7 years: $303,029\n- Cash: $50,000\n- 1 small tractor, given: $18,000");
    // W29: a role's value worked out to the cent reads in whole dollars.
    expect(crowdpoolLetter(base({ ...ACCEPTED, parts: [{ kind: "role", name: "Local Liaison", commitmentPct: 60, years: 7, valueMinor: 20_779_131 }] })).text).toContain("- Local Liaison, 60% for 7 years: $207,791");
    expect(en).toContain("(Costa Rica time). Confirming means accepting the co-founder agreement shown there.");
    const es = flat(crowdpoolLetter(base(ACCEPTED, { lang: "es" })).text);
    expect(es).toContain("Su oferta para Founding fue aceptada. Su lote: Studio home S03.");
    expect(es).toContain("- Permaculture Steward, 50 % durante 7 años: 303.029 US$");
    expect(es).toContain("- 1 small tractor, donado: 18.000 US$");
    expect(es).toContain("(hora de Costa Rica)");
    // No lot (a seat), and a thing with no figure yet: no lot line, and the part says its value waits.
    const seat = crowdpoolLetter(base({ ...ACCEPTED, lotLabel: null, parts: [{ ...TRACTOR, mode: "lend", valueMinor: null }] })).text;
    expect(seat).not.toContain("Your lot");
    expect(seat).toContain("- 1 small tractor, lent, its value not agreed yet");
  });

  it("W21: the value letter names the part and its figures, from and to; an act with no figures names its value now", () => {
    const letter = (change: Extract<LetterDetails, { event: "value-changed" }>["change"], lang?: "es") =>
      flat(crowdpoolLetter(base({ event: "value-changed", mark: "f00d1234", change, currency: "USD" }, lang ? { lang } : {})).text);
    expect(letter({ part: TRACTOR, fromMinor: 1_800_000, toMinor: 1_500_000 })).toContain("A steward changed a value in your offer to Founding.\n- Your small tractor: $18,000 to $15,000");
    expect(letter({ part: TRACTOR, fromMinor: 1_800_000, toMinor: 1_500_000 }, "es")).toContain("- Su aporte (small tractor): 18.000 US$ a 15.000 US$");
    expect(letter({ part: TRACTOR, toMinor: 1_500_000 })).toContain("- Your small tractor: now $15,000");
    // K41 b: a move inside one whole unit shows both figures with their cents; across units, whole units as ever.
    const eur = (change: Extract<LetterDetails, { event: "value-changed" }>["change"], lang?: "es") =>
      flat(crowdpoolLetter(base({ event: "value-changed", mark: "f00d1234", change, currency: "EUR" }, lang ? { lang } : {})).text);
    expect(eur({ part: TRACTOR, fromMinor: 799_999, toMinor: 799_950 })).toContain("- Your small tractor: €7,999.99 to €7,999.50");
    expect(eur({ part: TRACTOR, fromMinor: 799_999, toMinor: 799_950 }, "es")).toContain("- Su aporte (small tractor): 7999,99 € a 7999,50 €");
    expect(eur({ part: TRACTOR, fromMinor: 800_000, toMinor: 799_999 })).toContain("- Your small tractor: €8,000 to €7,999");
    expect(eur({ part: TRACTOR, fromMinor: 799_900, toMinor: 799_950 })).toContain("- Your small tractor: €7,999 to €7,999.50");
    // K44 b (ADV round 8, B9): a figure above 0 and under one unit reads with its cents, in every line it is in.
    expect(eur({ part: TRACTOR, fromMinor: 1_000_000, toMinor: 50 })).toContain("- Your small tractor: €10,000 to €0.50");
    expect(eur({ part: PARTS[0] as LetterPart, fromMinor: null, toMinor: 50 })).toContain("- Your role (Permaculture Steward): valued at €0.50");
    // ENGINE's null is no figure: from none to one is valued at; from one to none waits for a steward.
    expect(letter({ part: PARTS[0] as LetterPart, fromMinor: null, toMinor: 30_302_900 })).toContain("- Your role (Permaculture Steward): valued at $303,029");
    expect(letter({ part: PARTS[0] as LetterPart, fromMinor: null, toMinor: 30_302_900 }, "es")).toContain("- Su rol (Permaculture Steward): valorado en 303.029 US$");
    expect(letter({ part: PARTS[0] as LetterPart, fromMinor: 30_302_900, toMinor: null })).toContain("- Your role (Permaculture Steward): $303,029, now waiting for a steward to value it");
    expect(letter({ part: PARTS[0] as LetterPart, fromMinor: 30_302_900, toMinor: null }, "es")).toContain("- Su rol (Permaculture Steward): 303.029 US$, ahora a la espera de que un custodio lo valore");
    expect(letter({ part: PARTS[0] as LetterPart, toMinor: null })).toContain("- Your role (Permaculture Steward): now waiting for a steward to value it");
    // No part the offer holds: the letter says a value changed, and names nothing.
    expect(letter(null)).not.toContain("\n- ");
  });

  it("W25: the confirmed letter is the person's record: the lot, what they bring, the plan's first dates, the agreement's version and words", () => {
    const e = crowdpoolLetter(base(CONFIRMED));
    expect(e.idempotencyKey).toBe("cp:off-1:confirmed");
    expect(e.origin).toBe("crowdpool.confirmed");
    expect(e.subject).toBe("Your offer is confirmed: Founding");
    const paras = e.text.split("\n\n");
    expect(paras).toContain("Thank you for confirming. This letter is your record of what you agreed to in Founding. Your lot: Studio home S03.");
    expect(paras).toContain("What you bring:\n- Permaculture Steward, 50% for 7 years: $303,029\n- Cash: $50,000\n- 1 small tractor, given: $18,000");
    expect(paras).toContain(
      "The first dates of your delivery plan:\n- Permaculture Steward: the first on 14 January 2027, 84 in all, the last on 14 December 2033\n- Cash: on 14 January 2028\n- small tractor: its dates come once a steward agrees its value",
    );
    // The agreement's own words, paragraph by paragraph, none empty, before the link.
    const at = paras.indexOf('The co-founder agreement you accepted, version 1, "Acuerdo":');
    expect(at).toBeGreaterThan(0);
    expect(paras.slice(at + 1, at + 3)).toEqual(["Uno.", "Dos."]);
    expect(paras).not.toContain("");
    expect(paras.indexOf("https://village.example/crowdpool/offer/off-1")).toBeGreaterThan(at + 2);
    const es = crowdpoolLetter(base(CONFIRMED, { lang: "es" }));
    expect(es.subject).toBe("Su oferta está confirmada: Founding");
    expect(es.text).toContain("Su lote: Studio home S03.");
    expect(es.text).toContain("- Permaculture Steward: la primera el 14 de enero de 2027, 84 en total, la última el 14 de diciembre de 2033");
    expect(es.text).toContain("El acuerdo de cofundadores que aceptó, versión 1, «Acuerdo»:");
    // A seat names the place; an agreement that cannot be read as accepted sends the person to the status page.
    const seat = crowdpoolLetter(base({ ...CONFIRMED, place: "seat", lotLabel: null, agreement: null })).text;
    expect(seat).toContain("Your place: one place in Founding.");
    expect(seat).toContain("Your status page shows the co-founder agreement you accepted.");
    expect(crowdpoolLetter(base({ ...CONFIRMED, place: "none", lotLabel: null })).text).not.toMatch(/Your (lot|place):/);
  });

  it("W25: the plan's lines are FLOW's own schedule from the day confirmed: a role's first, count and last, cash at its end, a thing waiting on its value", () => {
    const settings = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 10_000_000 };
    const parts = [
      { id: "r1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null },
      { id: "c1", kind: "cash", amountMinor: 5_000_000, years: 1 },
      { id: "g1", kind: "equipment", mode: "give", quantity: 1, unit: "small tractor", statedValueMinor: 1_800_000, years: 1 },
      { id: "g2", kind: "land", mode: "lend", quantity: 2, unit: "hectares", statedValueMinor: 100_000, years: 1, addOn: "pending" },
    ] as OfferPart[];
    const roleName = (id: string) => (id === "role-a" ? "Permaculture Steward" : null);
    const plan = deliveryPlanLines("off-1", parts, settings, emptyValueTable(), "2027-01-15", roleName);
    expect(plan.map((l) => [l.part.name ?? l.part.kind, l.firstOn, l.lastOn, l.count])).toEqual([
      ["Permaculture Steward", "2027-02-15", "2029-01-15", 24],
      ["cash", "2028-01-15", "2028-01-15", 1],
      ["small tractor", null, null, 0],
    ]);
    // What the person brings counts the same parts: a pending add-on is neither in the plan nor in the letter.
    expect(letterPartsOf(parts, settings, emptyValueTable(), roleName).map((p) => [p.kind, p.name, p.valueMinor])).toEqual([
      ["role", "Permaculture Steward", 1_200_000],
      ["cash", null, 5_000_000],
      ["equipment", "small tractor", 1_800_000],
    ]);
  });

  it("v1.2.15: know-how and connections read as the person wrote them, with no count and no \"given\", in both languages; a role at its person's figure shows it (R55)", () => {
    const parts = [
      { id: "r1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 7, band: null, commitmentMin: null, statedValueMinor: 10_000_000 },
      { id: "k1", kind: "knowledge", mode: "give", quantity: 1, unit: "permaculture design", statedValueMinor: 200_000, years: 1 },
      { id: "n1", kind: "connections", mode: "give", quantity: 1, unit: "a seed bank", statedValueMinor: 50_000, years: 1 },
      { id: "g1", kind: "equipment", mode: "lend", quantity: 2, unit: "small tractors", statedValueMinor: 1_800_000, years: 1 },
    ] as OfferPart[];
    const bring = letterPartsOf(parts, { ...defaultCampaignSettings(), mode: "seats", currency: "USD", valuePerSeatMinor: 10_000_000 }, emptyValueTable(), () => "Garden lead");
    const letter = (lang: "en" | "es") => crowdpoolLetter(base({ ...ACCEPTED, parts: bring }, { lang })).text;
    expect(letter("en")).toContain("- Garden lead, 50% for 7 years: $100,000\n- permaculture design: $2,000\n- a seed bank: $500\n- 2 small tractors, lent: $18,000");
    expect(letter("es")).toContain("\n- permaculture design: ");
    expect(letter("es")).not.toMatch(/permaculture design, (donado|prestado)/);
    expect(letter("es")).toContain("small tractors, prestado");
  });

  it("W28: with no line of the village's own, a Spanish letter's co-founder line is Spanish, and the English is the page's line word for word", () => {
    expect(CROWDPOOL_DISCLAIMER_DEFAULT.en).toBe(
      "Crowdpooling is for people joining as co-founders, to help make the village happen. You bring all kinds of value, and every co-founder gives some of their own time through a role. If you want to invest, please use the investor route.",
    );
    const es = crowdpoolLetter(base(ACCEPTED, { lang: "es", disclaimer: { text: null, investorUrl: null } })).text;
    expect(es.endsWith(CROWDPOOL_DISCLAIMER_DEFAULT.es)).toBe(true);
    expect(es).not.toContain("Crowdpooling is for");
    expect(CROWDPOOL_DISCLAIMER_DEFAULT.es).toContain("cada cofundador da parte de su propio tiempo a través de un rol");
  });

  // At composition ENGINE's served line is in the tree: the letters' English must be it, word for word.
  const routes = fileURLToPath(new URL("../../shared/crowdpoolRoutes.ts", import.meta.url));
  it.skipIf(!existsSync(routes))("W28: the letters' English co-founder line is ENGINE's served PLATFORM_DISCLAIMER (composed tree only)", () => {
    // Read as text: the line is one string literal there.
    const literal = /export const PLATFORM_DISCLAIMER =\s*("(?:[^"\\]|\\.)*")/.exec(readFileSync(routes, "utf8"))?.[1];
    expect(literal, "ENGINE's PLATFORM_DISCLAIMER is one string literal").toBeTruthy();
    expect(CROWDPOOL_DISCLAIMER_DEFAULT.en).toBe(JSON.parse(literal as string));
  });

  it("W16: a long address breaks inside the card, in every letter", () => {
    const long = `https://village.example/crowdpool/status/${"t".repeat(160)}`;
    const html = crowdpoolLetter(base({ event: "receipt", editableUntil: null }, { link: long })).html;
    const at = html.indexOf(`<div style="${WRAP_LONG_WORDS}">`);
    expect(at).toBeGreaterThan(0);
    expect(html.indexOf(long)).toBeGreaterThan(at);
    expect(WRAP_LONG_WORDS).toContain("overflow-wrap:anywhere");
    for (const d of EVERY) expect(crowdpoolLetter(base(d)).html, d.event).toContain(WRAP_LONG_WORDS);
  });
});

describe("every letter wears the village's frame (the coordinator's walk, W6)", () => {
  const band = (accent: string) => `<div style="background:${accent};color:#fff;padding:18px 24px"><div style="font-size:16px;font-weight:700">`;

  it("the village's name on a band in its colour, a card, the words as written, and the main action a button, in every letter", () => {
    for (const d of EVERY) {
      const e = crowdpoolLetter(base(d, { accent: "#1d6f42" }));
      expect(e.html, d.event).toContain(`${band("#1d6f42")}Test Village</div>`);
      expect(e.html, d.event).toContain("max-width:520px");
      expect(e.html, d.event).toContain('<a href="https://village.example/crowdpool/offer/off-1" style="display:inline-block;background:#1d6f42');
      // The plain part is the letter as written: the frame is the HTML's alone.
      expect(e.text, d.event).not.toContain("<div");
    }
  });

  it("both languages in one letter wear it too; a village with no colour of its own gets the platform's neutral, never a broken one", () => {
    const both = crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" }, { lang: "en+es", accent: "#1d6f42" }));
    expect(both.html).toContain(`${band("#1d6f42")}Test Village</div>`);
    const neutral = crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" }, { accent: "red; background:url(x)" }));
    expect(neutral.html).not.toContain("url(x)");
    expect(neutral.html).toContain(band(crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" })).html.match(/<div style="background:(#[0-9a-f]+);color:#fff/i)![1]));
    // The village's name is text in the band, never markup.
    expect(crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" }, { villageName: "<b>Bad</b> & Co" })).html).toContain("&lt;b&gt;Bad&lt;/b&gt; &amp; Co");
  });

  it("sending takes the village's colour from the mail door", async () => {
    const po = fakePostOffice();
    await sendCrowdpoolLetter({ ...po, accent: () => "#7a3e9d" }, base({ event: "receipt", editableUntil: "2027-02-01" }));
    expect(po.sent[0].html).toContain(band("#7a3e9d"));
  });
});

describe("what a letter says", () => {
  it("carries the village's disclaimer and its investor route at the foot of every letter", () => {
    for (const d of EVERY) {
      const e = crowdpoolLetter(base(d));
      const paras = e.text.split("\n\n");
      expect(paras[paras.length - 1], d.event).toContain("Crowdpooling here is for co-founders. Investors use the investor route.");
      expect(paras[paras.length - 1], d.event).toContain("https://village.example/invest");
      expect(e.html, d.event).toContain("Crowdpooling here is for co-founders.");
    }
  });

  it("falls back to the platform's neutral words when the village wrote none, so no letter goes without it", () => {
    for (const d of EVERY) {
      const e = crowdpoolLetter(base(d, { disclaimer: { text: "  ", investorUrl: null } }));
      expect(e.text.endsWith(DEFAULT_CROWDPOOL_DISCLAIMER), d.event).toBe(true);
    }
  });

  it("never links an investor route that is not https", () => {
    const e = crowdpoolLetter(base(ACCEPTED, { disclaimer: { text: null, investorUrl: "javascript:alert(1)" } }));
    expect(e.text).not.toContain("javascript:");
  });

  it("names the preference rank the shortlisted lot answers", () => {
    expect(crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: 2 })).text).toContain("It holds C1, your second choice.");
    expect(crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: 1 })).text).toContain("your first choice");
    // No rank (a seat, or a steward's assignment off the list): the lot alone, and no invented rank.
    const none = crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: null })).text;
    expect(none).toContain("It holds C1.");
    expect(none).not.toContain("choice");
  });

  it("the shortlisted letter carries the steward's reason when they wrote one, and no line for it when they did not", () => {
    const withReason = crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: 2, reason: "  Your role fills a gap in the garden team.  " })).text;
    expect(withReason).toContain("It holds C1, your second choice.\n\nThe steward's reason: Your role fills a gap in the garden team.\n\nOnce the shortlist reaches what the village needs");
    expect(crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: 2, reason: "Su rol hace falta." }, { lang: "es" })).text).toContain("El motivo del custodio: Su rol hace falta.");
    for (const reason of [undefined, null, "", "   "]) {
      const none = crowdpoolLetter(base({ event: "shortlisted", lotLabel: "C1", preferenceRank: 2, reason })).text;
      expect(none).not.toContain("reason");
      // The settled sentences stand as they were, one after the other.
      expect(none).toContain("It holds C1, your second choice.\n\nOnce the shortlist reaches what the village needs, we will write again and ask you to confirm.");
    }
    // What a steward typed never becomes markup.
    expect(crowdpoolLetter(base({ event: "shortlisted", lotLabel: null, preferenceRank: null, reason: "<b>bold</b>" })).html).toContain("&lt;b&gt;bold&lt;/b&gt;");
  });

  it("the receipt is a record of the offer: each part by what it is and its terms, cash with its amount, and no other figure", () => {
    const spaces = (t: string) => t.replace(/[\u00a0\u202f]/g, " ");
    const en = crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01", parts: PARTS, currency: "USD" })).text;
    expect(en).toContain("Thank you. Your offer to Founding has reached Test Village.\n\nYour offer:\n- Permaculture Steward, 50% for 7 years\n- Cash: $50,000\n- 1 small tractor, given\n\n");
    // No value is agreed when an offer is sent, so a role and a thing carry no figure and no word about one.
    expect(en).not.toContain("$303,029");
    expect(en).not.toContain("$18,000");
    expect(en).not.toContain("not agreed");
    const es = spaces(crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01", parts: PARTS, currency: "USD" }, { lang: "es" })).text);
    expect(es).toContain("Su oferta:\n- Permaculture Steward, 50 % durante 7 años\n- Efectivo: 50.000 US$\n- 1 small tractor, donado\n\n");
    // A receipt handed no parts reads exactly as it always did.
    const bare = crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" })).text;
    expect(bare).not.toContain("Your offer:");
    expect(crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01", parts: [], currency: "USD" })).text).toBe(bare);
  });

  it("names the confirm-by moment in the village's zone, with the zone said", () => {
    const e = crowdpoolLetter(base(ACCEPTED));
    // 20:00 UTC is 14:00 in Costa Rica (UTC-6, no daylight time).
    expect(e.text).toContain("15 March 2027");
    expect(e.text).toContain("14:00");
    expect(e.text).toContain("(Costa Rica time)");
    expect(e.text).not.toContain("America/Costa_Rica");
    expect(villageMoment(CONFIRM_BY, "Not/AZone")).toContain("(UTC)");
  });

  it("gives the waitlist position and the steward's reason, and a decline its reason and one alternative", () => {
    const w = crowdpoolLetter(base({ event: "waitlisted", position: 3, reason: "Two offers ranked this lot first." })).text;
    expect(w).toContain("number 3 in line");
    expect(w).toContain("Two offers ranked this lot first.");
    const d = crowdpoolLetter(base({ event: "declined", reason: "The role is already filled.", alternative: "Offer the kitchen role instead." })).text;
    expect(d).toContain("The role is already filled.");
    expect(d).toContain("Offer the kitchen role instead.");
  });

  it("escapes what a person or steward typed, so nothing they wrote becomes markup", () => {
    const e = crowdpoolLetter(base({ event: "declined", reason: "<script>x</script>", alternative: "<b>y</b>" }));
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
  });

  it("greets by the first name, and never by an address", () => {
    expect(crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" })).text.startsWith("Hello Ada,")).toBe(true);
    expect(crowdpoolLetter(base({ event: "receipt", editableUntil: "2027-02-01" }, { to: { email: "a@b.c", name: "a@b.c" } })).text.startsWith("Hello,")).toBe(true);
  });

  it("says place, never seat, in every letter (constitution III.1)", () => {
    for (const d of EVERY) expect(crowdpoolLetter(base(d)).text.toLowerCase(), d.event).not.toMatch(/\bseats?\b/);
  });
});

describe("a letter in the recipient's language (the email-words rule)", () => {
  it("every letter has its Spanish, with the same key, so a language never sends a letter twice or not at all", () => {
    for (const d of EVERY) {
      const en = crowdpoolLetter(base(d));
      const es = crowdpoolLetter(base(d, { lang: "es" }));
      expect(es.idempotencyKey, d.event).toBe(en.idempotencyKey);
      expect(es.text.startsWith("Hola Ada,"), d.event).toBe(true);
      expect(es.subject, d.event).not.toBe(en.subject);
      // The letter's own words, without the link, the village's own disclaimer and a steward's own words, which all
      // travel as written (the steward's are swapped for placeholders here).
      const plain: LetterDetails =
        d.event === "waitlisted" ? { ...d, reason: "R1" } : d.event === "declined" ? { ...d, reason: "R1", alternative: "A1" } : d.event === "reconfirm" ? { ...d, changes: ["C1"] } : d;
      const esPlain = crowdpoolLetter(base(plain, { lang: "es" }));
      const own = [esPlain.subject, ...esPlain.text.split("\n\n").slice(0, -2)].join("\n");
      expect(own, d.event).not.toMatch(/\b(your|offer|place|please|hello)\b/i);
      // The village's own disclaimer travels as it wrote it; the investor route's label is Spanish.
      expect(es.text, d.event).toContain("La ruta para inversionistas: https://village.example/invest");
      expect(es.text.toLowerCase(), d.event).not.toMatch(/\basientos?\b/);
    }
  });

  it("falls back to the platform's neutral words in Spanish, and greets with no name as plainly as in English", () => {
    const e = crowdpoolLetter(base(ACCEPTED, { lang: "es", disclaimer: { text: null, investorUrl: null }, to: { email: "a@b.c", name: null } }));
    expect(e.text.endsWith(CROWDPOOL_DISCLAIMER_DEFAULT.es)).toBe(true);
    expect(e.text.startsWith("Hola,")).toBe(true);
  });

  it("writes the deadline in Spanish, in the village's zone, with the zone said", () => {
    const e = crowdpoolLetter(base(ACCEPTED, { lang: "es" }));
    expect(e.text).toContain("Confirme a más tardar el 15 de marzo de 2027");
    expect(e.text).toContain("14:00");
    expect(e.text).toContain("(hora de Costa Rica)");
    expect(villageDay("2027-04-01", "es")).toBe("1 de abril de 2027");
  });

  it("names a part in the letter's own language, from its kind and the person's unit word", () => {
    const d: LetterDetails = { event: "behind", deliveryId: "dl-9", part: { kind: "equipment", unit: "tractor" }, dueOn: "2027-04-01" };
    expect(crowdpoolLetter(base(d)).text).toContain("The tractor in your offer");
    expect(crowdpoolLetter(base(d, { lang: "es" })).text).toContain("La entrega (tractor), de su oferta para Founding, vencía el 1 de abril de 2027.");
    expect(crowdpoolLetter(base({ ...d, part: { kind: "role", unit: null } }, { lang: "es" })).subject).toBe("Sobre su rol: Founding");
    expect(crowdpoolLetter(base({ ...d, part: { kind: "land", unit: null } }, { lang: "es" })).text).toContain("Su entrega de terreno");
  });

  it("asks the recipient's language when the letter names none, and writes English when that answer fails", async () => {
    const po = fakePostOffice();
    const asked: Array<{ email: string; userId?: string | null }> = [];
    await sendCrowdpoolLetter({ ...po, languageOf: async (to) => { asked.push(to); return "es"; } }, base({ event: "receipt", editableUntil: null }, { to: { email: " ada@examples.invalid ", userId: "u-ada" } }));
    expect(asked).toEqual([{ email: "ada@examples.invalid", userId: "u-ada" }]);
    expect(po.sent[0].subject).toBe("Recibimos su oferta: Founding");
    // A letter that already names its language is not asked again.
    await sendCrowdpoolLetter({ ...po, languageOf: async () => { throw new Error("not asked"); } }, base(ACCEPTED, { lang: "en" }));
    expect(po.sent[1].subject).toBe("Please confirm your place: Founding");
    // A reader that fails writes English rather than nothing.
    await sendCrowdpoolLetter({ ...po, languageOf: async () => { throw new Error("down"); } }, base({ event: "lapsed", closedAt: CONFIRM_BY }));
    expect(po.sent[2].subject).toBe("The time to confirm has passed: Founding");
  });

  it("writes both languages in one letter for a person whose language nobody knows, the first named first, on the same key", () => {
    for (const d of EVERY) {
      const one = crowdpoolLetter(base(d));
      const both = crowdpoolLetter(base(d, { lang: "es+en" }));
      expect(both.idempotencyKey, d.event).toBe(one.idempotencyKey);
      expect(both.text.startsWith("Hola Ada,"), d.event).toBe(true);
      expect(both.text, d.event).toContain("\n\nHello Ada,\n\n");
      expect(both.subject, d.event).toBe(`${crowdpoolLetter(base(d, { lang: "es" })).subject} / ${one.subject}`);
      // The village's own disclaimer once, and the investor route in both languages.
      expect(both.text.split("Crowdpooling here is for co-founders.").length - 1, d.event).toBe(2);
      expect(both.text, d.event).toContain("La ruta para inversionistas: https://village.example/invest");
      expect(both.text, d.event).toContain("The investor route: https://village.example/invest");
    }
    // With no words of the village's own, the platform's in both languages.
    const plain = crowdpoolLetter(base({ event: "offers-open", emailKey: "ek-1" }, { lang: "en+es", disclaimer: { text: null, investorUrl: null } }));
    expect(plain.text.startsWith("Hello Ada,")).toBe(true);
    expect(plain.text).toContain(CROWDPOOL_DISCLAIMER_DEFAULT.en);
    expect(plain.text.endsWith(CROWDPOOL_DISCLAIMER_DEFAULT.es)).toBe(true);
  });

  it("asks both languages for a person with no account and no language on record, and one for an account", async () => {
    // No pool: no address book to read, so nobody knows this person's language.
    expect(["en+es", "es+en"]).toContain(await crowdpoolLanguageOf(null, { email: "holder@examples.invalid" }));
    expect(["en+es", "es+en"]).toContain(await crowdpoolLanguageOf(null, { email: "holder@examples.invalid", userId: null }));
    // An account: one language, the platform's answer for it.
    expect(["en", "es"]).toContain(await crowdpoolLanguageOf(null, { email: "ada@examples.invalid", userId: "u-ada" }));
  });

  it("is typed English and Spanish: both languages carry every frame word", () => {
    expect(Object.keys(LETTER_WORDS).sort()).toEqual(["en", "es"]);
    expect(LETTER_WORDS.es.greeting("Ada")).toBe("Hola Ada,");
    expect(LETTER_WORDS.es.investorRoute).toBe("La ruta para inversionistas:");
  });
});

// ── The listener on ENGINE's acts, against ENGINE's real tables ─────────────

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

const body = (userId: string | null): OfferBody => ({
  seatKind: "person",
  holders: [{ ref: "h1", userId, name: null }],
  place: { kind: "seat" },
  parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null }],
});

describe.skipIf(!configured)("the letters ENGINE's acts send", () => {
  let campaignId = "";
  const po = fakePostOffice();
  let listen: ReturnType<typeof crowdpoolLetterHandler>;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 10 }); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES ('ml-u', 'Mel Member', 'mel@examples.invalid', 'x')");
    // The role card the offers name (the one role system, `org_roles`): the letters say its name.
    await q("INSERT INTO `org_roles` (`id`, `name`) VALUES ('role-a', 'Permaculture Steward')");
    // A place priced at $100,000, so the platform's per-part cap (ten places) leaves the role's $12,000 counted.
    const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 10_000_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 }, confirmWindowDays: 14 };
    campaignId = await insertCampaign(pool, {
      slug: "letters", title: "Founding", summary: null, status: "open", shared: false, disclaimer: "Co-founders only here.", ackText: null, investorUrl: "https://village.example/invest", answerWithinDays: null,
      settings, tokensPerUnit: 1,
    }, null);
    listen = crowdpoolLetterHandler({ pool, postEmail: po.postEmail, villageName: () => "Test Village", timeZone: () => "UTC", origin: () => "https://village.example/" });
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("a receipt with the private status link to the member's own address, once however often the act is told", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: "ml-u", emailKey: "typed@examples.invalid", body: body("ml-u") }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'submitted' WHERE `id` = ?", [id]);
    await listen({ kind: "offer-submitted", campaignId, offerId: id, statusToken: "tok123" });
    await listen({ kind: "offer-submitted", campaignId, offerId: id, statusToken: "tok123" });
    const mine = po.sent.filter((e) => e.idempotencyKey === `cp:${id}:receipt`);
    expect(mine).toHaveLength(1);
    expect(mine[0].to.email).toBe("mel@examples.invalid");
    expect(mine[0].text).toContain("https://village.example/crowdpool/status/tok123");
    expect(mine[0].text).toContain("until it is shortlisted");
    expect(mine[0].text).toContain("Co-founders only here.");
    // The receipt is a record of the offer as sent: the role by its card's name and terms, with no figure.
    expect(mine[0].text).toContain("Your offer:\n- Permaculture Steward, 50% for 2 years\n");
    expect(mine[0].text).not.toContain("$12,000");
  });

  it("the shortlisted letter carries the reason the steward wrote with the answer", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: null, emailKey: "reason@examples.invalid", body: body(null) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'submitted' WHERE `id` = ?", [id]);
    expect(await moveOffer(pool, id, "submitted", "shortlisted", { reason: "Your role fills a gap in the garden team." })).toBe(true);
    await listen({ kind: "offer-moved", campaignId, offerId: id, from: "submitted", to: "shortlisted" });
    const letter = po.sent.find((e) => e.idempotencyKey === `cp:${id}:shortlisted`);
    expect(letter?.to.email).toBe("reason@examples.invalid");
    expect(letter?.text).toContain("The steward's reason: Your role fills a gap in the garden team.");
  });

  it("writes to the address the offer was made with when there is no account, and tells nobody about an act the offer has moved past", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: null, emailKey: "guest@examples.invalid", body: body(null) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'submitted' WHERE `id` = ?", [id]);
    expect(await moveOffer(pool, id, "submitted", "waitlisted", { reason: "The places are full.", waitlistPosition: 2 })).toBe(true);
    await listen({ kind: "offer-moved", campaignId, offerId: id, from: "submitted", to: "waitlisted" });
    const w = po.sent.find((e) => e.idempotencyKey === `cp:${id}:waitlisted`);
    expect(w?.to.email).toBe("guest@examples.invalid");
    expect(w?.text).toContain("number 2 in line");
    expect(w?.text).toContain("The places are full.");
    // The steward moved it on before the listener ran: no shortlist letter for a state it is no longer in.
    await listen({ kind: "offer-moved", campaignId, offerId: id, from: "waitlisted", to: "shortlisted" });
    expect(po.sent.some((e) => e.idempotencyKey === `cp:${id}:shortlisted`)).toBe(false);
    // An act naming another campaign's offer sends nothing.
    await listen({ kind: "offer-moved", campaignId: "someone-else", offerId: id, from: "submitted", to: "waitlisted" });
    expect(po.sent.filter((e) => e.idempotencyKey === `cp:${id}:waitlisted`)).toHaveLength(1);
  });

  it("an acceptance names the confirm-by moment from the offer's own accepted time and the campaign's window", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: "ml-u", emailKey: null, body: body("ml-u") }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'shortlisted' WHERE `id` = ?", [id]);
    expect(await moveOffer(pool, id, "shortlisted", "accepted", { acceptedAt: new Date("2027-03-01T12:00:00Z") })).toBe(true);
    await listen({ kind: "offers-accepted", campaignId, offerIds: [id] });
    const a = po.sent.find((e) => e.idempotencyKey === `cp:${id}:accepted`);
    // The joiner between day and time differs across ICU versions ("," or "at"), so the parts are checked apart.
    expect(a?.text).toContain("Please confirm by 15 March 2027");
    expect(a?.text).toContain("12:00 (UTC).");
    // W22: the offer itself, each part by its card's name and its figure; a seat holds no lot to name.
    expect(a?.text).toContain("Your offer:\n- Permaculture Steward, 50% for 2 years: $12,000");
    expect(a?.text).not.toContain("Your lot");
  });

  it("K16: asks a named holder to confirm by their own link, once per token, and a new token is a new letter", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: "ml-u", emailKey: null, body: body("ml-u") }))!;
    const ask = { kind: "holder-confirm-requested", campaignId, offerId: id, holderRef: "partner", email: "partner@examples.invalid", name: "Pat Partner", token: "tok-AAA" } as const;
    await listen(ask);
    await listen(ask);
    let mine = po.sent.filter((e) => e.origin === "crowdpool.holder-confirm" && e.to.email === "partner@examples.invalid");
    expect(mine).toHaveLength(1);
    expect(mine[0].kind).toBe("essential");
    expect(mine[0].text).toContain("https://village.example/crowdpool/holders/confirm?token=tok-AAA");
    expect(mine[0].text.startsWith("Hello Pat,")).toBe(true);
    expect(mine[0].text).toContain("Co-founders only here.");
    await listen({ ...ask, token: "tok-BBB" });
    mine = po.sent.filter((e) => e.origin === "crowdpool.holder-confirm" && e.to.email === "partner@examples.invalid");
    expect(mine).toHaveLength(2);
  });

  it("K35 a: a steward's value change before the yes sends one letter per value version, and none once the offer is confirmed", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: "ml-u", emailKey: null, body: body("ml-u") }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'accepted', `accepted_at` = ? WHERE `id` = ?", [new Date("2027-03-01T12:00:00Z"), id]);
    // ENGINE's act as it emits it (f04d6221).
    const changed = (valueVersion: string) => ({ kind: "offer-value-changed", campaignId, offerId: id, partId: "p1", state: "accepted", valueVersion }) as const;
    const mine = () => po.sent.filter((e) => e.origin === "crowdpool.value-changed" && e.idempotencyKey.startsWith(`cp:${id}:value-changed:`));
    await listen(changed("val-00000000000000000000000000000001"));
    await listen(changed("val-00000000000000000000000000000001"));
    expect(mine()).toHaveLength(1);
    expect(mine()[0].idempotencyKey).toBe(`cp:${id}:value-changed:val-00000000000000000000000000000001`);
    expect(mine()[0].to.email).toBe("mel@examples.invalid");
    expect(mine()[0].text).toContain(`https://village.example/crowdpool/offer/${id}`);
    expect(mine()[0].text).toContain("Co-founders only here.");
    // Another version: another letter.
    await listen(changed("val-00000000000000000000000000000002"));
    expect(mine()).toHaveLength(2);
    // An act with no version: the offer's own version, read here by ENGINE's function, so it dedupes with ENGINE's act.
    const rec = await offerById(pool, id);
    const c = await campaignById(pool, campaignId);
    const own = offerValueVersion(rec!.offer, c!.settings, c!.table);
    await listen({ kind: "offer-value-changed", campaignId, offerId: id });
    expect(mine().map((e) => e.idempotencyKey)).toContain(`cp:${id}:value-changed:${own}`);
    expect(mine()).toHaveLength(3);
    await listen(changed(own));
    expect(mine()).toHaveLength(3);
    // Confirmed: the yes is given, so a change is no longer before it, and nobody is told one.
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [id]);
    await listen(changed("val-00000000000000000000000000000003"));
    expect(mine()).toHaveLength(3);
    // An act naming another campaign's offer sends nothing.
    await q("UPDATE `crowdpool_offers` SET `state` = 'accepted' WHERE `id` = ?", [id]);
    await listen({ ...changed("val-00000000000000000000000000000004"), campaignId: "someone-else" });
    expect(mine()).toHaveLength(3);
  });

  it("W21: the value letter names the part and the figures ENGINE sends; a figure that did not move sends nothing", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: "ml-u", emailKey: null, body: body("ml-u") }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'accepted', `accepted_at` = ? WHERE `id` = ?", [new Date("2027-03-01T12:00:00Z"), id]);
    const mine = () => po.sent.filter((e) => e.origin === "crowdpool.value-changed" && e.idempotencyKey.startsWith(`cp:${id}:value-changed:`));
    const changed = (valueVersion: string, more: Record<string, unknown> = {}) => ({ kind: "offer-value-changed", campaignId, offerId: id, partId: "p1", state: "accepted", valueVersion, ...more }) as const;
    // Agreed at the figure the person stated: nothing moved, nobody is told.
    await listen(changed("val-000000000000000000000000000000a1", { fromMinor: 1_200_000, toMinor: 1_200_000 }));
    expect(mine()).toHaveLength(0);
    await listen(changed("val-000000000000000000000000000000a2", { fromMinor: 1_500_000, toMinor: 1_200_000 }));
    expect(mine()).toHaveLength(1);
    expect(mine()[0].text).toContain("A steward changed a value in your offer to Founding.\n- Your role (Permaculture Steward): $15,000 to $12,000");
    // ENGINE's act with no figures (its shape at f04d6221): the part and its value now.
    await listen(changed("val-000000000000000000000000000000a3"));
    expect(mine()[1].text).toContain("- Your role (Permaculture Steward): now $12,000");
    // K39 b: a figure that moves back to an earlier one, each move with its own act id: every move told, the version repeating.
    const again = () => po.sent.filter((e) => e.origin === "crowdpool.value-changed" && e.idempotencyKey.startsWith(`cp:${id}:value-changed:act-`));
    await listen(changed("val-000000000000000000000000000000b8", { actId: "act-w21a-1", fromMinor: 900_000, toMinor: 800_000 }));
    await listen(changed("val-000000000000000000000000000000b6", { actId: "act-w21a-2", fromMinor: 800_000, toMinor: 600_000 }));
    await listen(changed("val-000000000000000000000000000000b8", { actId: "act-w21a-3", fromMinor: 600_000, toMinor: 800_000 }));
    await listen(changed("val-000000000000000000000000000000b8", { actId: "act-w21a-3", fromMinor: 600_000, toMinor: 800_000 }));
    expect(again().map((e) => e.idempotencyKey)).toEqual([`cp:${id}:value-changed:act-w21a-1`, `cp:${id}:value-changed:act-w21a-2`, `cp:${id}:value-changed:act-w21a-3`]);
    expect(again()[2].text).toContain("- Your role (Permaculture Steward): $6,000 to $8,000");
    const before = mine().length;
    // A part the offer does not hold: the letter names no part.
    await listen(changed("val-000000000000000000000000000000a4", { partId: "zz" }));
    expect(mine()).toHaveLength(before + 1);
    expect(mine()[before].text).not.toContain("\n- ");
    // ENGINE's act at 9688a207 names the part itself, so one the offer no longer holds is named from the act, by its card.
    await listen(changed("val-000000000000000000000000000000a5", { partId: "zz", part: { kind: "role", unit: null, roleId: "role-a" }, fromMinor: null, toMinor: 900_000, currency: "USD" }));
    expect(mine()[before + 1].text).toContain("- Your role (Permaculture Steward): valued at $9,000");
  });

  it("W25: one confirmed letter per offer, the person's record, with the agreement they accepted; none for an offer not confirmed", async () => {
    const ag = await addAgreementVersion(pool, campaignId, "Co-founder agreement", "We build together.\n\nWe share the work.", null);
    const confirmed = async (hash: string) => {
      const id = (await insertOffer(pool, { campaignId, userId: "ml-u", emailKey: null, body: body("ml-u") }))!;
      await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `accepted_at` = ?, `confirmed_at` = ?, `agreement_text_id` = ?, `agreement_text_hash` = ? WHERE `id` = ?", [
        new Date("2027-03-01T12:00:00Z"), new Date("2027-03-02T12:00:00Z"), ag.id, hash, id,
      ]);
      return id;
    };
    const id = await confirmed(ag.contentHash);
    const mine = (offer: string) => po.sent.filter((e) => e.idempotencyKey === `cp:${offer}:confirmed`);
    await listen({ kind: "offer-confirmed", campaignId, offerId: id });
    await listen({ kind: "offer-confirmed", campaignId, offerId: id });
    expect(mine(id)).toHaveLength(1);
    const e = mine(id)[0];
    expect(e.origin).toBe("crowdpool.confirmed");
    expect(e.to.email).toBe("mel@examples.invalid");
    expect(e.subject).toBe("Your offer is confirmed: Founding");
    expect(e.text).toContain("Your place: one place in Founding.");
    expect(e.text).toContain("What you bring:\n- Permaculture Steward, 50% for 2 years: $12,000");
    // The plan from the day it was confirmed in the village's zone (UTC here): a month on, 24 in all.
    expect(e.text).toContain("The first dates of your delivery plan:\n- Permaculture Steward: the first on 2 April 2027, 24 in all, the last on 2 March 2029");
    expect(e.text).toContain(`The co-founder agreement you accepted, version ${ag.version}, "Co-founder agreement":\n\nWe build together.\n\nWe share the work.`);
    expect(e.text).toContain(`https://village.example/crowdpool/offer/${id}`);
    expect(e.text).toContain("Co-founders only here.");
    // An agreement whose words are not the ones accepted is never sent as them: the status page says which.
    const other = await confirmed("0".repeat(64));
    await listen({ kind: "offer-confirmed", campaignId, offerId: other });
    expect(mine(other)[0].text).toContain("Your status page shows the co-founder agreement you accepted.");
    expect(mine(other)[0].text).not.toContain("We build together.");
    // An offer not confirmed (a stale or forged act), or another campaign's: nothing.
    const waiting = (await insertOffer(pool, { campaignId, userId: "ml-u", emailKey: null, body: body("ml-u") }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'accepted', `accepted_at` = ? WHERE `id` = ?", [new Date("2027-03-01T12:00:00Z"), waiting]);
    await listen({ kind: "offer-confirmed", campaignId, offerId: waiting });
    await listen({ kind: "offer-confirmed", campaignId: "someone-else", offerId: id });
    expect(mine(waiting)).toHaveLength(0);
    expect(mine(id)).toHaveLength(1);
  });

  it("an add-on's answer: one letter per answer, in every state, accepted or declined, and none for an act the part does not bear out", async () => {
    const id = (await insertOffer(pool, {
      campaignId, userId: "ml-u", emailKey: null,
      body: { ...body("ml-u"), parts: [...body("ml-u").parts, { id: "g2", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 1_000_000, years: 1 }, { id: "g3", kind: "land", mode: "lend", quantity: 1, unit: "", statedValueMinor: 500_000, years: 1 }] } as OfferBody,
    }))!;
    // Confirmed: an add-on is answered on an offer the person already confirmed, and the letter goes whatever the state.
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [id]);
    await q("UPDATE `crowdpool_offer_parts` SET `add_on` = 'accepted' WHERE `offer_id` = ? AND `id` = 'g2'", [id]);
    await q("UPDATE `crowdpool_offer_parts` SET `add_on` = 'declined' WHERE `offer_id` = ? AND `id` = 'g3'", [id]);
    const mine = () => po.sent.filter((e) => e.origin === "crowdpool.add-on-answered" && e.idempotencyKey.startsWith(`cp:${id}:add-on-answered:`));
    const answered = (partId: string, answer: "accepted" | "declined") => ({ kind: "add-on-answered", campaignId, offerId: id, partId, answer }) as const;
    await listen(answered("g2", "accepted"));
    await listen(answered("g2", "accepted"));
    expect(mine().map((e) => e.idempotencyKey)).toEqual([`cp:${id}:add-on-answered:g2.accepted`]);
    expect(mine()[0].to.email).toBe("mel@examples.invalid");
    expect(mine()[0].subject).toBe("Your add-on was accepted: Founding");
    expect(mine()[0].text).toContain("(tractor)");
    expect(mine()[0].text).toContain(`https://village.example/crowdpool/offer/${id}`);
    expect(mine()[0].text).toContain("Co-founders only here.");
    expect(mine()[0].text).not.toContain("1,000,000");
    await listen(answered("g3", "declined"));
    expect(mine()).toHaveLength(2);
    expect(mine()[1].subject).toBe("About your add-on: Founding");
    expect(mine()[1].text).toContain("(land)");
    // An act the part does not bear out (a stale or forged answer, a part that is not there) sends nothing.
    await listen(answered("g3", "accepted"));
    await listen(answered("g9", "accepted"));
    expect(mine()).toHaveLength(2);
    // An act naming another campaign's offer sends nothing.
    await listen({ ...answered("g2", "accepted"), campaignId: "someone-else" });
    expect(mine()).toHaveLength(2);
  });

  it("tells the interest list once offers open, and marks each address told", async () => {
    await addInterest(pool, { campaignId, emailKey: "early@examples.invalid", userId: null, categoryId: null });
    await listen({ kind: "campaign-opened", campaignId });
    await listen({ kind: "campaign-opened", campaignId });
    const opened = po.sent.filter((e) => e.origin === "crowdpool.offers-open");
    expect(opened).toHaveLength(1);
    expect(opened[0].to.email).toBe("early@examples.invalid");
    expect(opened[0].text).toContain("https://village.example/crowdpool/letters");
    const [[r]] = (await q("SELECT `notified_at` FROM `crowdpool_interest` WHERE `email_key` = 'early@examples.invalid'")) as any;
    expect(r.notified_at).not.toBeNull();
  });
});

describe("K46 b: a TEST campaign's letters say so", () => {
  it("every letter's subject starts TEST: and its first line says it is a test, in English, in Spanish and in both; the key is the ordinary letter's", () => {
    for (const d of EVERY) {
      const plain = crowdpoolLetter(base(d));
      const en = crowdpoolLetter(base(d, { test: true }));
      expect(en.subject, d.event).toBe(TEST_SUBJECT.en + plain.subject);
      expect(en.text.split("\n\n")[0], d.event).toBe(TEST_LINE.en);
      expect(en.html, d.event).toContain(TEST_LINE.en);
      // A TEST letter is the same letter: one key, so marking a campaign never sends anybody a letter twice.
      expect(en.idempotencyKey, d.event).toBe(plain.idempotencyKey);
      const es = crowdpoolLetter(base(d, { test: true, lang: "es" }));
      expect(es.subject.startsWith("PRUEBA: "), d.event).toBe(true);
      expect(es.text.split("\n\n")[0], d.event).toBe(TEST_LINE.es);
      const both = crowdpoolLetter(base(d, { test: true, lang: "en+es" }));
      expect(both.subject.startsWith("TEST: "), d.event).toBe(true);
      expect(both.subject, d.event).toContain(" / PRUEBA: ");
      expect(both.text.split("\n\n")[0], d.event).toBe(TEST_LINE.en);
      expect(both.text, d.event).toContain(TEST_LINE.es);
      // An ordinary campaign's letter carries neither.
      expect(plain.subject.startsWith("TEST"), d.event).toBe(false);
      expect(plain.text, d.event).not.toContain(TEST_LINE.en);
    }
  });
});

describe("K46 b: the listener's letters carry the campaign's mark", () => {
  it("a campaign marked TEST gives every letter the listener builds `test`; an ordinary one does not", () => {
    const record = (test?: boolean) => ({ id: "cp-1", title: "Founding", disclaimer: null, investorUrl: null, settings: { ...defaultCampaignSettings(), ...(test === undefined ? {} : { test }) } }) as unknown as Parameters<typeof campaignLetterBase>[0];
    const v = { villageName: "Test Village", timeZone: "America/Costa_Rica" };
    expect(campaignLetterBase(record(true), v)).toMatchObject({ test: true, campaignTitle: "Founding", villageName: "Test Village" });
    expect(campaignLetterBase(record(false), v).test).toBe(false);
    expect(campaignLetterBase(record(), v).test).toBe(false);
    expect(crowdpoolLetter({ ...base(CONFIRMED), ...campaignLetterBase(record(true), v) }).subject.startsWith("TEST: ")).toBe(true);
  });
});
