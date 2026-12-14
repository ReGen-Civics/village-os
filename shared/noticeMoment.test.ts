/**
 * A MOMENT IN A NOTICE (shared/noticeMoment.ts, the `moment` kind of value in shared/noticeKeys.ts): what it accepts, what it stores,
 * how it reads in each language, and that a bad value stores NO words. The byte-for-byte match of its English with
 * `deadlineInVillage` over many instants and zones is server/lib/noticeMoments.test.ts (it needs the server's function).
 */
import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, cleanParams, hasMoment, noticeWordsJson, readNoticeWords, type NoticeKey } from "./noticeKeys";
import { cleanMoment, cleanZone, momentDay, momentWords } from "./noticeMoment";
import { sayNotice } from "./noticeKeyMessages";

const KEY = "vote.badgeAsked" as const;
const TYPE = "ballot_opened";
const TITLE = "The village is asked: Plant the orchard";
const ref = (closes: unknown) => ({ key: KEY, params: { title: "Plant the orchard", closes: closes as string } });

describe("cleanMoment", () => {
  it("keeps an ISO instant as one normalised string, whatever offset it was written with", () => {
    expect(cleanMoment("2026-11-09T04:59:59.000Z")).toBe("2026-11-09T04:59:59.000Z");
    expect(cleanMoment("2026-11-09T04:59:59Z")).toBe("2026-11-09T04:59:59.000Z");
    expect(cleanMoment("2026-11-08T22:59:59-06:00")).toBe("2026-11-09T04:59:59.000Z");
    expect(cleanMoment("2026-11-09T10:29+05:30")).toBe("2026-11-09T04:59:00.000Z");
    expect(cleanMoment(" 2026-11-09T04:59:59.123456Z ")).toBe("2026-11-09T04:59:59.123Z");
  });

  it("takes a Date, the way a producer holds one", () => {
    expect(cleanMoment(new Date("2026-11-09T04:59:59.000Z"))).toBe("2026-11-09T04:59:59.000Z");
    expect(cleanMoment(new Date("not a date"))).toBeNull();
  });

  it("refuses anything that is not an instant, never guessing", () => {
    for (const bad of [
      "",
      "tomorrow",
      "9 November 2026",
      "2026-11-09", // a day is not a moment
      "2026-11-09T04:59:59", // no offset: whose clock?
      "2026-11-09 04:59:59Z",
      "2026-13-09T04:59:59Z",
      "2026-02-30T04:59:59Z",
      "2026-02-29T04:59:59Z", // 2026 is not a leap year
      "2026-11-09T24:00:00Z",
      "2026-11-09T04:60:00Z",
      "2026-11-09T04:59:60Z",
      "2026-11-09T04:59:59+0600",
      "2026-11-09T04:59:59+25:00",
      null,
      undefined,
      0,
      1_794_000_000_000,
      {},
      [],
    ]) {
      expect(cleanMoment(bad), JSON.stringify(bad)).toBeNull();
    }
    expect(cleanMoment("2028-02-29T12:00:00Z")).toBe("2028-02-29T12:00:00.000Z");
  });
});

describe("cleanZone", () => {
  it("accepts the zone names the runtime knows, as given", () => {
    for (const z of ["UTC", "America/Costa_Rica", "Pacific/Auckland", "Asia/Kolkata", "Etc/GMT+12", "America/Argentina/Buenos_Aires"]) expect(cleanZone(z), z).toBe(z);
    expect(cleanZone(" Europe/London ")).toBe("Europe/London");
  });

  it("refuses a name the runtime does not know, and anything that is not a zone name", () => {
    for (const bad of ["", "Not/AZone", "Mars/Olympus", "America/", "/UTC", "UTC; DROP", "a".repeat(65), "+06:00", 6, null, undefined, {}]) expect(cleanZone(bad), JSON.stringify(bad)).toBeNull();
  });
});

describe("momentWords: the village's day, in the reader's words", () => {
  // 05:59:59 UTC on the 21st is 23:59:59 on the 20th in San José, still the 21st in London, and already the 21st in Auckland.
  const AT = "2026-12-21T05:59:59.000Z";

  it("is the day in the VILLAGE's zone, never the reader's", () => {
    expect(momentWords(AT, "America/Costa_Rica", "en")).toBe("20 December 2026");
    expect(momentWords(AT, "Europe/London", "en")).toBe("21 December 2026");
    expect(momentWords(AT, "Pacific/Auckland", "en")).toBe("21 December 2026");
    expect(momentWords(AT, "America/Costa_Rica", "es")).toBe("20 de diciembre de 2026");
    expect(momentWords(AT, "Pacific/Auckland", "es")).toBe("21 de diciembre de 2026");
    expect(momentDay(AT, "America/Costa_Rica")).toBe("2026-12-20");
  });

  it("changes the words with the language and nothing else", () => {
    for (const zone of ["America/Costa_Rica", "Asia/Kolkata", "UTC"]) {
      const en = momentWords(AT, zone, "en")!;
      const es = momentWords(AT, zone, "es")!;
      expect(en).toMatch(/^\d{1,2} December 2026$/);
      expect(es).toMatch(/^\d{1,2} de diciembre de 2026$/);
      expect(en.split(" ")[0]).toBe(es.split(" ")[0]);
    }
  });

  it("reads English for the English locales, the pseudo-locales, no locale, and a locale the runtime does not know", () => {
    for (const l of ["en", "en-US", "en-GB", "en-XA", "ar-XB", "", null, undefined, "zz-nonsense"]) expect(momentWords(AT, "UTC", l), String(l)).toBe("21 December 2026");
  });

  it("says nothing for a value or a zone it cannot read, so the producer's English stands", () => {
    expect(momentWords("2026-12-21", "UTC", "en")).toBeNull();
    expect(momentWords("soon", "UTC", "es")).toBeNull();
    expect(momentWords(AT, "Not/AZone", "en")).toBeNull();
    expect(momentWords(AT, undefined, "en")).toBeNull();
    expect(momentWords(AT, "", "es")).toBeNull();
  });
});

