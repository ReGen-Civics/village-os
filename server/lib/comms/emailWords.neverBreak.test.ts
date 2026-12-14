import { afterEach, describe, expect, it, vi } from "vitest";
import { platformTemplate, whyKeyFor } from "../../../shared/comms/defaults/templates";
import { frameWords } from "../../../shared/comms/frameWords";
import { ES_TEMPLATES, tokensOf, translationProblems, type TemplateTranslation } from "../../../shared/comms/defaults/templatesEs";
import { escapeHtml, kindForTemplate } from "../../../shared/comms/mergeFields";
import type { MailLanguage } from "../../../shared/mailLanguage";
import {
  PROOF_VILLAGE,
  adoptedRow,
  hashOutput,
  proofDefault,
  proofKeys,
  renderProof,
  renderWithStub,
  stubSpanish,
  spanishProofValues,
  translatedKeys,
  untranslatedKeys,
} from "./emailWordsProof";
import type { TranslationLookup } from "./translatedWords";

/**
 * NEVER BREAK A SEND (the email-words work, PR 1). For every template key and each language, a render must never throw, never
 * come out empty, and always carry what the law and the recipient need: the postal address, the line that says why the reader
 * got it, and the way to choose which emails they get. Spanish words, when they are absent, wrong or unreadable, fall back to
 * the English default and the email still goes.
 */

const LANGS: MailLanguage[] = ["en", "es"];

afterEach(() => vi.restoreAllMocks());

describe("every template key, in English and in Spanish, with no Spanish words written", () => {
  for (const lang of LANGS) {
    it(`renders in ${lang}: never empty, never throws, the English default words are what is sent where there is no Spanish`, async () => {
      for (const key of lang === "es" ? untranslatedKeys() : proofKeys()) {
        const email = await renderProof(key, {}, PROOF_VILLAGE, { lang });
        const english = await renderProof(key);
        expect(email.subject.trim().length, `${key} (${lang}) subject`).toBeGreaterThan(0);
        expect(email.text.trim().length, `${key} (${lang}) text`).toBeGreaterThan(0);
        expect(email.html.length, `${key} (${lang}) html`).toBeGreaterThan(0);
        // No Spanish words exist, so the whole email is the English default, whatever the reader prefers.
        expect(hashOutput(email), `${key} (${lang}) is the English default`).toBe(hashOutput(english));
      }
    });

    it(`carries the postal address, the why line and the preferences link in ${lang}, in text and in HTML`, async () => {
      for (const key of lang === "es" ? untranslatedKeys() : proofKeys()) {
        const email = await renderProof(key, {}, PROOF_VILLAGE, { lang });
        // With no Spanish body the frame is English for both readers (the email is not half translated).
        const why = frameWords("en").why[whyKeyFor(key, kindForTemplate(key))].replace("{{village.name}}", PROOF_VILLAGE.name);
        const label = frameWords("en").preferencesLink;
        const link = `${PROOF_VILLAGE.url}/email/preferences?t=PLACEHOLDER`;
        expect(email.text, `${key} postal address`).toContain(PROOF_VILLAGE.postalAddress);
        expect(email.text, `${key} why line`).toContain(why);
        expect(email.text, `${key} preferences`).toContain(`${label}: ${link}`);
        expect(email.html, `${key} postal address`).toContain(escapeHtml(PROOF_VILLAGE.postalAddress));
        expect(email.html, `${key} why line`).toContain(escapeHtml(why));
        expect(email.html, `${key} preferences`).toContain(`href="${escapeHtml(link)}"`);
        expect(email.html, `${key} preferences words`).toContain(`>${escapeHtml(label)}</a>`);
        expect(email.html, `${key} document language`).toContain('<html lang="en">');
      }
    });
  }

  it("covers every default key and checks something for each: 51 keys, each rendered in both languages", () => {
    expect(proofKeys().length).toBeGreaterThanOrEqual(51);
    expect(proofKeys().every((k) => platformTemplate(k) !== null)).toBe(true);
  });
});

