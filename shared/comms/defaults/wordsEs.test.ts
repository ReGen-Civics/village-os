import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { composeEmail, type EmailVillage } from "../letterHtml";
import { fieldProblems, kindForTemplate, resolveLocalized, sampleValues, type MergeValues } from "../mergeFields";
import { voiceLint, voiceLintWords } from "../voiceLint";
import { ES_GATHERINGS } from "./esGatherings";
import { ES_INVESTORS } from "./esInvestors";
import { ES_MEMBERS } from "./esMembers";
import { ES_PATHS } from "./esPaths";
import { ES_TEMPLATES, spanishFor, tokensOf, translationProblems } from "./templatesEs";
import { DEFAULT_TEMPLATES, platformTemplate } from "./templates";

/**
 * THE PLATFORM'S SPANISH DEFAULTS, held to what the English is held to (the email-words work, PR 3; shared/comms/defaults/words.test.ts).
 *
 * Every translated template must: keep every {{field}} the English has, paragraph for paragraph; pass the repo's own template validator
 * (`fieldProblems`); pass the voice check; stay under 150 words and 70 characters of subject; greet the reader ("Hola {{person.firstName}},",
 * the Spanish of the English opening check); carry one clear button; render with sample data and nothing left unfilled; hold no HTML and no
 * village's name; and use the site's own vocabulary. A table entry that fails any of these is a defect in the entry, and at send time the
 * renderer would fall back to the English for the field problems (`translationProblems`).
 */
const VILLAGE: EmailVillage = {
  name: "Sample Village",
  url: "https://sample.example",
  logoUrl: null,
  seed: "#3b6e8f",
  character: "civic",
  postalAddress: "1 Sample Lane",
  tokenName: "Thanks",
};

const KEYS = Object.keys(ES_TEMPLATES).sort();
/** A fork's generic steps are kept under `path.<custom>.<step>`; they are rendered and checked as a sample fork path's. */
const sample = (key: string): string => key.replace("<custom>", "beekeeper");
const wordCount = (md: string): number => md.replace(/\{\{[^}]+\}\}/g, "X").split(/\s+/).filter(Boolean).length;
const buttons = (html: string): number => (html.match(/<td align="center" bgcolor=/g) ?? []).length;

function bannedNames(): string[] {
  const src = fs.readFileSync(path.resolve(process.cwd(), "scripts/check-brand-refs.mjs"), "utf8");
  const list = src.match(/const BANNED = \[([\s\S]*?)\];/);
  if (!list) throw new Error("could not read BANNED from scripts/check-brand-refs.mjs");
  return Array.from(list[1].matchAll(/"([^"]+)"/g)).map((m) => m[1].toLowerCase());
}

function renderEs(key: string, extra: MergeValues = {}) {
  const t = spanishFor(key)!;
  const values: MergeValues = {
    ...sampleValues({ villageUrl: VILLAGE.url, firstName: "Ada", fullName: "Ada Lovelace", pathUrl: `${VILLAGE.url}/resident` }),
    "path.name": "Resident",
    ...extra,
  };
  return composeEmail({ words: t, values: resolveLocalized(values, "es"), village: VILLAGE, kind: kindForTemplate(key), templateKey: key, lang: "es" });
}

