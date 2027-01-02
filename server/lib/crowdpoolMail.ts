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
import { confirmBy, inTier, isCountedKind, minorDigits, partCounts, partValue, type CampaignSettings, type OfferPart, type OfferState, type LeavingItem, leftFor, type PartWorkedRule, type RunningPeriod, type ValueTable } from "../../shared/crowdpool";
import { civilDateKey } from "../../shared/lunar";
import type { MailLanguage } from "../../shared/mailLanguage";
import { contactByEmailKey } from "../repos/commsContacts";
import { agreementById, campaignById, interestToTell, leftOf, markInterestTold, type CampaignRecord } from "../repos/crowdpool";
import { offerById, offerValueVersion, type OfferRecord } from "../repos/crowdpoolOffers";
import { crowdpoolMakerAccount, partLabel, roleNamesOf } from "../repos/flowStore";
import { usersRepo } from "../repos/users";
import { escapeHtml } from "./comms/mailer";
import { emailAccent } from "./emailAccent";
import { letterParagraphs, type LetterAction } from "./letterHtml";
import { emailShell } from "./notify";
import { languageForAddress } from "./mailLanguage";
import { leavingReaders } from "./crowdpoolLeaving";
import { deliverySchedule } from "./crowdpoolSchedule";
import { TEST_LINE, TEST_SUBJECT, campaignIsTest } from "./crowdpoolTestMark";

/**
 * The platform's co-founder line (R16, R28), in each language, when the village wrote none. The English is ENGINE's
 * served `PLATFORM_DISCLAIMER` (shared/crowdpoolRoutes.ts, Rye's meaning as the coordinator relayed it on 12 Dec 2026),
 * word for word, so a letter and the page say the same thing (walk 3, W28); the Spanish says the same in Spanish. The
 * campaign stores none: ENGINE fills its own only when it serves a page, so a letter reads a blank and says this.
 */
export const CROWDPOOL_DISCLAIMER_DEFAULT: Record<MailLanguage, string> = {
  en: "Crowdpooling is for people joining as co-founders, to help make the village happen. You bring all kinds of value, and every co-founder gives some of their own time through a role. If you want to invest, please use the investor route.",
  es: "El fondo colectivo es para quienes se unen como cofundadores, para ayudar a que la aldea suceda. Usted aporta todo tipo de valor, y cada cofundador da parte de su propio tiempo a través de un rol. Si quiere invertir, use la ruta para inversionistas.",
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
  "confirmed",
  "left",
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

/**
 * The village's zone as a person says it (walk 3, W22): its place, from the zone's own name, so "America/Costa_Rica" is
 * "Costa Rica time" and "hora de Costa Rica". A zone with no place in its name (UTC, Etc/GMT+5) is written as it is.
 * Read from the name itself, never from the runtime's zone names, which differ between Node versions.
 */
export function zoneWords(timeZone: string, lang: MailLanguage = "en"): string {
  const zone = String(timeZone ?? "").trim() || "UTC";
  const place = zone.split("/").pop() ?? "";
  if (!zone.includes("/") || zone.startsWith("Etc/") || !/^[A-Za-z][A-Za-z_-]*$/.test(place)) return zone;
  const name = place.replace(/_/g, " ");
  return lang === "es" ? `hora de ${name}` : `${name} time`;
}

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
  return `${words} (${zoneWords(zone, lang)})`;
}

/**
 * A figure in a letter, in the campaign's currency, in whole units (walk 4, W29: a role's value read "$207,791.31").
 * MEMBER's rule, shared with the room and the pages so all three say the same figure (client/src/components/crowdpool/
 * format.ts on MEMBER's branch): what a part is worth, what a person brings, a value before and after, rounds DOWN, so a
 * letter never shows more than counts. A letter names nothing asked or still needed (that would round up) and no price
 * per unit (that keeps its cents). Integer arithmetic, so a figure is never off by a float's last digit; the exact
 * minor units stay in the data.
 */
