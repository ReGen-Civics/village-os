import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import { FRAME_WORDS } from "../../../shared/comms/frameWords";
import {
  PROOF_VILLAGE,
  hashOutput,
  proofKeys,
  renderProof,
  renderWithStub,
  spanishFrameDifferences,
  spanishFrameHashes,
  standInPool,
  stubLookup,
  stubSpanish,
  untranslatedKeys,
  villageRowCases,
  type SpanishFrameHashes,
} from "./emailWordsProof";
import { recipientLanguages, type RecipientLanguages } from "./recipientLanguage";
import { renderTemplate } from "./render";

/**
 * THE SPANISH FRAME, ONLY WHEN THE BODY IS SPANISH (the email-words work, PR 2; ruling: option B).
 *
 * The renderer decides ONE language per email (server/lib/comms/translatedWords.ts, \`decideWords\`): Spanish only when the words it
 * composed are the platform's Spanish translation of this template. Then the body, the footer's link, the reason line, the
 * document's \`lang\` and every date and clock in a merge field are Spanish together; otherwise the whole email is English, a
 * Spanish-preference reader included, so no mail is half translated. The platform's Spanish table is empty until a later part
 * writes the defaults' Spanish, so everything Spanish below is reached through a TEST-ONLY table (\`stubSpanish\`: the English behind a
 * "[es]" marker). The English fixture (emailWords.english.hashes.json) is untouched and reproduced by emailWords.english.test.ts.
 *
 * emailWords.spanishFrame.hashes.json pins what a Spanish reader gets WHEN THE BODY IS SPANISH, through that stub: 51 templates (whole
 * output and footer, with times in both languages resolved to Spanish), the Spanish frame table, and the four village rows with
 * the stub present (only the unedited adopted copy switches; the edited rows and the older adopted one stay exactly English).
 */
const recorded = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "emailWords.spanishFrame.hashes.json"), "utf8")) as SpanishFrameHashes;
const englishRecorded = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "emailWords.english.hashes.json"), "utf8")) as {
  villageRows: Record<string, { en: string }>;
};

afterEach(() => vi.restoreAllMocks());

