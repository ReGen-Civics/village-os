/**
 * THE SMALL PRINT ON MAIL AN AGENT SENDS (shared/agentMailSmallPrint.ts).
 *
 * A connector call that makes one of the sends full access opens (`FULL_ACCESS_EMAIL_SENDS`) runs inside a mark held
 * for that request (`agentSendMark`, mounted in server/index.ts ahead of the routes). Every email `post()` records
 * inside the mark carries the small print at its foot (`withAgentSmallPrint`, the one mail door,
 * server/lib/comms/postOffice.ts), in English and, where the compiled catalog has it, in Spanish.
 *
 * What it cannot reach: a letter an agent SCHEDULED is posted later by the post office's job, outside the request, so
 * it goes without the line; and a retry re-sends a stored email exactly as it was first written.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import type { OutgoingEmail } from "../../../shared/comms/contracts";
import { AGENT_MAIL_SMALL_PRINT, smallPrintName } from "../../../shared/agentMailSmallPrint";
import { fullAccessEmailSend } from "../../../shared/agentFullAccess";
import { cameThroughAnAgent } from "../adminUncapped";
import { messageSay, speakerFor } from "../catalogSpeech";
import { escapeHtml } from "./mailer";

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

/** The small print's lines for this holder: English, then Spanish where the compiled catalog has it. */
export function smallPrintLines(holder: string, dirs?: string[]): string[] {
  const english = AGENT_MAIL_SMALL_PRINT.message.replace("{name}", holder);
  const es = speakerFor("es", dirs);
  if (!es) return [english];
  try {
    const spanish = messageSay(es)(AGENT_MAIL_SMALL_PRINT, { name: holder });
    return spanish && spanish !== english ? [english, spanish] : [english];
  } catch {
    return [english];
  }
}

/** The email, with the small print at its foot when it is posted inside the mark; unchanged otherwise. */
export function withAgentSmallPrint(email: OutgoingEmail, held: { holder: string } | undefined = mark.getStore(), dirs?: string[]): OutgoingEmail {
  if (!held) return email;
  const lines = smallPrintLines(held.holder, dirs);
  const block = `<p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#6b7280">${lines.map(escapeHtml).join("<br>")}</p>`;
  const html = /<\/body>/i.test(email.html) ? email.html.replace(/<\/body>/i, `${block}</body>`) : `${email.html}${block}`;
  const text = email.text ? `${email.text}\n\n${lines.join("\n")}` : email.text;
  return { ...email, html, text };
}
