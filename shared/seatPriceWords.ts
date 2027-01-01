/**
 * THE ONE SENTENCE THAT SAYS WHAT A SEAT COSTS, in English and in Spanish (the email-words work, PR 4, the priced seat; docs/I18N.md).
 *
 * A page, an email and an agent's reply all name a gathering's price the same way, so the words live here once and are imported by the
 * server, the agents and the tests. `Record<MailLanguage, ...>` makes a language without its sentence a type error. The amount is a whole
 * number of the village's own token and the token is named the way the village names it (the registry's name, never translated here).
 *
 * Spanish speaks in usted, as the calendar page and the letters do, and is `needs-native-review`; "precio" is es.po's own word
 * ("Historial de precios", "Aceptar el nuevo precio").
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
  en: "The price changed, so nothing was taken. Read it as it is now, or open this page again to see it, then answer.",
  es: "El precio cambió, así que no se tomó nada. Léalo como está ahora, o vuelva a abrir esta página para verlo, y responda.", // needs-native-review
};

/** What somebody reads when their yes was for another price: nothing moved, and they are asked again. */
export function seatPriceChangedSentence(lang: MailLanguage | null | undefined): string {
  return CHANGED[lang === "es" ? "es" : "en"];
}

const WORDS: Record<MailLanguage, (amount: string, tokenName: string) => string> = {
  en: (amount, tokenName) => `The price is ${amount} ${tokenName}.`,
  es: (amount, tokenName) => `El precio es ${amount} ${tokenName}.`, // needs-native-review
};

const IF_GOING: typeof WORDS = {
  en: (amount, tokenName) => `If you answer going, the price is ${amount} ${tokenName}.`,
  es: (amount, tokenName) => `Si responde que va, el precio es ${amount} ${tokenName}.`, // needs-native-review
};

const said = (words: typeof WORDS, lang: MailLanguage | null | undefined, amount: number, tokenName: string): string =>
  words[lang === "es" ? "es" : "en"](String(Math.max(0, Math.trunc(Number(amount) || 0))), String(tokenName ?? "").trim());

/** "The price is 12 credits." / "El precio es 12 créditos.": the sentence for a seat, in the language asked for (English for any other or none). */
export const seatPriceSentence = (lang: MailLanguage | null | undefined, amount: number, tokenName: string): string => said(WORDS, lang, amount, tokenName);

/** The same price beside a maybe or a "can't make it", on a card where the answer can still be changed to going. */
export const seatPriceIfGoingSentence = (lang: MailLanguage | null | undefined, amount: number, tokenName: string): string => said(IF_GOING, lang, amount, tokenName);
