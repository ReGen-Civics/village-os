/**
 * THE WORDS AROUND AN EMAIL, BY LANGUAGE (the email-words work, PR 2; docs/I18N.md, "Email words").
 *
 * The frame of a comms email is what the platform writes around a village's own words: the footer's way to choose which emails
 * you get, the line that says why the reader got it, the document's language, and the way a date and a clock time are written.
 * None of it is village-editable, so it is one typed pair of tables: `Record<MailLanguage, FrameWords>` makes a language with a
 * line left out a compile error, the way shared/passwordMailWords.ts and shared/accountMailWords.ts do.
 *
 * ONE LANGUAGE PER EMAIL. These words are used only when the renderer decided the email is Spanish, which it does only when the
 * body composed in Spanish too (server/lib/comms/translatedWords.ts, `decideWords`): a Spanish-preference reader on an email with
 * no Spanish words, or on a village's edited words, gets this frame in English, so no mail is half translated. Nothing here
 * reads a recipient's preference.
 *
 * ENGLISH IS THE SOURCE AND IS EXACTLY WHAT THESE SAID BEFORE. The English reason lines are `WHY_YOU_GOT_THIS` itself
 * (shared/comms/defaults/templates.ts), not a copy of it; the label and `lang="en"` are the strings letterHtml.ts wrote; the
 * English date words are not here at all: English dates still come from `Intl` with `en-US`, byte for byte as before.
 *
 * SPANISH uses usted, "encuentro" for a gathering and "camino" for a path (the site's own words, client/src/locales/es.po), and
 * says nothing the English does not: each reason line names the same thing the English names. Dates are written by
 * `spanishParts` and these tables, never by `Intl` with a Spanish locale, so what a Spanish recipient reads does not depend on
 * which ICU the server runs (Node 22 in CI, another on a laptop): the numbers come from `Intl` in the same time zone for the same
 * instant, and every word is here.
 *
 * NEEDS A NATIVE EAR. Every Spanish line below is marked `needs-native-review`, the tag the repo's other typed tables use; the
 * words test counts the tags.
 */
import type { MailLanguage } from "../mailLanguage";
import { WHY_YOU_GOT_THIS, type WhyKey } from "./defaults/templates";

export interface FrameWords {
  /** The document's `lang`. */
  htmlLang: string;
  /** The footer's link to the reader's own email settings. */
  preferencesLink: string;
  /** The footer's reason line per kind of email, `{{village.name}}` still in it. */
  why: Record<WhyKey, string>;
}

const en: FrameWords = {
  htmlLang: "en",
  preferencesLink: "Choose which emails you get",
  why: WHY_YOU_GOT_THIS,
};

// needs-native-review: the frame of a comms email, 10 Dec 2026 (the footer link, the reason lines)
const es: FrameWords = {
  htmlLang: "es",
  preferencesLink: "Elija qué correos recibe",
  why: {
    gathering: "Usted recibe este correo porque dijo que sí a un encuentro en {{village.name}}.", // needs-native-review
    seat: "Usted recibe este correo porque pidió un lugar en un encuentro en {{village.name}}.", // needs-native-review
    host: "Usted recibe este correo porque es persona anfitriona de un encuentro en {{village.name}}.", // needs-native-review
    guest: "Usted recibe este correo porque alguien pidió un lugar en un encuentro en {{village.name}} con esta dirección.", // needs-native-review
    poll: "Usted recibe este correo porque dijo que sí a un encuentro en {{village.name}} o votó por su horario.", // needs-native-review
    path: "Usted recibe este correo porque eligió un camino con {{village.name}}.", // needs-native-review
    member: "Usted recibe este correo porque se unió a {{village.name}}.", // needs-native-review
    joining: "Usted recibe este correo porque pidió unirse a {{village.name}}.", // needs-native-review
    lettersConfirm: "Usted recibe este correo porque alguien pidió cartas de {{village.name}} con esta dirección.", // needs-native-review
    letter: "Usted recibe este correo porque dijo que sí a recibir cartas de {{village.name}}.", // needs-native-review
    essential: "Usted recibe este correo porque lo pidió en {{village.name}}.", // needs-native-review
    notices: "Usted recibe este correo porque su cuenta en {{village.name}} le envía notificaciones por correo.", // needs-native-review
  },
};

/** The tables. `Record<MailLanguage, ...>` makes a language without a table a compile error. */
export const FRAME_WORDS: Record<MailLanguage, FrameWords> = { en, es };

/** The frame words for a language; English for none or one we have no words for. */
export const frameWords = (lang: MailLanguage | null | undefined): FrameWords => FRAME_WORDS[lang ?? "en"] ?? en;

// ── What a missing value reads in Spanish ───────────────────────────────────

