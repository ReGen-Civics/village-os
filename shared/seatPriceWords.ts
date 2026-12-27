/**
 * THE ONE SENTENCE THAT SAYS WHAT A SEAT COSTS, in English and in Spanish (the email-words work, PR 4, the priced seat; docs/I18N.md).
 *
 * A page, an email and an agent's reply all name a gathering's price the same way, so the words live here once and are imported by the
 * server, the agents and the tests. `Record<MailLanguage, ...>` makes a language without its sentence a type error. The amount is a whole
 * number of the village's own token and the token is named the way the village names it (the registry's name, never translated here).
 *
 * Spanish is `needs-native-review`; "precio" is es.po's own word ("Historial de precios", "Aceptar el nuevo precio").
 */
import type { MailLanguage } from "./mailLanguage";

const WORDS: Record<MailLanguage, (amount: string, tokenName: string) => string> = {
  en: (amount, tokenName) => `The price is ${amount} ${tokenName}.`,
  es: (amount, tokenName) => `El precio es ${amount} ${tokenName}.`, // needs-native-review
};

/** "The price is 12 credits." / "El precio es 12 créditos.": the sentence for a seat, in the language asked for (English for any other or none). */
export function seatPriceSentence(lang: MailLanguage | null | undefined, amount: number, tokenName: string): string {
  const say = WORDS[lang === "es" ? "es" : "en"];
  return say(String(Math.max(0, Math.trunc(Number(amount) || 0))), String(tokenName ?? "").trim());
}