describe("the table of platform Spanish", () => {
  it("holds all four groups: gatherings and time votes (14), the resident, steward and prosperity paths (15), new members, joining and the letters confirmation (8), the investor path, a fork's generic steps, the step-up email and the packet receipts (13), each with an English default", () => {
    expect(KEYS).toHaveLength(50);
    expect(KEYS).toEqual([...Object.keys(ES_GATHERINGS), ...Object.keys(ES_PATHS), ...Object.keys(ES_MEMBERS), ...Object.keys(ES_INVESTORS)].sort());
    expect(KEYS.filter((k) => k.startsWith("path.investor."))).toHaveLength(5);
    expect(KEYS.filter((k) => k.startsWith("path.<custom>."))).toHaveLength(5);
    expect(KEYS).toEqual(expect.arrayContaining(["path.rung", "investor.packet", "investor.thanks"]));
    expect(KEYS.filter((k) => k.startsWith("member.welcome."))).toHaveLength(4);
    expect(KEYS.filter((k) => k.startsWith("joining."))).toHaveLength(3);
    expect(KEYS).toContain("letters.confirm");
    expect(KEYS.filter((k) => k.startsWith("gathering."))).toHaveLength(11);
    expect(KEYS.filter((k) => k.startsWith("poll."))).toHaveLength(3);
    for (const path of ["resident", "steward", "prosperity-creator"]) {
      expect(KEYS.filter((k) => k.startsWith(`path.${path}.`)).map((k) => k.split(".").pop()), path).toEqual(["check_in", "first_step", "meet_us", "stories", "welcome"]);
    }
    for (const k of KEYS) expect(platformTemplate(sample(k)), k).not.toBeNull();
    expect(DEFAULT_TEMPLATES.length + 5 - 1, "46 defaults and 5 generic steps, less letter.layout").toBe(KEYS.length);
  });

  it("is marked for a native ear, entry by entry, in the file that holds it", () => {
    for (const [file, count] of [["esGatherings.ts", 14], ["esPaths.ts", 15], ["esMembers.ts", 8], ["esInvestors.ts", 13]] as const) {
      const source = fs.readFileSync(path.resolve(process.cwd(), "shared/comms/defaults", file), "utf8");
      const entries = source.split("\n").filter((l) => /^  "[a-z0-9_.<>-]+": t\(/.test(l));
      expect(entries, file).toHaveLength(count);
      for (const l of entries) expect(l, l).toContain("// needs-native-review");
    }
  });
});

describe.each(KEYS)("%s in Spanish", (tableKey) => {
  const key = sample(tableKey);
  const es = spanishFor(key)!;
  const en = platformTemplate(key)!;

  it("keeps every {{field}} the English has, in the same paragraphs, and adds none", () => {
    expect(translationProblems(en, es)).toEqual([]);
    expect(tokensOf(es.subject)).toEqual(tokensOf(en.subject));
    expect(tokensOf(es.preheader)).toEqual(tokensOf(en.preheader));
    const enParas = en.bodyMd.split("\n\n");
    const esParas = es.bodyMd.split("\n\n");
    expect(esParas.length, "the same paragraphs").toBe(enParas.length);
    esParas.forEach((p, i) => expect(tokensOf(p), `paragraph ${i + 1}`).toEqual(tokensOf(enParas[i])));
    // A line that is only a link (the button) stays only a link, with the same address.
    esParas.forEach((p, i) => {
      const enLink = enParas[i].match(/^\[[^\]]+\]\(([^)]+)\)$/);
      if (enLink) expect(p, `paragraph ${i + 1} is the button`).toMatch(new RegExp(`^\\[[^\\]]+\\]\\(${enLink[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)$`));
    });
  });

  it("passes the repo's own template validator: every field is one this email knows", () => {
    expect(fieldProblems(key, `${es.subject}\n${es.preheader ?? ""}\n${es.bodyMd}`)).toEqual({ unknown: [], unavailable: [] });
  });

  it("passes the voice check, holds no dash, and says nothing the English rules forbid", () => {
    expect(voiceLintWords(es), "as written").toEqual([]);
    const all = `${es.subject}\n${es.preheader ?? ""}\n${es.bodyMd}`;
    expect(all).not.toMatch(/[—–]/);
    expect(all).not.toMatch(/\S[ \t]+-[ \t]+\S/);
    expect(voiceLint(renderEs(key).text, "rendered"), "as sent").toEqual([]);
  });

  it("stays under 150 words, 70 characters of subject, greets the reader and has a preview line", () => {
    expect(wordCount(es.bodyMd)).toBeLessThan(150);
    expect(es.subject.length).toBeLessThanOrEqual(70);
    expect((es.preheader ?? "").length).toBeGreaterThan(0);
    expect(es.bodyMd.startsWith("Hola {{person.firstName}},")).toBe(true);
  });

  it("renders with sample data with nothing unknown or missing, one clear button, and every link of the HTML in the text", () => {
    const email = renderEs(key);
    expect(email.unknown).toEqual([]);
    expect(email.missing).toEqual([]);
    expect(buttons(email.html), "one clear button").toBe(1);
    const hrefs = Array.from(email.html.matchAll(/href="([^"]+)"/g)).map((m) => m[1].replace(/&amp;/g, "&"));
    for (const href of hrefs) expect(email.text, href).toContain(href);
    expect(email.html).toContain('<html lang="es">');
    expect(email.text).toMatch(/Usted recibe este correo porque .+ Sample Village/);
    expect(email.preheader.length).toBeGreaterThan(0);
  });

  it("holds no HTML, no entity and no village's name, and uses the site's own vocabulary", () => {
    const all = `${es.subject}\n${es.preheader ?? ""}\n${es.bodyMd}`;
    expect(all).not.toMatch(/<[a-z/][^>]*>/i);
    expect(all).not.toMatch(/&(?:[a-z]+|#\d+);/i);
    for (const name of bannedNames()) expect(all.toLowerCase(), `names ${name}`).not.toContain(name);
    // Words the site never uses for these things, and the English "seat" left in place or turned into a chair.
    expect(all).not.toMatch(/\b(desarrollo|unidades|asiento|silla|proyecto)\b/i);
    const prose = all.replace(/\{\{[^}]+\}\}/g, "").replace(/\]\([^)]*\)/g, "]");
    expect(prose).not.toMatch(/\b(seat|gathering|waitlist|recap|steward|stewards|stewarding|role|wall|path|paths|quest|team|proposal|term|credits?|token|request|profile|letters?|news|welcome|check-?in|investors?|packet|conversation|accounts?|information|questions?|documents?)\b/i);
    // A role is "rol", never a post, a position or a seat; a steward is not a "mayordomo" or an "administrador"; a path is a "camino", not a "sendero" or "ruta".
    expect(all).not.toMatch(/\b(puesto|posición|mayordomo|administrador|administradora|sendero|ruta|tokens?|créditos?)\b/i);
    // "No X sino Y" framing.
    expect(all).not.toMatch(/\bno\b[^.]{1,60}\bsino\b/i);
    // Written for the reader, in usted: no tuteo.
    expect(all).not.toMatch(/\b(tú|tu|tienes|puedes|quieres|ponte|avísame)\b/i);
  });

  it("differs from the English: it is Spanish, not the English left in place", () => {
    expect(es.subject).not.toBe(en.subject);
    expect(es.bodyMd).not.toBe(en.bodyMd);
  });
});

