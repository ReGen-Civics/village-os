import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ES_TEMPLATES, type TemplateTranslation } from "../../../shared/comms/defaults/templatesEs";
import { frameWords } from "../../../shared/comms/frameWords";
import { whyKeyFor } from "../../../shared/comms/defaults/templates";
import { escapeHtml, kindForTemplate } from "../../../shared/comms/mergeFields";
import {
  PROOF_VILLAGE,
  adoptedRow,
  hashOutput,
  proofDefault,
  proofKeys,
  renderProof,
  renderSpanish,
  spanishWordsDifferences,
  spanishWordsHashes,
  translatedKeys,
  untranslatedKeys,
  type ProofRow,
  type SpanishWordsHashes,
} from "./emailWordsProof";

/**
 * THE PLATFORM'S SPANISH, THROUGH THE REAL TABLE (the email-words work, PR 3).
 *
 * Group 1 (the gathering and time-vote emails) is written, so a Spanish-preference reader gets those templates in Spanish when they are
 * still the unedited default: the Spanish body, the Spanish frame and Spanish dates together (one decision, server/lib/comms/translatedWords.ts).
 * This pins what they get (emailWords.spanish.hashes.json: the words, the whole output and the footer of every translated template,
 * with controls that fail by key) and holds the other readers to the English fixture: an English reader, a village's edited row and an
 * adopted older default are EXACTLY the English for the same templates, the frame with them. A translation that is blank or fails
 * validation falls back to the exact English, never an empty mail.
 */
const recorded = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "emailWords.spanish.hashes.json"), "utf8")) as SpanishWordsHashes;
const english = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "emailWords.english.hashes.json"), "utf8")) as {
  templates: Record<string, { en: string }>;
};

afterEach(() => vi.restoreAllMocks());

describe("what a Spanish reader gets from every translated template, pinned", () => {
  it("is what was recorded: the words, the whole output and the footer of each", async () => {
    expect(spanishWordsDifferences(await spanishWordsHashes(), recorded)).toEqual([]);
    expect(Object.keys(recorded.templates).sort()).toEqual(translatedKeys());
    expect(translatedKeys()).toHaveLength(37);
  });

  it("a changed character of the Spanish is caught, by the key and the part (the control)", async () => {
    const table = ES_TEMPLATES as Record<string, TemplateTranslation>;
    const original = table["poll.moved"];
    const confirmOriginal = table["gathering.confirm"];
    try {
      table["poll.moved"] = { ...original, bodyMd: original.bodyMd.replace("Hola", "Buenas") };
      const diffs = spanishWordsDifferences(await spanishWordsHashes(), recorded);
      expect(diffs).toContain("poll.moved: words");
      expect(diffs).toContain("poll.moved: es");
      expect(diffs.filter((d) => !d.startsWith("poll.moved:"))).toEqual([]);
      table["poll.moved"] = original;
      const gathering = table["gathering.confirm"];
      table["gathering.confirm"] = { ...gathering, subject: `${gathering.subject}!` };
      const more = spanishWordsDifferences(await spanishWordsHashes(), recorded);
      expect(more).toContain("gathering.confirm: es");
      expect(more).not.toContain("poll.moved: es");
    } finally {
      table["poll.moved"] = original;
      table["gathering.confirm"] = confirmOriginal;
    }
    expect(spanishWordsDifferences(await spanishWordsHashes(), recorded)).toEqual([]);
  });

  it("a key that gained or lost its Spanish is named", async () => {
    const actual = await spanishWordsHashes();
    const fewer: SpanishWordsHashes = { ...actual, templates: Object.fromEntries(Object.entries(actual.templates).slice(1)) };
    const first = Object.keys(actual.templates)[0];
    expect(spanishWordsDifferences(fewer, actual)).toContain(`${first}: no longer translated`);
    expect(spanishWordsDifferences(actual, fewer)).toContain(`${first}: not in the fixture`);
  });
});

