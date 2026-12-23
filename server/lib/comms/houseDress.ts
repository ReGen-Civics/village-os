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
 * link, and lays the words out as the look asks: one title, one main button
 * where the sender wrote a bare link, a list of facts as rows, a short line
 * over a list as its label, small print small, and the team's signature on
 * mail to a person (mail to the team itself carries none). Every fact, link
 * and address is the sender's, and the plain-text part is never touched. It
 * reads the platform's own HTML, in which anything a person typed is already
 * escaped.
 *
 * IT NEVER COSTS AN EMAIL. No look, a read that fails, or HTML it cannot place:
 * the email goes exactly as the sender wrote it.
 */
import type { Pool } from "mysql2/promise";
import type { OutgoingEmail } from "../../../shared/comms/contracts";
import { HOUSE_MARK, houseButton, houseChipStyle, houseDocument, houseLabel, houseSignature, houseText, shortenLinks, signsOff, titleOf, type MailLook } from "../../../shared/comms/houseMail";
import type { EmailVillage } from "../../../shared/comms/letterHtml";
import { comeAndPlayWords } from "../../../shared/comms/comeAndPlay";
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
  // Pieces drawn whole are held aside while everything else is restyled, so nothing is drawn twice.
  const buttons: string[] = [];
  const hold = (button: string): string => `<!--button ${buttons.push(button) - 1}-->`;
  let main = Array.from(html.matchAll(/<a\b([^>]*)>/gi)).some((m) => isButton(m[1]));
  let drawn = false;
  const firstButton = (attrs: string, label: string): string | null => {
    const button = main ? null : buttonFrom(l, attrs, label.charAt(0).toUpperCase() + label.slice(1));
    if (button) main = true;
    return button && hold(button);
  };
  const pasted = /<p\b[^>]*>[^<]*:\s*(?:<br\b[^>]*>)?\s*(https?:\/\/[^\s<]+)\s*<\/p>/i.exec(html)?.[1] ?? null;
  return (
    html
      // The first of two languages leaves its link to the second, so its last line has nothing to point at.
      .replace(/:(<\/p>\s*<p\b[^>]*>\s*\*\s?\*\s?\*\s*<\/p>)/g, ".$1")
      // "* * *" between two languages is a line.
      .replace(/<p\b[^>]*>\s*\*\s?\*\s?\*\s*<\/p>/g, () => hold(`<div style="margin:26px 0;height:1px;font-size:0;line-height:0;background-color:${l.line};">&nbsp;</div>`))
      // Three or more "Name: value" lines in a row are rows.
      .replace(/(?:<p\b[^>]*>\s*<strong>[^<]{1,60}:<\/strong>[^<]*<\/p>\s*){3,}/gi, (run) => {
        const rows = Array.from(run.matchAll(/<strong>([^<]*):<\/strong>([^<]*)<\/p>/gi));
        return `<table>${rows.map((r) => `<tr><td style="font-weight:600">${r[1]}</td><td>${r[2].trim()}</td></tr>`).join("")}</table>`;
      })
      // A short line over a list, or over the lines it names, is their label.
      .replace(/<p\b[^>]*>(?:<strong>)?([^<.!?:]{2,48}):(?:<\/strong>)?<\/p>\s*(?=<ul\b)/gi, (_m, words: string) => hold(houseLabel(l, words)))
      .replace(/(<p\b[^>]*>)([^<.!?:]{2,48}):<br>(?!\s*<a\b)/gi, (_m, open: string, words: string) => `${hold(houseLabel(l, words))}${open}`)
      .replace(/<p\b[^>]*><strong>([^<.!?:]{2,48})<\/strong><\/p>/gi, (_m, words: string) => hold(houseLabel(l, words)))
      // The address to paste when the button fails is small print.
      .replace(/<p\b[^>]*>([^<]*:)\s*(?:<br\b[^>]*>)?\s*(https?:\/\/[^\s<]+)\s*<\/p>/gi, (_m, words: string, url: string) => hold(`<p style="margin:14px 0 18px 0;${small}">${words}<br><span style="word-break:break-all;">${url}</span></p>`))
      // A link alone on its line is the thing to do: the button, with what the sender said beside it under it.
      .replace(/<p\b[^>]*>\s*<a\b([^>]*)>([^<]*)<\/a>\s*(?:\(([^<()]*)\)[.]?)?\s*<\/p>/gi, (whole, attrs: string, label: string, aside: string | undefined) => {
        const button = isButton(attrs) ? null : firstButton(attrs, label);
        return button ? `${button}${aside ? `<p style="font-size:13px">${aside.charAt(0).toUpperCase()}${aside.slice(1)}.</p>` : ""}` : whole;
      })
      // The same act inside a sentence, when the email offers its address to paste.
      .replace(/<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?<a\b([^>]*)>([^<]*)<\/a>(?:(?!<\/p>)[\s\S])*?<\/p>/gi, (whole, attrs: string, label: string) => {
        if (!pasted || isButton(attrs) || !attrs.includes(`href="${pasted}"`)) return whole;
        const button = firstButton(attrs, label);
        return button ? `${whole.replace(/<a\b[^>]*>([^<]*)<\/a>/i, "$1")}${button}` : whole;
      })
      // A button standing alone in its paragraph or block becomes the village's button: the first one. An email has one main act, so another is a link.
      .replace(/<(p|div)\b[^>]*>\s*<a\b([^>]*)>([^<]*)<\/a>\s*<\/\1>/gi, (whole, _tag, attrs: string, label: string) => {
        const button = isButton(attrs) ? buttonFrom(l, attrs, label) : null;
        if (button && drawn) return `<p><a${withStyle(attrs, "")}>${label}</a></p>`;
        if (button) drawn = true;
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
      // A form's field, named as its code names it ("heardFrom"), in words.
      .replace(/(<td\b[^>]*font-weight:500;[^>]*>)([a-z]+(?:[A-Z_-][a-zA-Z]*)*)<\/td>/g, (_m, open: string, field: string) => {
        const words = field.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
        return `${open}${words.charAt(0).toUpperCase()}${words.slice(1)}</td>`;
      })
      .replace(/<!--button (\d+)-->/g, (_m, n: string) => buttons[Number(n)] ?? "")
  );
}

/** Mail to the village's own team, or from one member to another: nobody signs it for the village. */
const TO_THE_TEAM = /team_alert|crash_alert|path_handoff|contact_relay|^invoice\./;

/** The language our own words are in, English or Spanish, for the signature and a screen reader. */
function languageOf(words: string): "en" | "es" {
  const said = words.toLowerCase();
  const es = said.match(/\b(el|la|los|las|su|sus|para|con|este|esta|que|una|usted|correo|enlace)\b/g)?.length ?? 0;
  const en = said.match(/\b(the|your|for|with|this|that|an|you|email|link|to)\b/g)?.length ?? 0;
  return es > en ? "es" : "en";
}

/** One email's HTML in the house document, or null when it already wears a frame of the look or has no words. */
export function dressInHouse(email: Pick<OutgoingEmail, "subject" | "html"> & { origin?: string }, village: EmailVillage): string | null {
  const l = village.mail;
  const html = String(email.html ?? "");
  if (!l || !html.trim() || html.includes(HOUSE_MARK)) return null;
  const inside = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  const shell = SHELL.exec(inside);
  // One block around everything says nothing the document does not.
  let words = (shell ? shell[2] : inside).trim().replace(/^<div\b[^>]*>((?:(?!<\/?div\b)[\s\S])*)<\/div>$/i, "$1").trim();
  // The come-and-play block is drawn in the look already (shared/comms/comeAndPlay.ts): it goes in whole, after the letter.
  const at = words.search(/<table\b[^>]*class="vl-wash"/i);
  const extra = at >= 0 ? words.slice(at) : null;
  if (at >= 0) words = words.slice(0, at).trim();
  // Text outside any element would lose its face: a sender that writes none is left alone.
  if (!/<(p|h[1-6]|ul|ol|table|div)\b/i.test(words)) return null;
  // The band's last line is a heading when it says more than the village's name.
  const band = shell ? plain(shell[1]) : "";
  const heading = band && band !== village.name.trim() && !band.toLowerCase().includes(" submission") ? band : null;
  // A heading the words open with is the title, so every title is drawn alike.
  const opens = /^<h[1-3]\b[^>]*>([^<]*)<\/h[1-3]>/i.exec(words);
  if (opens) words = words.slice(opens[0].length).trim();
  const own = !opens && /<h[1-3]\b/i.test(words);
  const code = /<p\b[^>]*letter-spacing/i.test(words);
  const title = opens ? plain(opens[1]) : own || code ? null : (heading ?? titleOf(email.subject));
  // Words that only say the title again are not said twice.
  const first = /^<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(words);
  if (first && title && plain(first[0]) === title && words.length > first[0].length) words = words.slice(first[0].length).trim();
  const lang = /<html\b[^>]*\blang="([a-zA-Z-]{2,10})"/i.exec(html)?.[1] ?? languageOf(plain(words));
  const w = comeAndPlayWords(lang.startsWith("es") ? "es" : "en");
  // A bare "The team" is the signature, and is drawn as one.
  words = words.replace(/<p\b[^>]*>\s*(?:The team|El equipo)\s*<\/p>\s*$/i, "").trim();
  // A goodbye the sender wrote ("With love," over "The Harbour team") is drawn as the signature it is.
  const bye = /<p\b[^>]*>\s*([^<,]{2,40},)\s*(?:<br\b[^>]*>|<\/p>\s*<p\b[^>]*>)\s*((?:The|El equipo)\b[^<]{0,60})\s*(?:<br\b[^>]*>)?\s*<\/p>\s*$/i.exec(words);
  if (bye && signsOff(bye[0], village.name)) words = words.slice(0, bye.index).trim();
  const signature = bye && signsOff(bye[0], village.name) ? houseSignature(l, { signOff: plain(bye[1]), team: plain(bye[2]) }) : TO_THE_TEAM.test(email.origin ?? "") || signsOff(words, village.name) ? "" : houseSignature(l, { team: w.team(village.name) });
  // The signature stands over the small print that closes an email, and after everything else.
  const print = /(?:<p\b[^>]*font-size:\s*1[0-4]px[^>]*>(?:(?!<\/p>)[\s\S])*<\/p>\s*)+$/i.exec(words);
  const inner = print && print.index > 0 ? `${restyle(words.slice(0, print.index), l)}${signature}${restyle(print[0], l)}` : `${restyle(words, l)}${signature}`;
  return shortenLinks(
    houseDocument({ look: l, village, lang, subject: email.subject, title, preheader: plain(words).slice(0, 140), inner, extra }),
  );
}

/** The email as it leaves: in the village's look when it has one, else as given. Never throws. */
export async function dressedEmail(getPool: () => Pool, origin: () => string, email: OutgoingEmail): Promise<OutgoingEmail> {
  try {
    if (!email.html) return email;
    // A frame of the look drew it. Its addresses are shortened here, after a sender put its own words on the links it names.
    if (email.html.includes(HOUSE_MARK)) return { ...email, html: shortenLinks(email.html) };
    const html = dressInHouse(email, await loadEmailVillage(getPool(), origin()));
    return html ? { ...email, html } : email;
  } catch (err) {
    console.error("[comms] an email could not be set in the village's look, so it goes as it was written", err);
    return email;
  }
}