export function letterMoney(minor: number, currency: string, lang: MailLanguage = "en"): string {
  const scale = 10 ** minorDigits(currency);
  // K44 (b): a figure above 0 and under one whole unit shows its cents: nothing that counts ever reads "0".
  if (Number.isFinite(minor) && minor > 0 && minor < scale) return letterMoneyExact(minor, currency, lang);
  const whole = Number.isFinite(minor) ? (minor - (((minor % scale) + scale) % scale)) / scale : minor;
  try {
    return new Intl.NumberFormat(lang === "es" ? "es" : "en-US", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(whole);
  } catch {
    return `${whole} ${currency}`.trim();
  }
}

/**
 * K41 (b): a figure with its cents when it has them, for the one place whole units would hide a move: a value letter
 * whose from and to fall in one whole unit (€7,999.99 to €7,999.50 would read "€7,999 to €7,999").
 */
export function letterMoneyExact(minor: number, currency: string, lang: MailLanguage = "en"): string {
  const digits = minorDigits(currency);
  const scale = 10 ** digits;
  const cents = Number.isFinite(minor) && minor % scale !== 0 ? digits : 0;
  try {
    return new Intl.NumberFormat(lang === "es" ? "es" : "en-US", { style: "currency", currency, minimumFractionDigits: cents, maximumFractionDigits: cents }).format(minor / scale);
  } catch {
    return `${(minor / scale).toFixed(cents)} ${currency}`.trim();
  }
}

/** Whether two figures read the same in whole units (rounded down, as `letterMoney` writes them). */
const sameWholeUnit = (a: number, b: number, currency: string): boolean => {
  const scale = 10 ** minorDigits(currency);
  const down = (m: number) => (m - (((m % scale) + scale) % scale)) / scale;
  return down(a) === down(b);
};

/**
 * One part of an offer as a letter names it (walk 3, W21, W22, W25): what it is, in the person's own words where they
 * gave some, and the figure it counts at. Built by `letterPartsOf` from the offer as it stands.
 */
export interface LetterPart {
  kind: string;
  /** A role's name off its card, or the person's own unit word for a thing. Null when there is none. */
  name: string | null;
  commitmentPct?: number | null;
  years?: number | null;
  /** How many, and whether given or lent; both null for what is shared, know-how and connections (`SHARED_KINDS`). */
  quantity?: number | null;
  mode?: "give" | "lend" | null;
  /** What it counts at, in the campaign's minor units; null while it has no figure that counts. */
  valueMinor: number | null;
}

/** The parts of an offer that count (core parts and accepted add-ons), as letters name them. Pure. */
export function letterPartsOf(parts: readonly OfferPart[], settings: CampaignSettings, table: ValueTable, roleName: (roleId: string) => string | null): LetterPart[] {
  return parts.filter(partCounts).map((p) => letterPartOf(p, settings, table, roleName));
}

export function letterPartOf(p: OfferPart, settings: CampaignSettings, table: ValueTable, roleName: (roleId: string) => string | null): LetterPart {
  const valueMinor = partValue(p, settings, table).valueMinor;
  if (p.kind === "role") return { kind: "role", name: roleName(p.roleId), commitmentPct: p.commitmentPct, years: p.years, valueMinor };
  if (p.kind === "cash") return { kind: "cash", name: null, valueMinor: p.amountMinor };
  const unit = String(p.unit ?? "").trim();
  const counted = isCountedKind(p.kind);
  return { kind: p.kind, name: unit || null, quantity: counted ? p.quantity : null, mode: counted ? p.mode : null, valueMinor };
}

const YEARS: Record<MailLanguage, (n: number) => string> = {
  en: (n) => (n === 1 ? "1 year" : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n)} years`),
  es: (n) => (n === 1 ? "1 año" : `${new Intl.NumberFormat("es", { maximumFractionDigits: 2 }).format(n)} años`),
};

/** A part's short name, for a line about it: the role's name, "Cash", the person's own word for a thing. */
function partShort(p: LetterPart, lang: MailLanguage): string {
  if (p.kind === "role") return p.name ?? (lang === "es" ? "Su rol" : "Your role");
  if (p.kind === "cash") return lang === "es" ? "Efectivo" : "Cash";
  return p.name ?? (lang === "es" ? (KIND_ES[p.kind] ?? p.kind) : (ADD_ON_KIND.en[p.kind] ?? p.kind));
}

/**
 * One part as a line of "what you bring": what it is, its terms, and the figure it counts at. `withFigure` false leaves
 * the figure out, for a letter written before any value is agreed.
 */
function partLine(p: LetterPart, currency: string, lang: MailLanguage, withFigure = true): string {
  const es = lang === "es";
  const figure = !withFigure ? "" : p.valueMinor === null ? (es ? ", su valor aún sin acordar" : ", its value not agreed yet") : `: ${letterMoney(p.valueMinor, currency, lang)}`;
  if (p.kind === "role") {
    const terms = [typeof p.commitmentPct === "number" ? `${p.commitmentPct}${es ? " %" : "%"}` : null, typeof p.years === "number" && p.years > 0 ? `${es ? "durante" : "for"} ${YEARS[lang](p.years)}` : null].filter(Boolean).join(" ");
    return `${partShort(p, lang)}${terms ? `, ${terms}` : ""}${figure}`;
  }
  if (p.kind === "cash") return `${partShort(p, lang)}${figure}`;
  const how = p.mode === null ? "" : p.mode === "lend" ? (es ? ", prestado" : ", lent") : es ? ", donado" : ", given";
  const qty = typeof p.quantity === "number" && p.quantity > 0 ? `${new Intl.NumberFormat(es ? "es" : "en-US", { maximumFractionDigits: 2 }).format(p.quantity)} ` : "";
  return `${qty}${partShort(p, lang)}${how}${figure}`;
}

/**
 * The offer's lines on a receipt: each part by what it is and its terms. Cash carries the amount the person wrote; no
 * other part carries a figure, because none is agreed when an offer is sent.
 */
function receiptLines(parts: readonly LetterPart[] | undefined, currency: string | undefined, lang: MailLanguage): string[] {
  if (!parts || parts.length === 0) return [];
  const lines = parts.map((p) => `- ${partLine(p, currency ?? "", lang, p.kind === "cash" && !!currency && p.valueMinor !== null)}`).join("\n");
  return [`${lang === "es" ? "Su oferta" : "Your offer"}:\n${lines}`];
}

/** A part as the value-change letter names it: "Your small tractor", "Su aporte (small tractor)". */
function partYour(p: LetterPart, lang: MailLanguage): string {
  if (lang === "es") {
    if (p.kind === "role") return p.name ? `Su rol (${p.name})` : "Su rol";
    if (p.kind === "cash") return "Su efectivo";
    return `Su aporte (${partShort(p, "es")})`;
  }
  if (p.kind === "role") return p.name ? `Your role (${p.name})` : "Your role";
  if (p.kind === "cash") return "Your cash";
  return `Your ${partShort(p, "en")}`;
}

/** One line of the delivery plan: a part's first date, how many, and its last. */
export interface PlanLine {
  part: LetterPart;
  /** YYYY-MM-DD, the village's day. Null for a part with no dates yet (its value not agreed). */
  firstOn: string | null;
  lastOn: string | null;
  count: number;
}

/** A calendar day (YYYY-MM-DD) in words. The day is already the village's, so it is read as written. */
export function villageDay(day: string, lang: MailLanguage = "en"): string {
  const d = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return new Intl.DateTimeFormat(DATE_LOCALE[lang] ?? DATE_LOCALE.en, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(d);
}

/** What each event needs to say what happened. Every field is a fact the caller has already committed. */
export type LetterDetails =
  /** `parts` and `currency`: the offer as it was sent, so the receipt is a record of it. Left out, the letter names none. */
  | { event: "receipt"; editableUntil: string | null; parts?: LetterPart[]; currency?: string }
  /** `reason`: the steward's own words with the answer, when they wrote some. */
  | { event: "shortlisted"; lotLabel: string | null; preferenceRank: number | null; reason?: string | null }
  | { event: "waitlisted"; position: number | null; reason: string }
  | { event: "declined"; reason: string; alternative: string }
  /** W22: the lot the offer holds and the offer itself, beside the deadline. */
  | { event: "accepted"; confirmBy: Date | null; lotLabel: string | null; parts: LetterPart[]; currency: string }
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
   * K35 (a): a steward changed a value in the offer before the person confirmed it. `mark` is the move's act id (K39 b,
   * `valueLetterMark`), else the offer's value version, so each move is one letter and the same move told twice is one.
   */
  | {
      event: "value-changed";
      mark: string;
      /**
       * W21: the part whose counted figure moved, and the figures (ENGINE's `fromMinor` and `toMinor`; absent `fromMinor`
       * when the act carried none). Null when the act named no part the offer holds: the letter then says a value changed.
       */
      change: { part: LetterPart; fromMinor?: number | null; toMinor: number | null } | null;
      currency: string;
    }
  /**
   * A steward answered an add-on the person made (ENGINE's `add-on-answered`). The part by its kind and the person's own
   * unit word, never a figure. `mark` is `addOnAnswerMark`'s: one letter per add-on answer.
   */
  | { event: "add-on-answered"; mark: string; answer: "accepted" | "declined"; part: { kind: string; unit: string | null } }
  /**
   * W25: the person confirmed. Their record of what they agreed to: the lot, what they bring, the delivery plan's first
   * dates, and the co-founder agreement they accepted, its version and its words (null when it cannot be read as accepted).
   */
  | {
      event: "confirmed";
      place: "lot" | "seat" | "none";
      lotLabel: string | null;
      parts: LetterPart[];
      currency: string;
      plan: PlanLine[];
      agreement: { version: number; title: string; body: string } | null;
    }
  /**
   * K63: a steward recorded that the person is leaving. The last day, the steward's reason, each role period that was
   * running with what was counted of it (`countedMinor` 0: none of it), and (K65) each thing recorded as not done or with no
   * arrival recorded, and each recorded payment that goes on. `named` is a person the offer names (their ref on it), whose letter
   * holds their own parts alone and no reason: those words were written to the person who made the offer.
   */
  | { event: "left"; named: string | null; lastDay: string; reason: string; rule: PartWorkedRule; running: LeftPeriod[]; notDone: LeftLine[]; payments: LeftLine[]; currency: string };

/** What a line of the leaving letter is about, and whose it is when it is not the reader's own. */
export interface LeftLine {
  /** The part by its kind, and the role's name or the person's own word for a thing. */
  kind: string;
  name: string | null;
  /** The name of the person it belongs to when that is somebody else on the offer; null for the reader's own. */
  whose: string | null;
  dueOn: string;
  valueMinor: number;
}

/** One role period that was running when its person left, as the letter says it. */
export type LeftPeriod = Pick<RunningPeriod, "startOn" | "daysWorked" | "daysInPeriod" | "countedMinor" | "paused"> & Pick<LeftLine, "name" | "whose">;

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
  /**
   * K46 (b): the campaign is marked TEST, so the subject starts "TEST: " ("PRUEBA: ") and the letter opens with one line
   * saying so. Required, so no letter can be built without saying which it is.
   */
  test: boolean;
}

/**
 * The village's own letter frame, the one every notice email wears (`emailShell`, server/lib/notify.ts; the coordinator's
 * walk, W6): the village's name on a band in its colour, then a card with the letter's paragraphs, every address a
 * link and the main action a button. The plain-text part is the letter as written; only the HTML wears the frame.
 */
function framedLetter(i: CrowdpoolLetterInput, text: string, action: LetterAction | null): string {
  const accent = emailAccent(i.accent);
  // Walk 3, W16: a long address (a status link) breaks inside the card instead of running past its edge. Inherited by
  // every paragraph and link; a word that fits is never broken.
  return emailShell(escapeHtml(i.villageName), `<div style="${WRAP_LONG_WORDS}">${letterParagraphs(text, { action, accent })}</div>`, accent);
}

/** The card's text breaks a word only where it would overflow the card (W16): a link breaks, a sentence reads as written. */
export const WRAP_LONG_WORDS = "overflow-wrap:anywhere;word-wrap:break-word;word-break:break-word";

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
          ...receiptLines(d.parts, d.currency, "en"),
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
        body: [`Your offer to ${t} is on the shortlist.${which}`, ...(d.reason?.trim() ? [`The steward's reason: ${d.reason.trim()}`] : []), "Once the shortlist reaches what the village needs, we will write again and ask you to confirm."],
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
          `Your offer to ${t} has been accepted.${d.lotLabel ? ` Your lot: ${d.lotLabel}.` : ""}`,
          ...(d.parts.length > 0 ? [`Your offer:\n${d.parts.map((p) => `- ${partLine(p, d.currency, "en")}`).join("\n")}`] : []),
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
        body: [
          `A steward changed a value in your offer to ${t}.${d.change ? `\n- ${changeLine(d.change, d.currency, "en")}` : ""}`,
          "Please read your offer again before you confirm. Your status page shows each value as it stands now:",
        ],
        action: "See my offer",
      };
    case "confirmed":
      return {
        subject: `Your offer is confirmed: ${t}`,
        body: [
          `Thank you for confirming. This letter is your record of what you agreed to in ${t}.${d.place === "lot" && d.lotLabel ? ` Your lot: ${d.lotLabel}.` : d.place === "seat" ? ` Your place: one place in ${t}.` : ""}`,
          ...(d.parts.length > 0 ? [`What you bring:\n${d.parts.map((p) => `- ${partLine(p, d.currency, "en")}`).join("\n")}`] : []),
          ...(d.plan.length > 0 ? [`The first dates of your delivery plan:\n${d.plan.map((l) => `- ${planLine(l, "en")}`).join("\n")}`] : []),
          ...(d.agreement
            ? [`The co-founder agreement you accepted, version ${d.agreement.version}${d.agreement.title.trim() ? `, "${d.agreement.title.trim()}"` : ""}:`, ...agreementParagraphs(d.agreement.body)]
            : ["Your status page shows the co-founder agreement you accepted."]),
          "Your status page shows your offer and its delivery plan:",
        ],
        action: "See my offer",
      };
    case "left":
      return {
        subject: d.named === null ? `Your leaving is recorded: ${t}` : `An offer that names you has ended: ${t}`,
        body: [
          ...(d.named === null
            ? [`A steward recorded that you are leaving ${t}. Your last day: ${villageDayEn(d.lastDay)}.`, `The steward's reason: ${d.reason.trim()}`]
            : [`A steward recorded that the offer that names you in ${t} has ended. Your last day: ${villageDayEn(d.lastDay)}. This letter is about your own part of it.`]),
          ...leftLines(d, "en"),
          "Everything you delivered before keeps what it earned. What was still to come has ended.",
          d.named === null ? "Your status page shows your offer as it stands now:" : "The campaign's page shows your part as it stands now:",
        ],
        action: d.named === null ? "See my offer" : "See my part",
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
  en: { role: "a role", cash: "a payment", knowledge: "know-how", connections: "connections", other: "other help", equipment: "equipment", land: "land", materials: "materials" },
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
          ...receiptLines(d.parts, d.currency, "es"),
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
        body: [`Su oferta para ${t} quedó preseleccionada.${which}`, ...(d.reason?.trim() ? [`El motivo del custodio: ${d.reason.trim()}`] : []), "Cuando la preselección llegue a lo que la aldea necesita, le escribiremos de nuevo para pedirle que confirme."],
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
          `Su oferta para ${t} fue aceptada.${d.lotLabel ? ` Su lote: ${d.lotLabel}.` : ""}`,
          ...(d.parts.length > 0 ? [`Su oferta:\n${d.parts.map((p) => `- ${partLine(p, d.currency, "es")}`).join("\n")}`] : []),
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
        body: [
          `Un custodio cambió un valor en su oferta para ${t}.${d.change ? `\n- ${changeLine(d.change, d.currency, "es")}` : ""}`,
          "Lea su oferta de nuevo antes de confirmar, por favor. Su página de estado muestra cada valor tal como está ahora:",
        ],
        action: "Ver mi oferta",
      };
    case "confirmed":
      return {
        subject: `Su oferta está confirmada: ${t}`,
        body: [
          `Gracias por confirmar. Esta carta es su constancia de lo que acordó en ${t}.${d.place === "lot" && d.lotLabel ? ` Su lote: ${d.lotLabel}.` : d.place === "seat" ? ` Su lugar: un lugar en ${t}.` : ""}`,
          ...(d.parts.length > 0 ? [`Lo que usted aporta:\n${d.parts.map((p) => `- ${partLine(p, d.currency, "es")}`).join("\n")}`] : []),
          ...(d.plan.length > 0 ? [`Las primeras fechas de su plan de entregas:\n${d.plan.map((l) => `- ${planLine(l, "es")}`).join("\n")}`] : []),
          ...(d.agreement
            ? [`El acuerdo de cofundadores que aceptó, versión ${d.agreement.version}${d.agreement.title.trim() ? `, «${d.agreement.title.trim()}»` : ""}:`, ...agreementParagraphs(d.agreement.body)]
            : ["Su página de estado muestra el acuerdo de cofundadores que aceptó."]),
          "Su página de estado muestra su oferta y su plan de entregas:",
        ],
        action: "Ver mi oferta",
      };
    case "left":
      return {
        subject: d.named === null ? `Su salida quedó registrada: ${t}` : `Terminó una oferta que le nombra: ${t}`,
        body: [
          ...(d.named === null
            ? [`Un custodio registró que usted deja ${t}. Su último día: ${dayEs(d.lastDay)}.`, `El motivo del custodio: ${d.reason.trim()}`]
            : [`Un custodio registró que terminó la oferta que le nombra en ${t}. Su último día: ${dayEs(d.lastDay)}. Esta carta trata de su propia parte.`]),
          ...leftLines(d, "es"),
          "Todo lo que entregó antes conserva lo que ganó. Lo que aún estaba por venir ha terminado.",
          d.named === null ? "Su página de estado muestra su oferta como está ahora:" : "La página de la campaña muestra su parte como está ahora:",
        ],
        action: d.named === null ? "Ver mi oferta" : "Ver mi parte",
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

/**
 * W21: the part whose value moved and its figures, "Your small tractor: $18,000 to $15,000". ENGINE's null is a part
 * with no figure: from none to one is "valued at", from one to none waits for a steward. With no `fromMinor` from the
 * act, the part's figure now.
 */
function changeLine(c: { part: LetterPart; fromMinor?: number | null; toMinor: number | null }, currency: string, lang: MailLanguage): string {
  const es = lang === "es";
  const money = (m: number) => letterMoney(m, currency, lang);
  const who = partYour(c.part, lang);
  const unvalued = es ? "a la espera de que un custodio lo valore" : "waiting for a steward to value it";
  if (c.fromMinor === undefined) return `${who}: ${es ? "ahora" : "now"} ${c.toMinor === null ? unvalued : money(c.toMinor)}`;
  if (c.fromMinor === null) return c.toMinor === null ? `${who}: ${unvalued}` : `${who}: ${es ? "valorado en" : "valued at"} ${money(c.toMinor)}`;
  if (c.toMinor === null) return `${who}: ${money(c.fromMinor)}, ${es ? "ahora" : "now"} ${unvalued}`;
  // K41 (b): a move inside one whole unit shows both figures with their cents, never "€7,999 to €7,999".
  const fig = c.fromMinor !== c.toMinor && sameWholeUnit(c.fromMinor, c.toMinor, currency) ? (m: number) => letterMoneyExact(m, currency, lang) : money;
  return `${who}: ${fig(c.fromMinor)} ${es ? "a" : "to"} ${fig(c.toMinor)}`;
}

/**
 * K63 and K65: what a leaving came to, one sentence each: what was counted of each role period still running on the last day,
 * what was not done or has no arrival recorded, and each recorded payment or thing that goes on. Every line names its role
 * or its thing, and whose it is when that is somebody else on the offer. A period with no day worked in it says nothing, and
 * nothing here names a token or a sale: a figure is what the part counts for.
 */
function leftLines(d: Extract<LetterDetails, { event: "left" }>, lang: MailLanguage): string[] {
  const es = lang === "es";
  const day = (iso: string) => villageDay(iso, lang);
  const money = (minor: number) => letterMoney(minor, d.currency, lang);
  const about = (p: Pick<LeftLine, "name" | "whose">) => [p.name, p.whose].filter(Boolean).join(", ");
  const role = (p: Pick<LeftLine, "name" | "whose">) => (about(p) ? ` (${about(p)})` : "");
  const its = (p: Pick<LeftLine, "whose">) => (es ? (p.whose ? "El período del rol" : "El período de su rol") : p.whose ? "The role period" : "Your role period");
  const thing = (p: LeftLine) => {
    const what = p.kind === "cash" ? (es ? `pago de ${money(p.valueMinor)}` : `payment of ${money(p.valueMinor)}`) : addOnName({ kind: p.kind, unit: p.name }, lang);
    if (es) return p.whose ? `Lo de ${p.whose} (${what})` : p.kind === "cash" ? `Su ${what}` : `Su aporte (${what})`;
    return p.whose ? `From ${p.whose}: ${what}` : `Your ${what}`;
  };
  return [
    ...d.running.flatMap((p) => {
      const start = day(p.startOn);
      if (p.paused) return [es ? `${its(p)}${role(p)} que empezó el ${start} estaba en pausa, así que no se cuenta ningún día de él.` : `${its(p)}${role(p)} that began on ${start} was paused, so no days in it are counted.`];
      if (p.daysWorked <= 0) return [];
      if (d.rule === "lost") return [es ? `${its(p)}${role(p)} que empezó el ${start} quedó sin terminar, y esta campaña no cuenta un período sin terminar.` : `${its(p)}${role(p)} that began on ${start} was left unfinished, and this campaign does not count an unfinished period.`];
      return [es ? `${its(p)}${role(p)} que empezó el ${start}: ${p.daysWorked} de sus ${p.daysInPeriod} días se trabajaron. Esa parte se cuenta: ${money(p.countedMinor)}.` : `${its(p)}${role(p)} that began on ${start}: ${p.daysWorked} of its ${p.daysInPeriod} days were worked. That part is counted: ${money(p.countedMinor)}.`];
    }),
    ...d.notDone.map((p) =>
      p.kind === "role"
        ? es ? `${its(p)}${role(p)} con fecha ${day(p.dueOn)} quedó registrado como no hecho.` : `${its(p)}${role(p)} due ${day(p.dueOn)} was recorded as not done.`
        : es ? `${thing(p)}, con fecha ${day(p.dueOn)}: sin llegada registrada.` : `${thing(p)}, due ${day(p.dueOn)}: no arrival recorded.`,
    ),
    ...d.payments.map((p) =>
      p.whose
        ? es ? `${thing(p)}: ya está registrado y sigue su curso.` : `${thing(p)}. Already recorded, and it goes on.`
        : es ? `${thing(p)}: ya está registrado y sigue su curso. Es posible que aún necesite su sí, en la página enlazada abajo.` : `${thing(p)}: already recorded, and it goes on. It may still need your yes, on the page linked below.`,
    ),
  ];
}

/** W25: one part's line of the delivery plan: its first day, how many, its last; or that its dates wait on its value. */
function planLine(l: PlanLine, lang: MailLanguage): string {
  const es = lang === "es";
  const name = partShort(l.part, lang);
  if (l.firstOn === null) return es ? `${name}: sus fechas llegan cuando un custodio acuerde su valor` : `${name}: its dates come once a steward agrees its value`;
  const first = villageDay(l.firstOn, lang);
  if (l.count <= 1 || l.lastOn === null || l.lastOn === l.firstOn) return es ? `${name}: el ${first}` : `${name}: on ${first}`;
  const last = villageDay(l.lastOn, lang);
  return es ? `${name}: la primera el ${first}, ${l.count} en total, la última el ${last}` : `${name}: the first on ${first}, ${l.count} in all, the last on ${last}`;
}

/** The agreement's own words, paragraph by paragraph as the village wrote them (blank lines apart), none left empty. */
function agreementParagraphs(body: string): string[] {
  return String(body ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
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
  if (d.event === "left" && d.named !== null) return ID.test(d.named) ? d.named : crypto.createHash("sha256").update(d.named).digest("hex").slice(0, 32);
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
  const paras = [...testLine(i, lang), greeting(i.to.name, lang), ...w.body, i.link, foot];
  const text = paras.join("\n\n");
  return {
    idempotencyKey: key,
    kind: "essential",
    origin: `crowdpool.${d.event}`,
    to: { email: i.to.email, ...(i.to.name ? { name: i.to.name } : {}), ...(i.to.userId ? { userId: i.to.userId } : {}) },
    subject: testSubject(i, lang) + w.subject,
    html: framedLetter(i, text, /^https?:\/\//.test(i.link) ? { href: i.link, label: w.action } : null),
    text,
  };
}

/**
 * What every letter the listener sends says about its campaign: its title, the village's disclaimer and investor
 * route, and (K46 b) whether the campaign is marked TEST.
 */
export function campaignLetterBase(c: CampaignRecord, v: { villageName: string; timeZone: string }): Pick<CrowdpoolLetterInput, "villageName" | "campaignTitle" | "timeZone" | "disclaimer" | "test"> {
  return { villageName: v.villageName, campaignTitle: c.title, timeZone: v.timeZone, disclaimer: { text: c.disclaimer, investorUrl: c.investorUrl }, test: campaignIsTest(c) };
}

/** K46 (b): the start of a TEST campaign's subject in this language, else nothing. */
const testSubject = (i: Pick<CrowdpoolLetterInput, "test">, lang: MailLanguage): string => (i.test === true ? TEST_SUBJECT[lang] : "");

/** K46 (b): the one line a TEST campaign's letter opens with in this language, else none. */
const testLine = (i: Pick<CrowdpoolLetterInput, "test">, lang: MailLanguage): string[] => (i.test === true ? [TEST_LINE[lang]] : []);

/**
 * One letter in both languages, the first named first, for a person whose language nobody knows: each language's
 * greeting and paragraphs, the link once, then the disclaimer (the village's own words once when they are the same).
 * The key is the one-language letter's: a person is never sent the same letter twice because of its language.
 */
function bothLanguagesLetter(i: CrowdpoolLetterInput, key: string, order: [MailLanguage, MailLanguage]): OutgoingEmail {
  const [a, b] = order.map((l) => ({ l, w: LETTER_WORDS[l].letter(i) }));
  const feet = Array.from(new Set([disclaimerFoot(i.disclaimer, a.l), disclaimerFoot(i.disclaimer, b.l)]));
  const paras = [...testLine(i, a.l), greeting(i.to.name, a.l), ...a.w.body, "* * *", ...testLine(i, b.l), greeting(i.to.name, b.l), ...b.w.body, i.link, ...feet];
  const text = paras.join("\n\n");
  return {
    idempotencyKey: key,
    kind: "essential",
    origin: `crowdpool.${i.details.event}`,
    to: { email: i.to.email, ...(i.to.name ? { name: i.to.name } : {}), ...(i.to.userId ? { userId: i.to.userId } : {}) },
    subject: `${testSubject(i, a.l)}${a.w.subject} / ${testSubject(i, b.l)}${b.w.subject}`,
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
  /** K63: a steward recorded that a confirmed co-founder is leaving. */
  | { kind: "offer-left"; campaignId: string; offerId: string }
  | { kind: "offers-accepted"; campaignId: string; offerIds: string[] }
  | { kind: "place-offered"; campaignId: string; offerId: string }
  | { kind: "holder-confirm-requested"; campaignId: string; offerId: string; holderRef: string; email: string; name: string | null; token: string }
  /** A steward accepted or declined an add-on (ENGINE's act): the person hears of it, in every state. */
  | { kind: "add-on-answered"; campaignId: string; offerId: string; partId: string; answer: "accepted" | "declined" }
  /**
   * K35 (a): a steward changed a value in an offer its person has not yet confirmed (ENGINE's act at f04d6221). W21: the
   * counted figure before and after (`fromMinor`, `toMinor`, campaign minor units, null for none) once ENGINE sends them.
   */
  | {
      kind: "offer-value-changed";
      campaignId: string;
      offerId: string;
      partId?: string;
      state?: OfferState;
      valueVersion?: string;
      /** ENGINE 9688a207 (W21): the part as letters name it, and the figure before and after in `currency`'s minor units. */
      part?: { kind: string; unit: string | null; roleId: string | null };
      /** K39 (b): the move's own id, unique per move (ENGINE), which keys the letter. */
      actId?: string;
      fromMinor?: number | null;
      toMinor?: number | null;
      currency?: string;
    }
  /** W25: the person confirmed (ENGINE's act on the confirm). */
  | { kind: "offer-confirmed"; campaignId: string; offerId: string }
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

/**
 * W25: the delivery plan's lines for the letter, one per counted part, from the same schedule FLOW writes the rows by
 * (`deliverySchedule`, from the day the offer was confirmed), so the letter never waits on the rows being written. A
 * part whose value is not agreed yet has no dates; a part with no years has no line. Pure.
 */
export function deliveryPlanLines(
  offerId: string,
  parts: readonly OfferPart[],
  settings: CampaignSettings,
  table: ValueTable,
  confirmedOn: string,
  roleName: (roleId: string) => string | null,
): PlanLine[] {
  const counted = parts.filter(partCounts);
  const { rows, unscheduled } = deliverySchedule(offerId, counted, settings, table, confirmedOn);
  const out: PlanLine[] = [];
  for (const p of counted) {
    const days = rows.filter((r) => r.partId === p.id).map((r) => r.dueOn).sort();
    const part = letterPartOf(p, settings, table, roleName);
    if (days.length > 0) out.push({ part, firstOn: days[0] as string, lastOn: days[days.length - 1] as string, count: days.length });
    else if (unscheduled.some((u) => u.partId === p.id && (u.reason === "AWAITING_VALUATION" || u.reason === "UNPRICED"))) out.push({ part, firstOn: null, lastOn: null, count: 0 });
  }
  return out;
}

/** A whole, non-negative figure from an act, null for none, undefined when the act did not say. */
function actFigure(v: unknown): number | null | undefined {
  if (v === null) return null;
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : undefined;
}

/**
 * K39 (b), ADV round 6: the mark a value letter is keyed by. The move's own act id when ENGINE's act carries one, so a
 * figure that moves back to one the offer stood at before (€8,000 to €6,000 to €8,000) is still told: its value version
 * is an earlier letter's, and the post office would drop it as a duplicate. An act with no id falls back to the version.
 */
export function valueLetterMark(actId: unknown, valueVersion: string): string {
  return typeof actId === "string" && actId.trim() !== "" ? valueChangeMark(actId) : valueChangeMark(valueVersion);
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
async function makerOf(pool: Pool, rec: Pick<OfferRecord, "userId" | "emailKey">): Promise<{ email: string; name: string | null; userId: string | null } | null> {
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
  const base = (c: CampaignRecord) => campaignLetterBase(c, { villageName: deps.villageName(), timeZone: deps.timeZone() });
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
  /** Each role part's card name, for the letters that name the parts. */
  const roleNamer = async (parts: readonly OfferPart[]): Promise<(roleId: string) => string | null> => {
    const names = await roleNamesOf(deps.pool, parts.flatMap((p) => (p.kind === "role" ? [p.roleId] : [])));
    return (id) => names.get(id) ?? null;
  };
  /** The lot the offer holds, by the village's own name for it. */
  const lotOf = (rec: OfferRecord, c: CampaignRecord): string | null => {
    const place = rec.offer.place;
    const lotId = place.kind === "lot" ? place.assignedLotId : null;
    return lotId ? (c.settings.lots.find((l) => l.id === lotId)?.label ?? null) : null;
  };
  /**
   * W21: the part as ENGINE's act names it (`part: { kind, unit, roleId }`), for a part the offer read here no longer
   * holds: its unit word, or its role card's name. Null when the act names none.
   */
  const actPart = async (p: unknown, toMinor: number | null | undefined): Promise<LetterPart | null> => {
    if (!p || typeof p !== "object") return null;
    const { kind, unit, roleId } = p as { kind?: unknown; unit?: unknown; roleId?: unknown };
    if (typeof kind !== "string" || kind === "") return null;
    const named = kind === "role" && typeof roleId === "string" && roleId !== "" ? ((await roleNamesOf(deps.pool, [roleId])).get(roleId) ?? null) : typeof unit === "string" && unit.trim() !== "" ? unit.trim() : null;
    return { kind, name: named, valueMinor: toMinor ?? null };
  };
  /** The co-founder agreement the person accepted (its id and hash on the offer), or null when it cannot be read as accepted. */
  const agreementAccepted = async (rec: OfferRecord): Promise<{ version: number; title: string; body: string } | null> => {
    if (!rec.agreementTextId) return null;
    const ag = await agreementById(deps.pool, rec.agreementTextId);
    if (!ag || ag.campaignId !== rec.offer.campaignId || (rec.agreementTextHash !== null && ag.contentHash !== rec.agreementTextHash)) return null;
    return { version: ag.version, title: ag.title, body: ag.body };
  };

  return async (e) => {
    if (e.kind === "offer-submitted" && typeof e.offerId === "string" && typeof e.statusToken === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || a.rec.offer.state !== "submitted") return;
      const editableUntil = a.c.settings.extendedTo ?? a.c.settings.closesOn;
      // The offer as it was sent, so the receipt is a record of it: each part by its name and terms.
      const parts = letterPartsOf(a.rec.offer.parts, a.c.settings, a.c.table, await roleNamer(a.rec.offer.parts));
      await sendCrowdpoolLetter(mail, { ...base(a.c), scope: e.offerId, details: { event: "receipt", editableUntil, parts, currency: a.c.settings.currency }, to: a.to, link: `${root()}/crowdpool/status/${encodeURIComponent(e.statusToken)}` });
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
        await sendCrowdpoolLetter(mail, { ...base(c), scope: rec.offer.id, details: { event: "shortlisted", lotLabel, preferenceRank: rank > 0 ? rank : null, reason: rec.stateReason }, to, link: offerLink(rec.offer.id) });
      } else if (e.to === "waitlisted" && rec.stateReason) {
        await sendCrowdpoolLetter(mail, { ...base(c), scope: rec.offer.id, details: { event: "waitlisted", position: rec.waitlistPosition, reason: rec.stateReason }, to, link: offerLink(rec.offer.id) });
      } else if (e.to === "declined" && rec.stateReason) {
        await sendCrowdpoolLetter(mail, { ...base(c), scope: rec.offer.id, details: { event: "declined", reason: rec.stateReason, alternative: rec.stateAlternative ?? "" }, to, link: offerLink(rec.offer.id) });
      }
      return;
    }
    // K63: what the leaving came to is read where the press kept it, never from the act, and only while the offer stands left.
    // K65 point 7, K66 point 7: the maker first, then each person named on it with a role or anything else in it, with their own parts and nobody else's.
    if (e.kind === "offer-left" && typeof e.offerId === "string") {
      const [rec, c] = [await offerById(deps.pool, e.offerId), await campaignById(deps.pool, e.campaignId)];
      const whole = c ? leftOf(c, e.offerId) : null;
      if (!rec || !c || !whole || rec.offer.campaignId !== c.id || rec.offer.state !== "withdrawn") return;
      const roleName = await roleNamer(rec.offer.parts);
      for (const reader of leavingReaders(rec, [...whole.running, ...whole.notDone, ...whole.payments])) {
        const to = await makerOf(deps.pool, reader);
        if (!to) continue;
        const mine = reader.partIds === null ? null : new Set(reader.partIds);
        const left = leftFor(whole, mine);
        /** The part's name, and its person's when the reader is the maker and it is somebody else's. */
        const named = (partId: string): Pick<LeftLine, "name" | "whose"> => {
          const p = rec.offer.parts.find((x) => x.id === partId);
          const h = mine === null && p?.holderRef && p.holderRef !== "self" ? rec.holders.find((x) => x.ref === p.holderRef) : undefined;
          return {
            name: !p || p.kind === "cash" ? null : p.kind === "role" ? roleName(p.roleId) : p.unit.trim() || null,
            whose: h && !(h.userId !== null && h.userId === rec.userId) ? h.name?.trim() || h.ref : null,
          };
        };
        const lines = (items: readonly LeavingItem[]): LeftLine[] => items.map((i) => ({ kind: i.kind, dueOn: i.dueOn, valueMinor: i.valueMinor, ...named(i.partId) }));
        await sendCrowdpoolLetter(mail, {
          ...base(c),
          scope: e.offerId,
          details: {
            event: "left", named: mine === null ? null : reader.ref, lastDay: left.lastDay, reason: rec.stateReason ?? "", rule: left.rule,
            running: left.running.map((p) => ({ ...p, ...named(p.partId) })), notDone: lines(left.notDone), payments: lines(left.payments), currency: c.settings.currency,
          },
          to,
          link: mine === null ? offerLink(e.offerId) : `${root()}/crowdpool/${encodeURIComponent(c.slug)}`,
        });
      }
      return;
    }
    if (e.kind === "offers-accepted" && Array.isArray(e.offerIds)) {
      for (const id of e.offerIds as string[]) {
        const a = await about(id, e.campaignId);
        if (!a || a.rec.offer.state !== "accepted") continue;
        // W22: the lot it holds and the offer itself, beside the deadline.
        const parts = letterPartsOf(a.rec.offer.parts, a.c.settings, a.c.table, await roleNamer(a.rec.offer.parts));
        await sendCrowdpoolLetter(mail, { ...base(a.c), scope: id, details: { event: "accepted", confirmBy: windowEnd(a.rec, a.c), lotLabel: lotOf(a.rec, a.c), parts, currency: a.c.settings.currency }, to: a.to, link: offerLink(id) });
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
    // K35 (a): a steward changed a value before the person's yes. The person hears once per move: the act's id (K39 b),
    // else its value version, else the same function over the offer read here; and only while the offer still waits on
    // their yes. W21: the
    // letter names the part and its figures, from and to (ENGINE's `fromMinor`, `toMinor`); a figure that did not move
    // (an agreement at what the person stated) sends nothing. An act with no figures names the part as it stands now.
    if (e.kind === "offer-value-changed" && typeof e.offerId === "string") {
      const from = actFigure(e.fromMinor);
      const to = actFigure(e.toMinor);
      if (from !== undefined && to !== undefined && from === to) return;
      const a = await about(e.offerId, e.campaignId);
      if (!a || !BEFORE_THE_YES.has(a.rec.offer.state)) return;
      const version = typeof e.valueVersion === "string" && e.valueVersion.trim() !== "" ? e.valueVersion : offerValueVersion(a.rec.offer, a.c.settings, a.c.table);
      const moved = typeof e.partId === "string" ? a.rec.offer.parts.find((p) => p.id === e.partId) : undefined;
      const part = moved ? letterPartOf(moved, a.c.settings, a.c.table, await roleNamer([moved])) : await actPart(e.part, to);
      const change = part ? { part, ...(from !== undefined ? { fromMinor: from } : {}), toMinor: to !== undefined ? to : part.valueMinor } : null;
      const currency = typeof e.currency === "string" && /^[A-Z]{3}$/.test(e.currency) ? e.currency : a.c.settings.currency;
      await sendCrowdpoolLetter(mail, { ...base(a.c), scope: e.offerId, details: { event: "value-changed", mark: valueLetterMark(e.actId, version), change, currency }, to: a.to, link: offerLink(e.offerId) });
      return;
    }
    // W25: the person confirmed. Their record: the lot, what they bring, the delivery plan's first dates, and the
    // agreement they accepted. Only while the offer stands confirmed (or delivering); one letter per offer.
    if (e.kind === "offer-confirmed" && typeof e.offerId === "string") {
      const a = await about(e.offerId, e.campaignId);
      if (!a || (a.rec.offer.state !== "confirmed" && a.rec.offer.state !== "delivering") || !a.rec.confirmedAt) return;
      const roleName = await roleNamer(a.rec.offer.parts);
      const confirmedOn = civilDateKey(new Date(a.rec.confirmedAt), deps.timeZone());
      await sendCrowdpoolLetter(mail, {
        ...base(a.c),
        scope: e.offerId,
        details: {
          event: "confirmed",
          place: a.rec.offer.place.kind,
          lotLabel: lotOf(a.rec, a.c),
          parts: letterPartsOf(a.rec.offer.parts, a.c.settings, a.c.table, roleName),
          currency: a.c.settings.currency,
          plan: deliveryPlanLines(a.rec.offer.id, a.rec.offer.parts, a.c.settings, a.c.table, confirmedOn, roleName),
          agreement: await agreementAccepted(a.rec),
        },
        to: a.to,
        link: offerLink(e.offerId),
      });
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