describe("the platform's Spanish table, as it stands", () => {
  it("names only keys the platform has a default for, and every entry keeps the English's fields", () => {
    for (const [key, es] of Object.entries(ES_TEMPLATES)) {
      const en = platformTemplate(key);
      expect(en, `${key} has an English default`).not.toBeNull();
      expect(translationProblems(en!, es), key).toEqual([]);
      expect(tokensOf(`${es.subject}\n${es.preheader ?? ""}\n${es.bodyMd}`), `${key} {{tokens}}`).toEqual(tokensOf(`${en!.subject}\n${en!.preheader ?? ""}\n${en!.bodyMd}`));
    }
  });

  it("holds only the groups written so far: gatherings and time votes (14), the resident, steward and prosperity paths (15), new members, joining and the letters confirmation (8), 37 of 51", () => {
    expect(Object.keys(ES_TEMPLATES).sort()).toEqual(translatedKeys());
    expect(translatedKeys()).toHaveLength(37);
    expect(untranslatedKeys()).toHaveLength(14);
    // What is left: the investor path, a fork's generic path steps, the rung email, the investor packet, and letter.layout (no words of the platform's).
    expect(untranslatedKeys().sort()).toEqual(
      [
        "investor.packet", "investor.thanks", "letter.layout", "path.beekeeper.check_in", "path.beekeeper.first_step", "path.beekeeper.meet_us",
        "path.beekeeper.stories", "path.beekeeper.welcome", "path.investor.check_in", "path.investor.first_step", "path.investor.meet_us",
        "path.investor.stories", "path.investor.welcome", "path.rung",
      ].sort(),
    );
  });
});

/** A sound Spanish translation of a default: the English's own fields, around Spanish words. */
const spanishOf = (key: string): TemplateTranslation => stubSpanish(key);

describe("when Spanish words exist (a stand-in table), they are used only where they may be", () => {
  const key = "gathering.reminder_day";
  const table: TranslationLookup = (k) => (k === key ? spanishOf(key) : null);

  it("is used for a Spanish recipient on the platform's default, and on an unedited adopted copy", async () => {
    const platform = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es", translations: table });
    expect(platform.subject).toContain("[es]");
    expect(platform.text).toContain("[es]");
    const adopted = await renderProof(key, { [key]: adoptedRow(proofDefault(key)) }, PROOF_VILLAGE, { lang: "es", translations: table });
    expect(adopted.subject).toContain("[es]");
    // The body composed in Spanish, so the frame is Spanish with it, and still carries the postal address and the preferences link.
    for (const e of [platform, adopted]) {
      expect(e.text).toContain(PROOF_VILLAGE.postalAddress);
      expect(e.text).toContain("Usted recibe este correo porque");
      expect(e.text).toContain("Elija qué correos recibe");
      expect(e.html).toContain('<html lang="es">');
    }
  });

  it("is not used for an English recipient, or for no language at all", async () => {
    const english = await renderProof(key);
    expect(hashOutput(await renderProof(key, {}, PROOF_VILLAGE, { lang: "en", translations: table }))).toBe(hashOutput(english));
    expect(hashOutput(await renderProof(key, {}, PROOF_VILLAGE, { translations: table }))).toBe(hashOutput(english));
  });

  it("is never used over a village's edited words, an adopted older default, or an editor's draft", async () => {
    const def = proofDefault(key);
    const edited = { ...adoptedRow(def), version: 2, subject: "Our own subject", editedBy: "user_placeholder" };
    const older = { ...adoptedRow(def), bodyMd: "Hi {{person.firstName}},\n\nAn earlier wording." };
    for (const [name, row] of [["edited", edited], ["adopted older", older]] as const) {
      const email = await renderProof(key, { [key]: row }, PROOF_VILLAGE, { lang: "es", translations: table });
      expect(email.subject, name).not.toContain("[es]");
      expect(email.text, name).not.toContain("[es]");
      expect(email.source, name).toBe("village");
    }
    const draft = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es", translations: table, words: { subject: "Draft subject", preheader: null, bodyMd: "Hi, this is a draft." } });
    expect(draft.subject).toBe("Draft subject");
    expect(draft.source).toBe("draft");
  });

  it("falls back to the English, and still renders, when the Spanish is blank, drops a field or adds one", async () => {
    const english = hashOutput(await renderProof(key));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const bad: TemplateTranslation[] = [
      { ...spanishOf(key), subject: "   " },
      { ...spanishOf(key), bodyMd: "" },
      { ...spanishOf(key), bodyMd: "[es] sin campos" },
      { ...spanishOf(key), bodyMd: `${spanishOf(key).bodyMd}\n\n{{person.name}}` },
    ];
    for (const t of bad) {
      const email = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es", translations: () => t });
      expect(hashOutput(email)).toBe(english);
    }
    expect(warn).toHaveBeenCalledTimes(bad.length);
  });

  it("falls back to the English when the lookup throws or answers nothing, and the email still comes out whole", async () => {
    const english = hashOutput(await renderProof(key));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const throwing: TranslationLookup = () => {
      throw new Error("the translation store is down");
    };
    const email = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es", translations: throwing });
    expect(hashOutput(email)).toBe(english);
    expect(email.text).toContain(PROOF_VILLAGE.postalAddress);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(hashOutput(await renderProof(key, {}, PROOF_VILLAGE, { lang: "es", translations: () => null }))).toBe(english);
  });
});

