/**
 * THE PLAIN-TEXT RULE a published name and a lot category's description share (K28, K34): nothing a viewer cannot
 * see, and nothing shaped like an address.
 *
 * The hidden-text test, the publish strip and the long-number test moved here from share.ts in v1.2.13, unchanged,
 * so the settings check in checks.ts and the lot reader in lots.ts run them without importing the share document,
 * which imports the tally, which imports the checks. The name rule itself (`nameVerdict`) stays in share.ts, beside
 * the reader that re-runs it.
 *
 * Pure: no clock, no database.
 */
import { visibleText } from "./states";

/**
 * What a published name never carries: control characters and bidi controls (ADV on v1.2.3 to v1.2.5). Joiners
 * (the Persian ZWNJ, the Sinhala and Malayalam ZWJ, emoji sequences), variation selectors and flags stay: they are
 * the person's own text.
 */
export const PUBLISH_STRIP = new RegExp("[\\p{Cc}\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]", "gu");
/** Characters that draw nothing although no category says so (K28 (g)): the Braille blank, the half fill space, the null notehead. */
const DRAWS_NOTHING = "\\u2800\\u303F\\u{1D159}";
/** One invisible character: a control, format or default-ignorable code point, or one that draws nothing. */
const HIDDEN = new RegExp("[\\p{Cc}\\p{Cf}\\p{Default_Ignorable_Code_Point}" + DRAWS_NOTHING + "]", "u");
/** Every invisible code point in a text, to count them (K28 (d)). */
const HIDDEN_ALL = new RegExp("[\\p{Cc}\\p{Cf}\\p{Default_Ignorable_Code_Point}" + DRAWS_NOTHING + "]", "gu");
/** K28 (d): no published name carries more than this many invisible code points in all, a cap on any channel. */
export const NAME_HIDDEN_MAX = 8;
/** K28 (c): the only tag sequences a name keeps, the flags of England, Scotland and Wales. */
const TAG_FLAG = new RegExp("\\u{1F3F4}\\u{E0067}\\u{E0062}(?:\\u{E0065}\\u{E006E}\\u{E0067}|\\u{E0073}\\u{E0063}\\u{E0074}|\\u{E0077}\\u{E006C}\\u{E0073})\\u{E007F}", "gu");
/** A variation selector after an emoji base, to be judged by K28 (b). */
const EMOJI_SELECTOR = new RegExp("(\\p{Emoji})([\\uFE0E\\uFE0F])", "gu");
/** An emoji shown as an emoji by default: FE0E may follow it, FE0F may not (K28 (b)). */
const EMOJI_DEFAULT = new RegExp("^\\p{Emoji_Presentation}$", "u");
/** A ZWJ inside an emoji ZWJ sequence: between two pictographs, after an optional skin tone (K28 (a)). */
const EMOJI_JOINER = new RegExp("(?<=\\p{Extended_Pictographic}[\\u{1F3FB}-\\u{1F3FF}]?)\\u200D(?=\\p{Extended_Pictographic})", "gu");
/** Viramas: a joiner after one changes how the cluster is drawn (Devanagari to Sinhala, Khmer, Myanmar and more). */
const VIRAMAS = "\\u094D\\u09CD\\u0A4D\\u0ACD\\u0B4D\\u0BCD\\u0C4D\\u0CCD\\u0D3B\\u0D3C\\u0D4D\\u0DCA\\u0E3A\\u0F84\\u1039\\u103A\\u1714\\u1715\\u1734\\u17D2\\u1A60\\u1B44\\u1BAA\\u1BAB\\u1BF2\\u1BF3\\uA806\\uA82C\\uA8C4\\uA953\\uA9C0\\uAAF6\\uABED";
/** A ZWJ or ZWNJ straight after a virama (K28 (a)). */
const VIRAMA_JOINER = new RegExp("(?<=[" + VIRAMAS + "])[\\u200C\\u200D]", "gu");
/**
 * A tester per Unicode script, skipping any script the running engine does not know, so an older engine never fails
 * to load this file over a script it cannot name.
 */
export function scriptTesters(names: readonly string[]): Array<[string, RegExp]> {
  const out: Array<[string, RegExp]> = [];
  for (const name of names) {
    try {
      out.push([name, new RegExp("^\\p{Script=" + name + "}$", "u")]);
    } catch {
      // An engine older than this script's Unicode version: the script is simply not told apart.
    }
  }
  return out;
}

