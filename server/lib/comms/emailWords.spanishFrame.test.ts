import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import { FRAME_WORDS } from "../../../shared/comms/frameWords";
import { escapeHtml } from "../../../shared/comms/mergeFields";
import {
  PROOF_VILLAGE,
  hashOutput,
  proofKeys,
  renderProof,
  spanishFrameDifferences,
  spanishFrameHashes,
  standInPool,
  villageRowCases,
  withEnglishFrame,
  type SpanishFrameHashes,
} from "./emailWordsProof";
import { recipientLanguages, type RecipientLanguages } from "./recipientLanguage";
import { renderTemplate } from "./render";

/**
 * THE SPANISH FRAME (the email-words work, PR 2): what a Spanish-language recipient gets around a village's words. The footer's
 * link to their email settings, the line that says why they got it and the document's language are Spanish; the words of the
 * email, the postal address, the preferences link and its address are exactly what an English recipient gets.
 *
 * The English hash fixture (emailWords.english.hashes.json) is untouched and still reproduced by emailWords.english.test.ts.
 * This pins the NEW text: the hash of every default's Spanish-frame output and of the same four village rows.
 */
const recorded = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "emailWords.spanishFrame.hashes.json"), "utf8")) as SpanishFrameHashes;

afterEach(() => vi.restoreAllMocks());

describe("the Spanish frame, pinned", () => {
  it("is what was recorded, for every default and the village's rows", async () => {
    expect(spanishFrameDifferences(await spanishFrameHashes(), recorded)).toEqual([]);
    expect(Object.keys(recorded.templates).sort()).toEqual([...proofKeys()].sort());
    expect(Object.keys(recorded.villageRows).sort()).toEqual(villageRowCases().map((c) => c.key).sort());
  });

  it("a changed word of the Spanish frame is caught, by name (the control)", async () => {
    const original = FRAME_WORDS.es.preferencesLink;
    const why = FRAME_WORDS.es.why as Record<string, string>;
    const originalWhy = why.path;
    try {
      (FRAME_WORDS.es as { preferencesLink: string }).preferencesLink = "Elija cuáles correos recibe";
      const diffs = spanishFrameDifferences(await spanishFrameHashes(), recorded);
      expect(diffs).toContain("the Spanish frame table");
      expect(diffs).toContain("gathering.confirm: footer");
      (FRAME_WORDS.es as { preferencesLink: string }).preferencesLink = original;
      why.path = originalWhy.replace("eligió", "escogió");
      const pathDiffs = spanishFrameDifferences(await spanishFrameHashes(), recorded);
      expect(pathDiffs).toContain("path.resident.welcome: footer");
      expect(pathDiffs).not.toContain("gathering.confirm: footer");
    } finally {
      (FRAME_WORDS.es as { preferencesLink: string }).preferencesLink = original;
      why.path = originalWhy;
    }
    expect(spanishFrameDifferences(await spanishFrameHashes(), recorded)).toEqual([]);
  });
});

describe("a Spanish recipient's email, rendered for real", () => {
  it("has the Spanish frame and nothing of the English frame, and every promise the footer makes", async () => {
    for (const key of proofKeys()) {
      const email = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es" });
      const link = `${PROOF_VILLAGE.url}/email/preferences?t=PLACEHOLDER`;
      expect(email.html, key).toContain('<html lang="es">');
      expect(email.html, key).not.toContain('<html lang="en">');
      expect(email.html, key).toContain(`href="${escapeHtml(link)}"`);
      expect(email.html, key).toContain(">Elija qué correos recibe</a>");
      expect(email.text, key).toContain(`Elija qué correos recibe: ${link}`);
      expect(email.text, key).toContain(PROOF_VILLAGE.postalAddress);
      expect(email.html, key).toContain(escapeHtml(PROOF_VILLAGE.postalAddress));
      expect(email.text, key).toMatch(/Usted recibe este correo porque .*Sample Village/);
      expect(email.text, key).not.toContain("You're getting this because");
      expect(email.text, key).not.toContain("Choose which emails you get");
      expect(email.html, key).not.toContain("Choose which emails you get");
      expect(email.missing, key).toEqual((await renderProof(key)).missing);
      expect(email.unknown, key).toEqual([]);
    }
  });

  it("leaves a village's own words as written: only the frame is Spanish", async () => {
    for (const c of villageRowCases()) {
      const es = await renderProof(c.key, { [c.key]: c.row }, PROOF_VILLAGE, { lang: "es" });
      const en = await renderProof(c.key, { [c.key]: c.row });
      expect(es.source, c.key).toBe("village");
      expect(es.subject).toBe(en.subject);
      expect(es.preheader).toBe(en.preheader);
      expect(hashOutput(withEnglishFrame(es, c.key))).toBe(hashOutput(en));
    }
  });

  it("an English recipient gets no Spanish anywhere", async () => {
    for (const key of proofKeys()) {
      const email = await renderProof(key, {}, PROOF_VILLAGE, { lang: "en" });
      expect(email.html + email.text, key).not.toMatch(/Usted recibe|Elija qué|lang="es"/);
    }
  });
});

describe("where the recipient's language comes from", () => {
  const render = (ctx: Record<string, unknown>) =>
    renderTemplate("gathering.confirm", { "person.firstName": "Ada" }, { getPool: () => standInPool() as Pool, village: PROOF_VILLAGE, now: 1, ...ctx } as never);
  const reader = (answer: () => Promise<"en" | "es">): RecipientLanguages => ({ of: answer, size: 0 });

  it("reads the recipient once through the batch's reader when the render knows their contact", async () => {
    let asked = 0;
    const email = await render({ contactId: "ct_1", languages: reader(async () => (asked++, "es")) });
    expect(asked).toBe(1);
    expect(email.html).toContain('<html lang="es">');
    expect(email.text).toContain("Elija qué correos recibe");
  });

  it("an explicit language wins, and a caller that cannot know the recipient stays English", async () => {
    let asked = 0;
    const languages = reader(async () => (asked++, "es"));
    expect((await render({ contactId: "ct_1", lang: "en", languages })).html).toContain('<html lang="en">');
    expect((await render({ lang: "es", languages })).html).toContain('<html lang="es">');
    expect(asked).toBe(0);
    expect((await render({ languages })).html).toContain('<html lang="en">');
    expect((await render({ contactId: "ct_1" })).html).toContain('<html lang="en">');
    expect(asked).toBe(0);
  });

  it("falls back to the English frame, and still renders the whole email, when the language cannot be read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const english = await render({ contactId: "ct_1" });
    const email = await render({
      contactId: "ct_1",
      languages: reader(async () => {
        throw new Error("the address book is down");
      }),
    });
    expect(hashOutput(email)).toBe(hashOutput(english));
    expect(email.text).toContain(PROOF_VILLAGE.postalAddress);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("works with the real reader, which never throws, and answers English for a pool that fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = { query: async () => Promise.reject(new Error("down")) } as unknown as Pool;
    const email = await render({ contactId: "ct_1", languages: recipientLanguages(failing) });
    expect(email.html).toContain('<html lang="en">');
  });
});
