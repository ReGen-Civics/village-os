/**
 * WHAT THE DOOR SAYS WHEN IT CANNOT LET SOMEBODY ON (server/routes/entrance.ts; the lead, 23 Dec 2026).
 *
 * The form, the code step and a visitor signing back in show these sentences as they come, inside a page drawn in the
 * reader's language. So the page says which language it is drawn in, and the sentence is written in that one
 * (server/lib/comms/pageLanguage.ts holds the rule and why). One typed pair of tables: a line left out of a language does
 * not compile.
 *
 * Spanish says usted. NEEDS A NATIVE EAR: every Spanish line is marked, the way the letters' tables mark theirs.
 */
import type { MailLanguage } from "../../shared/mailLanguage";

export interface EntranceWords {
  /** The form: a field that cannot be kept as it is. */
  name: string;
  email: string;
  whatsapp: string;
  link: string;
  throwaway: string;
  noMail: string;
  /** The check that a visitor is a person. */
  check_failed: string;
  too_fast: string;
  check_unavailable: string;
  tooManyEntries: string;
  /** The code step. */
  enterFirst: string;
  codeShape: string;
  codeUsed: string;
  codeRunOut: string;
  codeTriesSpent: string;
  codeWrong: (triesLeft: number) => string;
  tooManyTries: string;
  cannotEmail: string;
  tooSoon: string;
  manyCodes: string;
  /** A visitor signing back in whose request for a code has run out on this device. */
  askAgain: string;
}

const en: EntranceWords = {
  name: "Tell us your name.",
  email: "That email address does not look right.",
  whatsapp: "That WhatsApp number does not look right. Digits, spaces and a leading + are fine.",
  link: "That link does not look right. Paste a web address or a handle such as @yourname.",
  throwaway: "That looks like a throwaway inbox. Use an address you read, so we can reach you.",
  noMail: "That email domain does not receive mail. Check the part after the @.",
  check_failed: "We could not confirm you are a person. Try the check again.",
  too_fast: "That was quicker than a person types. Take a breath and press Enter again.",
  check_unavailable: "The check that you are a person is not answering right now. Try again in a moment.",
  tooManyEntries: "Too many entries from this connection. Try again in an hour.",
  enterFirst: "Enter the portal first.",
  codeShape: "The code is 6 digits.",
  codeUsed: "That code has been used. Ask for a new one.",
  codeRunOut: "That code has run out. Ask for a new one.",
  codeTriesSpent: "Too many wrong tries for this code. Ask for a new one.",
  codeWrong: (left) => (left === 1 ? "That code is not right. One more try, then you will need a new one." : `That code is not right. ${left} more tries.`),
  tooManyTries: "Too many tries from this connection. Try again in an hour.",
  cannotEmail: "We cannot send email right now. Try again later.",
  tooSoon: "Give the first code a moment to arrive, then ask again.",
  manyCodes: "That is a lot of codes for one hour. Try again later.",
  askAgain: "Ask for a new code: the last one has run out or was for another device.",
};

// needs-native-review: the door's refusals, 24 Dec 2026
const es: EntranceWords = {
  name: "Díganos su nombre.", // needs-native-review
  email: "Esa dirección de correo no parece correcta.", // needs-native-review
  whatsapp: "Ese número de WhatsApp no parece correcto. Puede llevar números, espacios y un + al inicio.", // needs-native-review
  link: "Ese enlace no parece correcto. Pegue una dirección web o un usuario como @sunombre.", // needs-native-review
  throwaway: "Esa dirección parece ser de un correo desechable. Use una que usted lea, para poder escribirle.", // needs-native-review
  noMail: "Ese dominio no recibe correo. Revise la parte después de la @.", // needs-native-review
  check_failed: "No pudimos confirmar que usted es una persona. Intente la verificación otra vez.", // needs-native-review
  too_fast: "Eso fue más rápido de lo que escribe una persona. Respire un momento y presione Entrar otra vez.", // needs-native-review
  check_unavailable: "La verificación de que es una persona no responde en este momento. Inténtelo de nuevo en un rato.", // needs-native-review
  tooManyEntries: "Hubo demasiadas entradas desde esta conexión. Inténtelo de nuevo en una hora.", // needs-native-review
  enterFirst: "Primero entre al portal.", // needs-native-review
  codeShape: "El código tiene 6 dígitos.", // needs-native-review
  codeUsed: "Ese código ya se usó. Pida uno nuevo.", // needs-native-review
  codeRunOut: "Ese código ya venció. Pida uno nuevo.", // needs-native-review
  codeTriesSpent: "Hubo demasiados intentos con este código. Pida uno nuevo.", // needs-native-review
  codeWrong: (left) => (left === 1 ? "Ese código no es correcto. Le queda un intento; después necesitará uno nuevo." : `Ese código no es correcto. Le quedan ${left} intentos.`), // needs-native-review
  tooManyTries: "Hubo demasiados intentos desde esta conexión. Inténtelo de nuevo en una hora.", // needs-native-review
  cannotEmail: "En este momento no podemos enviar correos. Inténtelo más tarde.", // needs-native-review
  tooSoon: "Dele un momento al primer código para que llegue y luego pida otro.", // needs-native-review
  manyCodes: "Son muchos códigos en una hora. Inténtelo más tarde.", // needs-native-review
  askAgain: "Pida un código nuevo: el último ya venció o era para otro dispositivo.", // needs-native-review
};

export const ENTRANCE_WORDS: Record<MailLanguage, EntranceWords> = { en, es };