describe("the Spanish frame, pinned (reached only through the stub Spanish body)", () => {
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

describe("one decision per email: the frame, the language and the dates switch together, and only with a Spanish body", () => {
  const key = "gathering.confirm";
  const cases = villageRowCases();
  const adopted = cases.find((c) => c.label === "adopted-unedited")!;

  it("a Spanish reader on a template with no Spanish words gets the exact English: no footer, lang, reason line or date change", async () => {
    // The platform's table has no entry for the templates of the later groups, so a Spanish reader gets the exact English from them.
    for (const noSpanish of untranslatedKeys().slice(0, 6)) {
      const en = hashOutput(await renderProof(noSpanish));
      expect(hashOutput(await renderProof(noSpanish, {}, PROOF_VILLAGE, { lang: "es" })), noSpanish).toBe(en);
      // And with a stand-in table that has no entry for the key.
      expect(hashOutput(await renderProof(noSpanish, {}, PROOF_VILLAGE, { lang: "es", translations: () => null })), noSpanish).toBe(en);
    }
  });

  it("a Spanish reader on an edited row, an adopted older default or a draft gets the exact English, even with Spanish words present", async () => {
    for (const c of cases.filter((x) => x.label !== "adopted-unedited")) {
      // The exact English fixture, with a Spanish reader and the Spanish words present for the key.
      const exact = await renderProof(c.key, { [c.key]: c.row }, PROOF_VILLAGE, { lang: "es", translations: stubLookup });
      expect(hashOutput(exact), `${c.key} (${c.label}) with the stub present`).toBe(englishRecorded.villageRows[c.key].en);
      // And with times in both languages: the same email as the English reader gets, dates included.
      const stubbed = await renderWithStub(c.key, { [c.key]: c.row });
      expect(hashOutput(stubbed), `${c.key} (${c.label}) with times in both languages`).toBe(hashOutput(await renderWithStub(c.key, { [c.key]: c.row }, "en")));
      expect(stubbed.html).toContain('<html lang="en">');
      expect(stubbed.html + stubbed.text).not.toMatch(/\[es\]|Usted recibe|Elija qué|a las? \d/);
    }
    const draft = await renderTemplate(key, { "person.firstName": "Ada" }, { getPool: () => standInPool() as Pool, village: PROOF_VILLAGE, now: 1, lang: "es", translations: stubLookup, words: { subject: "A draft", preheader: null, bodyMd: "Hi {{person.firstName}}." } });
    expect(draft.html).toContain('<html lang="en">');
    expect(draft.subject).toBe("A draft");
  });

  it("with a Spanish body present the frame, the language and the dates all switch together", async () => {
    const es = await renderWithStub(key);
    const en = await renderWithStub(key, {}, "en");
    expect(es.subject).toContain("[es]");
    expect(es.text).toContain("[es]");
    // The frame: the footer's link, the reason line, the document's lang.
    expect(es.html).toContain('<html lang="es">');
    expect(es.text).toContain(`${FRAME_WORDS.es.preferencesLink}: `);
    expect(es.text).toContain("Usted recibe este correo porque dijo que sí a un encuentro en Sample Village.");
    // The dates, in the same render: the same instant, in Spanish, in the village's zone and the reader's.
    expect(es.text).toContain("domingo, 4 de octubre a las 10:00 a. m.");
    expect(es.text).toContain("domingo, 4 de octubre a las 12:00 p. m.");
    expect(es.text).not.toContain("Sunday");
    // The English-preference reader with the same stub present gets the English everywhere: the date follows the decision.
    expect(en.subject).not.toContain("[es]");
    expect(en.html).toContain('<html lang="en">');
    expect(en.text).toContain("Choose which emails you get: ");
    expect(en.text).toContain("Sunday, October 4 at 10:00 AM");
    expect(en.text).toContain("Sunday, October 4 at 12:00 PM");
    expect(en.text).not.toMatch(/domingo|Usted recibe|Elija qué/);
    // And the adopted-unedited village row switches exactly like the platform default.
    const fromRow = await renderWithStub(key, { [key]: adopted.row });
    expect(fromRow.source).toBe("village");
    expect([fromRow.subject, fromRow.preheader, fromRow.text, fromRow.html]).toEqual([es.subject, es.preheader, es.text, es.html]);
  });

  it("a Spanish body with a date merge field shows Spanish dates, in the options of a vote too (the mixed case)", async () => {
    const invite = await renderWithStub("poll.invite");
    expect(invite.html).toContain('<html lang="es">');
    // poll.closesAt, poll.leading and the links' labels are all resolved to Spanish by the one decision.
    expect(invite.text).toMatch(/los martes a las 6:00 p\. m\./);
    expect(invite.text).toContain("domingo, 4 de octubre a las 10:00 a. m.");
    expect(invite.html).toMatch(/los martes a las 6:00 p\. m\./);
    const inEnglish = await renderWithStub("poll.invite", {}, "en");
    expect(inEnglish.text).toContain("Tuesdays at 6:00 PM");
    expect(inEnglish.text).not.toMatch(/los martes|domingo/);
  });

  it("falls back to the exact English, dates included, when the Spanish body is unusable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const english = await renderWithStub(key, {}, "en");
    const blank = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es", translations: () => ({ ...stubSpanish(key), subject: " " }) });
    const throwing = await renderProof(key, {}, PROOF_VILLAGE, {
      lang: "es",
      translations: () => {
        throw new Error("down");
      },
    });
    for (const e of [blank, throwing]) {
      expect(e.html).toContain('<html lang="en">');
      expect(e.text).toContain("Choose which emails you get");
      expect(e.text).toContain(PROOF_VILLAGE.postalAddress);
    }
    expect(english.html).toContain('<html lang="en">');
  });

  it("the decision is made in one place: no frame or date part reads the recipient's language", () => {
    // composeEmail receives the DECIDED language only; the sender-side date builders hold no language at all.
    const render = fs.readFileSync(path.join(import.meta.dirname, "render.ts"), "utf8");
    expect(render.match(/decideWords\(/g)).toHaveLength(1);
    expect(render).toContain("lang: decided.lang");
    const senders = ["eventEmails", "gatheringVars", "gatheringEvening", "journeys", "pathParts", "recaps", "guests", "timePolls"].map((f) => fs.readFileSync(path.join(import.meta.dirname, `${f}.ts`), "utf8"));
    for (const source of senders) expect(source).not.toMatch(/dateLocaleFor|decideWords|lang === "es"/);
    // The one-click PAGES in recaps.ts, guests.ts, timePolls.ts and cantMakeIt answer in the page's language (pageLanguage.ts), so those files
    // do hold a `lang`; what must stay true is that no EMAIL is told one: a `renderTemplate(` call carries no `lang`, the render decides it.
    for (const source of senders) {
      for (const name of ["renderTemplate", "composeEmail"]) {
        for (const call of callsOf(source, name)) expect(handsALanguage(call), `a sender hands ${name} no language of its own: ${call.slice(0, 80)}`).toBe(false);
      }
    }
  });
});

/**
 * The text of every call of `name(` in a source, from its opening parenthesis to the one that CLOSES it, found by counting parentheses (and
 * stepping over strings and template literals), so a nested call or a `);` inside the argument list cannot cut the text short.
 */
function callsOf(source: string, name: string): string[] {
  const out: string[] = [];
  const open = new RegExp(`(?<![\\w$.])${name}\\(`, "g");
  for (const at of source.matchAll(open)) {
    let depth = 0;
    let i = at.index! + name.length;
    for (; i < source.length; i++) {
      const c = source[i]!;
      if (c === '"' || c === "'" || c === "`") {
        for (i++; i < source.length && source[i] !== c; i++) if (source[i] === "\\") i++;
      } else if (c === "(") depth++;
      else if (c === ")" && --depth === 0) break;
    }
    out.push(source.slice(at.index!, i + 1));
  }
  return out;
}
/** True when a call's text hands a `lang` of its own: `{ lang }`, `lang: x`, `{ a, lang, b }`. */
const handsALanguage = (call: string): boolean => /(^|[{,\s])lang\s*(:|,|\})/.test(call);

describe("the sender scan proves itself: a planted call that hands a language is caught", () => {
  it("counts parentheses, so a nested call and an inner `);` do not hide the language", () => {
    const planted = `const a = await renderTemplate(key, vars(f(x)), {
      getPool: () => pool,
      village: v(),
      lang: pick(contact),
    });`;
    expect(callsOf(planted, "renderTemplate")).toHaveLength(1);
    expect(handsALanguage(callsOf(planted, "renderTemplate")[0]!)).toBe(true);
    // The first `);` of the old scan sat inside `vars(f(x));`: the language lay past it.
    const early = `renderTemplate(key, build(a); b(c);, { getPool, lang })`;
    expect(handsALanguage(callsOf(early, "renderTemplate")[0]!)).toBe(true);
  });
  it("checks composeEmail the same way, and lets a clean call through", () => {
    expect(handsALanguage(callsOf(`composeEmail({ words, values, lang: decided.lang })`, "composeEmail")[0]!)).toBe(true);
    expect(handsALanguage(callsOf(`return composeEmail({ words, values, village, kind })`, "composeEmail")[0]!)).toBe(false);
    expect(handsALanguage(callsOf(`renderTemplate("a", vars, { getPool: deps.getPool, village, languages })`, "renderTemplate")[0]!)).toBe(false);
    expect(callsOf(`await myrenderTemplate(x)`, "renderTemplate")).toEqual([]);
  });
});

describe("where the recipient's preferred language comes from", () => {
  const render = (ctx: Record<string, unknown>) =>
    renderTemplate("gathering.confirm", { "person.firstName": "Ada" }, { getPool: () => standInPool() as Pool, village: PROOF_VILLAGE, now: 1, translations: stubLookup, ...ctx } as never);
  const reader = (answer: () => Promise<"en" | "es">): RecipientLanguages => ({ of: answer, size: 0 });

  it("reads the recipient once through the batch's reader when the render knows their contact, and a Spanish body then makes a Spanish email", async () => {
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

  it("falls back to the English, and still renders the whole email, when the language cannot be read", async () => {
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
