/**
 * THE CAMP'S INVITATION AS IT IS SENT: the hosts' own words in the village's letter, with one big button first (the lead,
 * 31 Dec 2026: "make a big button to the website right at the top"). The button and the link in the words both open the
 * guest's own page, so nobody types an address or a code to get in.
 *
 * The hosts sign their own words, so the letter adds no name under them. A short line on its own with no stop after it
 * is a heading, and lines that begin with "- " are a list, as in every letter of the village's.
 */
import type { Pool } from "mysql2/promise";
import { bodyFromText, buttonHtml, letterPalette, renderLetterFrame } from "../../shared/comms/letterFrame";
import { escapeHtml } from "../../shared/comms/mergeFields";
import { loadEmailVillage } from "./comms/render";

/** The words are the hosts', in one language, and the button speaks it too. */
const inSpanish = (words: string): boolean => /[¿¡]|\b(usted|ustedes|nosotros)\b/i.test(words);
export const buttonWords = (words: string): string => (inSpanish(words) ? "Abrir su página del campamento" : "Open your camp page");

/** Stands for the guest's link inside the words: a character no keyboard types. */
const MARK = "\uE000";
const isHeading = (para: string): boolean => para.length <= 60 && !/[\n.,:;!?…]|^- /.test(para);

export async function invitationEmail(pool: Pool, o: { origin: string; village: string; subject: string; title: string; words: string; link: string }): Promise<{ html: string; text: string }> {
  const label = buttonWords(o.words);
  const read = await loadEmailVillage(pool, o.origin);
  const village = { ...read, name: o.village.trim() || read.name };
  const p = letterPalette(village.seed, village.character, village.scheme);
  // The link stands in the words as a mark while they are drawn, so nothing written beside it, a quote or a full stop, is taken for a part of it.
  const paras = o.words.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  const html = paras.map((para, i) =>
    i > 0 && i < paras.length - 1 && isHeading(para)
      ? `<h2 class="vl-accent" style="margin:28px 0 10px 0;font-family:${p.fontDisplay};font-size:20px;line-height:26px;font-weight:bold;color:${p.day.brand};">${escapeHtml(para)}</h2>`
      : bodyFromText(p, para.split(o.link).join(MARK)).html,
  );
  const frame = renderLetterFrame({
    village,
    lang: inSpanish(o.words) ? "es" : "en",
    subject: o.subject,
    body: { html: [buttonHtml(p, label, o.link, { big: true }), ...html].join("\n"), text: paras.join("\n\n") },
    palette: p,
  });
  const named = `<a href="${escapeHtml(o.link)}" class="vl-accent" style="color:${p.day.brand};text-decoration:underline;">${escapeHtml(o.title)}</a>`;
  return { html: frame.html.split(MARK).join(named), text: `${label}: ${o.link}\n\n${frame.text}` };
}
