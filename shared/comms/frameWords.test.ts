import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WHY_YOU_GOT_THIS, type WhyKey } from "./defaults/templates";
import { FRAME_WORDS, civilNumbers, frameWords, isSpanishLocale, whenEs } from "./frameWords";
import { gatheringDay, gatheringWhen, gatheringWhenBoth, localizedValue, resolveLocalized } from "./mergeFields";
import { clockLabel, optionLabel, weeklyLabel, weeklyLabelIn } from "./timePoll";
import { tokensOf } from "./defaults/templatesEs";

/**
 * THE WORDS AROUND AN EMAIL, in English and Spanish (the email-words work, PR 2): the footer's link, the document's language, the
 * twelve reason lines, and a date or a clock written in Spanish for the same instant in the same time zone. English is held to
 * what it was; Spanish is held to a literal, so it reads the same on any server.
 */

/** The English `gatheringWhen` wrote before the email-words work, written out again, to hold the English to it byte for byte. */
const legacyWhen = (start: Date, zone: string): string => {
  const odd = new RegExp(`[${String.fromCharCode(0x202f, 0x00a0)}]`, "g");
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: zone }).format(start);
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(start);
  return `${day} at ${time}`.replace(odd, " ");
};

const ZONES = ["America/Costa_Rica", "America/New_York", "Europe/Madrid", "Pacific/Auckland", "Asia/Kolkata", "UTC", "America/St_Johns"];
const INSTANTS = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 0, 1) + i * 9 * 24 * 3600 * 1000 + (i % 7) * 3_700_000 + (i % 3) * 1_800_000));

describe("the frame words", () => {
  it("English is exactly what the footer and the document said before", () => {
    expect(frameWords("en").preferencesLink).toBe("Choose which emails you get");
    expect(frameWords("en").htmlLang).toBe("en");
    expect(FRAME_WORDS.en.why).toBe(WHY_YOU_GOT_THIS);
    expect(frameWords(null)).toBe(FRAME_WORDS.en);
    expect(frameWords(undefined)).toBe(FRAME_WORDS.en);
  });

  it("Spanish has all twelve reason lines, each naming the village and the same fields as the English", () => {
    const keys = Object.keys(WHY_YOU_GOT_THIS) as WhyKey[];
    expect(keys).toHaveLength(12);
    expect(Object.keys(FRAME_WORDS.es.why).sort()).toEqual([...keys].sort());
    for (const k of keys) {
      expect(FRAME_WORDS.es.why[k], k).toContain("{{village.name}}");
      expect(tokensOf(FRAME_WORDS.es.why[k]), k).toEqual(tokensOf(WHY_YOU_GOT_THIS[k]));
      expect(FRAME_WORDS.es.why[k], `${k} is a sentence in Spanish`).toMatch(/^Usted recibe este correo porque .+\.$/);
      expect(FRAME_WORDS.es.why[k], `${k} is not the English`).not.toBe(WHY_YOU_GOT_THIS[k]);
    }
    expect(FRAME_WORDS.es.htmlLang).toBe("es");
    expect(FRAME_WORDS.es.preferencesLink).toBe("Elija qué correos recibe");
  });

  it("each Spanish reason says the same thing as its English, and nothing the English does not", () => {
    // What each English line is about, and the Spanish words that must carry it. A Spanish line that lost its reason, or named a
    // different one, fails by key.
    const carries: Record<WhyKey, RegExp[]> = {
      gathering: [/dijo que sí/, /encuentro/],
      seat: [/pidió un lugar/, /encuentro/],
      host: [/persona anfitriona/, /encuentro/],
      guest: [/alguien pidió un lugar/, /esta dirección/],
      poll: [/dijo que sí/, /votó/, /horario/],
      path: [/eligió un camino/],
      member: [/se unió/],
      joining: [/pidió unirse/],
      lettersConfirm: [/alguien pidió cartas/, /esta dirección/],
      letter: [/dijo que sí/, /cartas/],
      essential: [/lo pidió/],
      notices: [/su cuenta/, /notificaciones/],
    };
    for (const [k, res] of Object.entries(carries) as Array<[WhyKey, RegExp[]]>) for (const re of res) expect(FRAME_WORDS.es.why[k], `${k} ${re}`).toMatch(re);
    // The reasons that name a person other than the reader say "someone", never "you", exactly as the English does.
    for (const k of ["guest", "lettersConfirm"] as WhyKey[]) {
      expect(WHY_YOU_GOT_THIS[k]).toContain("someone");
      expect(FRAME_WORDS.es.why[k]).toContain("alguien");
    }
    // A line must not claim something the English does not: no mention of members, accounts or letters where the English has none.
    for (const k of Object.keys(WHY_YOU_GOT_THIS) as WhyKey[]) {
      for (const [en, es] of [[/letters?/i, /cartas?/i], [/account/i, /cuenta/i], [/path/i, /camino/i], [/joined/i, /unió/i], [/hosting/i, /anfitrion/i], [/notifications/i, /notificaciones/i]] as const) {
        expect(es.test(FRAME_WORDS.es.why[k]), `${k}: ${es} appears in the Spanish iff ${en} appears in the English`).toBe(en.test(WHY_YOU_GOT_THIS[k]));
      }
    }
  });

  it("every Spanish line carries the native-review tag the repo's other typed tables use, and the count is held", () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, "frameWords.ts"), "utf8");
    const tags = source.match(/needs-native-review/g) ?? [];
    // The table, the date words, and one per reason line.
    expect(tags.length).toBeGreaterThanOrEqual(14);
    const reasonLines = source.split("\n").filter((l) => /^\s+\w+: "Usted recibe este correo porque/.test(l));
    expect(reasonLines).toHaveLength(12);
    for (const l of reasonLines) expect(l, l).toContain("// needs-native-review");
  });
});