describe("with a Spanish body stubbed in, every key carries what it must, in Spanish", () => {
  it("has the postal address, the Spanish reason line, the Spanish preferences link and `lang`, in text and in HTML", async () => {
    for (const key of proofKeys()) {
      const email = await renderWithStub(key);
      const why = frameWords("es").why[whyKeyFor(key, kindForTemplate(key))].replace("{{village.name}}", PROOF_VILLAGE.name);
      const link = `${PROOF_VILLAGE.url}/email/preferences?t=PLACEHOLDER`;
      expect(email.subject, key).toContain("[es]");
      expect(email.text, key).toContain(PROOF_VILLAGE.postalAddress);
      expect(email.text, key).toContain(why);
      expect(email.text, key).toContain(`${frameWords("es").preferencesLink}: ${link}`);
      expect(email.html, key).toContain(escapeHtml(PROOF_VILLAGE.postalAddress));
      expect(email.html, key).toContain(escapeHtml(why));
      expect(email.html, key).toContain(`href="${escapeHtml(link)}"`);
      expect(email.html, key).toContain('<html lang="es">');
      expect(email.unknown, key).toEqual([]);
      expect(email.missing, key).toEqual((await renderWithStub(key, {}, "en")).missing);
    }
    expect(spanishProofValues()["gathering.when"]).toBeTruthy();
  });
});

describe("the token check fails by name (a control, so the loop over a real table is not vacuous)", () => {
  it("names a field a translation leaves out, adds, or leaves blank", () => {
    const en = proofDefault("gathering.reminder_day");
    const good = spanishOf("gathering.reminder_day");
    expect(translationProblems(en, good)).toEqual([]);
    const tokens = tokensOf(`${en.subject}\n${en.preheader ?? ""}\n${en.bodyMd}`);
    expect(tokens.length).toBeGreaterThan(0);
    expect(translationProblems(en, { ...good, subject: "x", preheader: null, bodyMd: "sin campos" })[0]).toContain(`{{${tokens[0]}}}`);
    expect(translationProblems(en, { ...good, bodyMd: `${good.bodyMd} {{not.a.field}}` })).toEqual(["it adds {{not.a.field}}, which the English does not hold"]);
    expect(translationProblems(en, { ...good, subject: "" })).toEqual(["the subject is blank"]);
    expect(translationProblems(en, null)).toEqual(["there is no translation"]);
  });
});
