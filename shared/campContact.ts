/**
 * WAYS TO REACH THE HOSTS from the camp's page: a button that opens WhatsApp and one that opens the guest's own mail (the
 * lead, 31 Dec 2026). Each has a field of its own in Camp settings, and an empty field is no button.
 */
import { cleanAddress, type CampWords } from "./camp";

/** What the guests' page draws its buttons with. */
export interface CampReach {
  /** The number as the hosts wrote it, or empty. */
  whatsapp: string;
  emails: string[];
  /** A number to ring that stands in the hosts' own line, when it says nothing of WhatsApp. */
  call: string;
}

/** The marks a phone puts around a number or an address when it is copied. Nobody sees them, so they are no part of either. */
const MARKS = /[\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/**
 * The first phone number in the hosts' own words, as they wrote it: its country in front, then groups of digits. It ends
 * where the number does, so hours written after it ("8 to 5", "08:00", "10am", "(24 h)", a new line) never join it and send a guest's
 * words to somebody else. Empty when there is none, or when what is there is too short or too long to be one number.
 * Whoever draws a button with it shows it, so a host sees at once if it is wrong.
 */
export function phoneIn(words: string): string {
  const found = /\+\d{1,3}[ \u00a0-]?(?:\(\d{1,4}\)[ \u00a0-]?)?\d+(?:[ \u00a0.-]\d{2,}(?![\d:a-z]))*(?!\d)/i.exec(words.replace(MARKS, "").replace(/[ \u00a0]?\(0\)[ \u00a0]?/g, " "))?.[0] ?? "";
  const digits = found.replace(/\D/g, "").length;
  return digits >= 8 && digits <= 15 ? found : "";
}

/** The email addresses in the hosts' own words, in the order they wrote them, each once. What only looks like one is left out, and so is a web link: a map or a profile may hold an "@". */
export function emailsIn(words: string): string[] {
  const found = words.replace(MARKS, "").replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ").split(/[\s<>",;:()[\]\\]+/).map((w) => cleanAddress(w.replace(/^[.'\u2018\u201c]+|[.!?'\u2019\u201d]+$/g, "")));
  return found.filter((a, i) => a && !a.includes("/") && found.indexOf(a) === i);
}

const namesWhatsapp = (words: string): boolean => /whatsapp/i.test(words);

/** The two fields for a camp from before it had them, read out of the hosts' one line, so its buttons stay until a host changes them. */
export const contactFields = (contact: string): Pick<CampWords, "whatsapp" | "email"> => ({ whatsapp: namesWhatsapp(contact) ? phoneIn(contact) : "", email: emailsIn(contact).join(", ") });

export const reachOf = (w: Pick<CampWords, "contact" | "whatsapp" | "email">): CampReach => ({ whatsapp: phoneIn(w.whatsapp), emails: emailsIn(w.email), call: namesWhatsapp(w.contact) ? "" : phoneIn(w.contact) });

/** What is wrong with a field as it was typed: anything but one number with its country in front, or an address that is none. */
export function contactProblem(words: unknown): "whatsapp" | "email" | null {
  const w = (words && typeof words === "object" ? words : {}) as Record<string, unknown>;
  const typed = (k: string): string => (typeof w[k] === "string" ? (w[k] as string).trim() : "");
  // The number is the whole field: hours or a second number after it would send a guest's words to somebody else.
  const number = typed("whatsapp").replace(MARKS, "").replace(/\s*\(0\)\s*/g, " ").replace(/\s+/g, " ").trim();
  if (number && phoneIn(number) !== number) return "whatsapp";
  if (typed("email").split(/[\s,;]+/).some((x) => x && (!cleanAddress(x) || !emailsIn(x).length))) return "email";
  return null;
}

/**
 * What a save of the camp's words says about its two buttons. Where guests write is a person's to say, so an agent's two
 * fields are left out, and a line an agent brings in fills neither. A person's save that changes the line alone takes along a button that was read out of the old line, and
 * fills the first line's buttons from it. A field a host emptied stays empty.
 */
export function withButtons(before: Pick<CampWords, "contact" | "whatsapp" | "email">, patch: unknown, byAgent = false): Record<string, unknown> {
  const p = { ...((patch && typeof patch === "object" ? patch : {}) as Record<string, unknown>) };
  if (byAgent) {
    delete p.whatsapp;
    delete p.email;
    return p;
  }
  if (typeof p.contact !== "string" || "whatsapp" in p || "email" in p) return p;
  const [was, is] = [contactFields(before.contact), contactFields(p.contact)];
  for (const k of ["whatsapp", "email"] as const) if (is[k] && before[k] === was[k] && (before[k] || !before.contact)) p[k] = is[k];
  return p;
}