/**
 * THE INVESTOR WORDS ARE INFORMATION ONLY, IN BOTH LANGUAGES (shared/comms/defaults/words.test.ts holds the English to the list below). The
 * Spanish forms of the same forbidden words: a return, a yield, a profit, a dividend, a guarantee, an opportunity, an offer, urgency, scarcity,
 * exclusivity, a percentage, growth, earning, a security, a deadline's number, and (for the packet's receipts) any promise of a time.
 */
const INVESTOR_FORBIDDEN_ES = [
  /\b(rendimientos?|retornos?|rentabilidad|rentable|ganancias?|utilidades?|beneficios?|dividendos?|intereses?|plusval[ií]a)\b/i,
  /\b(garant[ií]a\w*|garantiz\w*|asegur\w*|oportunidad\w*|oferta\w*|ofrec\w*|promet\w*|promesas?)\b/i,
  /\b(prisa|apur\w*|urgente|urgencia|limitad\w*|exclusiv\w*|cupos?|plazas?|escasez|ahora mismo|últim[ao] (oportunidad|ocasión)|no se pierda|no pierda|actúe)\b/i,
  /\b(crecimiento|ganar|gane|ganará|enriquec\w*|multiplic\w*|inversi[oó]n|invertir|invierta|inviert\w*|acciones|bonos|t[ií]tulos|valores|participaciones|capital|fondo de inversi\w*)\b/i,
  /\d+\s?%/,
];
/** The packet receipts promise no time at all, as the English's do not. */
const PACKET_FORBIDDEN_ES = [/\b(horas?|d[ií]as?|semanas?|meses|dentro de|pronto|brevemente|enseguida|inmediat\w*|cuanto antes)\b/i, /\d/];
/** The one place the English says "make no offer", said again here, so the check allows it and nothing else. */
const NO_OFFER_ES = "no hacen ninguna oferta";