describe("a date and a clock in Spanish: the same instant in the same time zone", () => {
  const at = new Date("2026-10-04T16:00:00Z");

  it("writes a gathering's time in the village's zone and in the reader's, in Spanish words", () => {
    expect(gatheringWhen(at, "America/Costa_Rica", "America/New_York", "es")).toEqual({
      when: "domingo, 4 de octubre a las 10:00 a. m.",
      whenLocal: "domingo, 4 de octubre a las 12:00 p. m.",
    });
    expect(gatheringWhen(at, "America/Costa_Rica", "America/Costa_Rica", "es")).toEqual({ when: "domingo, 4 de octubre a las 10:00 a. m.", whenLocal: "" });
    expect(gatheringWhen(at, "America/Costa_Rica", null, "es-CR").when).toBe("domingo, 4 de octubre a las 10:00 a. m.");
  });

  it("says 'a la' for one o'clock, twelve for noon and midnight, and moves the day with the zone", () => {
    expect(whenEs(new Date("2026-10-04T19:00:00Z"), "America/Costa_Rica")).toBe("domingo, 4 de octubre a la 1:00 p. m.");
    expect(whenEs(new Date("2026-10-04T06:00:00Z"), "America/Costa_Rica")).toBe("domingo, 4 de octubre a las 12:00 a. m.");
    expect(whenEs(new Date("2026-10-04T18:00:00Z"), "America/Costa_Rica")).toBe("domingo, 4 de octubre a las 12:00 p. m.");
    expect(whenEs(new Date("2026-10-05T03:00:00Z"), "America/Costa_Rica")).toBe("domingo, 4 de octubre a las 9:00 p. m.");
    expect(whenEs(new Date("2026-10-05T03:00:00Z"), "UTC")).toBe("lunes, 5 de octubre a las 3:00 a. m.");
    expect(whenEs(new Date("2026-03-01T12:05:00Z"), "UTC")).toBe("domingo, 1 de marzo a las 12:05 p. m.");
  });

  it("is the same instant in the same zone as the English, for 40 instants in 7 zones (day, month, hour and minute agree)", () => {
    for (const zone of ZONES) {
      for (const start of INSTANTS) {
        const c = civilNumbers(start, zone);
        const en = gatheringWhen(start, zone).when;
        // The English still comes from Intl with en-US, byte for byte as it was.
        expect(en, `${zone} ${start.toISOString()}`).toBe(legacyWhen(start, zone));
        const es = gatheringWhen(start, zone, null, "es").when;
        expect(es).toBe(whenEs(start, zone));
        const m = es.match(/^(\w+), (\d+) de (\w+) (a la|a las) (\d+):(\d\d) ([ap])\. m\.$/u) ?? es.match(/^(\S+), (\d+) de (\S+) (a la|a las) (\d+):(\d\d) ([ap])\. m\.$/u);
        expect(m, es).not.toBeNull();
        expect(Number(m![2]), es).toBe(c.day);
        expect(Number(m![6]), es).toBe(c.minute);
        expect((Number(m![5]) % 12) + (m![7] === "p" ? 12 : 0), es).toBe(c.hour);
        // And the English words name the same civil day.
        expect(en.startsWith(new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: zone }).format(start))).toBe(true);
      }
    }
  });

  it("English stays byte-identical: the default and every other locale call are what they were", () => {
    for (const start of INSTANTS) {
      expect(gatheringWhen(start, "America/Costa_Rica", "Europe/Madrid")).toEqual(gatheringWhen(start, "America/Costa_Rica", "Europe/Madrid", "en-US"));
      expect(gatheringWhen(start, "America/Costa_Rica").when).toBe(legacyWhen(start, "America/Costa_Rica"));
    }
    expect(gatheringWhen(at, "America/Costa_Rica").when).toBe("Sunday, October 4 at 10:00 AM");
    expect(isSpanishLocale("en-US")).toBe(false);
    expect(isSpanishLocale("es")).toBe(true);
    expect(isSpanishLocale("es-CR")).toBe(true);
    expect(isSpanishLocale("esperanto")).toBe(false);
  });

  it("writes the day alone for an all-day gathering, where the English cut at ' at '", () => {
    for (const start of INSTANTS) {
      for (const zone of ZONES) {
        expect(gatheringDay(start, zone)).toBe(gatheringWhen(start, zone).when.split(" at ")[0]);
        expect(gatheringWhen(start, zone, null, "es").when.startsWith(gatheringDay(start, zone, "es"))).toBe(true);
      }
    }
    expect(gatheringDay(at, "America/Costa_Rica", "es")).toBe("domingo, 4 de octubre");
    expect(gatheringDay(at, "America/Costa_Rica")).toBe("Sunday, October 4");
  });

  it("writes a clock and a weekly slot in Spanish, and the English as before", () => {
    expect(clockLabel(18 * 60, "es")).toBe("6:00 p. m.");
    expect(clockLabel(13 * 60 + 5, "es")).toBe("1:05 p. m.");
    expect(clockLabel(0, "es")).toBe("12:00 a. m.");
    expect(weeklyLabel({ weekday: 2, startMinute: 18 * 60 }, "es")).toBe("los martes a las 6:00 p. m.");
    expect(weeklyLabel({ weekday: 0, startMinute: 13 * 60 }, "es")).toBe("los domingos a la 1:00 p. m.");
    expect(weeklyLabel({ weekday: 2, startMinute: 18 * 60 })).toBe("Tuesdays at 6:00 PM");
    expect(clockLabel(18 * 60)).toBe("6:00 PM");
    // The same instant as one zone reads it: a Tuesday 6 PM in Costa Rica is Wednesday midnight in UTC.
    const tue = new Date("2026-10-06T00:00:00Z");
    expect(weeklyLabelIn(tue, "America/Costa_Rica", "es")).toBe("los lunes a las 6:00 p. m.");
    expect(weeklyLabelIn(tue, "America/Costa_Rica")).toBe("Mondays at 6:00 PM");
  });

  it("writes a one-off option in Spanish through the same formatter the emails use", () => {
    expect(optionLabel({ id: "o1", startsAt: "2026-10-04T16:00:00Z" } as never, "America/Costa_Rica", "es")).toBe("domingo, 4 de octubre a las 10:00 a. m.");
    expect(optionLabel({ id: "o1", startsAt: "2026-10-04T16:00:00Z" } as never, "America/Costa_Rica")).toBe("Sunday, October 4 at 10:00 AM");
  });

  it("an unknown zone reads as unknown, as in English, and never throws", () => {
    expect(gatheringWhen(at, "Not/AZone", null, "es").when).toBe(whenEs(at, "UTC"));
    expect(gatheringWhen(at, "Not/AZone", null).when).toBe(legacyWhen(at, "UTC"));
  });
});

