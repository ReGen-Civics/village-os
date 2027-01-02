import { describe, expect, it } from "vitest";
import { spanishFor, tokensOf } from "./defaults/templatesEs";
import { composeEmail, type EmailVillage } from "./letterHtml";
import { FALLBACKS_ES, LIST_OR } from "./frameWords";
import { MERGE_FIELDS, fill, newTracker, resolveLocalized, localizedValue } from "./mergeFields";

/**
 * A SPANISH EMAIL READS SPANISH EVEN WHERE A VALUE IS MISSING (the email-words work, PR 3, group 3). Each merge field says something when a
 * sender had no value for it ("there", "friend", "the gathering", "a new step"), and a list of links reads "a, b or c". Both used to be English
 * whatever language the email was in, so a Spanish email to somebody with no first name began "Hola there,". The render decides ONE language for
 * the whole email; the fallbacks and the "o" follow it, and English stays exactly as it was.
 */
const VILLAGE: EmailVillage = { name: "Sample Village", url: "https://sample.example", logoUrl: null, seed: null, character: null, postalAddress: "1 Sample Lane", tokenName: "Thanks" };

describe("the Spanish fallbacks", () => {
  const withFallback = MERGE_FIELDS.filter((f) => f.fallback && f.type !== "url");

  it("exist for every field that has words as a fallback, with the same fields inside", () => {
    expect(withFallback.length).toBeGreaterThanOrEqual(17);
    for (const f of withFallback) {
      expect(FALLBACKS_ES[f.key], f.key).toBeTruthy();
      expect(tokensOf(FALLBACKS_ES[f.key]), f.key).toEqual(tokensOf(f.fallback));
      expect(FALLBACKS_ES[f.key], `${f.key} is Spanish`).not.toBe(f.fallback);
    }
    // And nothing extra: every key names a field.
    for (const k of Object.keys(FALLBACKS_ES)) expect(MERGE_FIELDS.some((f) => f.key === k), k).toBe(true);
  });

  it("read Spanish in a Spanish fill and English in every other, and the English is exactly what it was", () => {
    const tracker = newTracker("es");
    expect(fill("Hola {{person.firstName}},", {}, { mode: "text", tracker }).out).toBe("Hola amiga o amigo,");
    expect(fill("Hi {{person.firstName}},", {}, { mode: "text" }).out).toBe("Hi there,");
    expect(fill("Hi {{person.firstName}},", {}, { mode: "text", tracker: newTracker("en") }).out).toBe("Hi there,");
    expect(fill("{{letter.subject}}", {}, { mode: "text", tracker: newTracker("es") }).out).toBe("Noticias de nuestra aldea");
    expect(fill("{{letter.subject}}", {}, { mode: "text" }).out).toBe("News from our village");
    // A fallback that names another field fills it in the same language.
    expect(fill("{{path.nextStep}}", {}, { mode: "text", tracker: newTracker("es") }).out).toBe("lea la página del camino y elija por dónde empezar");
  });

  it("a list of links says 'o' in Spanish and 'or' in English", () => {
    const links = { links: [{ label: "A", href: "https://x.example/a" }, { label: "B", href: "https://x.example/b" }, { label: "C", href: "https://x.example/c" }] };
    const values = { "gathering.calendarLinks": links };
    expect(fill("{{gathering.calendarLinks}}", values, { mode: "text", tracker: newTracker("es") }).out).toBe(
      "A (https://x.example/a), B (https://x.example/b) o C (https://x.example/c)",
    );
    expect(fill("{{gathering.calendarLinks}}", values, { mode: "text" }).out).toBe("A (https://x.example/a), B (https://x.example/b) or C (https://x.example/c)");
    expect(LIST_OR).toEqual({ en: "or", es: "o" });
  });

  it("leave no English word in a Spanish email built with every value missing, for every translated template", () => {
    const english = [/\bthere\b/, /\bfriend\b/, /\bthe gathering\b/, /\bthe host\b/, /\bchosen\b/, /\ba new step\b/, /\bour village\b/, /\bsomeone from our team\b/, /\bread the path page\b/, /\bthe host's notes\b/i, /\bGratitude\b/, /\btime on the gathering page\b/];
    const keys = ["gathering.confirm", "gathering.recap_came", "poll.invite", "path.resident.stories", "path.<custom>.first_step", "path.rung", "member.welcome.day0", "joining.received", "investor.packet"];
    for (const key of keys) {
      const sampleKey = key.replace("<custom>", "beekeeper");
      const words = spanishFor(sampleKey)!;
      const email = composeEmail({ words, values: {}, village: { ...VILLAGE, tokenName: undefined }, kind: "paths", templateKey: sampleKey, lang: "es" });
      for (const re of english) expect(email.text, `${key}: ${re}`).not.toMatch(re);
      expect(email.text, key).toContain("Hola amiga o amigo,");
    }
  });

  it("a Spanish value still wins over the fallback, and a localized value resolves to the decided side only", () => {
    const e = composeEmail({ words: spanishFor("member.welcome.day0")!, values: { "person.firstName": "Ada" }, village: VILLAGE, kind: "paths", templateKey: "member.welcome.day0", lang: "es" });
    expect(e.text).toContain("Hola Ada,");
    expect(resolveLocalized({ s: localizedValue("one", "uno") }, "es").s).toBe("uno");
  });
});
