/**
 * THE SMALL PRINT ON MAIL AN AGENT SENDS (shared/agentMailSmallPrint.ts).
 *
 * A connector call that makes one of the sends full access opens (`FULL_ACCESS_EMAIL_SENDS`) runs inside a mark held
 * for that request (`agentSendMark`, mounted in server/index.ts ahead of the routes). Every email `post()` records
 * inside the mark carries the small print at its foot (`withAgentSmallPrint`, the one mail door,
 * server/lib/comms/postOffice.ts), in English and, where the compiled catalog has it, in Spanish.
 *
 * A letter an agent SCHEDULES keeps its holder's name on the letter (`comms_letters.agent_holder`), and the job that
 * posts it later posts inside the same mark (`withAgentMark`). A retry re-queues the stored email exactly as it was first
 * written, so an agent's carries the line it was stored with and a person's never gains one.
 *
 * THE LANGUAGE (the coordinator, 30 Nov 2026): the recipient's own, when the village knows it (their saved language, or
 * the address book's); otherwise English with the Spanish beneath.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import type { OutgoingEmail } from "../../../shared/comms/contracts";
import { AGENT_MAIL_SMALL_PRINT, smallPrintName } from "../../../shared/agentMailSmallPrint";
import { fullAccessEmailSend } from "../../../shared/agentFullAccess";
import { FOOT_SLOT } from "../../../shared/comms/houseMail";
import { cameThroughAnAgent } from "../adminUncapped";
import { messageSay, speakerFor } from "../catalogSpeech";
import { escapeHtml } from "./mailer";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { emailKeyOf } from "../../../shared/comms/address";
import { mailLanguage, savedLanguage, type MailLanguage } from "../../../shared/mailLanguage";
import { contactByEmailKey } from "../../repos/commsContacts";

const mark = new AsyncLocalStorage<{ holder: string }>();

/** Middleware: a connector call making one of the named sends runs inside the mark, with its holder's first name. */
export function agentSendMark(deps: { authedUser(req: any): Promise<any | null> }) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (req.method !== "POST" || !cameThroughAnAgent(req) || !fullAccessEmailSend("POST", req.path)) return next();
    let holder = smallPrintName(null);
    try {
      holder = smallPrintName((await deps.authedUser(req))?.name);
    } catch {
      // The line still goes, naming nobody.
    }
    mark.run({ holder }, () => next());
  };
}

/** The holder whose agent is sending in this request, or null outside the mark. */
export const agentHolderNow = (): string | null => mark.getStore()?.holder ?? null;

/** Run `fn` inside the mark for this holder: the job posting a letter an agent scheduled. */
export function withAgentMark<T>(holder: string, fn: () => Promise<T>): Promise<T> {
  return mark.run({ holder }, fn);
}

/**
 * The small print's lines for this holder: in the recipient's language when the village knows it (`known`), otherwise
 * English with the Spanish beneath, where the compiled catalog has it.
 */
export function smallPrintLines(holder: string, dirs?: string[], known: MailLanguage | null = null): string[] {
  const english = AGENT_MAIL_SMALL_PRINT.message.replace("{name}", holder);
  if (known === "en") return [english];
  const es = speakerFor("es", dirs);
  let spanish: string | null = null;
  try {
    spanish = es ? messageSay(es)(AGENT_MAIL_SMALL_PRINT, { name: holder }) : null;
  } catch {
    spanish = null;
  }
  if (!spanish || spanish === english) return [english];
  return known === "es" ? [spanish] : [english, spanish];
}

/**
 * The language the village KNOWS for this recipient: their saved language as a member, then the address book's. Null
 * when it knows neither (the village's default and plain English are guesses, not knowledge), or cannot read them.
 */
export async function knownLanguageOf(pool: Pool, to: OutgoingEmail["to"]): Promise<MailLanguage | null> {
  try {
    let member: string | null = null;
    if (to?.userId) {
      const [rows] = await pool.query<RowDataPacket[]>("SELECT `prefs` FROM `users` WHERE `id` = ? LIMIT 1", [to.userId]); // module-review-ok: one member's saved language, read only
      const raw = rows[0]?.prefs;
      member = savedLanguage({ prefs: typeof raw === "string" ? JSON.parse(raw) : raw });
    }
    const contact = member ? null : ((await contactByEmailKey(pool, emailKeyOf(String(to?.email ?? ""))))?.locale ?? null);
    const found = mailLanguage({ member, contact });
    return found.source === "member" || found.source === "contact" ? found.language : null;
  } catch {
    return null;
  }
}

/** The email as `post()` records it: with the small print in the recipient's known language, inside the mark. */
export async function markedEmail(getPool: () => Pool, email: OutgoingEmail): Promise<OutgoingEmail> {
  const held = mark.getStore();
  if (!held) return email;
  let known: MailLanguage | null = null;
  try {
    known = await knownLanguageOf(getPool(), email.to);
  } catch {
    known = null;
  }
  return withAgentSmallPrint(email, held, undefined, known);
}

/** The email, with the small print at its foot when it is posted inside the mark; unchanged otherwise. */
export function withAgentSmallPrint(email: OutgoingEmail, held: { holder: string } | undefined = mark.getStore(), dirs?: string[], known: MailLanguage | null = null): OutgoingEmail {
  if (!held) return email;
  const lines = smallPrintLines(held.holder, dirs, known);
  const block = `<p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#6b7280">${lines.map(escapeHtml).join("<br>")}</p>`;
  // The village's own look keeps a place for it in its footer, in a colour that reads there (shared/comms/houseMail.ts).
  const slot = FOOT_SLOT.exec(email.html);
  const html = slot
    ? email.html.replace(slot[0], () => block.replace("color:#6b7280", `color:${slot[1]}`))
    : /<\/body>/i.test(email.html) ? email.html.replace(/<\/body>/i, `${block}</body>`) : `${email.html}${block}`;
  const text = email.text ? `${email.text}\n\n${lines.join("\n")}` : email.text;
  return { ...email, html, text };
}