/** The joining scripts, whose letters a ZWNJ visibly keeps apart (K28 (a)). */
const JOINING = scriptTesters(["Arabic", "Syriac", "Nko", "Mandaic", "Adlam", "Hanifi_Rohingya", "Manichaean", "Psalter_Pahlavi", "Sogdian"])
  .map(([name]) => "\\p{Script=" + name + "}")
  .join("");
/** A ZWNJ between two letters of a joining script, the first perhaps with its marks (K28 (a)). */
const JOINING_ZWNJ = new RegExp("(?<=(?=[" + JOINING + "])\\p{L}\\p{M}*)\\u200C(?=(?=[" + JOINING + "])\\p{L})", "gu");

/**
 * Whether a published name carries an invisible character that does not change what a reader sees (K28, ADV on
 * v1.2.6 and v1.2.7: an address in tag characters, phone numbers in joiner bits, selector choices or tag digits).
 * Kept, as they change the text: a ZWNJ between letters of a joining script or after a virama; a ZWJ after a virama or
 * inside an emoji ZWJ sequence; FE0F after a text-default emoji and FE0E after an emoji-default one; the flags of
 * England, Scotland and Wales. Even those are capped at `NAME_HIDDEN_MAX` in all. Refused, never stripped, so the
 * rule stays idempotent. Traditional Mongolian, which needs its free variation selectors, stays refused (K28).
 */
export function carriesHiddenText(published: string): boolean {
  if ((published.match(HIDDEN_ALL) ?? []).length > NAME_HIDDEN_MAX) return true;
  const rest = published
    .replace(TAG_FLAG, "\uD83C\uDFF4")
    .replace(EMOJI_SELECTOR, (whole: string, base: string, selector: string) => ((selector === "\uFE0E") === EMOJI_DEFAULT.test(base) ? base : whole))
    .replace(EMOJI_JOINER, "")
    .replace(VIRAMA_JOINER, "")
    .replace(JOINING_ZWNJ, "");
  return HIDDEN.test(rest);
}

/** Six or more digits in any script with anything but letters between them: a phone, an account or a date (ADV on v1.2.5). */
export const LONG_NUMBER = new RegExp("\\p{Nd}(?:[^\\p{L}\\p{Nd}]*\\p{Nd}){5,}", "u");

/** K34 (v1.2.13): the most characters a category's description holds, counted in code points after the clean-up. */
export const CATEGORY_DESCRIPTION_MAX = 280;

/** Why a category's description is refused (K34). */
export type DescriptionRefusal = "EMPTY" | "TOO_LONG" | "HIDDEN_CHARACTER" | "CONTACT_DETAIL";

export type DescriptionVerdict = { ok: true; description: string } | { ok: false; reason: DescriptionRefusal };

/**
 * K34 (v1.2.13): a lot category's description, what a place in it buys, in a line of plain text ("Each comes with its
 * condo built."). The name rule's own clean-up (every run of spaces and line breaks one space, controls and bidi
 * controls out, trimmed, NFC) and its own two checks: nothing a viewer cannot see, and no address or long number (an
 * `@`, or six digits with nothing but spaces and punctuation between them, read in NFKC). So a price or a year range
 * written in figures is refused as a contact detail, as it is in a name; the category's minimum shows beside it.
 * Never the mixed-script check: a description is a sentence, and may quote a word in another script. At most
 * `CATEGORY_DESCRIPTION_MAX` code points, refused beyond and never cut, since a sentence cut short says something
 * else. What it returns is what to store and show: the rule on its own answer returns the same text. Shown as text,
 * never as markup.
 */
export function descriptionVerdict(raw: unknown): DescriptionVerdict {
  const text = typeof raw === "string" ? raw.replace(/\s+/g, " ").replace(PUBLISH_STRIP, "").replace(/\s+/g, " ").trim().normalize("NFC") : "";
  if (visibleText(text) === "") return { ok: false, reason: "EMPTY" };
  if (Array.from(text).length > CATEGORY_DESCRIPTION_MAX) return { ok: false, reason: "TOO_LONG" };
  if (carriesHiddenText(text)) return { ok: false, reason: "HIDDEN_CHARACTER" };
  const test = text.normalize("NFKC");
  if (test.includes("@") || LONG_NUMBER.test(test)) return { ok: false, reason: "CONTACT_DETAIL" };
  return { ok: true, description: text };
}

/** A category's description fit to show, or null when it has none or `descriptionVerdict` refuses it (K34). */
export function publishableDescription(raw: unknown): string | null {
  const verdict = descriptionVerdict(raw);
  return verdict.ok ? verdict.description : null;
}