describe("a key with a moment stores it with the village's zone, and a bad value stores NO words", () => {
  const AT = "2026-12-21T05:59:59.000Z";

  it("the key names its value as a moment", () => {
    expect(NOTICE_KEYS[KEY].values.closes).toBe("moment");
    expect(hasMoment(KEY)).toBe(true);
    expect(hasMoment("season_plan.reminder")).toBe(false);
  });

  it("stores the normalised instant and the zone beside it", () => {
    const w = JSON.parse(noticeWordsJson(TYPE, ref("2026-12-20T23:59:59-06:00"), TITLE, [], "America/Costa_Rica")!);
    expect(w).toEqual({ key: KEY, params: { title: "Plant the orchard", closes: AT }, own: [], title: TITLE, zone: "America/Costa_Rica" });
    expect(JSON.parse(noticeWordsJson(TYPE, ref(new Date(AT)), TITLE, [], "UTC")!).params.closes).toBe(AT);
  });

  it("stores no words for a value that is not an instant", () => {
    for (const bad of ["", "2026-12-21", "21 December 2026", "2026-12-21T05:59:59", "later", 12, null, undefined]) {
      expect(cleanParams(KEY, { title: "x", closes: bad }), JSON.stringify(bad)).toBeNull();
      expect(noticeWordsJson(TYPE, ref(bad), TITLE, [], "UTC"), JSON.stringify(bad)).toBeNull();
    }
  });

  it("stores no words when the village's zone is missing or unknown, so a notice never means two days", () => {
    for (const zone of [undefined, null, "", "Not/AZone", "Mars/Olympus"]) expect(noticeWordsJson(TYPE, ref(AT), TITLE, [], zone), String(zone)).toBeNull();
  });

  it("writes no zone for a key without a moment, so every older row and every other key is byte for byte what it was", () => {
    const old = noticeWordsJson("season_plan_reminder", { key: "season_plan.reminder", params: { daysLeft: 3 } }, "t", [], "America/Costa_Rica")!;
    expect(old).toBe('{"key":"season_plan.reminder","params":{"daysLeft":3},"own":[],"title":"t"}');
  });

  it("reads it back with its zone, and reads nothing when the zone or the instant on a row is bad", () => {
    const stored = noticeWordsJson(TYPE, ref(AT), TITLE, [], "America/Costa_Rica")!;
    expect(readNoticeWords(stored, TITLE, TYPE)).toEqual({ key: KEY, params: { title: "Plant the orchard", closes: AT }, own: [], zone: "America/Costa_Rica" });
    const edit = (f: (w: any) => void) => {
      const w = JSON.parse(stored);
      f(w);
      return JSON.stringify(w);
    };
    expect(readNoticeWords(edit((w) => delete w.zone), TITLE, TYPE)).toBeNull();
    expect(readNoticeWords(edit((w) => (w.zone = "Not/AZone")), TITLE, TYPE)).toBeNull();
    expect(readNoticeWords(edit((w) => (w.params.closes = "21 December 2026")), TITLE, TYPE)).toBeNull();
  });

  it("the zone is the one stored: a notice made in one zone is said in it after the village moves to another", () => {
    const stored = readNoticeWords(noticeWordsJson(TYPE, ref(AT), TITLE, [], "America/Costa_Rica")!, TITLE, TYPE)!;
    // A later change of the village's setting (to Auckland) changes nothing here: the row carries its own zone.
    expect(momentWords(stored.params.closes, stored.zone, "en")).toBe("20 December 2026");
  });
});

describe("sayNotice (the notice email and the digest)", () => {
  const AT = "2026-12-21T05:59:59.000Z";
  const say = (m: { message: string }, v?: Record<string, unknown>) => m.message.replace(/\{(\w+)\}/g, (_w, n) => String(v?.[n]));
  const stored = (zone?: string) => ({ title: "stored title", body: "stored body", words: { key: KEY as NoticeKey, params: { title: "Plant the orchard", closes: AT }, own: [] as never[], ...(zone ? { zone } : {}) } });

  it("says the village's day in the recipient's language", () => {
    expect(sayNotice(stored("America/Costa_Rica"), say, "es").body).toBe("Voting is open until 20 de diciembre de 2026.");
    expect(sayNotice(stored("Pacific/Auckland"), say, "es").body).toBe("Voting is open until 21 de diciembre de 2026.");
  });

  it("leaves an English recipient the stored English, and a row with no readable zone too", () => {
    expect(sayNotice(stored("America/Costa_Rica"), say, "en")).toEqual({ title: "stored title", body: "stored body" });
    expect(sayNotice(stored(), say, "es")).toEqual({ title: "stored title", body: "stored body" });
    expect(sayNotice(stored("Not/AZone"), say, "es")).toEqual({ title: "stored title", body: "stored body" });
  });
});
