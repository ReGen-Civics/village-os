/**
 * THE HOUSE MAIL: one document every email of a village wears, once that
 * village has set its email look (docs/EMAIL_LOOK.md).
 *
 * WHY IT EXISTS. The platform grew three frames: the letters written in code
 * (`renderLetterFrame`), the templated comms emails (`composeEmail`), and the
 * hand-written HTML of notices, sign-in codes, housing and the form receipts.
 * A village with a brand guide for its mail could reach none of them. With a
 * look set, the first two draw this document, and the post office dresses
 * everything else in it on the way out (server/lib/comms/houseDress.ts), so
 * one setting reaches every email.
 *
 * A VILLAGE THAT SET NO LOOK SENDS EXACTLY WHAT IT SENT BEFORE, byte for byte.
 *
 * THE LAYOUT, for the clients that matter: tables and inline styles, a 600
 * pixel column that is fluid below it, `bgcolor` beside every ground because
 * some clients drop the style and keep the attribute, a bulletproof button,
 * and fonts that fall back to faces every client has. It asks for the light
 * scheme: a look is a set of exact colours, and they are the village's.
 *
 * NO VILLAGE IS NAMED HERE. Pure and isomorphic.
 */
import { attrOf, isTag, mailText, mailTokens, withoutAttr, type MailNode } from "./mailHtml";
import { escapeHtml, safeUrl } from "./mergeFields";

/** The colours a look may set, each `#rrggbb`. */
export const MAIL_LOOK_COLOURS = [
  "ground", "paper", "band", "bandText", "bandAccent", "ink", "muted", "link", "rule",
] as const;
export type MailLookColour = (typeof MAIL_LOOK_COLOURS)[number];

/** A look, whole: every colour resolved and every text pair readable (`resolveMailLook`, shared/comms/mailLook.ts). */
export interface MailLook extends Record<MailLookColour, string> {
  /** The button is the band's colour and its words the band's text; thin lines are a light mix of the two. */
  button: string;
  buttonText: string;
  line: string;
  /** Titles: the band's colour where it reads on the paper, never stored. */
  title: string;
  fontTitle: string;
  fontBody: string;
  /** The one accent face: the sign-off. */
  fontAccent: string;
  /** One Google Fonts stylesheet, for the clients that load web fonts. */
  fontsUrl: string | null;
  /** The logo for the dark band, https. Null uses the village's own logo, or its name. */
  logoUrl: string | null;
  /** The line under the footer's logo: a place, a web address. */
  footerLine: string;
}

/** Marks a document as already dressed, so the post office leaves it alone. */
export const HOUSE_MARK = "<!--house-mail-->";