describe("for the same templates, everyone but an unedited-default Spanish reader gets the exact English", () => {
  it("an English reader, and a reader with no language, get the English hash of the fixture", async () => {
    for (const key of translatedKeys()) {
      expect(hashOutput(await renderProof(key)), `${key} (no language)`).toBe(english.templates[key].en);
      expect(hashOutput(await renderProof(key, {}, PROOF_VILLAGE, { lang: "en" })), `${key} (en)`).toBe(english.templates[key].en);
    }
  });

  it("a Spanish reader gets the Spanish and the English hash is not what they get", async () => {
    for (const key of translatedKeys()) {
      const es = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es" });
      expect(hashOutput(es), key).not.toBe(english.templates[key].en);
      expect(es.html, key).toContain('<html lang="es">');
      expect(es.text, key).toMatch(/Hola Ada,/);
    }
  });

  it("a village's EDITED row stays exactly English, the frame with it, for a Spanish reader", async () => {
    for (const key of translatedKeys()) {
      const def = proofDefault(key);
      const edited: ProofRow = { version: 2, subject: `${def.subject} (ours)`, preheader: def.preheader, bodyMd: def.bodyMd.replace("Hi ", "Hello "), platformVersion: def.version, editedBy: "user_placeholder" };
      const en = await renderProof(key, { [key]: edited }, PROOF_VILLAGE, { lang: "en" });
      const es = await renderProof(key, { [key]: edited }, PROOF_VILLAGE, { lang: "es" });
      expect(hashOutput(es), key).toBe(hashOutput(en));
      expect(es.html, key).toContain('<html lang="en">');
      expect(es.text, key).toContain("Choose which emails you get");
      expect(es.text, key).not.toMatch(/Usted recibe|Elija qué|Hola /);
    }
  });

  it("an adopted copy of an OLDER default stays exactly English, the frame with it", async () => {
    for (const key of translatedKeys()) {
      const def = proofDefault(key);
      const older: ProofRow = { ...adoptedRow(def), bodyMd: def.bodyMd.replace("Hi ", "Hey "), platformVersion: Math.max(1, def.version - 1) };
      const en = await renderProof(key, { [key]: older }, PROOF_VILLAGE, { lang: "en" });
      const es = await renderProof(key, { [key]: older }, PROOF_VILLAGE, { lang: "es" });
      expect(hashOutput(es), key).toBe(hashOutput(en));
      expect(es.html, key).toContain('<html lang="en">');
    }
  });

  it("an adopted copy that is still the unedited default reads Spanish exactly like the platform's own words", async () => {
    for (const key of translatedKeys()) {
      const fromRow = await renderSpanish(key, { [key]: adoptedRow(proofDefault(key)) });
      const fromPlatform = await renderSpanish(key);
      expect(fromRow.source, key).toBe("village");
      expect([fromRow.subject, fromRow.preheader, fromRow.text, fromRow.html], key).toEqual([fromPlatform.subject, fromPlatform.preheader, fromPlatform.text, fromPlatform.html]);
    }
  });

  it("every template with no Spanish is still the exact English for a Spanish reader (the next groups' templates)", async () => {
    expect(untranslatedKeys().length + translatedKeys().length).toBe(proofKeys().length);
    for (const key of untranslatedKeys()) {
      expect(hashOutput(await renderProof(key, {}, PROOF_VILLAGE, { lang: "es" })), key).toBe(english.templates[key].en);
    }
  });
});

describe("a translation that cannot be used is never an empty mail", () => {
  const key = "gathering.reminder_day";

  it("falls back to the exact English when the Spanish is blank, or drops or adds a field, or the lookup throws", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const es = ES_TEMPLATES[key];
    const bad: Array<() => TemplateTranslation | null> = [
      () => ({ ...es, subject: "   " }),
      () => ({ ...es, bodyMd: "" }),
      () => ({ ...es, bodyMd: es.bodyMd.replace("({{gathering.cantMakeIt}})", "(https://example.test)") }),
      () => ({ ...es, bodyMd: `${es.bodyMd}\n\n{{person.name}}` }),
      () => null,
      () => {
        throw new Error("down");
      },
    ];
    for (const translations of bad) {
      const email = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es", translations });
      expect(hashOutput(email)).toBe(english.templates[key].en);
      expect(email.subject.trim().length).toBeGreaterThan(0);
      expect(email.text.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("every translated template, in Spanish, carries what every email carries", () => {
  it("the postal address, the Spanish reason line, the preferences link and its words, and the language", async () => {
    for (const key of translatedKeys()) {
      const email = await renderSpanish(key);
      const why = frameWords("es").why[whyKeyFor(key, kindForTemplate(key))].replace("{{village.name}}", PROOF_VILLAGE.name);
      const link = `${PROOF_VILLAGE.url}/email/preferences?t=PLACEHOLDER`;
      expect(email.text, key).toContain(PROOF_VILLAGE.postalAddress);
      expect(email.text, key).toContain(why);
      expect(email.text, key).toContain(`${frameWords("es").preferencesLink}: ${link}`);
      expect(email.html, key).toContain(escapeHtml(PROOF_VILLAGE.postalAddress));
      expect(email.html, key).toContain(escapeHtml(why));
      expect(email.html, key).toContain(`href="${escapeHtml(link)}"`);
      expect(email.html, key).toContain('<html lang="es">');
      expect(email.unknown, key).toEqual([]);
      expect(email.kind, key).toBe(kindForTemplate(key));
    }
  });

  it("dates inside the Spanish words are Spanish for the same instant", async () => {
    const confirm = await renderSpanish("gathering.confirm");
    expect(confirm.text).toContain("- Cuándo: domingo, 4 de octubre a las 10:00 a. m.");
    expect(confirm.text).toContain("- Su hora: domingo, 4 de octubre a las 12:00 p. m.");
    const invite = await renderSpanish("poll.invite");
    expect(invite.text).toContain("los martes a las 6:00 p. m.");
    expect(invite.text).not.toMatch(/Tuesdays|Sunday|AM|PM/);
  });
});
