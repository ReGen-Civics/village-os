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
import { escapeHtml, safeUrl } from "./mergeFields";

/** The colours a look may set, each `#rrggbb`. */
export const MAIL_LOOK_COLOURS = [
  "ground", "paper", "band", "bandText", "bandAccent", "ink", "muted", "link", "rule",
] as const;
export type MailLookColour = (typeof MAIL_LOOK_COLOURS)[number];

/** A look, whole: every colour resolved and every text pair readable (`resolveMailLook`, shared/comms/mailLook.ts). */
export interface MailLook extends Record<MailLookColour, string> {
  /** The button is the band's colour and its words the band's text; thin lines follow the site. */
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
    ? `<p style="margin:26px 0 0 0;${houseText(l)}">${escapeHtml(i.signature.signOff)}</p>
<p style="margin:2px 0 0 0;font-family:${l.fontAccent};font-style:italic;font-size:23px;line-height:30px;color:${l.link};">${escapeHtml(i.signature.team)}</p>`
    : "";
  const title = i.title
    ? `<h1 class="hm-title" style="margin:0 0 22px 0;font-family:${l.fontTitle};font-size:32px;line-height:38px;font-weight:500;letter-spacing:-0.5px;color:${l.title};">${escapeHtml(i.title)}</h1>`
    : "";

  return `<!DOCTYPE html>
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
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${l.ground};mso-hide:all;">${escapeHtml(i.preheader)}${PREHEADER_PAD}</div>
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
${i.extra ? `<tr><td class="hm-wide" style="padding:0 24px 32px 24px;">\n${i.extra}\n</td></tr>\n` : ""}<tr><td class="hm-pad" align="center" bgcolor="${l.band}" style="background-color:${l.band};padding:32px 48px;border-radius:0 0 16px 16px;text-align:center;">
${footer}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}