describe("the investor words are information only, in Spanish as in English", () => {
  const investor = KEYS.filter((k) => k.startsWith("path.investor."));
  const receipts = ["investor.packet", "investor.thanks"];

  it("covers the five investor-path emails and the two packet receipts", () => {
    expect(investor).toHaveLength(5);
    for (const k of [...investor, ...receipts]) expect(KEYS, k).toContain(k);
  });

  it("holds none of the forbidden words, with the same rule the English is held to", () => {
    for (const k of [...investor, ...receipts]) {
      const es = spanishFor(k)!;
      const words = `${es.subject}\n${es.preheader}\n${es.bodyMd}`.replace(/\{\{[^}]+\}\}/g, "").replace(/\]\([^)]*\)/g, "]");
      for (const re of INVESTOR_FORBIDDEN_ES) expect(words.replace(NO_OFFER_ES, ""), `${k}: ${re}`).not.toMatch(re);
      // "Offer" appears at most once, saying there is none, exactly as the English's "make no offer".
      expect(words.split(/oferta/i).length - 1, k).toBeLessThanOrEqual(1);
      if (/oferta/i.test(words)) expect(words, k).toContain(NO_OFFER_ES);
    }
  });

  it("promises no time in the packet receipts", () => {
    for (const k of receipts) {
      const es = spanishFor(k)!;
      const words = `${es.subject}\n${es.preheader}\n${es.bodyMd}`.replace(/\{\{[^}]+\}\}/g, "").replace(/\]\([^)]*\)/g, "]");
      for (const re of PACKET_FORBIDDEN_ES) expect(words, `${k}: ${re}`).not.toMatch(re);
    }
  });

  it("is said in the person's own word, never as an investment: the person is an inversionista, the village is not invested in", () => {
    const all = investor.concat(receipts).map((k) => spanishFor(k)!.bodyMd + spanishFor(k)!.subject).join("\n");
    expect(all).toMatch(/inversionistas/);
    expect(all).not.toMatch(/\binversi[oó]n\b/i);
  });

  it("keeps the English's promise that these emails only inform: the first-step email says so", () => {
    expect(spanishFor("path.investor.first_step")!.bodyMd).toContain("solo comparten información y no hacen ninguna oferta");
  });
});

describe("what is left in English on purpose", () => {
  it("leaves letter.layout alone: it is three fields and no words of the platform's, so a translation would only put a Spanish frame round a letter's own words", () => {
    expect(KEYS).not.toContain("letter.layout");
    expect(spanishFor("letter.layout")).toBeNull();
    const layout = platformTemplate("letter.layout")!;
    expect(layout.subject).toBe("{{letter.subject}}");
    expect(layout.preheader).toBe("{{letter.preheader}}");
    expect(layout.bodyMd).toBe("{{letter.body}}");
    // Nothing of the platform's own is in it: remove the fields and no word is left.
    expect(`${layout.subject}${layout.preheader}${layout.bodyMd}`.replace(/\{\{[^}]+\}\}/g, "").trim()).toBe("");
  });

  it("translates only what the platform wrote: the letters confirmation, not a letter", () => {
    expect(spanishFor("letters.confirm")).not.toBeNull();
    expect(renderEs("letters.confirm", { "links.lettersConfirm": "https://sample.example/email/a?t=letters-token" }).text).toContain(
      "Sí, quiero las noticias de la aldea: https://sample.example/email/a?t=letters-token",
    );
  });
});

describe("shapes the Spanish keeps from the English", () => {
  it("drops the lines of a gathering's details whose fact is unknown, as the English does", () => {
    const withBoth = renderEs("gathering.confirm", { "gathering.whenLocal": "domingo, 4 de octubre a las 12:00 p. m." });
    expect(withBoth.text).toContain("- Cuándo: ");
    expect(withBoth.text).toContain("- Su hora: domingo, 4 de octubre a las 12:00 p. m.");
    const villageOnly = renderEs("gathering.confirm", { "gathering.whenLocal": "" });
    expect(villageOnly.text).not.toContain("Su hora");
    expect(villageOnly.omitted).toContain("gathering.whenLocal");
  });

  it("has the button the English has: the signed confirm link of a guest, the recap link of a host, the vote page", () => {
    expect(renderEs("gathering.guest_confirm").text).toContain("Confirmar mi lugar: https://sample.example/email/a?t=sample");
    expect(renderEs("gathering.host_nudge").text).toContain("Escribir el resumen: https://sample.example/events");
    expect(renderEs("poll.invite").text).toContain("Ver la votación: https://sample.example/events");
  });

  it("says in the footer why the reader got it, in Spanish, for every translated email", () => {
    for (const key of KEYS) expect(renderEs(key).text, key).toMatch(/Usted recibe este correo porque/);
  });
});