/** Where a line added after the render goes in the footer, carrying the colour that reads there. */
export const FOOT_SLOT = /<!--mail-foot (#[0-9a-f]{6})-->/;

const PREHEADER_PAD = "&#847;&zwnj;&nbsp;".repeat(30);

export const houseText = (l: MailLook): string => `font-family:${l.fontBody};font-size:17px;line-height:28px;color:${l.ink};`;

/** The village's button: a pill, with an arrow in the band's accent. `label` is already escaped. */
export function houseButton(l: MailLook, label: string, href: string): string {
  const at = escapeHtml(href);
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:10px 0 22px 0;border-collapse:separate;">
<tr><td bgcolor="${l.button}" style="border-radius:28px;background-color:${l.button};">
<a href="${at}" style="display:inline-block;padding:15px 26px;font-family:${l.fontBody};font-size:16px;line-height:22px;font-weight:500;color:${l.buttonText};text-decoration:none;border-radius:28px;">${label}&nbsp;&nbsp;<span aria-hidden="true" style="color:${l.bandAccent};">&rarr;</span></a>
</td></tr>
</table>`;
}

/** A small button inside a line or a list. `label` is already escaped. */
export const houseChipStyle = (l: Pick<MailLook, "button" | "buttonText">): string =>
  `display:inline-block;margin:8px 0 4px 0;padding:11px 22px;border-radius:24px;background-color:${l.button};color:${l.buttonText};font-size:15px;font-weight:500;line-height:22px;text-decoration:none;`;

/** The small label over a part of a letter ("Next step"). `words` is already escaped. */
export const houseLabel = (l: MailLook, words: string): string =>
  `<p style="margin:26px 0 8px 0;font-family:${l.fontBody};font-size:13px;line-height:20px;font-weight:500;letter-spacing:1.6px;text-transform:uppercase;color:${l.link};">${words}</p>`;

/** Who signs, in the accent face: a team, never a person. The words over it are left out of short service mail. */
export const houseSignature = (l: MailLook, s: { signOff?: string; team: string }): string =>
  `${s.signOff ? `<p style="margin:26px 0 0 0;${houseText(l)}">${escapeHtml(s.signOff)}</p>\n` : ""}<p style="margin:${s.signOff ? 2 : 22}px 0 0 0;font-family:${l.fontAccent};font-style:italic;font-size:23px;line-height:30px;color:${l.link};">${escapeHtml(s.team)}</p>`;

const GOODBYE = /^(with|in|much|warmly|love|kindly|sincerely|con|un|abrazos|gracias|thank you|saludos)\b[^.!?]{0,40},$/i;
const TEAM = /^(the (.{1,40} )?team|our team|(el|nuestro) equipo( de .{1,40})?)$/i;

/** True when the words already end in a goodbye of their own, so the frame adds none. */
export function signsOff(words: readonly MailNode[], village: string): boolean {
  const ps: MailNode[] = [];
  const find = (list: readonly MailNode[]) => list.forEach((n) => (isTag(n, "p") ? ps.push(n) : isTag(n) && find(n.kids)));
  find(words);
  const said = ps.slice(-2).map((p) => mailText([p], "\n").trim().split("\n").map((line) => line.trim()));
  const last = said.at(-1)?.at(-1) ?? "";
  if (last.length > 60) return false;
  const bare = last.endsWith(".") ? last.slice(0, -1) : last;
  return TEAM.test(bare) || (bare !== "" && bare === village.trim()) || said.some((p) => p.some((line) => line.length <= 60 && GOODBYE.test(line)));
}

/**
 * An address shown in the words, short enough to read: the site and the page, without the protocol, a query or a long
 * code, so it never breaks across lines mid-word. The link itself, and the plain-text part, keep the address whole.
 */
export function shortenLinks(html: string): string {
  const t = mailTokens(html);
  for (let n = 0; n + 2 < t.length; n++) {
    const [open, shown, close] = [t[n], t[n + 1], t[n + 2]];
    if (open.kind !== "open" || open.name !== "a" || shown.kind !== "text" || close.kind !== "close" || close.name !== "a") continue;
    const href = attrOf(open.attrs, "href");
    if (shown.raw.trim() !== href || !/^https?:\/\//i.test(href)) continue;
    const path = href.replace(/^https?:\/\/(www\.)?/i, "").split(/[?#]/)[0].split("/").filter((part, i) => i === 0 || part !== "");
    const long = path.findIndex((part, i) => i > 0 && part.length > 24);
    shown.raw = (long > 0 ? path.slice(0, long) : path).join("/");
    open.raw = `<a${withoutAttr(open.attrs.replace(/word-break:break-all;?/i, ""), "data-chip")}>`;
  }
  return t.map((one) => one.raw).join("");
}

/** A link alone in its paragraph, said again by the button right under it, goes: the button says it. */
function onceEach(html: string): string {
  const t = mailTokens(html);
  const step = (from: number): number => {
    let n = from + 1;
    while (n < t.length && t[n].kind === "text" && t[n].raw.trim() === "") n++;
    return n;
  };
  const opens = (n: number, name: string) => t[n]?.kind === "open" && t[n].name === name;
  const closes = (n: number, name: string) => t[n]?.kind === "close" && t[n].name === name;
  for (let p = 0; p < t.length; p++) {
    if (!opens(p, "p")) continue;
    const a = step(p);
    const end = step(a + 2);
    if (!opens(a, "a") || t[a + 1]?.kind !== "text" || !closes(a + 2, "a") || !closes(end, "p")) continue;
    const td = step(step(step(end)));
    const button = step(td);
    if (!opens(step(end), "table") || !opens(td, "td") || !attrOf(t[td].attrs, "bgcolor") || !opens(button, "a")) continue;
    if (attrOf(t[a].attrs, "href") === attrOf(t[button].attrs, "href")) for (let n = p; n <= end; n++) t[n].raw = "";
  }
  return t.map((one) => one.raw).join("");
}

/** One weight for every bold word (the look's fonts carry it), and no link said twice. */
function tidy(html: string): string {
  return onceEach(html)
    // "10:00 a. m." at the end of a sentence already has its full stop.
    .replace(/([ap]\.\s?m\.)\.(?!\.)/g, "$1")
    .replace(/<(strong|b)>/gi, '<$1 style="font-weight:600;">')
    .replace(/font-weight:\s?(bold|700|800)/gi, "font-weight:600");
}

export interface HouseMailInput {
  look: MailLook;
  village: { name: string; url: string; logoUrl: string | null; postalAddress: string };
  /** The document's language. Null when the sender did not say, which is better than a wrong one. */
  lang: string | null;
  subject: string;
  /** The title over the words. Null leaves it out: the words open with one of their own. */
  title: string | null;
  preheader: string;
  /** The words, already HTML in the look. */
  inner: string;
  signature?: { signOff: string; team: string } | null;
  /** A section after the letter, already HTML. */
  extra?: string | null;
  why?: string | null;
  preferences?: { label: string; url: string } | null;
}

/** A subject as a title: without the `[Village]` tag an inbox filter reads. */
export const titleOf = (subject: string): string => subject.replace(/^\s*\[[^\]]{1,80}\]\s*/, "").trim();

export function houseDocument(i: HouseMailInput): string {
  const l = i.look;
  const name = escapeHtml(i.village.name);
  const site = safeUrl(i.village.url);
  const logo = safeUrl(l.logoUrl ?? i.village.logoUrl ?? "");
  const mark = (height: number) =>
    logo
      ? `<img src="${escapeHtml(logo)}" alt="${name}" height="${height}" style="display:inline-block;height:${height}px;width:auto;max-width:220px;border:0;outline:none;text-decoration:none;color:${l.bandText};font-family:${l.fontTitle};font-size:22px;" />`
      : `<span style="font-family:${l.fontTitle};font-size:${height > 50 ? 26 : 18}px;line-height:1.3;font-weight:500;color:${l.bandText};">${name}</span>`;
  const linked = (html: string) => (site ? `<a href="${escapeHtml(site)}" style="color:${l.bandText};text-decoration:none;">${html}</a>` : html);
  const foot = (html: string, size = 13) => `<p style="margin:10px 0 0 0;font-family:${l.fontBody};font-size:${size}px;line-height:20px;color:${l.bandText};">${html}</p>`;
  const prefs = i.preferences ? safeUrl(i.preferences.url) : null;
  const footer = [
    linked(mark(48)),
    l.footerLine ? foot(escapeHtml(l.footerLine), 14) : "",
    i.village.postalAddress.trim() ? foot(escapeHtml(i.village.postalAddress.trim())) : "",
    i.why ? foot(escapeHtml(i.why)) : "",
    prefs && i.preferences ? foot(`<a href="${escapeHtml(prefs)}" style="color:${l.bandText};text-decoration:underline;">${escapeHtml(i.preferences.label)}</a>`) : "",
    `<!--mail-foot ${l.bandText}-->`,
  ]
    .filter(Boolean)
    .join("\n");
  const signature = i.signature
    ? houseSignature(l, i.signature)
    : "";
  const title = i.title
    ? `<h1 class="hm-title" style="margin:0 0 22px 0;font-family:${l.fontTitle};font-size:32px;line-height:38px;font-weight:500;letter-spacing:-0.5px;color:${l.title};">${escapeHtml(i.title)}</h1>`
    : "";

  return tidy(`<!DOCTYPE html>
<html${i.lang ? ` lang="${escapeHtml(i.lang)}"` : ""} xmlns="http://www.w3.org/1999/xhtml">
<head>
${HOUSE_MARK}
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${escapeHtml(i.subject)}</title>
${l.fontsUrl ? `<!--[if !mso]><!--><link href="${escapeHtml(l.fontsUrl)}" rel="stylesheet" /><!--<![endif]-->\n` : ""}<style>
body{margin:0 !important;padding:0 !important;width:100% !important;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}
table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;}
@media (max-width:620px){.hm-page{padding:12px 8px !important;}.hm-pad{padding-left:24px !important;padding-right:24px !important;}.hm-wide{padding-left:12px !important;padding-right:12px !important;}.hm-title{font-size:27px !important;line-height:33px !important;}}
</style>
</head>
<body bgcolor="${l.ground}" style="margin:0;padding:0;background-color:${l.ground};">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${l.ground};mso-hide:all;">${escapeHtml(i.preheader.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim())}${PREHEADER_PAD}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${l.ground}" style="background-color:${l.ground};">
<tr><td class="hm-page" align="center" style="padding:32px 16px;">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${l.paper}" style="width:100%;max-width:600px;background-color:${l.paper};border-radius:16px;border-collapse:separate;overflow:hidden;">
<tr><td class="hm-pad" align="center" bgcolor="${l.band}" style="background-color:${l.band};padding:28px 48px;border-radius:16px 16px 0 0;">
${mark(72)}
</td></tr>
<tr><td height="3" bgcolor="${l.rule}" style="height:3px;font-size:0;line-height:0;background-color:${l.rule};">&nbsp;</td></tr>
<tr><td class="hm-pad" align="left" style="padding:40px 48px 36px 48px;word-break:break-word;overflow-wrap:anywhere;">
${title}
${i.inner}
${signature}
</td></tr>
${i.extra ? `<tr><td class="hm-wide" style="padding:0 24px 32px 24px;">\n${i.extra}\n</td></tr>\n` : ""}<tr><td class="hm-pad" align="center" bgcolor="${l.band}" style="background-color:${l.band};padding:32px 48px;border-radius:0 0 16px 16px;text-align:center;font-family:${l.fontBody};">
${footer}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`);
}
