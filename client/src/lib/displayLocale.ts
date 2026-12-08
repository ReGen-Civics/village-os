import { getFormattingLocale } from "@/i18n/i18n";

/**
 * The locale a date or number a person reads is written in: the reader's full tag
 * (`es-CR`) in any other language, and `english` in English so an English page reads
 * exactly as it always has. Call it where the value is formatted, inside render, so a
 * language switch redraws. Display only: a date that is parsed or compared by its
 * parts keeps its own fixed locale.
 */
export function displayLocale(english = "en-GB"): string {
  const tag = getFormattingLocale();
  return !tag || tag === "en" || tag.startsWith("en-") ? english : tag;
}
