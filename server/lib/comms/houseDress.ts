/**
 * EVERY OTHER EMAIL, IN THE VILLAGE'S OWN LOOK. `post()` hands each email here
 * before it is written to the ledger (server/lib/comms/postOffice.ts), and one
 * that no frame of the look has drawn yet is set in the house document
 * (shared/comms/houseMail.ts): the notices and digests, sign-in codes, account
 * letters, housing, invoices, the form receipts and the alerts to the team.
 *
 * WHY AT THE DOOR. Those are written by about twenty senders, each with a few
 * lines of HTML of its own. Changing every sender would work until the next
 * one is written; every email passes here (scripts/check-one-mail-door.mjs).
 *
 * WHAT IT DOES. It takes the words out of the sender's shell (a card with a
 * coloured band, or nothing at all), restyles each paragraph, list, table and
 * link, and turns a sender's button into the village's. It changes styles and
 * the shell only: every word, link and address is the sender's. It reads the
 * platform's own HTML, in which anything a person typed is already escaped.
 *
 * IT NEVER COSTS AN EMAIL. No look, a read that fails, or HTML it cannot place:
 * the email goes exactly as the sender wrote it.
 */
import type { Pool } from "mysql2/promise";
import type { OutgoingEmail } from "../../../shared/comms/contracts";
import { HOUSE_MARK, houseButton, houseChipStyle, houseDocument, houseText, titleOf, type MailLook } from "../../../shared/comms/houseMail";
import type { EmailVillage } from "../../../shared/comms/letterHtml";
import { safeUrl } from "../../../shared/comms/mergeFields";
import { loadEmailVillage } from "./render";

/** The senders' shell: a card of 520 or 560 pixels, a coloured band, then the words. */
const SHELL = /^\s*<div style="max-width:5\d0px[^"]*">\s*<div style="background:[^"]*">([\s\S]*?)<\/div>\s*<\/div>\s*<div style="padding:[^"]*">([\s\S]*)<\/div>\s*<\/div>\s*$/i;

/** Text of our own HTML, tags off and entities read, on one line. */
function plain(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/td|\/tr)\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const styleOf = (attrs: string): string => /\bstyle="([^"]*)"/i.exec(attrs)?.[1] ?? "";
const withStyle = (attrs: string, style: string): string => `${attrs.replace(/\s*\bstyle="[^"]*"/i, "")} style="${style}"`;
const sizeOf = (style: string): number => Number(/font-size:\s*(\d+)px/i.exec(style)?.[1] ?? 0);

/** A sender's anchor drawn as a button. */
const isButton = (attrs: string): boolean => /display:\s*inline-block/i.test(styleOf(attrs)) && /background(-color)?:/i.test(styleOf(attrs));

function buttonFrom(l: MailLook, attrs: string, label: string): string | null {
  const href = /\bhref="([^"]*)"/i.exec(attrs)?.[1]?.replace(/&amp;/g, "&").replace(/&#39;/g, "'") ?? "";
  const safe = safeUrl(href);
  return safe ? houseButton(l, label, safe) : null;
}