/**
 * What a field says when the sender had no value for it, in Spanish (the English is `MergeField.fallback` in mergeFields.ts). A Spanish
 * email must not say "Hola there," or "el the host" when a name is missing, so the one language the render decided picks the fallback as
 * well as the words. Only fields that have a non-link fallback appear; a link fallback (`{{village.url}}/events`) is language-neutral.
 * Terms are the site's own: "amiga o amigo" is es.po's "Hi friend:" = "Hola, amiga o amigo:"; "Gratitud" is es.po's "Gratitude"; "persona
 * custodia" is es.po's "steward"; "miembro", "rol", "aldea", "encuentro", "resumen" as everywhere else.
 */
// needs-native-review: the Spanish fallbacks of the merge fields, 11 Dec 2026
export const FALLBACKS_ES: Readonly<Record<string, string>> = {
  "village.name": "nuestra aldea",
  "village.tokenName": "Gratitud",
  "village.member": "miembro",
  "village.catalyst": "persona custodia",
  "village.role": "rol",
  "village.commitment": "acuerdo de membresía",
  "person.firstName": "amiga o amigo",
  "person.name": "amiga o amigo",
  "gathering.title": "el encuentro",
  "gathering.when": "la hora que aparece en la página del encuentro",
  "gathering.hostName": "quien anfitrionó",
  "recap.body": "Las notas de quien anfitrionó están en la página del encuentro.",
  "path.name": "elegido",
  "path.nextStep": "lea la página del camino y elija por dónde empezar",
  "path.contactName": "alguien de nuestro equipo",
  "path.rung": "un nuevo paso",
  "letter.subject": "Noticias de {{village.name}}",
};

/** The word that joins the last two items of a list a sentence reads ("a, b or c"). */
export const LIST_OR: Record<MailLanguage, string> = { en: "or", es: "o" };

// ── Dates and clocks in Spanish ─────────────────────────────────────────────

// needs-native-review: the weekday and month names and the clock words, 10 Dec 2026
const WEEKDAYS_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;
const WEEKDAYS_PLURAL_ES = ["los domingos", "los lunes", "los martes", "los miércoles", "los jueves", "los viernes", "los sábados"] as const;
const MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"] as const;
const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** True for a locale tag that reads Spanish (`es`, `es-CR`). */
export const isSpanishLocale = (locale: string | null | undefined): boolean => /^es(-|$)/i.test(String(locale ?? ""));

/** The civil parts of an instant in a zone, from `Intl` with `en-US` and a 24-hour clock: numbers only, no words. Throws for a zone the runtime does not know. */
export function civilNumbers(at: Date, timeZone: string): { weekday: number; month: number; day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(at);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = SHORT_WEEKDAYS.indexOf(get("weekday"));
  const out = { weekday, month: Number(get("month")), day: Number(get("day")), hour: Number(get("hour")) % 24, minute: Number(get("minute")) };
  if (weekday < 0 || !Number.isFinite(out.month) || !Number.isFinite(out.day) || !Number.isFinite(out.hour) || !Number.isFinite(out.minute)) throw new Error("unreadable date");
  return out;
}

/** "10:00 a. m." for an hour and minute of the day (a 12-hour clock, as people here say it). */
export function clockEs(hour: number, minute: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "a. m." : "p. m."}`;
}

/** "a las" before a clock time, "a la" before one o'clock. */
export const atEs = (hour: number): string => ((hour % 12 === 0 ? 12 : hour % 12) === 1 ? "a la" : "a las");

/** "sábado, 4 de octubre": the day of an instant in a zone. */
export function dayEs(at: Date, timeZone: string): string {
  const c = civilNumbers(at, timeZone);
  return `${WEEKDAYS_ES[c.weekday]}, ${c.day} de ${MONTHS_ES[c.month - 1]}`;
}

/** "sábado, 4 de octubre a las 10:00 a. m.": the same instant `gatheringWhen` writes in English, in the same zone. */
export function whenEs(at: Date, timeZone: string): string {
  const c = civilNumbers(at, timeZone);
  return `${WEEKDAYS_ES[c.weekday]}, ${c.day} de ${MONTHS_ES[c.month - 1]} ${atEs(c.hour)} ${clockEs(c.hour, c.minute)}`;
}

/** "los martes a las 6:00 p. m.": a weekly slot. */
export function weeklyEs(weekday: number, startMinute: number): string {
  const minute = Math.min(24 * 60 - 1, Math.max(0, Math.trunc(startMinute)));
  const hour = Math.floor(minute / 60);
  return `${WEEKDAYS_PLURAL_ES[((Math.trunc(weekday) % 7) + 7) % 7]} ${atEs(hour)} ${clockEs(hour, minute % 60)}`;
}

/** "6:00 p. m." for a minute of the day. */
export function clockOfMinuteEs(startMinute: number): string {
  const minute = Math.min(24 * 60 - 1, Math.max(0, Math.trunc(startMinute)));
  return clockEs(Math.floor(minute / 60), minute % 60);
}