describe("a time in both languages, resolved to the one language a render decides", () => {
  const at = new Date("2026-10-04T16:00:00Z");

  it("holds the English and the Spanish of the same instant, and resolves to one side", () => {
    const both = gatheringWhenBoth(at, "America/Costa_Rica", "America/New_York");
    expect(both.when).toEqual({ localized: { en: "Sunday, October 4 at 10:00 AM", es: "domingo, 4 de octubre a las 10:00 a. m." } });
    expect(both.whenLocal).toEqual({ localized: { en: "Sunday, October 4 at 12:00 PM", es: "domingo, 4 de octubre a las 12:00 p. m." } });
    expect(resolveLocalized({ w: both.when, n: "x", z: null }, "es")).toEqual({ w: "domingo, 4 de octubre a las 10:00 a. m.", n: "x", z: null });
    expect(resolveLocalized({ w: both.when }, "en")).toEqual({ w: "Sunday, October 4 at 10:00 AM" });
    expect(resolveLocalized({ w: both.when }, undefined)).toEqual({ w: "Sunday, October 4 at 10:00 AM" });
    expect(resolveLocalized({ w: both.when }, null)).toEqual({ w: "Sunday, October 4 at 10:00 AM" });
  });

  it("an empty line stays empty in both, a same-zone reader gets no second time, and the input is not changed", () => {
    const same = gatheringWhenBoth(at, "America/Costa_Rica", "America/Costa_Rica");
    expect(same.whenLocal).toBe("");
    const input = { a: localizedValue("x", "y") };
    resolveLocalized(input, "es");
    expect(input.a).toEqual({ localized: { en: "x", es: "y" } });
    expect(localizedValue("same", "same")).toBe("same");
  });

  it("nests a list of links: each side keeps its own labels", () => {
    const v = localizedValue({ links: [{ label: "A", href: "https://x.example.test/1" }] }, { links: [{ label: "B", href: "https://x.example.test/1" }] });
    expect(resolveLocalized({ o: v }, "es").o).toEqual({ links: [{ label: "B", href: "https://x.example.test/1" }] });
    expect(resolveLocalized({ o: v }, "en").o).toEqual({ links: [{ label: "A", href: "https://x.example.test/1" }] });
  });
});