/** The sender's words, each element wearing the look. */
export function restyle(html: string, l: MailLook): string {
  const body = houseText(l);
  const small = `font-family:${l.fontBody};font-size:14px;line-height:22px;color:${l.muted};`;
  // The village's buttons are held aside while everything else is restyled, so nothing is drawn twice.
  const buttons: string[] = [];
  const hold = (button: string): string => `<!--button ${buttons.push(button) - 1}-->`;
  return (
    html
      // A button standing alone in its paragraph or block becomes the village's button.
      .replace(/<(p|div)\b[^>]*>\s*<a\b([^>]*)>([^<]*)<\/a>\s*<\/\1>/gi, (whole, _tag, attrs: string, label: string) => {
        const button = isButton(attrs) ? buttonFrom(l, attrs, label) : null;
        return button ? hold(button) : whole;
      })
      .replace(/<(p|h[1-6]|ul|ol|li|blockquote|table|td|th|a)\b([^>]*)>/gi, (whole, rawTag: string, attrs: string) => {
        const tag = rawTag.toLowerCase();
        const was = styleOf(attrs);
        const size = sizeOf(was);
        const keep = /white-space:\s*pre-wrap/i.test(was) ? "white-space:pre-wrap;" : "";
        switch (tag) {
          case "p":
            // A code to type: large, spaced, on a ground of its own.
            if (size >= 24 && /letter-spacing/i.test(was)) {
              return `<p${withStyle(attrs, `margin:4px 0 22px 0;padding:18px 12px;text-align:center;background-color:${l.ground};border-radius:12px;font-family:${l.fontTitle};font-size:32px;line-height:40px;letter-spacing:6px;font-weight:500;color:${l.ink};`)}>`;
            }
            if (/border-left:/i.test(was)) return `<p${withStyle(attrs, `margin:0 0 18px 0;padding:2px 0 2px 16px;border-left:3px solid ${l.rule};${body}${keep}`)}>`;
            if (size > 0 && size <= 14) return `<p${withStyle(attrs, `margin:18px 0 0 0;${small}${keep}`)}>`;
            return `<p${withStyle(attrs, `margin:0 0 18px 0;${body}${keep}`)}>`;
          case "blockquote":
            return `<blockquote${withStyle(attrs, `margin:0 0 18px 0;padding:2px 0 2px 16px;border-left:3px solid ${l.rule};${body}${keep}`)}>`;
          case "ul":
          case "ol":
            return `<${tag}${withStyle(attrs, `margin:0 0 18px 0;padding:0 0 0 22px;${body}`)}>`;
          case "li":
            return `<li${withStyle(attrs, `margin:0 0 8px 0;${body}`)}>`;
          case "table":
            return `<table${withStyle(attrs, `width:100%;border-collapse:collapse;margin:0 0 22px 0;`)}>`;
          case "td":
          case "th":
            return `<${tag}${withStyle(attrs, `padding:10px 12px 10px 0;vertical-align:top;border-bottom:1px solid ${l.line};font-family:${l.fontBody};font-size:15px;line-height:22px;color:${/font-weight:\s*(600|700|bold)/i.test(was) ? l.link : l.ink};${/font-weight:\s*(600|700|bold)/i.test(was) ? "font-weight:500;" : ""}${keep}`)}>`;
          case "a":
            if (isButton(attrs)) return `<a${withStyle(attrs, houseChipStyle(l))}>`;
            return `<a${withStyle(attrs, `color:${l.link};text-decoration:underline;`)}>`;
          default:
            return `<${tag}${withStyle(attrs, `margin:0 0 14px 0;font-family:${l.fontTitle};font-size:${tag === "h1" || tag === "h2" ? 28 : 20}px;line-height:1.25;font-weight:500;color:${l.title};`)}>`;
        }
      })
      .replace(/<!--button (\d+)-->/g, (_m, n: string) => buttons[Number(n)] ?? "")
  );
}

/** One email's HTML in the house document, or null when it already wears a frame of the look or has no words. */
export function dressInHouse(email: Pick<OutgoingEmail, "subject" | "html">, village: EmailVillage): string | null {
  const l = village.mail;
  const html = String(email.html ?? "");
  if (!l || !html.trim() || html.includes(HOUSE_MARK)) return null;
  const inside = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  const shell = SHELL.exec(inside);
  const words = shell ? shell[2] : inside;
  // Text outside any element would lose its face: a sender that writes none is left alone.
  if (!/<(p|h[1-6]|ul|ol|table|div)\b/i.test(words)) return null;
  // The band's last line is a heading when it says more than the village's name.
  const band = shell ? plain(shell[1]) : "";
  const heading = band && band !== village.name.trim() && !band.toLowerCase().includes(" submission") ? band : null;
  const own = /<h[1-3]\b/i.test(words);
  const code = /<p\b[^>]*letter-spacing/i.test(words);
  return houseDocument({
    look: l,
    village,
    lang: /<html\b[^>]*\blang="([a-zA-Z-]{2,10})"/i.exec(html)?.[1] ?? null,
    subject: email.subject,
    title: own || code ? null : (heading ?? titleOf(email.subject)),
    preheader: plain(words).slice(0, 140),
    inner: restyle(words, l),
  });
}

/** The email as it leaves: in the village's look when it has one, else as given. Never throws. */
export async function dressedEmail(getPool: () => Pool, origin: () => string, email: OutgoingEmail): Promise<OutgoingEmail> {
  try {
    if (!email.html || email.html.includes(HOUSE_MARK)) return email;
    const html = dressInHouse(email, await loadEmailVillage(getPool(), origin()));
    return html ? { ...email, html } : email;
  } catch (err) {
    console.error("[comms] an email could not be set in the village's look, so it goes as it was written", err);
    return email;
  }
}
