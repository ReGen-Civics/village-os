/**
 * THE CROWDPOOL'S LETTERS (tasks.md ENGINE-7, lane FLOW; plan.md section 7).
 *
 * Every letter the crowdpool sends goes through the ONE mail door, the comms post office (`post`, server/lib/comms/
 * postOffice.ts), which writes the letter to `comms_messages` before it is sent and refuses a second row under the
 * same idempotency key. So a letter sends once per key, and the key is the whole of the dedupe: this file never keeps
 * a "sent" flag of its own that could disagree with the post office.
 *
 * THE KEYS (plan.md section 7): `cp:<offerId>:<event>`, with a number or word after when one offer can have more than
 * one of a kind (`cp:<offerId>:reminder:7`, `cp:<offerId>:behind:<deliveryId>`). A key is built ONLY from the
 * server's own ids, never from a time, a name or an address, so a retried job, a double press and a restarted
 * process all land on the same key. Built by `crowdpoolMailKey`, which refuses an id that could forge another key.
 *
 * EVERY LETTER CARRIES THE DISCLAIMER (R16, R28) at its foot, in the village's own words when it wrote them and the
 * platform's neutral default when it did not, with the village's investor route beside it when it has one.
 * `crowdpoolLetter` cannot build a letter without it: there is no option to leave it out.
 *
 * NOBODY IS TOLD SOMETHING HAPPENED THAT DID NOT. Each letter is built from facts its caller already committed (a
 * state the offer is in, a date the window closes) and says only those. A letter is posted AFTER the change it
 * reports has committed, never inside its transaction, so a rolled-back move tells nobody anything (the comms rule,
 * shared/comms/contracts.ts `CommsTrigger`).
 *
 * KIND. These are letters about the person's own offer, which they started, so they are `essential` (the applicant
 * letters' rule, server/lib/applicantStageLetters.ts): they reach someone with no account and are never held for a
 * permission they were never asked for. Steward-facing notices (the digest, a behind task) go through the
 * notification spine instead (server/lib/notify.ts), and are built in server/lib/crowdpoolJobs.ts.
 *
 * WHITE-LABEL. No village's name, figure or currency is written here; every word a village says comes in through the
 * input. The copy follows the house voice (scripts/check-voice.mjs) and says "place", never "seat" (constitution III.1).
 *
 * IN THE RECIPIENT'S LANGUAGE (the email-words rule, docs/I18N.md): every word this file writes is a typed English and
 * Spanish table (`LETTER_WORDS`), and each letter is built in the language the platform's own reader gives for its
 * recipient (`crowdpoolLanguageOf`: the account's saved language, the address book's, the village's default, English).
 * A person with no account whose language nobody knows (a household holder named by address) gets both languages in
 * one letter, the village's own first (the coordinator, 2026-12-12).
 * The Spanish follows the words the members' crowdpool page already uses (custodio, preselección, lista de espera,
 * ruta para inversionistas, usted). A steward's own words (a reason, an alternative, a change) travel as written.
 */
import crypto from "node:crypto";
import type { Pool } from "mysql2/promise";
import { emailKeyOf } from "../../shared/comms/address";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { confirmBy, type OfferState } from "../../shared/crowdpool";
import type { MailLanguage } from "../../shared/mailLanguage";
import { contactByEmailKey } from "../repos/commsContacts";
import { campaignById, interestToTell, markInterestTold, type CampaignRecord } from "../repos/crowdpool";
import { offerById, offerValueVersion, type OfferRecord } from "../repos/crowdpoolOffers";
import { crowdpoolMakerAccount, partLabel } from "../repos/flowStore";
import { usersRepo } from "../repos/users";
import { escapeHtml } from "./comms/mailer";
import { emailAccent } from "./emailAccent";
import { letterParagraphs, type LetterAction } from "./letterHtml";
import { emailShell } from "./notify";
import { languageForAddress } from "./mailLanguage";

/** The platform's neutral disclaimer (spec.md section 10, research section 13 neutralised), in each language. A village writes its own. */
export const CROWDPOOL_DISCLAIMER_DEFAULT: Record<MailLanguage, string> = {
  en: "Crowdpooling is for people joining as co-founders, to help make the village happen. If you want to invest, please use the investor route.",
  es: "El fondo colectivo es para quienes se unen como cofundadores, para ayudar a que la aldea suceda. Si quiere invertir, use la ruta para inversionistas.",
};
export const DEFAULT_CROWDPOOL_DISCLAIMER = CROWDPOOL_DISCLAIMER_DEFAULT.en;

/** The events a co-founder hears about, by letter. */
export const CROWDPOOL_LETTERS = [
  "receipt",
  "shortlisted",
  "waitlisted",
  "declined",
  "accepted",
  "reminder",
  "lapsed",
  "place-offered",
  "reconfirm",
  "behind",
  "offers-open",
  "holder-confirm",
  "value-changed",
  "add-on-answered",
] as const;
export type CrowdpoolLetterEvent = (typeof CROWDPOOL_LETTERS)[number];

/** The three reminders inside a confirmation window (spec US1.9): day 7, day 12 and the last morning. */
export type ReminderMark = "7" | "12" | "last";

const ID = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * The one dedupe key for a crowdpool letter. `scope` is an offer id (or `open-<campaignId>` for the interest list),
 * `mark` the reminder, delivery or address key that tells two letters of one kind apart.
 */
