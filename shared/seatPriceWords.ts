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

/** A named price, as an agent's echo and an assistant's draft carry it. */
export interface NamedSeatPrice {
  /** Whole units of the token, the number the host set. */
  seatPrice: number;
  seatToken: string;
  /** The village's own word for the token. */
  seatTokenName: string;
  /** "The price is 12 credits.", in the member's language. */
  priceSentence: string;
}

const CHANGED: Record<MailLanguage, string> = {
  en: "The price changed, so nothing was taken. Read it as it is now and answer again.",
  es: "El precio cambió, así que no se tomó nada. Léelo como está ahora y responde otra vez.", // needs-native-review
};

/** What somebody reads when their yes was for another price: nothing moved, and they are asked again. */
export function seatPriceChangedSentence(lang: MailLanguage | null | undefined): string {
  return CHANGED[lang === "es" ? "es" : "en"];
}

const WORDS: Record<MailLanguage, (amount: string, tokenName: string) => string> = {
  en: (amount, tokenName) => `The price is ${amount} ${tokenName}.`,
  es: (amount, tokenName) => `El precio es ${amount} ${tokenName}.`, // needs-native-review
};

/** "The price is 12 credits." / "El precio es 12 créditos.": the sentence for a seat, in the language asked for (English for any other or none). */
export function seatPriceSentence(lang: MailLanguage | null | undefined, amount: number, tokenName: string): string {
  const say = WORDS[lang === "es" ? "es" : "en"];
  return say(String(Math.max(0, Math.trunc(Number(amount) || 0))), String(tokenName ?? "").trim());
}