export function crowdpoolMailKey(scope: string, event: CrowdpoolLetterEvent, mark?: string | null): string {
  if (!ID.test(scope)) throw new Error("a crowdpool letter key needs an id of letters, digits, dots, dashes or underscores");
  if (!(CROWDPOOL_LETTERS as readonly string[]).includes(event)) throw new Error(`unknown crowdpool letter "${event}"`);
  if (mark !== undefined && mark !== null && !ID.test(mark)) throw new Error("a crowdpool letter mark must be a plain id");
  return mark === undefined || mark === null ? `cp:${scope}:${event}` : `cp:${scope}:${event}:${mark}`;
}

/** A letter in one language, or in both, the first named first: for a person whose language nobody knows. */
export type LetterLanguage = MailLanguage | "en+es" | "es+en";

/** The calendar each language writes its dates in. */
const DATE_LOCALE: Record<MailLanguage, string> = { en: "en-GB", es: "es" };

/** A moment in the village's own zone, with the zone named, so a deadline means one day to everyone (spec US6.3). */
export function villageMoment(at: Date, timeZone: string, lang: MailLanguage = "en"): string {
  const zone = timeZone && timeZone.trim() ? timeZone.trim() : "UTC";
  const locale = DATE_LOCALE[lang] ?? DATE_LOCALE.en;
  let words: string;
  try {
    words = new Intl.DateTimeFormat(locale, { timeZone: zone, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
  } catch {
    return `${new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(at)} (UTC)`;
  }
  return `${words} (${zone})`;
}

/** A calendar day (YYYY-MM-DD) in words. The day is already the village's, so it is read as written. */
export function villageDay(day: string, lang: MailLanguage = "en"): string {
  const d = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return new Intl.DateTimeFormat(DATE_LOCALE[lang] ?? DATE_LOCALE.en, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(d);
}

/** What each event needs to say what happened. Every field is a fact the caller has already committed. */
export type LetterDetails =
  | { event: "receipt"; editableUntil: string | null }
  | { event: "shortlisted"; lotLabel: string | null; preferenceRank: number | null }
  | { event: "waitlisted"; position: number | null; reason: string }
  | { event: "declined"; reason: string; alternative: string }
  | { event: "accepted"; confirmBy: Date | null }
  | { event: "reminder"; mark: ReminderMark; confirmBy: Date }
  | { event: "lapsed"; closedAt: Date }
  | { event: "place-offered"; confirmBy: Date | null }
  | { event: "reconfirm"; changes: string[] }
  /** The part by its kind and the person's own unit word, so each language names it in its own words. */
  | { event: "behind"; deliveryId: string; part: { kind: string; unit: string | null }; dueOn: string }
  | { event: "offers-open"; emailKey: string }
  /** K16: somebody named on an offer (a household member, a partner) is asked to confirm by the link only they hold. */
  | { event: "holder-confirm"; mark: string }
  /**
   * K35 (a): a steward changed a value in the offer before the person confirmed it. `mark` is the offer's value version
   * (`valueChangeMark`), so a new change is a new letter and the same change told twice is one.
   */
  | { event: "value-changed"; mark: string }
  /**
   * A steward answered an add-on the person made (ENGINE's `add-on-answered`). The part by its kind and the person's own
   * unit word, never a figure. `mark` is `addOnAnswerMark`'s: one letter per add-on answer.
   */
  | { event: "add-on-answered"; mark: string; answer: "accepted" | "declined"; part: { kind: string; unit: string | null } };

export interface CrowdpoolLetterInput {
  /** The offer the letter is about. For `offers-open`, the campaign id (the interest list holds no offer). */
  scope: string;
  details: LetterDetails;
  to: { email: string; name?: string | null; userId?: string | null };
  /** The village's own name, as its brand overlay says it. */
  villageName: string;
  campaignTitle: string;
  /** Where the person reads their offer: the status page, or the campaign page for the interest list. */
  link: string;
  /** The village's IANA zone, for every moment the letter names. */
  timeZone: string;
  /** The village's disclaimer words (R16) and investor route. Blank words fall back to the platform default. */
  disclaimer: { text: string | null; investorUrl: string | null };
  /** The letter's language, or both in order. Absent, the letter is built in English; `sendCrowdpoolLetter` asks first. */
  lang?: LetterLanguage;
  /** The village's brand colour for the letter's band (`brandColour`), or the platform's neutral when it has none. */
  accent?: string | null;
}

/**
 * The village's own letter frame, the one every notice email wears (`emailShell`, server/lib/notify.ts; the coordinator's
 * walk, W6): the village's name on a band in its colour, then a card with the letter's paragraphs, every address a
 * link and the main action a button. The plain-text part is the letter as written; only the HTML wears the frame.
 */
function framedLetter(i: CrowdpoolLetterInput, text: string, action: LetterAction | null): string {
  const accent = emailAccent(i.accent);
  return emailShell(escapeHtml(i.villageName), letterParagraphs(text, { action, accent }), accent);
}

/** The person's first name for a greeting, or null when there is none worth using (an address, a long string). */
function firstName(name: string | null | undefined): string | null {
  const one = String(name ?? "").replace(/\s+/g, " ").trim();
  if (!one || one.includes("@") || one.length > 60) return null;
  return one.split(" ")[0];
}

function greeting(name: string | null | undefined, lang: MailLanguage = "en"): string {
  return LETTER_WORDS[lang].greeting(firstName(name));
}

/** The disclaimer paragraph every letter ends with. Never empty. */
export function disclaimerFoot(d: { text: string | null; investorUrl: string | null }, lang: MailLanguage = "en"): string {
  const words = String(d.text ?? "").trim() || CROWDPOOL_DISCLAIMER_DEFAULT[lang];
  const url = String(d.investorUrl ?? "").trim();
  return /^https:\/\//.test(url) ? `${words}\n${LETTER_WORDS[lang].investorRoute} ${url}` : words;
}

type Words = { subject: string; body: string[]; action: string };

/** What one language says: the frame of every letter, and the subject, paragraphs and button of each event. */
interface LanguageWords {
  greeting(first: string | null): string;
  investorRoute: string;
  letter(i: CrowdpoolLetterInput): Words;
}

/** The kinds of part in Spanish, for a part the person gave no unit word. */
const KIND_ES: Record<string, string> = { knowledge: "conocimiento", connections: "contactos", other: "otra ayuda", equipment: "equipo", land: "terreno", materials: "materiales" };

/** The subject and the body paragraphs for one event, in English: the words the person reads. */
function wordsEn(i: CrowdpoolLetterInput): Words {
  const t = i.campaignTitle.trim() || "the crowdpool";
  const d = i.details;
  const moment = (at: Date) => villageMoment(at, i.timeZone, "en");
  const villageDayEn = (day: string) => villageDay(day, "en");
  const part = d.event === "behind" ? partLabel(d.part.kind, d.part.unit) : "";
  const ORDINAL = ["", "first", "second", "third"];
  switch (d.event) {
    case "receipt":
      return {
        subject: `We have your offer: ${t}`,
        body: [
          `Thank you. Your offer to ${t} has reached ${i.villageName}.`,
          d.editableUntil
            ? `You can change it until ${villageDayEn(d.editableUntil)} or until it is shortlisted, whichever comes first. Your status page shows where it stands:`
            : "You can change it until it is shortlisted. Your status page shows where it stands:",
        ],
        action: "See my offer",
      };
    case "shortlisted": {
      const which = d.preferenceRank && d.preferenceRank >= 1 && d.preferenceRank <= 3 ? ` It holds ${d.lotLabel ?? "a lot"}, your ${ORDINAL[d.preferenceRank]} choice.` : d.lotLabel ? ` It holds ${d.lotLabel}.` : "";
      return {
        subject: `Your offer is on the shortlist: ${t}`,
        body: [`Your offer to ${t} is on the shortlist.${which}`, "Once the shortlist reaches what the village needs, we will write again and ask you to confirm."],
        action: "See my offer",
      };
    }
    case "waitlisted":
      return {
        subject: `Your offer is on the waitlist: ${t}`,
        body: [
          `Your offer to ${t} is on the waitlist${d.position && d.position > 0 ? `, number ${d.position} in line` : ""}.`,
          `The steward's reason: ${d.reason.trim()}`,
          "When a place frees up, it goes to the next offer on the waitlist, and we will write to you if it is yours.",
        ],
        action: "See my offer",
      };
    case "declined":
      return {
        subject: `About your offer: ${t}`,
        body: [`We are not able to take your offer to ${t} this time.`, `The steward's reason: ${d.reason.trim()}`, `Something you could do instead: ${d.alternative.trim()}`],
        action: "See my offer",
      };
    case "accepted":
      return {
        subject: `Please confirm your place: ${t}`,
        body: [
          `Your offer to ${t} has been accepted.`,
          `${d.confirmBy ? `Please confirm by ${moment(d.confirmBy)}.` : "Please confirm on your status page."} Confirming means accepting the co-founder agreement shown there.`,
        ],
        action: "Confirm my place",
      };
    case "reminder": {
      const lead = d.mark === "last" ? "Today is the last day to confirm your place" : "A reminder to confirm your place";
      return {
        subject: `${lead}: ${t}`,
        body: [`${lead} in ${t}.`, `Please confirm by ${moment(d.confirmBy)}.`],
        action: "Confirm my place",
      };
    }
    case "lapsed":
      return {
        subject: `The time to confirm has passed: ${t}`,
        body: [`The window to confirm your place in ${t} closed on ${moment(d.closedAt)}, and the place goes to the next offer on the waitlist.`, "You can make a new offer from your status page whenever you like."],
        action: "See my offer",
      };
    case "place-offered":
      return {
        subject: `A place is free for you: ${t}`,
        body: [`A place in ${t} has come free, and it is yours if you want it.`, d.confirmBy ? `Please confirm by ${moment(d.confirmBy)}.` : "Please confirm on your status page."],
        action: "Confirm my place",
      };
    case "reconfirm":
      return {
        subject: `Please look at a change to your offer: ${t}`,
        body: [
          `A steward changed something in your accepted offer to ${t}:`,
          d.changes.map((c) => `- ${c.trim()}`).join("\n"),
          "Your status page shows the old and the new side by side. You can keep your offer with the change, or withdraw it.",
        ],
        action: "See the change",
      };
    case "behind":
      return {
        subject: `About ${part.trim() || "a delivery"}: ${t}`,
        body: [
          `${part.trim() || "A delivery"} in your offer to ${t} was due on ${villageDayEn(d.dueOn)}.`,
          "If it has already happened, you can say so on your status page. If something changed, a steward will be in touch to talk it through. Your offer stays as it is.",
        ],
        action: "See my offer",
      };
    case "offers-open":
      return {
        subject: `Offers are open: ${t}`,
        body: [`You asked to hear when ${t} opens. It is open now, and you can make your offer:`],
        action: "Make my offer",
      };
    case "add-on-answered": {
      const what = addOnName(d.part, "en");
      return d.answer === "accepted"
        ? {
            subject: `Your add-on was accepted: ${t}`,
            body: [`A steward accepted what you added to your offer to ${t} (${what}). It now counts toward your offer.`, "Your status page shows your offer as it stands now:"],
            action: "See my offer",
          }
        : {
            subject: `About your add-on: ${t}`,
            body: [`A steward declined what you added to your offer to ${t} (${what}). It counts toward nothing, and the rest of your offer stays as it is.`, "Your status page shows your offer as it stands now:"],
            action: "See my offer",
          };
    }
    case "value-changed":
      return {
        subject: `A value in your offer changed: ${t}`,
        body: [`A steward changed a value in your offer to ${t}.`, "Please read your offer again before you confirm. Your status page shows each value as it stands now:"],
        action: "See my offer",
      };
    case "holder-confirm":
      return {
        subject: `Please confirm you are part of an offer: ${t}`,
        body: [
          `Someone named you on their offer to ${t} at ${i.villageName}, as part of their household or group.`,
          "If that is right, please confirm with this link. It is yours alone, so keep it to yourself. If you know nothing of this offer, leave this letter be: nothing is recorded in your name without your yes.",
        ],
        action: "Confirm I am part of it",
      };
  }
}

/** A part in Spanish: the person's own unit word when they gave one, else the kind. */
function partEs(kind: string, unit: string | null): string {
  const u = String(unit ?? "").trim();
  if (kind === "role") return "Su rol";
  if (kind === "cash") return "Un pago";
  if (u) return `La entrega (${u})`;
  return `Su entrega de ${KIND_ES[kind] ?? kind}`;
}

/** What an add-on is called in a letter: the person's own unit word when they gave one, else its kind. Never a figure. */
const ADD_ON_KIND: Record<MailLanguage, Record<string, string>> = {
  en: { role: "a role", cash: "a payment", knowledge: "knowledge", connections: "connections", other: "other help", equipment: "equipment", land: "land", materials: "materials" },
  es: { role: "un rol", cash: "un pago", ...KIND_ES },
};
function addOnName(part: { kind: string; unit: string | null }, lang: MailLanguage): string {
  const u = String(part.unit ?? "").trim();
  return u || ADD_ON_KIND[lang][part.kind] || part.kind;
}

/** The same letters in Spanish (usted), in the words the members' crowdpool page uses. */
function wordsEs(i: CrowdpoolLetterInput): Words {
  const t = i.campaignTitle.trim() || "el fondo colectivo";
  const d = i.details;
  const moment = (at: Date) => villageMoment(at, i.timeZone, "es");
  const dayEs = (day: string) => villageDay(day, "es");
  const ORDINAL = ["", "primera", "segunda", "tercera"];
  switch (d.event) {
    case "receipt":
      return {
        subject: `Recibimos su oferta: ${t}`,
        body: [
          `Gracias. Su oferta para ${t} llegó a ${i.villageName}.`,
          d.editableUntil
            ? `Puede cambiarla hasta el ${dayEs(d.editableUntil)} o hasta que la preseleccionen, lo que ocurra primero. Su página de estado muestra en qué punto está:`
            : "Puede cambiarla hasta que la preseleccionen. Su página de estado muestra en qué punto está:",
        ],
        action: "Ver mi oferta",
      };
    case "shortlisted": {
      const which = d.preferenceRank && d.preferenceRank >= 1 && d.preferenceRank <= 3 ? ` Reserva ${d.lotLabel ?? "un lote"}, su ${ORDINAL[d.preferenceRank]} opción.` : d.lotLabel ? ` Reserva ${d.lotLabel}.` : "";
      return {
        subject: `Su oferta quedó preseleccionada: ${t}`,
        body: [`Su oferta para ${t} quedó preseleccionada.${which}`, "Cuando la preselección llegue a lo que la aldea necesita, le escribiremos de nuevo para pedirle que confirme."],
        action: "Ver mi oferta",
      };
    }
    case "waitlisted":
      return {
        subject: `Su oferta está en la lista de espera: ${t}`,
        body: [
          `Su oferta para ${t} está en la lista de espera${d.position && d.position > 0 ? `, en el puesto ${d.position}` : ""}.`,
          `El motivo del custodio: ${d.reason.trim()}`,
          "Cuando se libere un lugar, pasa a la siguiente oferta de la lista de espera, y le escribiremos si es el suyo.",
        ],
        action: "Ver mi oferta",
      };
    case "declined":
      return {
        subject: `Sobre su oferta: ${t}`,
        body: [`Esta vez no podemos aceptar su oferta para ${t}.`, `El motivo del custodio: ${d.reason.trim()}`, `Algo que podría hacer en su lugar: ${d.alternative.trim()}`],
        action: "Ver mi oferta",
      };
    case "accepted":
      return {
        subject: `Confirme su lugar, por favor: ${t}`,
        body: [
          `Su oferta para ${t} fue aceptada.`,
          `${d.confirmBy ? `Confirme a más tardar el ${moment(d.confirmBy)}, por favor.` : "Confirme en su página de estado, por favor."} Confirmar significa aceptar el acuerdo de cofundadores que aparece ahí.`,
        ],
        action: "Confirmar mi lugar",
      };
    case "reminder": {
      const lead = d.mark === "last" ? "Hoy es el último día para confirmar su lugar" : "Un recordatorio para confirmar su lugar";
      return {
        subject: `${lead}: ${t}`,
        body: [`${lead} en ${t}.`, `Confirme a más tardar el ${moment(d.confirmBy)}, por favor.`],
        action: "Confirmar mi lugar",
      };
    }
    case "lapsed":
      return {
        subject: `Pasó el plazo para confirmar: ${t}`,
        body: [`El plazo para confirmar su lugar en ${t} cerró el ${moment(d.closedAt)}, y el lugar pasa a la siguiente oferta de la lista de espera.`, "Puede hacer una nueva oferta desde su página de estado cuando quiera."],
        action: "Ver mi oferta",
      };
    case "place-offered":
      return {
        subject: `Hay un lugar libre para usted: ${t}`,
        body: [`Se liberó un lugar en ${t}, y es suyo si lo quiere.`, d.confirmBy ? `Confirme a más tardar el ${moment(d.confirmBy)}, por favor.` : "Confirme en su página de estado, por favor."],
        action: "Confirmar mi lugar",
      };
    case "reconfirm":
      return {
        subject: `Revise un cambio en su oferta, por favor: ${t}`,
        body: [
          `Un custodio cambió algo en su oferta aceptada para ${t}:`,
          d.changes.map((c) => `- ${c.trim()}`).join("\n"),
          "Su página de estado muestra lo anterior y lo nuevo, uno junto al otro. Puede mantener su oferta con el cambio o retirarla.",
        ],
        action: "Ver el cambio",
      };
    case "behind": {
      const part = partEs(d.part.kind, d.part.unit);
      return {
        subject: `Sobre ${part.charAt(0).toLowerCase()}${part.slice(1)}: ${t}`,
        body: [
          `${part}, de su oferta para ${t}, vencía el ${dayEs(d.dueOn)}.`,
          "Si ya ocurrió, puede indicarlo en su página de estado. Si algo cambió, un custodio se pondrá en contacto para conversarlo. Su oferta sigue igual.",
        ],
        action: "Ver mi oferta",
      };
    }
    case "offers-open":
      return {
        subject: `Las ofertas están abiertas: ${t}`,
        body: [`Pidió que le avisáramos cuando abriera ${t}. Ya está abierto y puede hacer su oferta:`],
        action: "Hacer mi oferta",
      };
    case "add-on-answered": {
      const what = addOnName(d.part, "es");
      return d.answer === "accepted"
        ? {
            subject: `Su añadido fue aceptado: ${t}`,
            body: [`Un custodio aceptó lo que usted añadió a su oferta para ${t} (${what}). Ahora cuenta para su oferta.`, "Su página de estado muestra su oferta tal como está ahora:"],
            action: "Ver mi oferta",
          }
        : {
            subject: `Sobre su añadido: ${t}`,
            body: [`Un custodio rechazó lo que usted añadió a su oferta para ${t} (${what}). No cuenta para nada, y el resto de su oferta queda como está.`, "Su página de estado muestra su oferta tal como está ahora:"],
            action: "Ver mi oferta",
          };
    }
    case "value-changed":
      return {
        subject: `Cambió un valor en su oferta: ${t}`,
        body: [`Un custodio cambió un valor en su oferta para ${t}.`, "Lea su oferta de nuevo antes de confirmar, por favor. Su página de estado muestra cada valor tal como está ahora:"],
        action: "Ver mi oferta",
      };
    case "holder-confirm":
      return {
        subject: `Confirme que forma parte de una oferta, por favor: ${t}`,
        body: [
          `Alguien le nombró en su oferta para ${t} en ${i.villageName}, como parte de su hogar o grupo.`,
          "Si es así, confirme con este enlace, por favor. Es solo suyo, así que no lo comparta. Si no sabe nada de esta oferta, deje esta carta sin responder: no se registra nada a su nombre sin su sí.",
        ],
        action: "Confirmar que formo parte",
      };
  }
}

/** Every word a crowdpool letter writes, by language. Typed by `MailLanguage`, so a new language cannot be half there. */
export const LETTER_WORDS: Record<MailLanguage, LanguageWords> = {
  en: { greeting: (first) => (first ? `Hello ${first},` : "Hello,"), investorRoute: "The investor route:", letter: wordsEn },
  es: { greeting: (first) => (first ? `Hola ${first},` : "Hola,"), investorRoute: "La ruta para inversionistas:", letter: wordsEs },
};

/**
 * The language a crowdpool letter is written in, by the platform's own rule (server/lib/mailLanguage.ts): the account's
 * saved language when the letter goes to an account, the address book's, the village's default, then English. A person
 * with no account whose language the address book does not hold gets both, the village's own first. Never throws: a
 * letter in English beats no letter.
 */
export async function crowdpoolLanguageOf(pool: Pool | null, to: { email: string; userId?: string | null }): Promise<LetterLanguage> {
  try {
    const email = String(to.email ?? "");
    if (to.userId) {
      const member = pool ? ((await usersRepo(pool).byId(String(to.userId))) as { prefs?: unknown } | null) : null;
      return await languageForAddress(pool, email, { member });
    }
    // No account: the address book's language when it holds one, else both, the village's own first.
    const known = pool ? ((await contactByEmailKey(pool, emailKeyOf(email)))?.locale ?? null) : null;
    if (known) return await languageForAddress(pool, email, {});
    return (await languageForAddress(null, email, {})) === "es" ? "es+en" : "en+es";
  } catch (err) {
    console.warn("[crowdpool] a letter's language could not be read; English is used", err);
    return "en";
  }
}

/** The mark that tells two letters of one kind apart, from the details themselves. */
function markOf(d: LetterDetails): string | null {
  if (d.event === "reminder") return d.mark;
  if (d.event === "behind") return d.deliveryId;
  if (d.event === "offers-open") return d.emailKey;
  if (d.event === "holder-confirm") return d.mark;
  if (d.event === "value-changed") return d.mark;
  if (d.event === "add-on-answered") return d.mark;
  return null;
}

/** One letter, ready for the post office. Pure: the same input always builds the same key and the same words. */
export function crowdpoolLetter(i: CrowdpoolLetterInput): OutgoingEmail {
  const d = i.details;
  const key = crowdpoolMailKey(i.scope, d.event, markOf(d));
  if (i.lang === "en+es" || i.lang === "es+en") return bothLanguagesLetter(i, key, i.lang === "es+en" ? ["es", "en"] : ["en", "es"]);
  const lang: MailLanguage = i.lang === "es" ? "es" : "en";
  const w = LETTER_WORDS[lang].letter(i);
  const foot = disclaimerFoot(i.disclaimer, lang);
  const paras = [greeting(i.to.name, lang), ...w.body, i.link, foot];
  const text = paras.join("\n\n");
  return {
    idempotencyKey: key,
    kind: "essential",
    origin: `crowdpool.${d.event}`,
    to: { email: i.to.email, ...(i.to.name ? { name: i.to.name } : {}), ...(i.to.userId ? { userId: i.to.userId } : {}) },
    subject: w.subject,
    html: framedLetter(i, text, /^https?:\/\//.test(i.link) ? { href: i.link, label: w.action } : null),
    text,
  };
}

/**
 * One letter in both languages, the first named first, for a person whose language nobody knows: each language's
 * greeting and paragraphs, the link once, then the disclaimer (the village's own words once when they are the same).
 * The key is the one-language letter's: a person is never sent the same letter twice because of its language.
 */
function bothLanguagesLetter(i: CrowdpoolLetterInput, key: string, order: [MailLanguage, MailLanguage]): OutgoingEmail {
  const [a, b] = order.map((l) => ({ l, w: LETTER_WORDS[l].letter(i) }));
  const feet = Array.from(new Set([disclaimerFoot(i.disclaimer, a.l), disclaimerFoot(i.disclaimer, b.l)]));
  const paras = [greeting(i.to.name, a.l), ...a.w.body, "* * *", greeting(i.to.name, b.l), ...b.w.body, i.link, ...feet];
  const text = paras.join("\n\n");
  return {
    idempotencyKey: key,
    kind: "essential",
    origin: `crowdpool.${i.details.event}`,
    to: { email: i.to.email, ...(i.to.name ? { name: i.to.name } : {}), ...(i.to.userId ? { userId: i.to.userId } : {}) },
    subject: `${a.w.subject} / ${b.w.subject}`,
    html: framedLetter(i, text, /^https?:\/\//.test(i.link) ? { href: i.link, label: `${a.w.action} / ${b.w.action}` } : null),
    text,
  };
}

export interface CrowdpoolMailDeps {
  /** The one door: `(e) => post(commsPostOffice, e)` in the server, a fake in tests. Never throws by contract. */
  postEmail(email: OutgoingEmail): Promise<PostResult>;
  /** The recipient's language (`crowdpoolLanguageOf` in the server). Absent, a letter with no `lang` is English. */
  languageOf?(to: { email: string; userId?: string | null }): Promise<LetterLanguage>;
  /** The village's brand colour for every letter's band (`brandColour(getBrand().theme)` in the server). Absent: the neutral. */
  accent?(): string | null | undefined;
}

/**
 * Post one letter, in its recipient's language. The post office answers `duplicate` for a key it already holds, which
 * is the letter having been sent once already: a caller reads it as done, never as a failure to retry.
 */
export async function sendCrowdpoolLetter(deps: CrowdpoolMailDeps, input: CrowdpoolLetterInput): Promise<PostResult> {
  const address = String(input.to.email ?? "").trim();
  if (!address) return { status: "skipped", messageId: null, reason: "no_address" };
  const to = { ...input.to, email: address };
  const lang = input.lang ?? (deps.languageOf ? await deps.languageOf(to).catch(() => "en" as const) : "en");
  return deps.postEmail(crowdpoolLetter({ ...input, to, lang, accent: input.accent ?? deps.accent?.() ?? null }));
}

// ── Listening to the campaign's acts (ENGINE's `onCrowdpoolEvent`) ─────────

/**
 * The acts ENGINE's routes announce after they are written (server/routes/crowdpoolEvents.ts on wt/crowdpool-engine,
 * `CrowdpoolEvent`), by shape, so this file imports nothing of a lane not yet on main. The server subscribes with one
 * line: `onCrowdpoolEvent(crowdpoolLetterListener(deps))`. The listener returns at once (ADV at the integration head:
 * ENGINE awaits each listener inside the request, so every letter's mail time was added to the person's answer); the
 * letters go on in the background, and a failure there is logged, never thrown.
 */
export type CrowdpoolActEvent =
  | { kind: "campaign-opened"; campaignId: string }
  | { kind: "offer-submitted"; campaignId: string; offerId: string; statusToken: string }
  | { kind: "offer-moved"; campaignId: string; offerId: string; from: OfferState; to: OfferState }
  | { kind: "offers-accepted"; campaignId: string; offerIds: string[] }
  | { kind: "place-offered"; campaignId: string; offerId: string }
  | { kind: "holder-confirm-requested"; campaignId: string; offerId: string; holderRef: string; email: string; name: string | null; token: string }
  /** A steward accepted or declined an add-on (ENGINE's act): the person hears of it, in every state. */
  | { kind: "add-on-answered"; campaignId: string; offerId: string; partId: string; answer: "accepted" | "declined" }
  /** K35 (a): a steward changed a value in an offer its person has not yet confirmed (ENGINE's act at f04d6221). */
  | { kind: "offer-value-changed"; campaignId: string; offerId: string; partId?: string; state?: OfferState; valueVersion?: string }
  | { kind: string; campaignId: string; [k: string]: unknown };

/** The states an offer waits in for its person's yes, where a value a steward changes is one they have not yet agreed to. */
const BEFORE_THE_YES: ReadonlySet<OfferState> = new Set<OfferState>(["submitted", "shortlisted", "waitlisted", "accepted"]);

/**
 * The mark for a value-change letter: the offer's value version (K35 a, ENGINE's `offerValueVersion`, `val-` and 32 hex),
 * which is what the person's confirm names. So the dedupe is the offer and its version: one change is one letter, the
 * same version told twice is one, and another version is another letter. A version that is not a plain id is hashed.
 */
export function valueChangeMark(valueVersion: string): string {
  const v = valueVersion.trim();
  return /^[A-Za-z0-9_.-]{1,64}$/.test(v) ? v : crypto.createHash("sha256").update(v).digest("hex").slice(0, 32);
}

/** The mark for an add-on's letter: the part and the answer, so each add-on answer is one letter. Hashed when not a plain id. */
export function addOnAnswerMark(partId: string, answer: "accepted" | "declined"): string {
  const m = `${partId}.${answer}`;
  return /^[A-Za-z0-9_.-]{1,64}$/.test(m) ? m : crypto.createHash("sha256").update(`${partId}\u0000${answer}`).digest("hex").slice(0, 32);
}

export interface LetterListenerDeps extends CrowdpoolMailDeps {
  pool: Pool;
  villageName(): string;
  timeZone(): string;
  /** The village's public origin, for the links. */
  origin(): string;
}

/** Who a letter about this offer goes to: the maker's account address, else the address the offer was made with. */
async function makerOf(pool: Pool, rec: OfferRecord): Promise<{ email: string; name: string | null; userId: string | null } | null> {
  if (rec.userId) {
    const u = await crowdpoolMakerAccount(pool, rec.userId);
    if (u?.email) return { email: u.email, name: u.name, userId: rec.userId };
  }
  return rec.emailKey ? { email: rec.emailKey, name: null, userId: rec.userId } : null;
}

/**
 * The listener ENGINE's acts call: it returns at once and the letters follow in the background, so no request waits on
 * the mail. `inBackground` sees each piece of background work (tests await it); a failure is logged, never thrown.
 */
export function crowdpoolLetterListener(deps: LetterListenerDeps & { inBackground?(work: Promise<void>): void }): (e: CrowdpoolActEvent) => Promise<void> {
  const handle = crowdpoolLetterHandler(deps);
  return (e) => {
    const work = Promise.resolve()
      .then(() => handle(e))
      .catch((err) => console.error(`[crowdpool] a letter on ${e.kind} could not be sent`, err));
    deps.inBackground?.(work);
    return Promise.resolve();
  };
}

/**
 * Every act that has a letter (plan.md section 7), awaited: the work the listener runs in the background. It re-reads
 * the offer and writes only when the state the act reported still holds: an offer withdrawn a moment after it was
 * shortlisted gets no shortlist letter.
 */
export function crowdpoolLetterHandler(deps: LetterListenerDeps): (e: CrowdpoolActEvent) => Promise<void> {
  // Each letter in its recipient's language: the server's reader when it passes one, else the platform's own from the pool.
  const mail: CrowdpoolMailDeps = { postEmail: (e) => deps.postEmail(e), languageOf: deps.languageOf ?? ((to) => crowdpoolLanguageOf(deps.pool, to)), accent: deps.accent };
  const base = (c: CampaignRecord) => ({ villageName: deps.villageName(), campaignTitle: c.title, timeZone: deps.timeZone(), disclaimer: { text: c.disclaimer, investorUrl: c.investorUrl } });
  const root = () => deps.origin().replace(/\/+$/, "");
  const offerLink = (id: string) => `${root()}/crowdpool/offer/${encodeURIComponent(id)}`;

  async function about(offerId: string, campaignId: string): Promise<{ rec: OfferRecord; c: CampaignRecord; to: NonNullable<Awaited<ReturnType<typeof makerOf>>> } | null> {
    const rec = await offerById(deps.pool, offerId);
    if (!rec || rec.offer.campaignId !== campaignId) return null;
    const c = await campaignById(deps.pool, campaignId);
    if (!c) return null;
    const to = await makerOf(deps.pool, rec);
    return to ? { rec, c, to } : null;
  }

  const windowEnd = (rec: OfferRecord, c: CampaignRecord): Date | null => (rec.acceptedAt ? confirmBy(new Date(rec.acceptedAt), c.settings.confirmWindowDays) : null);

  return async (e) => {
    if (e.kind === "offer-submitted" && typeof e.offerId === "string" && typeof e.statusToken === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || a.rec.offer.state !== "submitted") return;
      const editableUntil = a.c.settings.extendedTo ?? a.c.settings.closesOn;
      await sendCrowdpoolLetter(mail, { ...base(a.c), scope: e.offerId, details: { event: "receipt", editableUntil }, to: a.to, link: `${root()}/crowdpool/status/${encodeURIComponent(e.statusToken)}` });
      return;
    }
    if (e.kind === "offer-moved" && typeof e.offerId === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || a.rec.offer.state !== e.to) return;
      const { rec, c, to } = a;
      if (e.to === "shortlisted") {
        const place = rec.offer.place;
        const lotId = place.kind === "lot" ? place.assignedLotId : null;
        const rank = place.kind === "lot" && lotId ? place.preferredLotIds.indexOf(lotId) + 1 : 0;
        const lotLabel = lotId ? (c.settings.lots.find((l) => l.id === lotId)?.label ?? null) : null;
        await sendCrowdpoolLetter(mail, { ...base(c), scope: rec.offer.id, details: { event: "shortlisted", lotLabel, preferenceRank: rank > 0 ? rank : null }, to, link: offerLink(rec.offer.id) });
      } else if (e.to === "waitlisted" && rec.stateReason) {
        await sendCrowdpoolLetter(mail, { ...base(c), scope: rec.offer.id, details: { event: "waitlisted", position: rec.waitlistPosition, reason: rec.stateReason }, to, link: offerLink(rec.offer.id) });
      } else if (e.to === "declined" && rec.stateReason) {
        await sendCrowdpoolLetter(mail, { ...base(c), scope: rec.offer.id, details: { event: "declined", reason: rec.stateReason, alternative: rec.stateAlternative ?? "" }, to, link: offerLink(rec.offer.id) });
      }
      return;
    }
    if (e.kind === "offers-accepted" && Array.isArray(e.offerIds)) {
      for (const id of e.offerIds as string[]) {
        const a = await about(id, e.campaignId);
        if (!a || a.rec.offer.state !== "accepted") continue;
        await sendCrowdpoolLetter(mail, { ...base(a.c), scope: id, details: { event: "accepted", confirmBy: windowEnd(a.rec, a.c) }, to: a.to, link: offerLink(id) });
      }
      return;
    }
    if (e.kind === "place-offered" && typeof e.offerId === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || a.rec.offer.state !== "accepted") return;
      await sendCrowdpoolLetter(mail, { ...base(a.c), scope: e.offerId, details: { event: "place-offered", confirmBy: windowEnd(a.rec, a.c) }, to: a.to, link: offerLink(e.offerId) });
      return;
    }
    // K16: a holder named on an offer is asked to confirm, by a link carrying the one token that proves it (MEMBER's page
    // posts it to POST /api/crowdpool/holders/confirm). The token travels in essential mail, whose body the post office
    // never stores, and the dedupe mark is a hash of the holder and the token, so a new token is a new letter.
    if (e.kind === "holder-confirm-requested" && typeof e.offerId === "string" && typeof e.token === "string" && typeof e.email === "string") {
      const c = await campaignById(deps.pool, e.campaignId);
      if (!c) return;
      const mark = crypto.createHash("sha256").update(`${String(e.holderRef ?? "")}\u0000${e.token}`).digest("hex").slice(0, 32);
      await sendCrowdpoolLetter(mail, {
        ...base(c), scope: e.offerId, details: { event: "holder-confirm", mark }, to: { email: e.email, name: typeof e.name === "string" ? e.name : null, userId: null },
        link: `${root()}/crowdpool/holders/confirm?token=${encodeURIComponent(e.token)}`,
      });
      return;
    }
    // K35 (a): a steward changed a value before the person's yes. The person hears once per value version (the act's,
    // else the same function over the offer read here), and only while the offer still waits on their yes. The act
    // carries no figures, so the letter says a value changed and links to the offer.
    if (e.kind === "offer-value-changed" && typeof e.offerId === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || !BEFORE_THE_YES.has(a.rec.offer.state)) return;
      const version = typeof e.valueVersion === "string" && e.valueVersion.trim() !== "" ? e.valueVersion : offerValueVersion(a.rec.offer, a.c.settings, a.c.table);
      await sendCrowdpoolLetter(mail, { ...base(a.c), scope: e.offerId, details: { event: "value-changed", mark: valueChangeMark(version) }, to: a.to, link: offerLink(e.offerId) });
      return;
    }
    // A steward answered an add-on (accepted or declined), in whatever state the offer is in. The letter goes only while
    // the part still carries the answer the act reported, so a forged or stale act tells nobody anything, and names the
    // part by its kind and the person's own unit word: no figure, only the link to the offer.
    if (e.kind === "add-on-answered" && typeof e.offerId === "string" && typeof e.partId === "string" && (e.answer === "accepted" || e.answer === "declined")) {
      const a = await about(e.offerId, e.campaignId);
      if (!a) return;
      const part = a.rec.offer.parts.find((p) => p.id === e.partId);
      if (!part || part.addOn !== e.answer) return;
      const unit = "unit" in part && typeof part.unit === "string" ? part.unit : null;
      await sendCrowdpoolLetter(mail, {
        ...base(a.c), scope: e.offerId, details: { event: "add-on-answered", mark: addOnAnswerMark(e.partId, e.answer), answer: e.answer, part: { kind: part.kind, unit } }, to: a.to, link: offerLink(e.offerId),
      });
      return;
    }
    if (e.kind === "campaign-opened") {
      const c = await campaignById(deps.pool, e.campaignId);
      if (!c || c.status !== "open") return;
      for (const who of await interestToTell(deps.pool, c.id)) {
        const r = await sendCrowdpoolLetter(mail, { ...base(c), scope: `open-${c.id}`, details: { event: "offers-open", emailKey: crypto.createHash("sha256").update(who.emailKey).digest("hex").slice(0, 40) }, to: { email: who.emailKey, name: null, userId: who.userId }, link: `${root()}/crowdpool/${encodeURIComponent(c.slug)}` });
        if (r.status !== "failed" && r.status !== "skipped") await markInterestTold(deps.pool, who.id);
      }
    }
  };
}
